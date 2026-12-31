create table public.dividend_announcements (
  ticker text not null references public.tickers(ticker),
  payment_date date not null,
  detected_at timestamptz not null default now(),
  primary key (ticker, payment_date)
);
alter table public.dividend_announcements enable row level security;
revoke all on public.dividend_announcements from public, anon, authenticated;
grant select, insert on public.dividend_announcements to service_role;
create index account_notices_latest on public.account_notices(user_id, created_at desc);
notify pgrst, 'reload schema';
