-- Per-account custom stock signal alert rules and read timestamp.
alter table public.app_users
  add column if not exists signal_alerts jsonb;
