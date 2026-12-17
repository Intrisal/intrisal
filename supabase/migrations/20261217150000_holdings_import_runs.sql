-- Metadata-only audit trail for browser-side holdings CSV imports.
-- Never stores tickers, shares, costs, account names, or file bytes.
begin;

create table if not exists public.user_holdings_import_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users (id) on delete cascade,
  source text not null check (source = 'csv'),
  broker text check (broker is null or broker in ('wealthsimple', 'questrade', 'generic', 'custom')),
  imported_at timestamptz not null default now(),
  row_count int not null check (row_count >= 0),
  imported_count int not null check (imported_count >= 0),
  skipped_count int not null check (skipped_count >= 0),
  warned_count int not null check (warned_count >= 0),
  mode text not null check (mode in ('merge', 'replace'))
);

create index if not exists user_holdings_import_runs_user_imported
  on public.user_holdings_import_runs (user_id, imported_at desc);

alter table public.user_holdings_import_runs enable row level security;
revoke all on public.user_holdings_import_runs from public, anon, authenticated;
grant select, insert, delete on public.user_holdings_import_runs to service_role;

notify pgrst, 'reload schema';
commit;
