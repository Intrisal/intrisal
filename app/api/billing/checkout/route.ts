import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { readBoundedJson, RequestBodyError } from "@/lib/requestGuards";
import { evaluateAccess, getBillingUser, updateUserBillingFields } from "@/lib/billing";
import {
  createCheckoutSession,
  createStripeCustomer,
  findExistingCheckout,
  priceIdForPlan,
  stripeConfigured,
  type BillingPlan,
} from "@/lib/stripe";

export const dynamic = "force-dynamic";

const STRIPE_MIN_TRIAL_MS = 48 * 60 * 60 * 1000;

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
      { error: "Billing is not configured yet." },
      { status: 503 },
    );
  }

  try {
    const body = (await readBoundedJson(request, 1024)) as { plan?: string };
    const plan: BillingPlan = body.plan === "yearly" ? "yearly" : "monthly";

    const user = await getBillingUser(session.sub);
    if (!user) {
      return NextResponse.json({ error: "Account not found" }, { status: 404 });
    }

    const access = evaluateAccess(user);
    // Must start the Intrisal free trial before subscribing for the first time.
    if (!user.trial_used && !user.trial_ends_at && access.reason === "pending") {
      return NextResponse.json(
        { error: "Start your free trial before choosing a paid plan." },
        { status: 400 },
      );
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
    const existing = await findExistingCheckout(customerId);
    if (existing.subscribed || ["active", "trialing"].includes(user.subscription_status ?? "")) {
      return NextResponse.json({ error: "An existing subscription must be managed from billing settings." }, { status: 409 });
    }
    if (existing.url) return NextResponse.json({ url: existing.url });

    // Mid-trial subscribe: collect payment method now, first charge when Intrisal trial ends.
    // Stripe requires trial_end to be at least 48 hours out.
    const trialEndMs = user.trial_ends_at ? Date.parse(user.trial_ends_at) : NaN;
    const now = Date.now();
    const idempotencyWindow = Math.floor(now / 60_000);
    let trialEndUnix: number | undefined;
    if (Number.isFinite(trialEndMs) && trialEndMs > now) {
      const deferredMs = Math.max(trialEndMs, (idempotencyWindow + 1) * 60_000 + STRIPE_MIN_TRIAL_MS);
      trialEndUnix = Math.floor(deferredMs / 1000);
    }

    const origin = resolveOrigin(request);
    const checkout = await createCheckoutSession({
      customerId,
      priceId: priceIdForPlan(plan),
      userId: user.id,
      plan,
      successUrl: `${origin}/home?billing=success`,
      cancelUrl: `${origin}/pricing?billing=cancelled`,
      trialEndUnix,
      idempotencyWindow,
    });

    if (!checkout.url) {
      return NextResponse.json({ error: "Stripe did not return a checkout URL" }, { status: 502 });
    }
    return NextResponse.json({
      url: checkout.url,
      deferredUntil: trialEndUnix ? new Date(trialEndUnix * 1000).toISOString() : null,
    });
  } catch (error) {
    if (error instanceof RequestBodyError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Stripe checkout error");
    return NextResponse.json({ error: "Could not start checkout" }, { status: 500 });
  }
}
