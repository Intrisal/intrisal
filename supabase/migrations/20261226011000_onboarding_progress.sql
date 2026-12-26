-- First-run quick setup progress. Existing accounts stay null (complete).
-- New accounts start at appearance until Get started clears the column.
alter table public.app_users
  add column if not exists onboarding_progress text
  check (
    onboarding_progress is null
    or onboarding_progress in (
      'appearance',
      'experience',
      'help',
      'choose',
      'walkthrough-quick',
      'walkthrough-full',
      'welcome'
    )
  );

notify pgrst, 'reload schema';
