alter table public.tickers
  add column if not exists dividends_checked_at timestamptz,
  add column if not exists dividends_refresh_after timestamptz;

create index if not exists tickers_dividends_refresh_idx
  on public.tickers (dividends_refresh_after asc nulls first, ticker);

create function public.save_dividend_payment_refresh(
  symbol text, payments jsonb, checked_at timestamptz, refresh_after timestamptz, replace_since date default null
) returns void language plpgsql set search_path = '' as $$
declare
  previous_check timestamptz;
  today date := (checked_at at time zone 'America/Toronto')::date;
begin
  select t.dividends_checked_at into previous_check
  from public.tickers t where t.ticker = symbol for update;
  if not found or previous_check > checked_at then return; end if;

  -- A complete issuer history can correct earlier rows within its verified date range.
  if replace_since is not null then
    delete from public.dividend_payment_history where ticker = symbol and payment_date >= replace_since;
  end if;

  insert into public.dividend_payment_history (ticker, payment_date, amount, currency, source_url, updated_at)
    select distinct on (p.payment_date, p.amount, p.currency) symbol, p.payment_date, p.amount, p.currency, p.source_url, checked_at
    from jsonb_to_recordset(payments) as p(payment_date date, amount numeric, currency text, source_url text)
    where p.payment_date <= today and p.amount > 0
    order by p.payment_date, p.amount, p.currency, p.source_url
  on conflict (ticker, payment_date, amount, currency) do update
    set source_url = excluded.source_url, updated_at = excluded.updated_at;

  delete from public.dividend_payment_history as d using (
    select payment_date, amount, currency
    from public.dividend_payment_history where ticker = symbol
    order by payment_date desc, updated_at desc, currency, amount desc
    offset 5
  ) old
  where d.ticker = symbol and d.payment_date = old.payment_date
    and d.amount = old.amount and d.currency = old.currency;

  update public.tickers set dividends_checked_at = checked_at, dividends_refresh_after = refresh_after
  where ticker = symbol;
end;
$$;

revoke execute on function public.save_dividend_payment_refresh(text,jsonb,timestamptz,timestamptz,date) from public, anon, authenticated;
grant execute on function public.save_dividend_payment_refresh(text,jsonb,timestamptz,timestamptz,date) to service_role;
