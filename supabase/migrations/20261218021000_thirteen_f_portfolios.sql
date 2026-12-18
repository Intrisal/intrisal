-- One last-good portfolio and one refresh checkpoint per institutional CIK.
create table public.thirteen_f_portfolios (
  cik text primary key check (cik ~ '^[0-9]{10}$'),
  checked_at timestamptz not null default now(),
  failed boolean not null default false,
  snapshot jsonb,
  check (snapshot is null or (
    snapshot ?& array['cik', 'periodEnd', 'filedAt', 'accessions', 'positions']
    and snapshot->>'cik' = cik
    and (snapshot->>'periodEnd')::date < (snapshot->>'filedAt')::date
    and jsonb_array_length(snapshot->'positions') between 1 and 1000
    and jsonb_array_length(snapshot->'accessions') between 1 and 8
  ) is true)
);
alter table public.thirteen_f_portfolios enable row level security;
revoke all on public.thirteen_f_portfolios from public, anon, authenticated;
grant select, insert, update on public.thirteen_f_portfolios to service_role;

-- A null result advances the queue without clearing data on an unchanged filing
-- or a transient failure. Never let an older period or shorter chain win.
create function public.save_thirteen_f_portfolio(p_cik text, p_snapshot jsonb, p_failed boolean)
returns void language sql security invoker set search_path = '' as $$
  insert into public.thirteen_f_portfolios as current_row(cik, snapshot, failed)
  values (p_cik, case when p_failed then null else p_snapshot end, p_failed)
  on conflict (cik) do update set
    checked_at = now(),
    failed = excluded.failed,
    snapshot = case
      when current_row.snapshot is null then excluded.snapshot
      when excluded.snapshot is null then current_row.snapshot
      when (excluded.snapshot->>'periodEnd', excluded.snapshot->>'filedAt',
            jsonb_array_length(excluded.snapshot->'accessions')) >=
           (current_row.snapshot->>'periodEnd', current_row.snapshot->>'filedAt',
            jsonb_array_length(current_row.snapshot->'accessions'))
        then excluded.snapshot
      else current_row.snapshot
    end;
$$;
revoke all on function public.save_thirteen_f_portfolio(text,jsonb,boolean) from public, anon, authenticated;
grant execute on function public.save_thirteen_f_portfolio(text,jsonb,boolean) to service_role;
