alter table public.app_users
  add column if not exists avatar_data text,
  add column if not exists email_verification_enabled boolean not null default false,
  add column if not exists notification_channels jsonb not null default '{}'::jsonb;

create table if not exists public.account_sessions (
  id uuid primary key,
  user_id uuid not null references public.app_users(id) on delete cascade,
  session_version integer not null,
  device text not null,
  started_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists account_sessions_owner on public.account_sessions(user_id, expires_at);

create table if not exists public.account_codes (
  user_id uuid not null references public.app_users(id) on delete cascade,
  purpose text not null,
  digest text not null,
  expires_at timestamptz not null,
  primary key (user_id, purpose)
);

create table if not exists public.account_notices (
  user_id uuid not null references public.app_users(id) on delete cascade,
  event_key text not null,
  message text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, event_key)
);
alter table public.account_sessions enable row level security;
alter table public.account_codes enable row level security;
alter table public.account_notices enable row level security;
revoke all on public.account_sessions, public.account_codes, public.account_notices from public, anon, authenticated;
grant select,insert,update,delete on public.account_sessions, public.account_codes, public.account_notices to service_role;
notify pgrst, 'reload schema';
