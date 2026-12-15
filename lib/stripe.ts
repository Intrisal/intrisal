/**
 * Lightweight Stripe REST API client + webhook signature verifier.
 * Uses native fetch and Node crypto so no extra SDK dependency is required.
 */

import { createHmac, timingSafeEqual } from "crypto";

const STRIPE_API_BASE = "https://api.stripe.com/v1";

export type BillingPlan = "monthly" | "yearly";

export const PLAN_PRICING = {
  monthly: {
    id: "monthly" as const,
    name: "Monthly",
    amountUsd: 5.99,
    amountCents: 599,
    intervalLabel: "month",
  },
  yearly: {
    id: "yearly" as const,
    name: "Yearly",
    amountUsd: 49.99,
    amountCents: 4999,
    monthlyEquivalentUsd: 4.17,
    regularYearlyUsd: 71.88,
    savingsUsd: 21.89,
    discountPercent: 30,
    intervalLabel: "year",
  },
};

function envValue(name: string) {
  const raw = process.env[name];
  if (!raw) return undefined;
  const trimmed = raw.trim();
  // Tolerate accidental "value  # comment" entries in .env files.
  const value = trimmed.includes(" #") ? trimmed.split(" #", 1)[0].trim() : trimmed;
  return value || undefined;
}

export function stripeConfigured() {
  return Boolean(
    envValue("STRIPE_SECRET_KEY") &&
    envValue("STRIPE_PRICE_MONTHLY") &&
    envValue("STRIPE_PRICE_YEARLY"),
  );
}

export function priceIdForPlan(plan: BillingPlan) {
  const id = plan === "yearly"
    ? envValue("STRIPE_PRICE_YEARLY")
    : envValue("STRIPE_PRICE_MONTHLY");
  if (!id) throw new Error(`Missing STRIPE_PRICE_${plan.toUpperCase()} environment variable.`);
  return id;
}

export function planForPriceId(priceId: string | null | undefined): BillingPlan | null {
  if (!priceId) return null;
  if (priceId === envValue("STRIPE_PRICE_YEARLY")) return "yearly";
  if (priceId === envValue("STRIPE_PRICE_MONTHLY")) return "monthly";
  return null;
}

function stripeKey() {
  const key = envValue("STRIPE_SECRET_KEY");
  if (!key) throw new Error("Stripe is not configured. Add STRIPE_SECRET_KEY to .env.local.");
  return key;
}

function encodeForm(params: Record<string, string | number | boolean | undefined>) {
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) body.append(key, String(value));
  }
  return body.toString();
}

async function stripeRequest<T>(
  path: string,
  method: "GET" | "POST",
  params?: Record<string, string | number | boolean | undefined>,
  idempotencyKey?: string,
): Promise<T> {
  const response = await fetch(`${STRIPE_API_BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${stripeKey()}`,
      ...(method === "POST" ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: method === "POST" && params ? encodeForm(params) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const payload = (await response.json().catch(() => ({}))) as T & {
    error?: { message?: string };
  };
  if (!response.ok) {
    throw new Error(payload.error?.message || `Stripe error (${response.status})`);
  }
  return payload;
}

export async function createStripeCustomer(input: {
  email: string;
  name: string;
  userId: string;
}) {
  return stripeRequest<{ id: string }>("/customers", "POST", {
    email: input.email,
    name: input.name,
    "metadata[intrisal_user_id]": input.userId,
  }, "intrisal-customer:" + input.userId);
}

export function retrieveStripeSubscription(id: string) {
  return stripeRequest<Record<string, unknown>>("/subscriptions/" + encodeURIComponent(id), "GET");
}

export async function findExistingCheckout(customerId: string) {
  const customer = encodeURIComponent(customerId);
  const [subscriptions, sessions] = await Promise.all([
    stripeRequest<{ data: { status: string }[] }>("/subscriptions?status=all&limit=100&customer=" + customer, "GET"),
    stripeRequest<{ data: { url: string | null; mode: string }[] }>("/checkout/sessions?status=open&limit=10&customer=" + customer, "GET"),
  ]);
  return {
    subscribed: subscriptions.data.some(({ status }) => status !== "canceled" && status !== "incomplete_expired"),
    url: sessions.data.find(session => session.mode === "subscription" && session.url)?.url,
  };
}

export async function createCheckoutSession(input: {
  customerId: string;
  priceId: string;
  userId: string;
  plan: BillingPlan;
  successUrl: string;
  cancelUrl: string;
  /** Unix seconds. When set, Stripe collects a card now but first charge waits until this time. */
  trialEndUnix?: number;
  idempotencyWindow: number;
}) {
  return stripeRequest<{ id: string; url: string | null }>("/checkout/sessions", "POST", {
    mode: "subscription",
    customer: input.customerId,
    "line_items[0][price]": input.priceId,
    "line_items[0][quantity]": 1,
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
    allow_promotion_codes: false,
    client_reference_id: input.userId,
    "metadata[intrisal_user_id]": input.userId,
    "metadata[intrisal_plan]": input.plan,
    ...(input.trialEndUnix
      ? { "metadata[intrisal_defer_until]": String(input.trialEndUnix) }
      : {}),
    "subscription_data[metadata][intrisal_user_id]": input.userId,
    "subscription_data[metadata][intrisal_plan]": input.plan,
    ...(input.trialEndUnix
      ? { "subscription_data[trial_end]": input.trialEndUnix }
      : {}),
  }, `intrisal-checkout:${input.customerId}:${input.idempotencyWindow}`);
}

export async function createBillingPortalSession(input: {
  customerId: string;
  returnUrl: string;
}) {
  return stripeRequest<{ id: string; url: string }>("/billing_portal/sessions", "POST", {
    customer: input.customerId,
    return_url: input.returnUrl,
  });
}

export async function grantCustomerMonthlyCredit(input: {
  customerId: string;
  description: string;
  amountCents?: number;
  idempotencyKey?: string;
}) {
  // Negative amount credits the customer's Stripe balance so it automatically discounts their next invoice.
  const creditCents = -(Math.abs(input.amountCents ?? PLAN_PRICING.monthly.amountCents));
  return stripeRequest<{ id: string }>(`/customers/${encodeURIComponent(input.customerId)}/balance_transactions`, "POST", {
    amount: creditCents,
    currency: "usd",
    description: input.description,
  }, input.idempotencyKey);
}

export function verifyStripeWebhookSignature(rawBody: string, signatureHeader: string | null) {
  const secret = envValue("STRIPE_WEBHOOK_SECRET");
  if (!secret || !signatureHeader) return false;

  const parts = signatureHeader.split(",").map((part) => part.trim());
  const timestamp = parts.find((part) => part.startsWith("t="))?.slice(2);
  const signatures = parts.filter((part) => part.startsWith("v1=")).map((part) => part.slice(3));
  if (!timestamp || !signatures.length) return false;

  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum) || Math.abs(Date.now() / 1000 - tsNum) > 300) return false;

  const expected = createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`, "utf8")
    .digest("hex");
  const expectedBuf = Buffer.from(expected, "hex");

  return signatures.some((sig) => {
    try {
      const actualBuf = Buffer.from(sig, "hex");
      return actualBuf.length === expectedBuf.length && timingSafeEqual(actualBuf, expectedBuf);
    } catch {
      return false;
    }
  });
}
