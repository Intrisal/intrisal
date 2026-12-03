begin;

create table if not exists public.user_holdings_vaults (
  user_id uuid primary key references public.app_users (id) on delete cascade,
  revision uuid not null,
  envelope jsonb not null check (jsonb_typeof(envelope) = 'object' and octet_length(envelope::text) <= 262144),
  updated_at timestamptz not null default now()
);
alter table public.user_holdings_vaults enable row level security;
revoke all on public.user_holdings_vaults from public, anon, authenticated;
grant select, insert, update on public.user_holdings_vaults to service_role;
notify pgrst, 'reload schema';
commit;
