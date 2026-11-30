create table if not exists public.company_kpi_history (
  ticker text not null references public.tickers(ticker) on update cascade on delete cascade,
  period_end date not null,
  metric_name text not null,
  value double precision not null check (value = value and abs(value) < 'Infinity'::double precision),
  unit text not null check (unit in ('billions', 'peopleBillions', 'units', 'countBillions')),
  currency text check (currency is null or currency ~ '^[A-Z]{3}$'),
  source_name text not null,
  source_url text not null check (source_url ~ '^https://'),
  source_locator text not null,
  filed_on date,
  verified_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (ticker, period_end)
);

alter table public.company_kpi_history enable row level security;
revoke all on public.company_kpi_history from anon, authenticated;
grant select, insert, update, delete on public.company_kpi_history to service_role;
