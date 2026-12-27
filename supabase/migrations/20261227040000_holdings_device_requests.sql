-- Let a signed-in browser ask another browser to share the holdings key.
-- The server stores only public keys and a wrapped key. It cannot read holdings.
create table if not exists public.user_holdings_device_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users (id) on delete cascade,
  public_key text not null check (char_length(public_key) between 80 and 200),
  confirm_code text not null check (confirm_code ~ '^[0-9]{6}$'),
  desktop_public_key text check (desktop_public_key is null or char_length(desktop_public_key) between 80 and 200),
  wrapped_iv text check (wrapped_iv is null or char_length(wrapped_iv) between 16 and 24),
  wrapped_ciphertext text check (wrapped_ciphertext is null or char_length(wrapped_ciphertext) between 40 and 120),
  status text not null default 'pending' check (status in ('pending', 'approved', 'denied', 'consumed')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists user_holdings_device_requests_user_status
  on public.user_holdings_device_requests (user_id, status, expires_at);
alter table public.user_holdings_device_requests enable row level security;
revoke all on public.user_holdings_device_requests from public, anon, authenticated;
grant select, insert, update, delete on public.user_holdings_device_requests to service_role;
notify pgrst, 'reload schema';
