-- Weekly watchlist digest preferences + send idempotency.
alter table public.app_users
  add column if not exists digest_email_opt_in boolean not null default true,
  add column if not exists digest_email_last_sent_at timestamptz;
