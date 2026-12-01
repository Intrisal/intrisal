-- Cached Graph Analysis signal transitions (newest first, at most 5).
create table if not exists public.signal_history (
  ticker text primary key references public.tickers(ticker),
  changes jsonb not null
    check (
      jsonb_typeof(changes) = 'array'
      and jsonb_array_length(changes) <= 5
    ),
  computed_at timestamptz not null default now()
);

alter table public.signal_history enable row level security;
revoke all on public.signal_history from public, anon, authenticated;
grant select on public.signal_history to anon, authenticated;
grant select, insert, update on public.signal_history to service_role;
notify pgrst, 'reload schema';
