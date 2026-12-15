import { readBoundedBody, RequestBodyError } from "@/lib/requestGuards";
import { claimDelivery } from "@/lib/workflowDelivery";
import { NextResponse } from "next/server";
import {
  getBillingUser,
  getBillingUserByCustomerId,
  rewardReferrerIfEligible,
  updateUserBillingFields,
} from "@/lib/billing";
import { planForPriceId, retrieveStripeSubscription, verifyStripeWebhookSignature, type BillingPlan } from "@/lib/stripe";

export const dynamic = "force-dynamic";

type StripeEvent = {
  id: string;
  type: string;
  data: {
    object: Record<string, unknown>;
  };
};

async function syncSubscriptionObject(sub: Record<string, unknown>, checkout = false) {
  const customerId = typeof sub.customer === "string" ? sub.customer : null;
  const metadata = (sub.metadata ?? {}) as Record<string, unknown>;
  const metaUserId = typeof metadata.intrisal_user_id === "string" ? metadata.intrisal_user_id : null;

  let userId = metaUserId;
  if (!userId && customerId) {
    const user = await getBillingUserByCustomerId(customerId);
    userId = user?.id ?? null;
  }
  if (!userId) return;

  const status = typeof sub.status === "string" ? sub.status : null;
  const subId = typeof sub.id === "string" ? sub.id : null;
  if (!status || !subId || !customerId) return;
  const user = await getBillingUser(userId);
  if (!user || (user.stripe_customer_id && user.stripe_customer_id !== customerId)) return;
  if (user.stripe_subscription_id && user.stripe_subscription_id !== subId) {
    if (!checkout || !["active", "trialing"].includes(status)
      || !["canceled", "incomplete_expired"].includes(user.subscription_status ?? "")) return;
  }
  const cancelAtPeriodEnd = Boolean(sub.cancel_at_period_end);

  const items = ((sub.items as { data?: Array<{ price?: { id?: string }; current_period_end?: number }> } | undefined)?.data ?? []);
  const priceId = items[0]?.price?.id;
  const metaPlan = metadata.intrisal_plan === "yearly" || metadata.intrisal_plan === "monthly"
    ? (metadata.intrisal_plan as BillingPlan)
    : null;
  const plan = planForPriceId(priceId) ?? metaPlan;

  const periodEndSec = typeof sub.current_period_end === "number" ? sub.current_period_end : items[0]?.current_period_end;
  const currentPeriodEnd = periodEndSec ? new Date(periodEndSec * 1000).toISOString() : null;

  await updateUserBillingFields(userId, {
    ...(customerId ? { stripe_customer_id: customerId } : {}),
    stripe_subscription_id: subId,
    subscription_status: status,
    subscription_plan: plan,
    current_period_end: currentPeriodEnd,
    cancel_at_period_end: cancelAtPeriodEnd,
  });
}

export async function POST(request: Request) {
  let rawBody: string;
  try {
    rawBody = await readBoundedBody(request, 256 * 1024);
  } catch (error) {
    return NextResponse.json({ error: "Invalid webhook body" }, {
      status: error instanceof RequestBodyError ? error.status : 400,
    });
  }
  const signature = request.headers.get("stripe-signature");

  if (!verifyStripeWebhookSignature(rawBody, signature)) {
    return NextResponse.json({ error: "Invalid Stripe signature" }, { status: 400 });
  }

  let event: StripeEvent;
  try {
    event = JSON.parse(rawBody) as StripeEvent;
  } catch {
    return NextResponse.json({ error: "Malformed webhook payload" }, { status: 400 });
  }

  if (typeof event?.id !== "string" || !/^evt_[a-zA-Z0-9]+$/.test(event.id)
    || typeof event.type !== "string" || !event.data?.object) {
    return NextResponse.json({ error: "Malformed webhook event" }, { status: 400 });
  }
  const supportedEvents = ["checkout.session.completed", "checkout.session.async_payment_succeeded",
    "customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted", "invoice.paid"];
  if (!supportedEvents.includes(event.type)) return NextResponse.json({ received: true });

  let delivery: Awaited<ReturnType<typeof claimDelivery>> | undefined;
  try {
    delivery = await claimDelivery("stripe", event.id);
    if (delivery.state === "completed") return NextResponse.json({ received: true });
    if (delivery.state === "busy") return NextResponse.json({ error: "Webhook is processing" }, { status: 503 });
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const obj = event.data.object;
        if (obj.mode === "subscription" && typeof obj.subscription === "string"
          && (obj.payment_status === "paid" || obj.payment_status === "no_payment_required")) {
          const subscription = await retrieveStripeSubscription(obj.subscription);
          if (subscription.customer === obj.customer) await syncSubscriptionObject(subscription, true);
        }
        break;
      }

      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const id = event.data.object.id;
        if (typeof id === "string") await syncSubscriptionObject(await retrieveStripeSubscription(id));
        break;
      }

      case "invoice.paid": {
        const invoice = event.data.object;
        const customerId = typeof invoice.customer === "string" ? invoice.customer : null;
        const invoiceId = typeof invoice.id === "string" ? invoice.id : "";
        const amountPaid = typeof invoice.amount_paid === "number" ? invoice.amount_paid : 0;

        if (customerId && amountPaid > 0) {
          const referee = await getBillingUserByCustomerId(customerId);
          if (referee) {
            // Only reward the referrer once the referee has actually paid for a subscription invoice
            // after their 30-day trial (amountPaid > 0 guarantees it is a real paid month, not a $0 trial invoice).
            await rewardReferrerIfEligible({
              refereeUserId: referee.id,
              invoiceId,
              amountPaidCents: amountPaid,
            });
          }
        }
        break;
      }

      default:
        break;
    }

    await delivery.complete();
    return NextResponse.json({ received: true });
  } catch {
    if (delivery?.state === "claimed") await delivery.release().catch(() => undefined);
    console.error("Stripe webhook processing failed", { type: event.type });
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}
