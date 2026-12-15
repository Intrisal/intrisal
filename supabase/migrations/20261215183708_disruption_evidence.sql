create table public.disruption_evidence_jobs (
  accession text primary key check (accession ~ '^[0-9]{10}-[0-9]{2}-[0-9]{6}$'),
  cik bigint not null check (cik > 0),
  tickers text[] not null check (cardinality(tickers) > 0),
  filed_on date not null,
  form text not null,
  priority boolean not null default false,
  state text not null default 'queued' check (state in ('queued','running','complete','failed')),
  attempts integer not null default 0,
  available_at timestamptz not null default now(),
  lease uuid,
  lease_until timestamptz,
  last_error text,
  evidence jsonb,
  review_state text check (review_state in ('pending','approved','dismissed')),
  reviewed_at timestamptz
);

create index disruption_evidence_ready on public.disruption_evidence_jobs (priority desc, filed_on, accession)
where state in ('queued','running');
create index disruption_evidence_review on public.disruption_evidence_jobs (review_state, filed_on desc)
where review_state is not null;

create table public.disruption_daily_usage (
  usage_day date primary key,
  claims integer not null default 0
);

alter table public.disruption_evidence_jobs enable row level security;
alter table public.disruption_daily_usage enable row level security;
revoke all on public.disruption_evidence_jobs, public.disruption_daily_usage from public, anon, authenticated;
grant select, insert, update on public.disruption_evidence_jobs, public.disruption_daily_usage to service_role;

create function public.claim_disruption_evidence_job(worker uuid, daily_limit integer)
returns setof public.disruption_evidence_jobs
language plpgsql
set search_path = ''
as $$
declare
  today date := (now() at time zone 'America/Los_Angeles')::date;
  used integer;
  chosen text;
begin
  insert into public.disruption_daily_usage(usage_day) values(today) on conflict do nothing;
  select claims into used from public.disruption_daily_usage where usage_day = today for update;
  if used >= least(greatest(daily_limit, 0), 100) then return; end if;

  update public.disruption_evidence_jobs set state = 'failed', lease = null, lease_until = null
  where state = 'running' and lease_until <= now() and attempts >= 5;

  select accession into chosen from public.disruption_evidence_jobs
  where attempts < 5 and (
    (state = 'queued' and available_at <= now()) or (state = 'running' and lease_until <= now())
  )
  order by priority desc, filed_on, accession limit 1 for update skip locked;
  if chosen is null then return; end if;

  update public.disruption_daily_usage set claims = claims + 1 where usage_day = today;
  return query update public.disruption_evidence_jobs
  set state = 'running', attempts = attempts + 1, lease = worker, lease_until = now() + interval '2 minutes'
  where accession = chosen returning *;
end;
$$;
revoke all on function public.claim_disruption_evidence_job(uuid, integer) from public, anon, authenticated;
grant execute on function public.claim_disruption_evidence_job(uuid, integer) to service_role;
