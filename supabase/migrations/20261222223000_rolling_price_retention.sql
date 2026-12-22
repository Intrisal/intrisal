-- Keep exact float8 values, including null adjusted closes. Each batch is
-- append-only. Later corrections in the hot table take precedence.
create schema if not exists market_archive;
revoke all on schema market_archive from public, anon, authenticated;
grant usage on schema market_archive to service_role;
create table market_archive.batches (
  ticker text not null,
  dates date[] not null,
  closes double precision[] not null,
  adjusted double precision[] not null,
  archived_at timestamptz not null default now(),
  check (cardinality(dates)>0 and cardinality(dates)=cardinality(closes)
         and cardinality(dates)=cardinality(adjusted))
);
create index archive_symbol on market_archive.batches(ticker);
alter table market_archive.batches enable row level security;
revoke all on market_archive.batches from public, anon, authenticated, service_role;
grant select on market_archive.batches to service_role;

create view market_archive.prices with (security_invoker=true) as
select b.ticker,p.* from market_archive.batches b
cross join lateral unnest(b.dates,b.closes,b.adjusted) p(date,close,adjusted_close);
create view public.complete_price_history with (security_invoker=true) as
select ticker,date,close,adjusted_close from public.price_history
union all
select a.* from market_archive.prices a where not exists (
  select 1 from public.price_history h where h.ticker=a.ticker and h.date=a.date
);
revoke all on market_archive.prices, public.complete_price_history from public,anon,authenticated;
grant select on market_archive.prices, public.complete_price_history to service_role;

-- Moving identical inputs must not invalidate ratings. Real deletes still do.
create function market_archive.on_price_delete() returns trigger
language plpgsql set search_path='' as $$
declare symbols text[];
begin
  select array_agg(distinct d.ticker) into symbols from old_inputs d
  where not exists (select 1 from market_archive.prices a
    where a.ticker=d.ticker and a.date=d.date and a.close=d.close
    and a.adjusted_close is not distinct from d.adjusted_close);
  if symbols is not null then perform public.mark_stock_ratings_dirty(symbols); end if;
  return null;
end $$;
drop trigger mark_stock_ratings_delete on public.price_history;
create trigger mark_stock_ratings_delete after delete on public.price_history
  referencing old table as old_inputs for each statement
  execute function market_archive.on_price_delete();

create function market_archive.maintain() returns jsonb
language plpgsql set search_path='' set lock_timeout='2s' as $$
declare expected integer; moved integer; cleared integer;
begin
  if not pg_try_advisory_xact_lock(7520161122) then raise exception 'Retention already running'; end if;
  -- Anchor to each symbol's actual last close, protecting stale feeds and
  -- retaining the complete year before the 10Y boundary for SMA warm-up.
  create temporary table retention_rows on commit drop as
  with limits as materialized (
    select ticker,(least(current_date,max(date))-interval '11 years')::date cutoff
    from public.price_history group by ticker
  )
  select h.ticker,h.date,h.close,h.adjusted_close
  from public.price_history h join limits l using(ticker)
  where h.date<l.cutoff and not exists (
    select 1 from market_archive.prices a where a.ticker=h.ticker and a.date=h.date
      and (a.close<>h.close or a.adjusted_close is distinct from h.adjusted_close)
  ) order by h.ticker,h.date limit 50000 for update of h;
  get diagnostics expected = row_count;

  insert into market_archive.batches(ticker,dates,closes,adjusted)
  select r.ticker,array_agg(r.date order by r.date),array_agg(r.close order by r.date),
    array_agg(r.adjusted_close order by r.date)
  from pg_temp.retention_rows r where not exists (
    select 1 from market_archive.prices a where a.ticker=r.ticker and a.date=r.date
  ) group by r.ticker;

  if exists (select * from pg_temp.retention_rows except select * from market_archive.prices)
    then raise exception 'Archive verification failed'; end if;
  delete from public.price_history h using pg_temp.retention_rows r
    where h.ticker=r.ticker and h.date=r.date and h.close=r.close
      and h.adjusted_close is not distinct from r.adjusted_close;
  get diagnostics moved = row_count;
  if moved<>expected then raise exception 'Retention count mismatch'; end if;
  drop table pg_temp.retention_rows;

  with safe as materialized (
    select r.ticker from public.current_stock_ratings r
    join public.stock_valuation_read_models m using(ticker)
    where r.valuation_projection is not null and r.valuation_revision<m.revision
      and m.revision=r.revision and r.dirty_at is null and r.retry_after is null
      and jsonb_typeof(m.projection->'daily'->'daily')='array'
      and jsonb_typeof(m.projection->'adjustedPe'->'daily')='array'
      and (coalesce(jsonb_array_length(r.valuation_projection->'daily'->'daily'),0)=0
           or jsonb_array_length(m.projection->'daily'->'daily')>0)
      and (coalesce(jsonb_array_length(r.valuation_projection->'adjustedPe'->'daily'),0)=0
           or jsonb_array_length(m.projection->'adjustedPe'->'daily')>0)
      and jsonb_array_length(m.projection->'daily'->'daily')+
          jsonb_array_length(m.projection->'adjustedPe'->'daily')>0
    for update of r for share of m
  )
  update public.current_stock_ratings r set valuation_projection=null,valuation_revision=null
    from safe where r.ticker=safe.ticker;
  get diagnostics cleared = row_count;
  return jsonb_build_object('archived',moved,'legacy_caches',cleared);
end $$;
revoke all on function market_archive.maintain(),market_archive.on_price_delete()
  from public,anon,authenticated,service_role;

-- Preserve the historical input stream across archive moves.
-- Read-only, single-snapshot market data helpers. No historical rows are changed.
-- Keep month boundaries stable when a close is inserted, corrected or removed.
create or replace function public.market_price_blocks(symbol text, known jsonb default '{}')
returns jsonb language sql stable security invoker set search_path = '' as $$
  with months as materialized (
    select to_char(p.date, 'YYYY-MM') as period,
      jsonb_agg(jsonb_build_array(p.date,p.close,p.adjusted_close) order by p.date desc) as prices
    from public.complete_price_history p where p.ticker = symbol group by 1
  ), blocks as materialized (
    select *, encode(sha256(convert_to(prices::text,'UTF8')), 'hex') as stamp from months
  )
  select coalesce(jsonb_agg(case when known->>period = stamp then jsonb_build_array(period)
    else jsonb_build_array(period,stamp,prices) end order by period desc),'[]') from blocks
$$;

create or replace function public.market_price_coverage()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_object_agg(ticker,jsonb_build_object('first',lo,'last',hi,'rows',n,'source','database'))
  from (select ticker,min(date) lo,max(date) hi,count(*) n from public.complete_price_history group by ticker) s
$$;

create or replace function public.market_quarter_dates(targets jsonb)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_object_agg(symbol,dates) from (
    select t.key as symbol, coalesce(jsonb_agg(distinct p.date order by p.date)
      filter (where p.date is not null),'[]') dates
    from jsonb_each(targets) t cross join lateral jsonb_array_elements_text(t.value) q(d)
    left join lateral (select date from public.complete_price_history
      where ticker=t.key and date between q.d::date - 7 and q.d::date order by date desc limit 1) p on true
    group by t.key
  ) s
$$;

create or replace function public.market_report_closes(targets jsonb)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_object_agg(t.key,p.close)
  from jsonb_each_text(targets) t left join lateral (
    select close from public.complete_price_history where ticker=t.key and date <= t.value::date
    order by date desc limit 1
  ) p on true
$$;

create or replace function public.audit_simulation_prices(p_symbols text[])
returns table (ticker text, dates date[], closes numeric[])
language sql stable security invoker set search_path = '' as $$
  select input.symbol, array_agg(prices.date order by prices.date),
    array_agg(coalesce(prices.adjusted_close, prices.close)::numeric order by prices.date)
  from (select distinct symbol from unnest(p_symbols) as symbols(symbol)
        where cardinality(p_symbols) between 1 and 12) input
  cross join lateral (
    select p.date, p.close, p.adjusted_close
    from public.complete_price_history p where p.ticker = input.symbol
    order by p.date desc limit 3000
  ) prices
  group by input.symbol;
$$;
-- PostgreSQL test instances without pg_cron can run maintain() directly.
do $schedule$
begin
  if exists(select 1 from pg_available_extensions where name='pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('intrisal-market-retention','20 6 * * 0','select market_archive.maintain()');
  end if;
end $schedule$;
