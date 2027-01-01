begin;

-- Opt-out for product announcement emails. Separate from watchlist email settings.
alter table public.app_users
  add column if not exists product_email_opt_out boolean not null default false;

notify pgrst, 'reload schema';
commit;
