/** One email per account, sent shortly before the free trial ends. */

import { adminData } from "./adminData";
import type { BillingUserRecord } from "./billing";
import { sendEmail, trialEndingEmail } from "./mail";
import { claimDelivery } from "./workflowDelivery";

export const TRIAL_REMINDER_DAYS = 3;
const DAY_MS = 86_400_000;

type TrialUser = Pick<BillingUserRecord, "id" | "email" | "name" | "trial_ends_at" | "billing_exempt" |
  "bonus_access_until" | "subscription_status" | "subscription_plan" | "current_period_end" | "cancel_at_period_end">;

/** Which reminder an account should get now, if any. */
export function trialReminderKind(user: TrialUser, now = Date.now()) {
  const end = Date.parse(user.trial_ends_at ?? "");
  if (!(end > now && end <= now + TRIAL_REMINDER_DAYS * DAY_MS)) return null;
  if (user.billing_exempt || !user.email) return null;
  // Referral time that outlasts the trial means access is not ending.
  if (Date.parse(user.bonus_access_until ?? "") > end) return null;
  // Added a card during the trial: warn about the first charge, unless they already cancelled.
  if (user.subscription_status === "trialing") return user.cancel_at_period_end ? null : "first-charge" as const;
  if (user.subscription_status === "active" || user.subscription_status === "past_due") return null;
  return "choose-plan" as const;
}

export async function sendTrialReminders(origin: string, now = Date.now()) {
  const users = await adminData<TrialUser[]>("app_users", {
    query: {
      select: "id,email,name,trial_ends_at,billing_exempt,bonus_access_until,subscription_status,subscription_plan,current_period_end,cancel_at_period_end",
      and: `(trial_ends_at.gt.${new Date(now).toISOString()},trial_ends_at.lte.${new Date(now + TRIAL_REMINDER_DAYS * DAY_MS).toISOString()})`,
      billing_exempt: "eq.false",
      order: "trial_ends_at.asc",
      limit: "500",
    },
  });
  const result = { considered: users.length, sent: 0, skipped: 0, failed: 0 };
  for (const user of users) {
    const kind = trialReminderKind(user, now);
    if (!kind) {
      result.skipped += 1;
      continue;
    }
    try {
      const delivery = await claimDelivery("trial-ending", user.id);
      if (delivery.state !== "claimed") {
        result.skipped += 1;
        continue;
      }
      // Stripe may place the first charge a little after the trial end.
      const endsAt = (kind === "first-charge" && user.current_period_end) || user.trial_ends_at!;
      const content = trialEndingEmail({
        name: user.name || "there",
        kind,
        endsAt,
        daysLeft: Math.ceil((Date.parse(endsAt) - now) / DAY_MS),
        plan: user.subscription_plan,
        origin,
      });
      await sendEmail({ to: user.email, ...content, idempotencyKey: "trial-ending-" + user.id });
      await delivery.complete();
      result.sent += 1;
    } catch {
      result.failed += 1;
      console.error("Trial reminder email failed");
    }
  }
  return result;
}
