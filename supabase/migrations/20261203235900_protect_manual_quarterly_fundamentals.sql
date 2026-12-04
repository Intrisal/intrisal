alter table public.fundamentals_quarterly
  add column if not exists manual_overrides text[] not null default '{}';

comment on column public.fundamentals_quarterly.manual_overrides is
  'Quarterly fields protected from snapshot imports. Remove a field from this array to let the next import replace it.';

create or replace function intrisal_private.patch_quarter_snapshot(
  snapshot jsonb, period_end date, quarterly jsonb, fields text[]
) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  field text;
  metric text;
  series jsonb;
  balance jsonb;
  date_key text := period_end::text;
begin
  foreach field in array fields loop
    metric := case field
      when 'revenue' then 'revenue'
      when 'operating_income' then 'operatingIncome'
      when 'diluted_eps' then 'dilutedEps'
      when 'free_cash_flow' then 'freeCashFlow'
      when 'tax' then 'tax'
      when 'pretax' then 'pretax'
    end;
    if metric is not null then
      select jsonb_build_object(
        'ends', coalesce(jsonb_agg(points.period_end order by points.period_end), '[]'::jsonb),
        'values', coalesce(jsonb_agg(points.amount order by points.period_end), '[]'::jsonb)
      ) into series
      from (
        select p.* from intrisal_private.quarter_points(snapshot -> metric) p
        where p.period_end <> patch_quarter_snapshot.period_end
        union all
        select patch_quarter_snapshot.period_end, (quarterly ->> field)::double precision
        where quarterly ->> field is not null
      ) points;
      snapshot := jsonb_set(snapshot, array[metric], series);
    elsif field = any (array['cash','shares','sti','debt','debt_status','debt_source']) then
      balance := coalesce(nullif(snapshot -> 'balances' -> date_key, 'null'::jsonb),
        '{"cash":null,"debt":null,"shares":null,"debtStatus":"unknown"}'::jsonb);
      if field in ('debt','debt_status','debt_source') then
        balance := balance || jsonb_build_object(
          'debt', quarterly -> 'debt', 'debtStatus', quarterly -> 'debt_status',
          'debtSource', quarterly -> 'debt_source');
      else
        balance := jsonb_set(balance, array[field], quarterly -> field);
      end if;
      snapshot := jsonb_set(snapshot, '{balances}',
        coalesce(nullif(snapshot -> 'balances', 'null'::jsonb), '{}'::jsonb) || jsonb_build_object(date_key, balance));
    end if;
  end loop;
  return snapshot;
end;
$$;

create or replace function intrisal_private.mark_quarter_manual_edits()
returns trigger
language plpgsql set search_path = '' as $$
declare
  previous jsonb := '{}'::jsonb;
  current_row jsonb := to_jsonb(new);
  field text;
  changed text[] := '{}';
begin
  if tg_op = 'UPDATE' then
    if (new.ticker, new.quarter, new.reporting_currency)
        is distinct from (old.ticker, old.quarter, old.reporting_currency) then
      raise exception 'Ticker, quarter, and reporting currency identify a quarterly record and cannot be edited in place';
    end if;
    previous := to_jsonb(old);
  end if;

  foreach field in array array['revenue','operating_income','diluted_eps','free_cash_flow',
    'tax','pretax','cash','shares','sti','debt','debt_status','debt_source'] loop
    if nullif(current_row -> field, 'null'::jsonb) is distinct from nullif(previous -> field, 'null'::jsonb) then
      changed := array_append(changed, field);
    end if;
  end loop;

  if changed && array['debt','debt_status','debt_source'] then
    changed := changed || array['debt','debt_status','debt_source'];
  end if;
  select array(select distinct key from unnest(new.manual_overrides || changed) key order by key)
    into new.manual_overrides;
  return new;
end;
$$;

create or replace function intrisal_private.sync_manual_quarter_to_snapshot()
returns trigger
language plpgsql set search_path = '' as $$
declare
  snapshot jsonb;
  previous jsonb := '{}'::jsonb;
  current_row jsonb := to_jsonb(new);
  changed text[];
begin
  if tg_op = 'UPDATE' then previous := to_jsonb(old); end if;
  select array(
    select key from unnest(new.manual_overrides) key
    where nullif(current_row -> key, 'null'::jsonb) is distinct from nullif(previous -> key, 'null'::jsonb)
  ) into changed;
  if cardinality(changed) = 0 then return new; end if;
  if new.ticker is null or new.quarter is null then
    raise exception 'A ticker and quarter are required to sync quarterly fundamentals';
  end if;

  -- Imports take the ticker lock first. Fail quickly if an edit would wait on
  -- that lock while holding the quarterly row the import needs.
  select t.edgar_snapshot into snapshot from public.tickers t
    where t.ticker = new.ticker for no key update nowait;
  if snapshot is null then
    raise exception 'Load an EDGAR snapshot for % before editing quarterly values', new.ticker;
  end if;
  if coalesce(snapshot ->> 'reportingCurrency', 'USD') <> new.reporting_currency then
    raise exception 'Quarterly reporting currency for % does not match its snapshot', new.ticker;
  end if;

  snapshot := intrisal_private.patch_quarter_snapshot(snapshot, new.quarter, current_row, changed);
  if changed && array['revenue','operating_income','diluted_eps','free_cash_flow','tax','pretax']
      and exists (select 1 from unnest(changed) key where key in
        ('revenue','operating_income','diluted_eps','free_cash_flow','tax','pretax')
        and current_row ->> key is not null)
      and ((snapshot ->> 'lastReportEnd') is null or new.quarter > (snapshot ->> 'lastReportEnd')::date) then
    snapshot := jsonb_set(snapshot, '{lastReportEnd}', to_jsonb(new.quarter));
  end if;
  update public.tickers set edgar_snapshot = snapshot where ticker = new.ticker;
  return new;
end;
$$;

create or replace function intrisal_private.apply_quarter_manual_overrides()
returns trigger
language plpgsql set search_path = '' as $$
declare
  quarterly public.fundamentals_quarterly%rowtype;
begin
  if new.edgar_snapshot is null then return new; end if;
  for quarterly in
    select q.* from public.fundamentals_quarterly q
    where q.ticker = new.ticker and q.quarter is not null and cardinality(q.manual_overrides) > 0
    order by q.quarter
  loop
    if quarterly.reporting_currency <> coalesce(new.edgar_snapshot ->> 'reportingCurrency', 'USD') then
      raise exception 'Cannot change reporting currency for % while manual quarterly overrides are active', new.ticker;
    end if;
    new.edgar_snapshot := intrisal_private.patch_quarter_snapshot(
      new.edgar_snapshot, quarterly.quarter, to_jsonb(quarterly), quarterly.manual_overrides);
  end loop;
  return new;
end;
$$;

-- Only top-level writes enter either sync direction. Before triggers on the
-- ticker run alphabetically, so apply manual values after the historical merge.
create or replace trigger preserve_edgar_history
before insert or update of edgar_snapshot on public.tickers
for each row when (pg_trigger_depth() = 0)
execute function intrisal_private.preserve_edgar_history();

create or replace trigger preserve_manual_quarter_values
before insert or update of edgar_snapshot on public.tickers
for each row when (pg_trigger_depth() = 0)
execute function intrisal_private.apply_quarter_manual_overrides();

create or replace trigger sync_edgar_quarters
after insert or update of edgar_snapshot on public.tickers
for each row when (pg_trigger_depth() = 0)
execute function intrisal_private.sync_edgar_quarters();

create or replace trigger mark_quarter_manual_edits
before insert or update on public.fundamentals_quarterly
for each row when (pg_trigger_depth() = 0)
execute function intrisal_private.mark_quarter_manual_edits();

create or replace trigger sync_manual_quarter_to_snapshot
after insert or update on public.fundamentals_quarterly
for each row when (pg_trigger_depth() = 0)
execute function intrisal_private.sync_manual_quarter_to_snapshot();

revoke execute on function intrisal_private.patch_quarter_snapshot(jsonb,date,jsonb,text[]),
  intrisal_private.mark_quarter_manual_edits(), intrisal_private.sync_manual_quarter_to_snapshot(),
  intrisal_private.apply_quarter_manual_overrides() from public;
grant execute on function intrisal_private.patch_quarter_snapshot(jsonb,date,jsonb,text[]),
  intrisal_private.mark_quarter_manual_edits(), intrisal_private.sync_manual_quarter_to_snapshot(),
  intrisal_private.apply_quarter_manual_overrides() to service_role;
