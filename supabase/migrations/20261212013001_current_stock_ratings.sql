create table public.current_stock_ratings (
  ticker text primary key references public.tickers(ticker) on delete cascade,
  revision bigint not null default 1,
  rating jsonb,
  dirty_at timestamptz default statement_timestamp(),
  retry_after timestamptz
);

alter table public.current_stock_ratings enable row level security;
revoke all on public.current_stock_ratings from public, anon, authenticated;
grant select, insert, update on public.current_stock_ratings to service_role;

create index current_stock_ratings_pending_idx
  on public.current_stock_ratings (dirty_at, ticker) where dirty_at is not null;

insert into public.current_stock_ratings (ticker)
select ticker from public.tickers where ticker is not null;

create function public.mark_stock_ratings_dirty(symbols text[])
returns void language sql set search_path = '' as $$
  insert into public.current_stock_ratings as r (ticker)
  select t.ticker from public.tickers t where t.ticker = any(symbols) order by t.ticker
  on conflict (ticker) do update
    set revision = r.revision + 1, dirty_at = statement_timestamp(), retry_after = null;
$$;

create function public.mark_stock_rating_from_ticker()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.edgar_snapshot is distinct from old.edgar_snapshot then
    perform public.mark_stock_ratings_dirty(array[new.ticker]);
  end if;
  return null;
end;
$$;

create trigger mark_stock_rating_from_ticker
after insert or update of edgar_snapshot on public.tickers
for each row execute function public.mark_stock_rating_from_ticker();

-- Process each ticker once per statement, even for bulk price backfills.
create function public.mark_stock_ratings_from_inputs()
returns trigger language plpgsql set search_path = '' as $$
declare
  symbols text[];
begin
  if tg_op = 'INSERT' then
    select array_agg(distinct ticker) into symbols from new_inputs;
  elsif tg_op = 'DELETE' then
    select array_agg(distinct ticker) into symbols from old_inputs;
  else
    select array_agg(distinct ticker) into symbols
    from (select n.ticker, to_jsonb(n) from new_inputs n
          except select o.ticker, to_jsonb(o) from old_inputs o) changed;
  end if;
  if symbols is not null then
    perform public.mark_stock_ratings_dirty(symbols);
  end if;
  return null;
end;
$$;

do $$
declare
  source text;
begin
  foreach source in array array['price_history', 'adjusted_eps_history',
    'fundamentals_quarterly', 'valuation_history_review'] loop
    execute format('create trigger mark_stock_ratings_insert after insert on public.%I
      referencing new table as new_inputs for each statement
      execute function public.mark_stock_ratings_from_inputs()', source);
    execute format('create trigger mark_stock_ratings_update after update on public.%I
      referencing old table as old_inputs new table as new_inputs for each statement
      execute function public.mark_stock_ratings_from_inputs()', source);
    execute format('create trigger mark_stock_ratings_delete after delete on public.%I
      referencing old table as old_inputs for each statement
      execute function public.mark_stock_ratings_from_inputs()', source);
  end loop;
end;
$$;

revoke execute on function public.mark_stock_ratings_dirty(text[]) from public, anon, authenticated;
revoke execute on function public.mark_stock_rating_from_ticker() from public, anon, authenticated;
revoke execute on function public.mark_stock_ratings_from_inputs() from public, anon, authenticated;
grant execute on function public.mark_stock_ratings_dirty(text[]) to service_role;
