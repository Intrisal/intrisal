alter table public.app_users
  add column holdings_display_currency text
  check (holdings_display_currency in ('USD', 'CAD'));
