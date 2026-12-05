import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getBillingUser } from "@/lib/billing";
import { createBillingPortalSession, stripeConfigured } from "@/lib/stripe";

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
    const origin = resolveOrigin(request);
    const portal = await createBillingPortalSession({
      customerId: user.stripe_customer_id,
      returnUrl: `${origin}/home`,
    });
    return NextResponse.json({ url: portal.url });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not open billing portal";
    console.error("Stripe portal error:", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
