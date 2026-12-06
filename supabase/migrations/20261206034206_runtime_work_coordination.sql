create table public.auth_rate_buckets (
  bucket_key text primary key,
  hits integer not null,
  expires_at timestamptz not null
);
create index auth_rate_buckets_expiry_idx on public.auth_rate_buckets (expires_at);
alter table public.auth_rate_buckets enable row level security;
revoke all on public.auth_rate_buckets from public, anon, authenticated;
grant select, insert, update, delete on public.auth_rate_buckets to service_role;

create function public.consume_auth_rate_bucket(p_key text, p_limit integer, p_window_seconds integer)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  checked_at timestamptz := clock_timestamp();
  bucket public.auth_rate_buckets;
begin
  insert into public.auth_rate_buckets as existing (bucket_key, hits, expires_at)
  values (p_key, 1, checked_at + make_interval(secs => p_window_seconds))
  on conflict (bucket_key) do update set
    hits = case when existing.expires_at <= checked_at then 1 else existing.hits + 1 end,
    expires_at = case when existing.expires_at <= checked_at then excluded.expires_at else existing.expires_at end
  where existing.expires_at <= checked_at or existing.hits < p_limit
  returning * into bucket;

  if found then return 0; end if;
  select * into bucket from public.auth_rate_buckets where bucket_key = p_key;
  return greatest(1, ceil(extract(epoch from bucket.expires_at - checked_at))::integer);
end;
$$;

create table public.edgar_refresh_jobs (
  ticker text primary key,
  priority boolean not null,
  queued_at timestamptz not null,
  available_at timestamptz not null,
  attempts integer not null default 0,
  lease_id uuid
);
create index edgar_refresh_jobs_ready_idx on public.edgar_refresh_jobs (priority desc, queued_at, ticker);
alter table public.edgar_refresh_jobs enable row level security;
revoke all on public.edgar_refresh_jobs from public, anon, authenticated;
grant select, insert, update, delete on public.edgar_refresh_jobs to service_role;

create function public.claim_edgar_refresh_jobs(p_priority text[], p_rotation text[], p_lease uuid, p_limit integer)
returns table(ticker text, priority boolean) language plpgsql security invoker set search_path = '' as $$
declare
  checked_at timestamptz := clock_timestamp();
begin
  -- Prune expired counters on the existing daily job schedule.
  delete from public.auth_rate_buckets where expires_at <= checked_at;

  insert into public.edgar_refresh_jobs as job (ticker, priority, queued_at, available_at)
  select candidate.symbol, bool_or(candidate.is_priority),
    checked_at + min(candidate.position) * interval '1 microsecond', checked_at
  from (
    select symbol, true as is_priority, position from unnest(p_priority) with ordinality as p(symbol, position)
    union all
    select symbol, false, position from unnest(p_rotation) with ordinality as r(symbol, position)
  ) candidate
  group by candidate.symbol
  order by candidate.symbol
  on conflict on constraint edgar_refresh_jobs_pkey do update set priority = true
  where excluded.priority and not job.priority;

  return query with picked as (
    select job.ticker, job.priority, job.queued_at
    from public.edgar_refresh_jobs job
    where job.available_at <= checked_at
    order by job.priority desc, job.queued_at, job.ticker
    limit least(50, greatest(0, p_limit)) for update skip locked
  ), claimed as (
    update public.edgar_refresh_jobs job set lease_id = p_lease, available_at = checked_at + interval '2 minutes'
    from picked where job.ticker = picked.ticker returning job.ticker
  ) select picked.ticker, picked.priority from picked join claimed using (ticker)
    order by picked.priority desc, picked.queued_at, picked.ticker;
end;
$$;

create function public.finish_edgar_refresh_jobs(p_lease uuid, p_done text[], p_retry text[])
returns void language plpgsql security invoker set search_path = '' as $$
begin
  delete from public.edgar_refresh_jobs where lease_id = p_lease and ticker = any(p_done);
  update public.edgar_refresh_jobs set
    attempts = attempts + (ticker = any(p_retry))::integer,
    available_at = case when ticker = any(p_retry)
      then clock_timestamp() + make_interval(hours => least(168, 24 * (attempts + 1)))
      else queued_at end,
    lease_id = null
  where lease_id = p_lease;
end;
$$;

revoke execute on function public.consume_auth_rate_bucket(text, integer, integer) from public, anon, authenticated;
revoke execute on function public.claim_edgar_refresh_jobs(text[], text[], uuid, integer) from public, anon, authenticated;
revoke execute on function public.finish_edgar_refresh_jobs(uuid, text[], text[]) from public, anon, authenticated;
grant execute on function public.consume_auth_rate_bucket(text, integer, integer) to service_role;
grant execute on function public.claim_edgar_refresh_jobs(text[], text[], uuid, integer) to service_role;
grant execute on function public.finish_edgar_refresh_jobs(uuid, text[], text[]) to service_role;

notify pgrst, 'reload schema';
