-- Per-account watchlist sort preference (key + direction). Null means the default sort.
alter table public.app_users
  add column if not exists watchlist_sort jsonb;
