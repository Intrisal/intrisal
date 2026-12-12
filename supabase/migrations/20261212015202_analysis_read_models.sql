alter table public.current_stock_ratings
  add column valuation_revision bigint,
  add column valuation_projection jsonb,
  add column kpi_revision bigint not null default 1,
  add column kpi_projection jsonb,
  add column overview_revision bigint,
  add column overview_projection jsonb,
  add column screener_revision bigint not null default 0;
alter table public.fundamental_projections add column quarterly_charts jsonb, add column quarterly_currency text;

create function public.invalidate_advanced_kpi_projection()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'tickers' then
    update public.current_stock_ratings set kpi_revision = kpi_revision + 1, kpi_projection = null, overview_projection = null
      where ticker = new.ticker;
  elsif tg_op = 'DELETE' then
    update public.current_stock_ratings set kpi_revision = kpi_revision + 1, kpi_projection = null, overview_projection = null
      where ticker in (select ticker from old_kpis);
  else
    update public.current_stock_ratings set kpi_revision = kpi_revision + 1, kpi_projection = null, overview_projection = null
      where ticker in (select ticker from new_kpis);
  end if;
  return null;
end;
$$;

create trigger invalidate_advanced_kpis_on_filing
after update of edgar_snapshot on public.tickers for each row
when (old.edgar_snapshot is distinct from new.edgar_snapshot)
execute function public.invalidate_advanced_kpi_projection();
create trigger invalidate_advanced_kpis_insert
after insert on public.company_kpi_history referencing new table as new_kpis for each statement
execute function public.invalidate_advanced_kpi_projection();
create trigger invalidate_advanced_kpis_update
after update on public.company_kpi_history referencing new table as new_kpis for each statement
execute function public.invalidate_advanced_kpi_projection();
create trigger invalidate_advanced_kpis_delete
after delete on public.company_kpi_history referencing old table as old_kpis for each statement
execute function public.invalidate_advanced_kpi_projection();

create function public.record_current_stock_rating_change()
returns trigger language plpgsql set search_path = '' as $$
declare
  entry jsonb;
  effective_date text := new.rating->>'priceAsOf';
begin
  if coalesce(effective_date, '') = '' then return null; end if;
  entry := jsonb_build_object('date', effective_date, 'from', old.rating->>'signal', 'to', new.rating->>'signal');
  insert into public.signal_history as h (ticker, changes, computed_at)
    values (new.ticker, jsonb_build_array(entry), statement_timestamp())
  on conflict (ticker) do update
    set changes = (select jsonb_agg(value order by ord)
      from (select value, ord
        from jsonb_array_elements(jsonb_build_array(entry) || h.changes) with ordinality e(value, ord)
        where ord = 1 or value is distinct from entry order by ord limit 5) recent),
        computed_at = statement_timestamp();
  return null;
end;
$$;

create trigger record_current_stock_rating_change
after update of rating on public.current_stock_ratings for each row
when (old.rating->>'signal' is not null and new.rating->>'signal' is not null
      and old.rating->>'signal' is distinct from new.rating->>'signal')
execute function public.record_current_stock_rating_change();

revoke execute on function public.invalidate_advanced_kpi_projection() from public, anon, authenticated;
revoke execute on function public.record_current_stock_rating_change() from public, anon, authenticated;

create function public.pending_screener_ratings(batch_size integer)
returns table(ticker text, revision bigint) language sql stable set search_path = '' as $$
  select r.ticker, r.revision from public.current_stock_ratings r
  where r.screener_revision < r.revision and r.dirty_at is null
  order by r.ticker limit greatest(0, least(batch_size, 120));
$$;

create function public.patch_strong_buys_rows(incoming jsonb, versions jsonb)
returns void language plpgsql set search_path = '' as $$
declare
  symbols text[];
begin
  -- Use the same cache row lock as the full-scan publisher.
  perform 1 from public.strong_buys_cache c where c.id and c.rows is not null
    and c.computed_at is not null and (c.lease_until is null or c.lease_until < statement_timestamp())
    for update;
  if not found then return; end if;

  with updated as (
    update public.current_stock_ratings r set screener_revision = r.revision
    from jsonb_each_text(versions) v
    where r.ticker = v.key and r.revision = v.value::bigint and r.dirty_at is null
    returning r.ticker
  ) select array_agg(ticker) into symbols from updated;
  if symbols is null then return; end if;

  update public.strong_buys_cache c
  set rows = (
    select coalesce(jsonb_agg(value), '[]'::jsonb)
    from (select value from jsonb_array_elements(c.rows) where not ((value->>'ticker') = any(symbols))
          union all select value from jsonb_array_elements(incoming) where (value->>'ticker') = any(symbols)) merged
  )
  where c.id;
end;
$$;

revoke execute on function public.pending_screener_ratings(integer) from public, anon, authenticated;
revoke execute on function public.patch_strong_buys_rows(jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.pending_screener_ratings(integer) to service_role;
grant execute on function public.patch_strong_buys_rows(jsonb,jsonb) to service_role;
