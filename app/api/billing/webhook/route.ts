import { NextResponse } from "next/server";
import {
  getBillingUserByCustomerId,
  rewardReferrerIfEligible,
  updateUserBillingFields,
} from "@/lib/billing";
import { planForPriceId, verifyStripeWebhookSignature, type BillingPlan } from "@/lib/stripe";

export const dynamic = "force-dynamic";

type StripeEvent = {
  id: string;
  type: string;
  data: {
    object: Record<string, unknown>;
  };
};

async function syncSubscriptionObject(sub: Record<string, unknown>) {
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
  const cancelAtPeriodEnd = Boolean(sub.cancel_at_period_end);

  const items = ((sub.items as { data?: Array<{ price?: { id?: string } }> } | undefined)?.data ?? []);
  const priceId = items[0]?.price?.id;
  const metaPlan = metadata.intrisal_plan === "yearly" || metadata.intrisal_plan === "monthly"
    ? (metadata.intrisal_plan as BillingPlan)
    : null;
  const plan = planForPriceId(priceId) ?? metaPlan;

  const periodEndSec = typeof sub.current_period_end === "number" ? sub.current_period_end : null;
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
  const rawBody = await request.text();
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

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const obj = event.data.object;
        const userId =
          (typeof obj.client_reference_id === "string" ? obj.client_reference_id : null) ||
          (typeof (obj.metadata as Record<string, unknown> | undefined)?.intrisal_user_id === "string"
            ? ((obj.metadata as Record<string, unknown>).intrisal_user_id as string)
            : null);
        const customerId = typeof obj.customer === "string" ? obj.customer : null;
        const subId = typeof obj.subscription === "string" ? obj.subscription : null;
        const metaPlan = (obj.metadata as Record<string, unknown> | undefined)?.intrisal_plan;
        const plan: BillingPlan | null = metaPlan === "yearly" || metaPlan === "monthly" ? metaPlan : null;

        if (userId) {
          // Prefer trialing when checkout deferred billing to the Intrisal trial end;
          // customer.subscription.* webhooks overwrite with the live Stripe status.
          const deferUntil = (obj.metadata as Record<string, unknown> | undefined)?.intrisal_defer_until;
          const status = typeof deferUntil === "string" && deferUntil ? "trialing" : "active";
          await updateUserBillingFields(userId, {
            ...(customerId ? { stripe_customer_id: customerId } : {}),
            ...(subId ? { stripe_subscription_id: subId } : {}),
            subscription_status: status,
            ...(plan ? { subscription_plan: plan } : {}),
          });
        }
        break;
      }

      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        await syncSubscriptionObject(event.data.object);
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

      case "invoice.payment_failed": {
        const invoice = event.data.object;
        const customerId = typeof invoice.customer === "string" ? invoice.customer : null;
        if (customerId) {
          const user = await getBillingUserByCustomerId(customerId);
          if (user) {
            await updateUserBillingFields(user.id, { subscription_status: "past_due" });
          }
        }
        break;
      }

      default:
        break;
    }

    return NextResponse.json({ received: true });
  } catch (error) {
    console.error(`Stripe webhook error (${event.type}):`, error);
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}
