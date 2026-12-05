begin;

-- Billing, 7-day no-card free trial (30-day when referred), and 12-referral cap.
alter table public.app_users
  add column if not exists referral_code text,
  add column if not exists referred_by uuid references public.app_users(id) on delete set null,
  add column if not exists trial_ends_at timestamptz,
  add column if not exists trial_used boolean not null default true,
  add column if not exists stripe_customer_id text,
  add column if not exists stripe_subscription_id text,
  add column if not exists subscription_status text,
  add column if not exists subscription_plan text,
  add column if not exists current_period_end timestamptz,
  add column if not exists cancel_at_period_end boolean not null default false,
  add column if not exists referral_months_earned integer not null default 0,
  add column if not exists bonus_access_until timestamptz,
  add column if not exists billing_exempt boolean not null default false;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'app_users_subscription_plan_chk'
  ) then
    alter table public.app_users
      add constraint app_users_subscription_plan_chk
      check (subscription_plan is null or subscription_plan in ('monthly', 'yearly'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'app_users_referral_months_chk'
  ) then
    alter table public.app_users
      add constraint app_users_referral_months_chk
      check (referral_months_earned >= 0 and referral_months_earned <= 12);
  end if;
end $$;

-- Backfill existing accounts with a 7-day trial window from their signup timestamp and a referral code.
update public.app_users
set
  trial_ends_at = coalesce(trial_ends_at, created_at + interval '7 days'),
  referral_code = coalesce(referral_code, upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)))
where trial_ends_at is null or referral_code is null;

create unique index if not exists app_users_referral_code_key
  on public.app_users (referral_code)
  where referral_code is not null;

create unique index if not exists app_users_stripe_customer_id_key
  on public.app_users (stripe_customer_id)
  where stripe_customer_id is not null;

create unique index if not exists app_users_stripe_subscription_id_key
  on public.app_users (stripe_subscription_id)
  where stripe_subscription_id is not null;

-- Tracks each referrer -> referee relationship so a referrer earns 1 free month
-- only after the referee pays for their first month following their 30-day trial (max 12).
create table if not exists public.referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references public.app_users(id) on delete cascade,
  referee_id uuid not null references public.app_users(id) on delete cascade,
  status text not null default 'signed_up' check (status in ('signed_up', 'rewarded')),
  stripe_invoice_id text,
  created_at timestamptz not null default now(),
  rewarded_at timestamptz,
  constraint referrals_no_self_chk check (referrer_id <> referee_id)
);

create unique index if not exists referrals_referee_id_key on public.referrals (referee_id);
create index if not exists referrals_referrer_id_idx on public.referrals (referrer_id);

alter table public.referrals enable row level security;
revoke all on public.referrals from anon, authenticated;
grant select, insert, update on public.referrals to service_role;

notify pgrst, 'reload schema';
commit;
