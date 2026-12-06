-- Record Terms acceptance at signup for auditability.
alter table public.app_users
  add column if not exists terms_accepted_at timestamptz,
  add column if not exists terms_version text;
