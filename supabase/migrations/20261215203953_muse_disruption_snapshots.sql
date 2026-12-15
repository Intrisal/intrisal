create table public.muse_disruption_snapshots (
  run_id text primary key,
  as_of date not null,
  rubric_version text not null,
  kind text not null check (kind in ('full', 'interim')),
  delivery jsonb not null,
  snapshot jsonb not null,
  created_at timestamptz not null default now(),
  active boolean not null default false
);

create unique index muse_disruption_one_active on public.muse_disruption_snapshots (active) where active;

alter table public.muse_disruption_snapshots enable row level security;
revoke all on public.muse_disruption_snapshots from public, anon, authenticated;
grant select, insert, update on public.muse_disruption_snapshots to service_role;

create function public.publish_muse_disruption(p_run_id text, p_as_of date, p_rubric text, p_kind text, p_tags jsonb)
returns text
language plpgsql
set search_path = ''
as $$
declare
  previous public.muse_disruption_snapshots%rowtype;
  incoming jsonb;
  total integer;
begin
  perform pg_advisory_xact_lock(70112736);
  select * into previous from public.muse_disruption_snapshots where run_id = p_run_id;
  if found then
    if previous.as_of = p_as_of and previous.rubric_version = p_rubric
      and previous.kind = p_kind and previous.delivery = p_tags then return 'duplicate'; end if;
    return 'id_conflict';
  end if;
  if exists (select 1 from public.muse_disruption_snapshots where as_of > p_as_of) then return 'stale'; end if;
  if p_kind not in ('full','interim') or p_tags is null or jsonb_typeof(p_tags) <> 'array' then return 'invalid'; end if;

  select count(*), jsonb_object_agg(tag->>'ticker',tag)
    into total, incoming from jsonb_array_elements(p_tags) tag
    where exists (select 1 from public.tickers t where t.ticker = tag->>'ticker');
  if total = 0 or total <> jsonb_array_length(p_tags)
    or total <> (select count(*) from jsonb_object_keys(incoming)) then return 'invalid_tickers'; end if;

  select * into previous from public.muse_disruption_snapshots where active;
  if p_kind = 'interim' then
    if previous.run_id is null then return 'missing_baseline'; end if;
    if previous.rubric_version <> p_rubric then return 'rubric_mismatch'; end if;
    incoming := previous.snapshot || incoming;
  elsif total < 500 or (previous.run_id is not null and total < (
    select count(*) * 0.9 from jsonb_object_keys(previous.snapshot)
  )) then
    return 'incomplete_snapshot';
  end if;

  update public.muse_disruption_snapshots set active = false where active;
  insert into public.muse_disruption_snapshots (run_id, as_of, rubric_version, kind, delivery, snapshot, active)
    values (p_run_id, p_as_of, p_rubric, p_kind, p_tags, incoming, true);
  return 'published';
end;
$$;

create function public.read_muse_disruption(p_ticker text)
returns jsonb
language sql stable
set search_path = ''
as $$
  select jsonb_build_object('tag', snapshot -> p_ticker, 'as_of', as_of, 'rubric_version', rubric_version)
  from public.muse_disruption_snapshots
  where active and snapshot ? p_ticker;
$$;

revoke all on function public.publish_muse_disruption(text,date,text,text,jsonb) from public, anon, authenticated;
revoke all on function public.read_muse_disruption(text) from public, anon, authenticated;
grant execute on function public.publish_muse_disruption(text,date,text,text,jsonb), public.read_muse_disruption(text) to service_role;
