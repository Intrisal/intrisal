create table public.fundamental_projections (
  ticker text primary key references public.tickers(ticker) on delete cascade,
  source_accession text,
  latest_period date,
  charts jsonb not null check (jsonb_typeof(charts) = 'object'),
  quality_summary jsonb not null check (jsonb_typeof(quality_summary) = 'object'),
  quality_checks jsonb not null check (jsonb_typeof(quality_checks) = 'array'),
  computed_at timestamptz not null default now()
);
alter table public.fundamental_projections enable row level security;
revoke all on table public.fundamental_projections from public, anon, authenticated;
grant select, insert, update on table public.fundamental_projections to service_role;
