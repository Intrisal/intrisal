create table if not exists public.dividend_payment_history (
  ticker text not null references public.tickers(ticker) on delete cascade,
  payment_date date not null,
  amount numeric(20,8) not null check (amount > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  source_url text not null,
  updated_at timestamptz not null default now(),
  primary key (ticker, payment_date, amount, currency)
);

create index if not exists dividend_payment_history_ticker_date_idx
  on public.dividend_payment_history (ticker, payment_date desc);

alter table public.dividend_payment_history enable row level security;
revoke all on public.dividend_payment_history from anon, authenticated;
grant select, insert, update, delete on public.dividend_payment_history to service_role;
