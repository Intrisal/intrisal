-- Daily trading volume, one row per ticker and year. Keeping it out of price_history
-- avoids rewriting millions of rows and requeuing every stock rating.
create table public.volume_history (
  ticker text not null references public.tickers(ticker),
  year smallint not null,
  dates date[] not null,
  volumes bigint[] not null,
  primary key (ticker, year),
  check (cardinality(dates) > 0 and cardinality(dates) = cardinality(volumes))
);
alter table public.volume_history enable row level security;
revoke all on public.volume_history from public, anon, authenticated;
grant select, insert, update on public.volume_history to service_role;

-- Merge new sessions into their year. Incoming values replace saved ones for the same date.
create function public.save_volume_history(bars jsonb) returns void
language sql security invoker set search_path = '' as $$
  with incoming as materialized (
    select distinct on (b.ticker, b.date) b.ticker, b.date, b.volume,
      extract(year from b.date)::smallint as year
    from jsonb_to_recordset(bars) as b(ticker text, date date, volume bigint)
    where b.volume > 0
    order by b.ticker, b.date
  ), merged as (
    select ticker, year, date, volume from incoming
    union all
    select v.ticker, v.year, p.date, p.volume
    from public.volume_history v
    cross join lateral unnest(v.dates, v.volumes) as p(date, volume)
    where exists (select 1 from incoming i where i.ticker = v.ticker and i.year = v.year)
      and not exists (select 1 from incoming i where i.ticker = v.ticker and i.date = p.date)
  )
  insert into public.volume_history as old (ticker, year, dates, volumes)
  select ticker, year, array_agg(date order by date), array_agg(volume order by date)
  from merged group by ticker, year
  on conflict (ticker, year) do update
  set dates = excluded.dates, volumes = excluded.volumes
  where (old.dates, old.volumes) is distinct from (excluded.dates, excluded.volumes);
$$;
revoke all on function public.save_volume_history(jsonb) from public, anon, authenticated;
grant execute on function public.save_volume_history(jsonb) to service_role;
notify pgrst, 'reload schema';
