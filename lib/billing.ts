/**
 * Billing entitlements, 7-day no-card free trial (30-day for referred users),
 * and referral tracking (1 free month for referrer & referee, 12-referral cap).
 */

import { recordResponse } from "@/lib/workflowUsage";
import { randomBytes } from "crypto";
import {
  grantCustomerMonthlyCredit,
  PLAN_PRICING,
  stripeConfigured,
  type BillingPlan,
} from "@/lib/stripe";

export const STANDARD_TRIAL_DAYS = 7;
export const REFERRED_TRIAL_DAYS = 30;
export const MAX_REFERRAL_MONTHS = 12;
export { REFERRAL_COOKIE } from "./authOptions";

const DAY_MS = 86_400_000;

export type BillingUserRecord = {
  id: string;
  email: string;
  name: string;
  created_at: string;
  referral_code: string | null;
  referred_by: string | null;
  trial_ends_at: string | null;
  trial_used: boolean;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  subscription_status: string | null;
  subscription_plan: BillingPlan | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  referral_months_earned: number;
  bonus_access_until: string | null;
  billing_exempt: boolean;
  notification_channels?: import("./settings").Channels;
  digest_email_opt_in?: boolean | null;
  digest_email_last_sent_at?: string | null;
};

export type BillingAccessStatus = {
  accountCreatedAt?: string;
  trialStartedAt?: string | null;
  hasAccess: boolean;
  reason: "subscribed" | "trial" | "bonus" | "exempt" | "expired" | "pending" | "unconfigured";
  trialEndsAt: string | null;
  trialDaysLeft: number;
  trialTotalDays: number;
  trialUsed: boolean;
  isReferred: boolean;
  subscriptionStatus: string | null;
  subscriptionPlan: BillingPlan | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  hasStripeCustomer: boolean;
  stripeConfigured: boolean;
  referralCode: string | null;
  referralMonthsEarned: number;
  referralLimit: number;
  pendingReferrals: number;
  bonusAccessUntil: string | null;
  digestEmailOptIn: boolean;
};

const BILLING_USER_SELECT = [
  "id",
  "email",
  "name",
  "created_at",
  "referral_code",
  "referred_by",
  "trial_ends_at",
  "trial_used",
  "stripe_customer_id",
  "stripe_subscription_id",
  "subscription_status",
  "subscription_plan",
  "current_period_end",
  "cancel_at_period_end",
  "referral_months_earned",
  "bonus_access_until",
  "billing_exempt",
  "notification_channels",
  "digest_email_opt_in",
  "digest_email_last_sent_at",
].join(",");

function hasSupabaseAdmin() {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

class BillingSchemaMissingError extends Error {
  constructor() {
    super("Billing columns are not migrated yet.");
    this.name = "BillingSchemaMissingError";
  }
}

async function supabaseRest<T>(
  table: string,
  query: Record<string, string>,
  rows?: object | object[],
  method = rows ? "POST" : "GET",
  prefer = "return=representation",
): Promise<T> {
  const base = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw new Error("Supabase credentials are missing");
  const url = new URL("/rest/v1/" + table, base);
  url.search = new URLSearchParams(query).toString();
  const response = await fetch(url, {
    method,
    headers: {
      apikey: key,
      Authorization: "Bearer " + key,
      "User-Agent": "Intrisal-server/1.0",
      ...(rows ? { "Content-Type": "application/json", Prefer: prefer } : {}),
    },
    body: rows ? JSON.stringify(rows) : undefined,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    if (
      response.status === 404 ||
      detail.includes("PGRST204") ||
      detail.includes("PGRST205") ||
      detail.includes("42703") ||
      detail.includes("does not exist")
    ) {
      throw new BillingSchemaMissingError();
    }
    throw new Error(`Supabase error (${response.status}): ${detail.slice(0, 160)}`);
  }
  const text = await response.text();
  recordResponse(table, text);
  return (text ? JSON.parse(text) : null) as T;
}

export function generateReferralCode() {
  return randomBytes(4).toString("hex").toUpperCase();
}

export function normalizeReferralCode(raw: string | null | undefined) {
  const cleaned = (raw ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  return cleaned.length >= 6 && cleaned.length <= 16 ? cleaned : null;
}

const ACTIVE_SUBSCRIPTION_STATUSES = new Set(["active", "trialing", "past_due"]);

export function evaluateAccess(
  user: BillingUserRecord,
  pendingReferrals = 0,
): BillingAccessStatus {
  const now = Date.now();
  const isReferred = Boolean(user.referred_by);
  const trialTotalDays = isReferred ? REFERRED_TRIAL_DAYS : STANDARD_TRIAL_DAYS;
  // Trial only counts after the user explicitly starts it (trial_ends_at is set).
  const trialEndMs = user.trial_ends_at ? Date.parse(user.trial_ends_at) : NaN;
  const trialEndsAt = Number.isFinite(trialEndMs) ? new Date(trialEndMs).toISOString() : null;
  const trialDaysLeft = Number.isFinite(trialEndMs)
    ? Math.max(0, Math.ceil((trialEndMs - now) / DAY_MS))
    : 0;
  const trialUsed = Boolean(user.trial_used) || Boolean(user.trial_ends_at);

  const bonusEndMs = user.bonus_access_until ? Date.parse(user.bonus_access_until) : NaN;
  const hasBonusAccess = Number.isFinite(bonusEndMs) && bonusEndMs > now;

  const hasActiveSub = ACTIVE_SUBSCRIPTION_STATUSES.has(user.subscription_status ?? "");
  const hasTrialAccess = Number.isFinite(trialEndMs) && trialEndMs > now;

  let reason: BillingAccessStatus["reason"] = trialUsed ? "expired" : "pending";
  let hasAccess = false;
  if (user.billing_exempt) {
    reason = "exempt";
    hasAccess = true;
  } else if (
    hasTrialAccess &&
    (!hasActiveSub || user.subscription_status === "trialing")
  ) {
    // Prefer Intrisal trial while it is active so mid-trial subscribers still see days left.
    // Fully paid (active) subscriptions win even if a leftover trial_ends_at remains.
    reason = "trial";
    hasAccess = true;
  } else if (hasActiveSub) {
    reason = "subscribed";
    hasAccess = true;
  } else if (hasBonusAccess) {
    reason = "bonus";
    hasAccess = true;
  }

  return {
    hasAccess,
    accountCreatedAt: user.created_at,
    trialStartedAt: trialEndsAt ? new Date(trialEndMs - trialTotalDays * DAY_MS).toISOString() : null,
    reason,
    trialEndsAt,
    trialDaysLeft,
    trialTotalDays,
    trialUsed,
    isReferred,
    subscriptionStatus: user.subscription_status,
    subscriptionPlan: user.subscription_plan,
    currentPeriodEnd: user.current_period_end,
    cancelAtPeriodEnd: Boolean(user.cancel_at_period_end),
    hasStripeCustomer: Boolean(user.stripe_customer_id),
    stripeConfigured: stripeConfigured(),
    referralCode: user.referral_code,
    referralMonthsEarned: Math.min(MAX_REFERRAL_MONTHS, user.referral_months_earned ?? 0),
    referralLimit: MAX_REFERRAL_MONTHS,
    pendingReferrals,
    bonusAccessUntil: user.bonus_access_until,
    digestEmailOptIn: user.digest_email_opt_in !== false,
  };
}

export async function getBillingUser(userId: string): Promise<BillingUserRecord | null> {
  if (!hasSupabaseAdmin()) return null;
  const rows = await supabaseRest<BillingUserRecord[]>("app_users", {
    select: BILLING_USER_SELECT,
    id: `eq.${userId}`,
    limit: "1",
  });
  const user = rows[0] ?? null;
  if (!user) return null;

  // Ensure every user has a referral code. Do not auto-start the free trial.
  if (!user.referral_code) {
    const code = generateReferralCode();
    try {
      const updated = await supabaseRest<BillingUserRecord[]>(
        "app_users",
        { id: `eq.${userId}`, select: BILLING_USER_SELECT },
        { referral_code: code },
        "PATCH",
      );
      return updated[0] ?? { ...user, referral_code: code };
    } catch {
      return { ...user, referral_code: code };
    }
  }
  return user;
}

/** Evaluate the minimal account record already loaded for session validation. */
export function hasProductEntitlement(user: Pick<BillingUserRecord, "billing_exempt" | "subscription_status" |
  "trial_ends_at" | "bonus_access_until">, now = Date.now()) {
  return Boolean(user.billing_exempt)
    || ACTIVE_SUBSCRIPTION_STATUSES.has(user.subscription_status ?? "")
    || Date.parse(user.trial_ends_at ?? "") > now
    || Date.parse(user.bonus_access_until ?? "") > now;
}

/** Explicit opt-in for the no-card free trial (7 days, or 30 days when referred). */
export async function startFreeTrial(userId: string): Promise<BillingAccessStatus> {
  const user = await getBillingUser(userId);
  if (!user) throw new Error("Account not found.");

  const current = evaluateAccess(user);
  if (current.hasAccess && (current.reason === "subscribed" || current.reason === "exempt" || current.reason === "bonus")) {
    return current;
  }
  if (current.reason === "trial") return current;
  if (user.trial_used || user.trial_ends_at) {
    throw new Error("This account has already used its free trial.");
  }

  const days = user.referred_by ? REFERRED_TRIAL_DAYS : STANDARD_TRIAL_DAYS;
  const trialEndsAt = new Date(Date.now() + days * DAY_MS).toISOString();
  await updateUserBillingFields(userId, {
    trial_ends_at: trialEndsAt,
    trial_used: true,
  });

  return getBillingStatusForUser(userId);
}

export async function getBillingUserByCustomerId(customerId: string): Promise<BillingUserRecord | null> {
  if (!hasSupabaseAdmin()) return null;
  const rows = await supabaseRest<BillingUserRecord[]>("app_users", {
    select: BILLING_USER_SELECT,
    stripe_customer_id: `eq.${customerId}`,
    limit: "1",
  });
  return rows[0] ?? null;
}

export async function getBillingStatusForUser(userId: string): Promise<BillingAccessStatus> {
  if (!hasSupabaseAdmin()) {
    return {
      hasAccess: true,
      reason: "unconfigured",
      trialEndsAt: null,
      trialDaysLeft: STANDARD_TRIAL_DAYS,
      trialTotalDays: STANDARD_TRIAL_DAYS,
      trialUsed: false,
      isReferred: false,
      subscriptionStatus: null,
      subscriptionPlan: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      hasStripeCustomer: false,
      stripeConfigured: stripeConfigured(),
      referralCode: null,
      referralMonthsEarned: 0,
      referralLimit: MAX_REFERRAL_MONTHS,
      pendingReferrals: 0,
      bonusAccessUntil: null,
      digestEmailOptIn: true,
    };
  }

  try {
    const user = await getBillingUser(userId);
    if (!user) {
      return {
        hasAccess: false,
        reason: "expired",
        trialEndsAt: null,
        trialDaysLeft: 0,
        trialTotalDays: STANDARD_TRIAL_DAYS,
        trialUsed: true,
        isReferred: false,
        subscriptionStatus: null,
        subscriptionPlan: null,
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
        hasStripeCustomer: false,
        stripeConfigured: stripeConfigured(),
        referralCode: null,
        referralMonthsEarned: 0,
        referralLimit: MAX_REFERRAL_MONTHS,
        pendingReferrals: 0,
        bonusAccessUntil: null,
        digestEmailOptIn: true,
      };
    }

    let pendingReferrals = 0;
    try {
      const refs = await supabaseRest<{ id: string }[]>("referrals", {
        select: "id",
        referrer_id: `eq.${userId}`,
        status: "eq.signed_up",
      });
      pendingReferrals = refs.length;
    } catch {
      pendingReferrals = 0;
    }

    return evaluateAccess(user, pendingReferrals);
  } catch (err) {
    if (err instanceof BillingSchemaMissingError) {
      // Migration hasn't been applied to Supabase yet — do not lock out users before setup completes.
      return {
        hasAccess: true,
        reason: "unconfigured",
        trialEndsAt: null,
        trialDaysLeft: STANDARD_TRIAL_DAYS,
        trialTotalDays: STANDARD_TRIAL_DAYS,
        trialUsed: false,
        isReferred: false,
        subscriptionStatus: null,
        subscriptionPlan: null,
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
        hasStripeCustomer: false,
        stripeConfigured: stripeConfigured(),
        referralCode: null,
        referralMonthsEarned: 0,
        referralLimit: MAX_REFERRAL_MONTHS,
        pendingReferrals: 0,
        bonusAccessUntil: null,
        digestEmailOptIn: true,
      };
    }
    throw err;
  }
}

export async function updateUserBillingFields(
  userId: string,
  fields: Partial<{
    stripe_customer_id: string | null;
    stripe_subscription_id: string | null;
    subscription_status: string | null;
    subscription_plan: BillingPlan | null;
    current_period_end: string | null;
    cancel_at_period_end: boolean;
    referral_months_earned: number;
    bonus_access_until: string | null;
    trial_ends_at: string | null;
    trial_used: boolean;
    referred_by: string | null;
    digest_email_opt_in: boolean;
    digest_email_last_sent_at: string | null;
  }>,
) {
  await supabaseRest<BillingUserRecord[]>(
    "app_users",
    { id: `eq.${userId}` },
    fields,
    "PATCH",
    "return=minimal",
  );
}

/**
 * Applies a referral code right after a brand-new user account is created.
 * Marks the account as referred so the later opt-in trial lasts 30 days instead of 7.
 * Does not start the trial itself.
 */
export async function applyReferralOnSignup(newUserId: string, rawCode: string | null | undefined) {
  if (!hasSupabaseAdmin()) return false;
  const code = normalizeReferralCode(rawCode);
  if (!code) return false;

  try {
    const referrers = await supabaseRest<BillingUserRecord[]>("app_users", {
      select: BILLING_USER_SELECT,
      referral_code: `eq.${code}`,
      limit: "1",
    });
    const referrer = referrers[0];
    if (!referrer || referrer.id === newUserId) return false;
    if ((referrer.referral_months_earned ?? 0) >= MAX_REFERRAL_MONTHS) return false;

    const existing = await supabaseRest<{ id: string }[]>("referrals", {
      select: "id",
      referee_id: `eq.${newUserId}`,
      limit: "1",
    });
    if (existing.length > 0) return false;

    await supabaseRest(
      "referrals",
      {},
      { referrer_id: referrer.id, referee_id: newUserId, status: "signed_up" },
      "POST",
      "return=minimal",
    );

    await updateUserBillingFields(newUserId, {
      referred_by: referrer.id,
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Called from the Stripe `invoice.paid` webhook when a referee pays for their first paid month.
 * Rule: Referrer only gets a month free after the referee pays for one month after their 30-day trial is over,
 * up to a maximum of 12 referrals.
 */
export async function rewardReferrerIfEligible(input: {
  refereeUserId: string;
  invoiceId: string;
  amountPaidCents: number;
}) {
  if (!hasSupabaseAdmin() || input.amountPaidCents <= 0) return false;

  try {
    // Claim first (compare-and-swap) so Stripe retries cannot double-credit.
    const claimed = await supabaseRest<{
      id: string;
      referrer_id: string;
      referee_id: string;
      status: string;
      stripe_invoice_id: string | null;
    }[]>(
      "referrals",
      {
        select: "id,referrer_id,referee_id,status,stripe_invoice_id",
        referee_id: `eq.${input.refereeUserId}`,
        status: "eq.signed_up",
        limit: "1",
      },
      {
        status: "rewarded",
        stripe_invoice_id: input.invoiceId,
        rewarded_at: new Date().toISOString(),
      },
      "PATCH",
    );
    let referral = claimed[0];

    if (!referral) {
      // Already claimed — only retry credit if this is the same invoice.
      const prior = await supabaseRest<{
        id: string;
        referrer_id: string;
        status: string;
        stripe_invoice_id: string | null;
      }[]>("referrals", {
        select: "id,referrer_id,status,stripe_invoice_id",
        referee_id: `eq.${input.refereeUserId}`,
        status: "eq.rewarded",
        stripe_invoice_id: `eq.${input.invoiceId}`,
        limit: "1",
      });
      referral = prior[0] as typeof referral;
      if (!referral) return false;

      const referrer = await getBillingUser(referral.referrer_id);
      if (!referrer?.stripe_customer_id) return true;
      await grantCustomerMonthlyCredit({
        customerId: referrer.stripe_customer_id,
        amountCents: PLAN_PRICING.monthly.amountCents,
        description: `Referral reward: 1 month free`,
        idempotencyKey: `intrisal-referral:${input.invoiceId}`,
      });
      return true;
    }

    const referrer = await getBillingUser(referral.referrer_id);
    if (!referrer) return false;
    const earned = referrer.referral_months_earned ?? 0;
    if (earned >= MAX_REFERRAL_MONTHS) return false;

    if (referrer.stripe_customer_id) {
      await grantCustomerMonthlyCredit({
        customerId: referrer.stripe_customer_id,
        amountCents: PLAN_PRICING.monthly.amountCents,
        description: `Referral reward (${earned + 1}/${MAX_REFERRAL_MONTHS}): 1 month free`,
        idempotencyKey: `intrisal-referral:${input.invoiceId}`,
      });
    }

    const baseMs = Math.max(
      Date.now(),
      referrer.bonus_access_until ? Date.parse(referrer.bonus_access_until) : 0,
      referrer.trial_ends_at ? Date.parse(referrer.trial_ends_at) : 0,
    );
    const nextBonusUntil = new Date(baseMs + REFERRED_TRIAL_DAYS * DAY_MS).toISOString();

    await updateUserBillingFields(referrer.id, {
      referral_months_earned: Math.min(MAX_REFERRAL_MONTHS, earned + 1),
      bonus_access_until: nextBonusUntil,
    });

    return true;
  } catch (error) {
    console.error("Failed to reward referrer:", error);
    return false;
  }
}
