begin;

alter table public.app_users add column if not exists session_version integer not null default 0;
revoke select on public.signal_history from public, anon, authenticated;

create function public.audit_reset_password(p_token_hash text, p_password_hash text)
returns table (id uuid, name text, email text, auth_provider text, hear_about text, hear_about_other text, created_at timestamptz, session_version integer)
language plpgsql security invoker set search_path = '' as $$
declare
  account_id uuid;
  consumed_id uuid;
begin
  select t.user_id into account_id
    from public.password_reset_tokens t where t.token_hash = p_token_hash and t.used_at is null and t.expires_at > now();
  if account_id is null then return; end if;

  -- Serialize resets for this account before claiming any individual token.
  perform 1 from public.app_users u where u.id = account_id and u.auth_provider = 'password' for update;
  if not found then return; end if;
  update public.password_reset_tokens t set used_at = statement_timestamp()
    where t.user_id = account_id and t.token_hash = p_token_hash and t.used_at is null and t.expires_at > clock_timestamp()
    returning t.id into consumed_id;
  if consumed_id is null then return; end if;

  update public.password_reset_tokens t set used_at = statement_timestamp()
    where t.user_id = account_id and t.used_at is null;
  return query update public.app_users u
    set password_hash = p_password_hash, session_version = u.session_version + 1
    where u.id = account_id
    returning u.id, u.name::text, u.email::text, u.auth_provider::text, u.hear_about::text,
      u.hear_about_other::text, u.created_at, u.session_version;
end;
$$;
revoke all on function public.audit_reset_password(text, text) from public, anon, authenticated;
grant execute on function public.audit_reset_password(text, text) to service_role;

create function public.audit_consume_request_budget(p_key text, p_limit integer, p_weight integer)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  checked_at timestamptz := clock_timestamp();
  expires timestamptz;
begin
  if p_weight < 1 or p_limit < p_weight or p_limit > 1000 then
    raise exception 'Invalid request budget';
  end if;
  insert into public.auth_rate_buckets as bucket (bucket_key, hits, expires_at)
    values (p_key, p_weight, checked_at + interval '1 minute')
  on conflict (bucket_key) do update set
    hits = case when bucket.expires_at <= checked_at then excluded.hits else bucket.hits + excluded.hits end,
    expires_at = case when bucket.expires_at <= checked_at then excluded.expires_at else bucket.expires_at end
  where bucket.expires_at <= checked_at or bucket.hits <= p_limit - p_weight
  returning bucket.expires_at into expires;
  if found then return 0; end if;
  select b.expires_at into expires from public.auth_rate_buckets b where b.bucket_key = p_key;
  return greatest(1, ceil(extract(epoch from expires - checked_at))::integer);
end;
$$;
revoke all on function public.audit_consume_request_budget(text, integer, integer) from public, anon, authenticated;
grant execute on function public.audit_consume_request_budget(text, integer, integer) to service_role;

create function public.audit_simulation_prices(p_symbols text[])
returns table (ticker text, dates date[], closes numeric[])
language sql stable security invoker set search_path = '' as $$
  select input.symbol, array_agg(prices.date order by prices.date),
    array_agg(coalesce(prices.adjusted_close, prices.close)::numeric order by prices.date)
  from (select distinct symbol from unnest(p_symbols) as symbols(symbol)
        where cardinality(p_symbols) between 1 and 12) input
  cross join lateral (
    select p.date, p.close, p.adjusted_close
    from public.price_history p where p.ticker = input.symbol
    order by p.date desc limit 3000
  ) prices
  group by input.symbol;
$$;
revoke all on function public.audit_simulation_prices(text[]) from public, anon, authenticated;
grant execute on function public.audit_simulation_prices(text[]) to service_role;

create table public.workflow_runs (
  id uuid primary key default gen_random_uuid(),
  job text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running', 'ok', 'partial', 'failed')),
  metrics jsonb not null default '{}'
);
create index workflow_runs_job_time_idx on public.workflow_runs (job, started_at desc);
create index workflow_runs_time_idx on public.workflow_runs (started_at);
alter table public.workflow_runs enable row level security;
revoke all on public.workflow_runs from public, anon, authenticated;
grant select, insert, update, delete on public.workflow_runs to service_role;

create table public.workflow_deliveries (
  workflow text not null,
  event_key text not null,
  lease_id uuid not null,
  lease_until timestamptz not null,
  completed_at timestamptz,
  primary key (workflow, event_key)
);
create index workflow_deliveries_expiry_idx on public.workflow_deliveries (lease_until);
alter table public.workflow_deliveries enable row level security;
revoke all on public.workflow_deliveries from public, anon, authenticated;
grant select, insert, update, delete on public.workflow_deliveries to service_role;

create function public.audit_claim_delivery(p_workflow text, p_key text, p_lease uuid)
returns text language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.workflow_deliveries as delivery (workflow, event_key, lease_id, lease_until)
    values (p_workflow, p_key, p_lease, now() + interval '10 minutes')
  on conflict (workflow, event_key) do update set lease_id = excluded.lease_id, lease_until = excluded.lease_until
    where delivery.completed_at is null and delivery.lease_until <= now();
  if found then return 'claimed'; end if;
  if exists (select 1 from public.workflow_deliveries d
       where d.workflow = p_workflow and d.event_key = p_key and d.completed_at is not null) then
    return 'completed';
  end if;
  return 'busy';
end;
$$;
revoke all on function public.audit_claim_delivery(text, text, uuid) from public, anon, authenticated;
grant execute on function public.audit_claim_delivery(text, text, uuid) to service_role;

-- New writes go to an independently replaceable read model. Existing
-- projections stay available for rolling deployments and are migrated lazily.
create table public.stock_valuation_read_models (
  ticker text primary key references public.current_stock_ratings(ticker) on delete cascade,
  revision bigint not null,
  projection jsonb not null
);
alter table public.stock_valuation_read_models enable row level security;
revoke all on public.stock_valuation_read_models from public, anon, authenticated;
grant select, insert, update on public.stock_valuation_read_models to service_role;

create function public.audit_publish_stock_valuation(p_ticker text, p_revision bigint, p_projection jsonb)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.current_stock_ratings r
    where r.ticker = p_ticker and r.revision = p_revision for share;
  if not found then return false; end if;
  insert into public.stock_valuation_read_models as model (ticker, revision, projection)
    values (p_ticker, p_revision, p_projection)
  on conflict (ticker) do update set revision = excluded.revision, projection = excluded.projection
    where model.revision is distinct from excluded.revision or model.projection is distinct from excluded.projection;
  return true;
end;
$$;
revoke all on function public.audit_publish_stock_valuation(text, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.audit_publish_stock_valuation(text, bigint, jsonb) to service_role;

create function public.audit_workflow_health()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'jobs', (
      select coalesce(jsonb_object_agg(name, jsonb_build_object(
        'latest', (select to_jsonb(run) - 'id' - 'job' from public.workflow_runs run where run.job = name order by run.started_at desc limit 1),
        'lastSuccessfulAt', (select max(run.finished_at) from public.workflow_runs run where run.job = name and run.status = 'ok')
      )), '{}'::jsonb)
      from unnest(array['prices', 'edgar', 'current-stock-ratings', 'strong-buys', 'dividends', 'etf-holdings', 'watchlist-digest']) name
    ),
    'ratings', (select jsonb_build_object('pending', count(*), 'oldest', min(dirty_at))
                from public.current_stock_ratings where dirty_at is not null),
    'edgar', (select jsonb_build_object('pending', count(*), 'ready', count(*) filter (where available_at <= now()), 'oldest', min(queued_at))
              from public.edgar_refresh_jobs)
  );
$$;
revoke all on function public.audit_workflow_health() from public, anon, authenticated;
grant execute on function public.audit_workflow_health() to service_role;

notify pgrst, 'reload schema';
commit;
