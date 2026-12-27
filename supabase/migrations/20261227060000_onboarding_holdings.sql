-- Quick setup can pause on the holdings import step.
alter table public.app_users
  drop constraint if exists app_users_onboarding_progress_check;

alter table public.app_users
  add constraint app_users_onboarding_progress_check
  check (
    onboarding_progress is null
    or onboarding_progress in (
      'appearance',
      'experience',
      'help',
      'holdings',
      'choose',
      'walkthrough-quick',
      'walkthrough-full',
      'welcome'
    )
  );

notify pgrst, 'reload schema';
