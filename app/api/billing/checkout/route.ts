import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getBillingUser, updateUserBillingFields } from "@/lib/billing";
import {
  createCheckoutSession,
  createStripeCustomer,
  priceIdForPlan,
  stripeConfigured,
  type BillingPlan,
} from "@/lib/stripe";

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
    return NextResponse.json(
      { error: "Stripe is not configured yet. Add STRIPE_SECRET_KEY, STRIPE_PRICE_MONTHLY, and STRIPE_PRICE_YEARLY." },
      { status: 503 },
    );
  }

  try {
    const body = (await request.json().catch(() => ({}))) as { plan?: string };
    const plan: BillingPlan = body.plan === "yearly" ? "yearly" : "monthly";

    const user = await getBillingUser(session.sub);
    if (!user) {
      return NextResponse.json({ error: "Account not found" }, { status: 404 });
    }

    let customerId = user.stripe_customer_id;
    if (!customerId) {
      const customer = await createStripeCustomer({
        email: user.email,
        name: user.name,
        userId: user.id,
      });
      customerId = customer.id;
      await updateUserBillingFields(user.id, { stripe_customer_id: customerId });
    }

    const origin = resolveOrigin(request);
    // No trial_period_days here: trials are strictly one-time no-card trials handled on signup (7d, or 30d if referred).
    const checkout = await createCheckoutSession({
      customerId,
      priceId: priceIdForPlan(plan),
      userId: user.id,
      plan,
      successUrl: `${origin}/home?billing=success`,
      cancelUrl: `${origin}/pricing?billing=cancelled`,
    });

    if (!checkout.url) {
      return NextResponse.json({ error: "Stripe did not return a checkout URL" }, { status: 502 });
    }
    return NextResponse.json({ url: checkout.url });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not start checkout";
    console.error("Stripe checkout error:", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
