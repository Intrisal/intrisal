import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getBillingUser } from "@/lib/billing";
import { createBillingPortalSession, customerStatement, retrieveStripeSubscription, stripeConfigured } from "@/lib/stripe";

export const dynamic = "force-dynamic";

function resolveOrigin(request: Request) {
  const configured = process.env.APP_URL?.trim() || process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");
  return new URL(request.url).origin;
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }
  if (!stripeConfigured()) {
    return NextResponse.json({ error: "Stripe is not configured yet." }, { status: 503 });
  }

  try {
    const user = await getBillingUser(session.sub);
    if (!user?.stripe_customer_id) {
      return NextResponse.json({ error: "No billing account found yet. Subscribe first." }, { status: 400 });
    }
    const plan = new URL(request.url).searchParams.get("plan");
    let change;
    if (plan === "monthly" || plan === "yearly") {
      const subscription = user.stripe_subscription_id;
      if (!subscription) return NextResponse.json({ error: "No subscription." }, { status: 409 });
      const sub = await retrieveStripeSubscription(subscription);
      const items = (sub.items as { data?: { id: string }[] })?.data;
      if (sub.customer !== user.stripe_customer_id || sub.status !== "active" || sub.cancel_at_period_end || sub.cancel_at || items?.length !== 1) {
        return NextResponse.json({ error: "Review your subscription in Stripe." }, { status: 409 });
      }
      change = { subscription, item: items[0].id, plan: plan as "monthly" | "yearly" };
    }
    const origin = resolveOrigin(request);
    const portal = await createBillingPortalSession({
      customerId: user.stripe_customer_id,
      change,
      returnUrl: `${origin}/home`,
    });
    return NextResponse.json({ url: portal.url });
  } catch {
    console.error("Stripe portal error");
    return NextResponse.json({ error: "Could not open billing portal" }, { status: 500 });
  }
}

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  try {
    const user = await getBillingUser(session.sub);
    if (!user?.stripe_customer_id) return NextResponse.json(null);
    const statement = await customerStatement(user.stripe_customer_id, user.stripe_subscription_id);
    return NextResponse.json(statement, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Statement unavailable" }, { status: 502 });
  }
}
