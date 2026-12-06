begin;

-- Free trial starts only when the user explicitly opts in from /pricing.
alter table public.app_users
  alter column trial_used set default false;

notify pgrst, 'reload schema';
commit;
