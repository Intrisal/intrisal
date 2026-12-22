-- Read-only, single-snapshot market data helpers. No historical rows are changed.
-- Keep month boundaries stable when a close is inserted, corrected or removed.
create or replace function public.market_price_blocks(symbol text, known jsonb default '{}')
returns jsonb language sql stable security invoker set search_path = '' as $$
  with months as materialized (
    select to_char(p.date, 'YYYY-MM') as period,
      jsonb_agg(jsonb_build_array(p.date,p.close,p.adjusted_close) order by p.date desc) as prices
    from public.price_history p where p.ticker = symbol group by 1
  ), blocks as materialized (
    select *, encode(sha256(convert_to(prices::text,'UTF8')), 'hex') as stamp from months
  )
  select coalesce(jsonb_agg(case when known->>period = stamp then jsonb_build_array(period)
    else jsonb_build_array(period,stamp,prices) end order by period desc),'[]') from blocks
$$;

-- Send only inputs consumed by currentOverallValuation, retaining dates and nulls.
create or replace function public.rating_valuation_series(symbol text, expected_revision bigint)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'ev', coalesce((select jsonb_agg(jsonb_build_array(v->'date',v->'point'->'ev_nopat') order by i)
      from jsonb_array_elements(m.projection->'daily'->'daily') with ordinality a(v,i)), '[]'),
    'pe', coalesce((select jsonb_agg(jsonb_build_array(v->'date',v->'pe') order by i)
      from jsonb_array_elements(m.projection->'adjustedPe'->'daily') with ordinality a(v,i)), '[]')
  ) from public.stock_valuation_read_models m join public.current_stock_ratings r using(ticker)
    where m.ticker=symbol and m.revision=expected_revision and r.revision=expected_revision
$$;

create or replace function public.market_price_coverage()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_object_agg(ticker,jsonb_build_object('first',lo,'last',hi,'rows',n,'source','database'))
  from (select ticker,min(date) lo,max(date) hi,count(*) n from public.price_history group by ticker) s
$$;

create or replace function public.market_quarter_dates(targets jsonb)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_object_agg(symbol,dates) from (
    select t.key as symbol, coalesce(jsonb_agg(distinct p.date order by p.date)
      filter (where p.date is not null),'[]') dates
    from jsonb_each(targets) t cross join lateral jsonb_array_elements_text(t.value) q(d)
    left join lateral (select date from public.price_history
      where ticker=t.key and date between q.d::date - 7 and q.d::date order by date desc limit 1) p on true
    group by t.key
  ) s
$$;

create or replace function public.market_report_closes(targets jsonb)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_object_agg(t.key,p.close)
  from jsonb_each_text(targets) t left join lateral (
    select close from public.price_history where ticker=t.key and date <= t.value::date
    order by date desc limit 1
  ) p on true
$$;

revoke execute on function public.market_price_blocks(text,jsonb), public.rating_valuation_series(text,bigint),
  public.market_price_coverage(), public.market_quarter_dates(jsonb), public.market_report_closes(jsonb) from public, anon, authenticated;
grant execute on function public.market_price_blocks(text,jsonb), public.rating_valuation_series(text,bigint),
  public.market_price_coverage(), public.market_quarter_dates(jsonb), public.market_report_closes(jsonb) to service_role;
