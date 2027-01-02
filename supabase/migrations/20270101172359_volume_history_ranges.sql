-- Unadjusted daily highs and lows, kept beside volume for the volume profile.
-- Older sessions can hold nulls.
alter table public.volume_history
  add column highs real[], add column lows real[],
  add constraint volume_history_ranges_check check (
    (highs is null and lows is null)
    or (cardinality(highs) = cardinality(dates) and cardinality(lows) = cardinality(dates))
  );

-- Merge new sessions into their year. A missing incoming value keeps the saved one.
create or replace function public.save_volume_history(bars jsonb) returns void
language sql security invoker set search_path = '' as $$
  with incoming as materialized (
    select distinct on (b.ticker, b.date) b.ticker, b.date, b.volume, b.high, b.low,
      extract(year from b.date)::smallint as year
    from jsonb_to_recordset(bars) as b(ticker text, date date, volume bigint, high real, low real)
    where b.volume > 0
    order by b.ticker, b.date
  ), saved as materialized (
    select v.ticker, v.year, p.date, p.volume, p.high, p.low
    from public.volume_history v
    cross join lateral unnest(v.dates, v.volumes, v.highs, v.lows) as p(date, volume, high, low)
    where exists (select 1 from incoming i where i.ticker = v.ticker and i.year = v.year)
  ), merged as (
    select coalesce(i.ticker, s.ticker) as ticker, coalesce(i.year, s.year) as year,
      coalesce(i.date, s.date) as date, coalesce(i.volume, s.volume) as volume,
      coalesce(i.high, s.high) as high, coalesce(i.low, s.low) as low
    from incoming i full join saved s on s.ticker = i.ticker and s.date = i.date
  )
  insert into public.volume_history as old (ticker, year, dates, volumes, highs, lows)
  select ticker, year, array_agg(date order by date), array_agg(volume order by date),
    case when count(high) > 0 then array_agg(high order by date) end,
    case when count(high) > 0 then array_agg(low order by date) end
  from merged group by ticker, year
  on conflict (ticker, year) do update
  set dates = excluded.dates, volumes = excluded.volumes, highs = excluded.highs, lows = excluded.lows
  where (old.dates, old.volumes, old.highs, old.lows)
    is distinct from (excluded.dates, excluded.volumes, excluded.highs, excluded.lows);
$$;
notify pgrst, 'reload schema';
