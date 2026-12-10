create table public.etf_holdings_snapshots (
  ticker text primary key,
  as_of date not null,
  holdings jsonb not null check (jsonb_typeof(holdings) = 'object')
);

alter table public.etf_holdings_snapshots enable row level security;
revoke all on table public.etf_holdings_snapshots from public, anon, authenticated;
grant select, insert, update on table public.etf_holdings_snapshots to service_role;

create function public.save_etf_holdings(symbol text, snapshot jsonb)
returns void language sql security invoker set search_path = '' as $$
  insert into public.etf_holdings_snapshots (ticker, as_of, holdings)
  values (symbol, (snapshot->>'asOf')::date, snapshot)
  on conflict (ticker) do update
    set as_of = excluded.as_of, holdings = excluded.holdings
    where excluded.as_of >= etf_holdings_snapshots.as_of
      and excluded.holdings is distinct from etf_holdings_snapshots.holdings;
$$;
revoke all on function public.save_etf_holdings(text, jsonb) from public, anon, authenticated;
grant execute on function public.save_etf_holdings(text, jsonb) to service_role;

select public.save_etf_holdings('SCHD', $snapshot${"asOf": "2026-12-09", "source": "https://www.schwabassetmanagement.com/products/schd", "sourceLabel": "Schwab Asset Management", "holdings": [{"symbol": "PG", "name": "Procter & Gamble", "weight": 4.71}, {"symbol": "TXN", "name": "Texas Instruments", "weight": 4.4}, {"symbol": "HD", "name": "Home Depot", "weight": 4.34}, {"symbol": "KO", "name": "Coca-Cola", "weight": 4.29}, {"symbol": "AMGN", "name": "Amgen", "weight": 4.29}, {"symbol": "CVX", "name": "Chevron", "weight": 3.95}, {"symbol": "COP", "name": "ConocoPhillips", "weight": 3.91}, {"symbol": "PEP", "name": "PepsiCo", "weight": 3.83}, {"symbol": "VZ", "name": "Verizon", "weight": 3.8}, {"symbol": "ABT", "name": "Abbott Laboratories", "weight": 3.75}]}$snapshot$::jsonb);
