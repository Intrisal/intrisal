create table public.signal_notification_events (
  id bigint generated always as identity primary key,
  ticker text not null references public.tickers(ticker) on delete cascade,
  previous_signal text not null,
  signal text not null,
  published_at timestamptz not null default clock_timestamp(),
  check (previous_signal in ('Strong Buy', 'Buy', 'Hold', 'Sell')),
  check (signal in ('Strong Buy', 'Buy', 'Hold', 'Sell') and signal <> previous_signal)
);

create index signal_notification_events_ticker_date
  on public.signal_notification_events (ticker, published_at desc);
alter table public.signal_notification_events enable row level security;
revoke all on public.signal_notification_events from public, anon, authenticated;
grant select, insert on public.signal_notification_events to service_role;
grant usage on sequence public.signal_notification_events_id_seq to service_role;

-- Mirror riskSignalRule and signalWithRiskOutlook for the publication triggers.
create function public.effective_notification_signal(base text, tag jsonb)
returns text language sql immutable set search_path = '' as $$
  select case
    when tag->>'business_model_risk' = 'high' then 'Sell'
    when base = 'Strong Buy' and tag->>'cyclicality' = 'high'
      and tag->>'cycle_position' in ('near_peak', 'entering_downturn') then 'Buy'
    else base
  end;
$$;

create function public.record_signal_rating_notification()
returns trigger language plpgsql set search_path = '' as $$
declare
  tag jsonb;
  previous text;
  current_signal text;
begin
  select snapshot -> new.ticker into tag
  from public.muse_disruption_snapshots where active and rubric_version = 'rubric-v3';
  previous := public.effective_notification_signal(old.rating->>'signal', tag);
  current_signal := public.effective_notification_signal(new.rating->>'signal', tag);
  if previous is not null and current_signal is not null and previous <> current_signal then
    insert into public.signal_notification_events (ticker, previous_signal, signal)
    values (new.ticker, previous, current_signal);
  end if;
  return null;
end;
$$;

create trigger record_signal_rating_notification
after update of rating on public.current_stock_ratings for each row
when ((old.rating->>'signal') is distinct from (new.rating->>'signal'))
execute function public.record_signal_rating_notification();

create function public.record_signal_outlook_notifications()
returns trigger language plpgsql set search_path = '' as $$
declare
  prior jsonb;
  upcoming jsonb := case when new.rubric_version = 'rubric-v3' then new.snapshot end;
begin
  select case when rubric_version = 'rubric-v3' then snapshot end into prior
    from public.muse_disruption_snapshots where run_id <> new.run_id
    order by created_at desc, run_id desc limit 1;
  insert into public.signal_notification_events (ticker, previous_signal, signal)
    select r.ticker, comparison.previous, comparison.current_signal
    from public.current_stock_ratings r
    cross join lateral (select
      public.effective_notification_signal(r.rating->>'signal', prior -> r.ticker) as previous,
      public.effective_notification_signal(r.rating->>'signal', upcoming -> r.ticker) as current_signal
    ) comparison
    where comparison.previous is not null and comparison.current_signal is not null
      and comparison.previous <> comparison.current_signal;
  return null;
end;
$$;

create trigger record_signal_outlook_notifications
after insert on public.muse_disruption_snapshots for each row
when (new.active)
execute function public.record_signal_outlook_notifications();

revoke execute on function public.effective_notification_signal(text, jsonb) from public, anon, authenticated;
revoke execute on function public.record_signal_rating_notification() from public, anon, authenticated;
revoke execute on function public.record_signal_outlook_notifications() from public, anon, authenticated;
grant execute on function public.effective_notification_signal(text, jsonb) to service_role;
