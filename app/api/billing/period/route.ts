import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getBillingUser } from "@/lib/billing";
import { retrieveStripeSubscription, setStripeCancellation } from "@/lib/stripe";

function timestamp(seconds: unknown) {
  return typeof seconds === "number" && seconds > 0 ? new Date(seconds * 1000).toISOString() : null;
}

function periodDetails(subscription: Record<string, unknown>) {
  const items = subscription.items as { data?: Array<{ current_period_start?: number; current_period_end?: number }> } | undefined;
  const item = items?.data?.[0];
  return {
    subscriptionId: String(subscription.id),
    status: subscription.status,
    startedAt: timestamp(subscription.start_date),
    periodStart: timestamp(subscription.current_period_start ?? item?.current_period_start),
    periodEnd: timestamp(subscription.current_period_end ?? item?.current_period_end),
    cancelAt: timestamp(subscription.cancel_at),
    cancelAtPeriodEnd: Boolean(subscription.cancel_at_period_end),
  };
}

async function currentSubscription(userId: string) {
  const user = await getBillingUser(userId);
  if (!user?.stripe_subscription_id || !user.stripe_customer_id) return null;
  const subscription = await retrieveStripeSubscription(user.stripe_subscription_id);
  if (subscription.customer !== user.stripe_customer_id) return null;
  return periodDetails(subscription);
}

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  try {
    return NextResponse.json(await currentSubscription(session.sub), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return NextResponse.json({ error: "Subscription dates unavailable" }, { status: 502 });
  }
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const input = await request.json().catch(() => null);
  const cancel = input?.action === "cancel_at_period_end";
  if ((!cancel && input?.action !== "resume") || typeof input.subscriptionId !== "string" || !input.periodEnd) {
    return NextResponse.json({ error: "Invalid cancellation request." }, { status: 400 });
  }
  try {
    const current = await currentSubscription(session.sub);
    if (!current || current.subscriptionId !== input.subscriptionId || !current.periodEnd || current.periodEnd !== input.periodEnd ||
        !["active", "trialing", "past_due"].includes(String(current.status)) ||
        Date.parse(current.periodEnd) <= Date.now()) {
      return NextResponse.json({ error: "Plan details changed. Reopen Settings to review them." }, { status: 409 });
    }
    if (Boolean(current.cancelAtPeriodEnd || current.cancelAt) === cancel) return NextResponse.json(current);
    if (!cancel && !current.cancelAtPeriodEnd) return NextResponse.json({ error: "Manage custom cancellation dates in Stripe." }, { status: 409 });

    // Stripe's subscription.updated webhook syncs the account record.
    const updated = periodDetails(await setStripeCancellation(current.subscriptionId, cancel));
    if (Boolean(updated.cancelAtPeriodEnd || updated.cancelAt) !== cancel) throw new Error("Cancellation unconfirmed");
    return NextResponse.json(updated);
  } catch {
    return NextResponse.json({ error: "Could not confirm the change. Check your plan in Stripe." }, { status: 502 });
  }
}
