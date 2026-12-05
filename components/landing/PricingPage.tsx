"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  markComingFromAuth,
  resetLandingSkyDecision,
  SKY_PAN_MS,
} from "@/components/landing/intro";
import { Stars } from "@/components/Stars";
import type { BillingAccessStatus } from "@/lib/billing";
import type { BillingPlan } from "@/lib/stripe";
import { ResearchDisclaimer } from "@/components/ResearchDisclaimer";
import { useSessionUser } from "@/lib/useSessionUser";
import "@/components/landing/landing.css";
import "@/components/landing/pricing.css";

const PLAN_FEATURES = [
  "Rule-based Buy, Hold, Strong Buy, and Sell research signals across tracked stocks",
  "5-year EV/NOPAT and Adjusted TTM P/E valuation history",
  "Available quarterly & TTM fundamentals and segment KPIs (coverage varies by issuer)",
  "Recent SEC EDGAR filing summaries and dividend history",
  "Portfolio Simulation, Watchlist, and optional encrypted Holdings sync",
  "Interactive visual investing lessons in Learn",
];

export function PricingPage() {
  const router = useRouter();
  const { user, loading: userLoading } = useSessionUser();
  const [ready, setReady] = useState(false);
  const [billing, setBilling] = useState<BillingAccessStatus | null>(null);
  const [billingLoading, setBillingLoading] = useState(false);
  const [busyPlan, setBusyPlan] = useState<BillingPlan | "portal" | "trial" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    resetLandingSkyDecision();
    markComingFromAuth();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setReady(true);
      return;
    }
    const timer = window.setTimeout(() => setReady(true), SKY_PAN_MS);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!user?.id) {
      setBilling(null);
      setBillingLoading(false);
      return;
    }
    let cancelled = false;
    setBillingLoading(true);
    fetch("/api/billing/status", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: BillingAccessStatus | null) => {
        if (cancelled) return;
        setBilling(data);
        // Keep mid-trial users on pricing so they can schedule a subscription.
        // Fully paid / bonus / exempt users already have access elsewhere.
        if (
          data?.hasAccess &&
          data.reason !== "trial" &&
          data.reason !== "pending"
        ) {
          router.replace("/home");
        }
      })
      .catch(() => {
        if (!cancelled) setBilling(null);
      })
      .finally(() => {
        if (!cancelled) setBillingLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id, router]);

  async function startTrial() {
    setError(null);
    setBusyPlan("trial");
    try {
      const res = await fetch("/api/billing/start-trial", { method: "POST" });
      const body = (await res.json().catch(() => ({}))) as BillingAccessStatus & { error?: string };
      if (!res.ok) {
        throw new Error(body.error || "Could not start free trial.");
      }
      setBilling(body);
      window.location.assign("/home");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start free trial.");
      setBusyPlan(null);
    }
  }

  async function startCheckout(plan: BillingPlan) {
    setError(null);
    setBusyPlan(plan);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan }),
      });
      const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !body.url) {
        throw new Error(body.error || "Could not start checkout.");
      }
      window.location.assign(body.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start checkout.");
      setBusyPlan(null);
    }
  }

  async function openPortal() {
    setError(null);
    setBusyPlan("portal");
    try {
      const res = await fetch("/api/billing/portal", { method: "POST" });
      const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !body.url) {
        throw new Error(body.error || "Could not open billing portal.");
      }
      window.location.assign(body.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open billing portal.");
      setBusyPlan(null);
    }
  }

  const canStartTrial = Boolean(user && billing && !billing.trialUsed && !billing.hasAccess);
  const onTrial = Boolean(billing?.reason === "trial");
  const hasScheduledSub = Boolean(
    onTrial && billing?.subscriptionStatus && ["trialing", "active", "past_due"].includes(billing.subscriptionStatus),
  );
  const canSubscribeNow = Boolean(user && billing && (onTrial || billing.reason === "expired") && !hasScheduledSub);
  const trialDays = billing?.isReferred ? 30 : 7;
  const trialLabel = `${trialDays}-day free trial`;
  const daysLeft = billing?.trialDaysLeft ?? 0;
  const daysLeftLabel = `${daysLeft} day${daysLeft === 1 ? "" : "s"}`;

  function planCta(plan: BillingPlan, variant: "primary" | "secondary") {
    const className = variant === "primary" ? "pricing-cta pricing-cta-primary" : "pricing-cta pricing-cta-secondary";
    if (userLoading || (user && billingLoading && !billing)) {
      return <div className="pricing-cta-skeleton" aria-hidden="true" />;
    }
    if (!user) {
      return (
        <Link href="/signup" className={className}>
          Create account to start
        </Link>
      );
    }
    if (canStartTrial) {
      return (
        <button type="button" className={className} disabled>
          Available after you start your trial
        </button>
      );
    }
    if (hasScheduledSub && billing?.subscriptionPlan === plan) {
      return (
        <button
          type="button"
          className={className}
          disabled={busyPlan !== null}
          onClick={() => void openPortal()}
        >
          {busyPlan === "portal" ? "Opening portal…" : "Manage scheduled plan"}
        </button>
      );
    }
    if (hasScheduledSub) {
      return (
        <button type="button" className={className} disabled>
          Plan already scheduled
        </button>
      );
    }
    if (!canSubscribeNow) {
      return (
        <Link href="/home" className={className}>
          Open platform
        </Link>
      );
    }
    return (
      <button
        type="button"
        className={className}
        disabled={busyPlan !== null}
        onClick={() => void startCheckout(plan)}
      >
        {busyPlan === plan
          ? "Redirecting to Stripe…"
          : onTrial
            ? plan === "yearly"
              ? "Subscribe Yearly · billed when trial ends"
              : "Subscribe Monthly · billed when trial ends"
            : plan === "yearly"
              ? "Choose Yearly · Save 30%"
              : "Choose Monthly"}
      </button>
    );
  }

  return (
    <div className={"landing pricing-page is-sky-pan-right" + (ready ? " is-ready" : "")} data-theme="dark">
      <div className="landing-cosmos" aria-hidden="true">
        <Stars />
        <div className="aurora" />
        <div className="landing-sky" />
      </div>

      <main className="pricing-inner">
        <div className="pricing-topbar">
          <Link
            href="/"
            className="auth-page-back-btn pricing-back-btn"
            onClick={() => {
              resetLandingSkyDecision();
              markComingFromAuth();
            }}
          >
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M13 8H3M7 4 3 8l4 4" />
            </svg>
            Back
          </Link>
        </div>

        <header className="pricing-hero">
          <p className="pricing-kicker">Simple, transparent pricing</p>
          <h1 className="pricing-title">Full access to Intrisal. One plan, two ways to pay.</h1>
          <p className="pricing-sub">
            {canStartTrial ? (
              <>
                Your account is ready. Start your <strong>{trialLabel}</strong> with no credit card. Paid plans unlock after your trial begins.
              </>
            ) : onTrial && hasScheduledSub ? (
              <>
                You are subscribed. You still have <strong>{daysLeftLabel}</strong> left in your free trial. Billing starts when the trial ends.
              </>
            ) : onTrial ? (
              <>
                You have <strong>{daysLeftLabel}</strong> left in your free trial. Subscribe now and your card is charged when the trial ends.
              </>
            ) : (
              <>
                Start with a <strong>7-day free trial</strong> with no credit card required. Upgrade anytime to keep uninterrupted access.
              </>
            )}
          </p>
        </header>

        {error ? (
          <p className="pricing-error" role="alert">
            {error}
          </p>
        ) : null}

        {canStartTrial ? (
          <div className="pricing-trial-banner">
            <div>
              <p className="pricing-perk-kicker">No card required</p>
              <h2>Start your {trialLabel}</h2>
              <p>Try the full platform first. You can subscribe during the trial; the charge waits until the trial ends.</p>
            </div>
            <button
              type="button"
              className="pricing-cta pricing-cta-primary"
              disabled={busyPlan !== null}
              onClick={() => void startTrial()}
            >
              {busyPlan === "trial" ? "Starting trial…" : `Start ${trialLabel}`}
            </button>
          </div>
        ) : null}

        {onTrial && hasScheduledSub ? (
          <div className="pricing-trial-banner">
            <div>
              <p className="pricing-perk-kicker">Subscription scheduled</p>
              <h2>
                {daysLeftLabel} left in your free trial
              </h2>
              <p>
                Your {billing?.subscriptionPlan === "yearly" ? "yearly" : "monthly"} plan is set. The first charge happens when the trial ends.
              </p>
            </div>
            <Link href="/home" className="pricing-cta pricing-cta-primary">
              Back to platform
            </Link>
          </div>
        ) : null}

        <section className="pricing-grid" aria-label="Subscription plans">
          <article className="pricing-card">
            <div className="pricing-card-head">
              <h2>Monthly</h2>
              <span className="pricing-tag">Flexible</span>
            </div>
            <div className="pricing-price-row">
              <span className="pricing-currency">$</span>
              <span className="pricing-amount">5.99</span>
              <span className="pricing-period">USD / month</span>
            </div>
            <p className="pricing-card-note">
              Platform access billed monthly. Subscriptions renew automatically until canceled in the Stripe billing portal. Fees are generally non-refundable except where law requires.
            </p>
            {planCta("monthly", "secondary")}
          </article>

          <article className="pricing-card is-featured">
            <div className="pricing-card-head">
              <h2>Yearly</h2>
              <span className="pricing-discount-pill">30% less than monthly</span>
            </div>
            <div className="pricing-price-row">
              <span className="pricing-currency">$</span>
              <span className="pricing-amount">49.99</span>
              <span className="pricing-period">USD / year</span>
            </div>
            <p className="pricing-card-note">
              Same access for <strong>$4.17/mo</strong> equivalent when billed annually.{" "}
              <span className="pricing-compare">
                vs $71.88 if paying monthly for 12 months
              </span>
              . Renews automatically until canceled.
            </p>
            {planCta("yearly", "primary")}
          </article>
        </section>

        <ResearchDisclaimer className="pricing-legal-note" />

        <section className="pricing-included" aria-label="Included in both plans">
          <div className="pricing-included-head">
            <p className="pricing-perk-kicker">Same full access on both plans</p>
            <h2>Everything included with Intrisal</h2>
          </div>
          <ul className="pricing-features">
            {PLAN_FEATURES.map((item) => (
              <li key={item}>
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m3.5 8.2 3 3 6-6.2" />
                </svg>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="pricing-perks" aria-label="Trial and referral details">
          <div className="pricing-perk">
            <p className="pricing-perk-kicker">No card up front</p>
            <h3>Free trial starts when you choose it</h3>
            <p>
              Create an account, then start your free trial from this page. One free trial per account, no payment details required to begin. Paid plans become available after the trial starts.
            </p>
          </div>
          <div className="pricing-perk">
            <p className="pricing-perk-kicker">Subscribe during the trial</p>
            <h3>Add a card now, first charge at trial end</h3>
            <p>
              Mid-trial, you can pick Monthly or Yearly. Stripe collects your payment method at checkout and shows the first-charge timing before you confirm. The paid subscription period starts when that charge occurs. Cancel before then to avoid being billed.
            </p>
          </div>
          <div className="pricing-perk">
            <p className="pricing-perk-kicker">Referral program</p>
            <h3>Give a month free, get a month free</h3>
            <p>
              Share your personal referral link from your account. Your friend gets a 30-day free trial. If they later become a paying Intrisal subscriber, you may receive a subscription credit (up to 12). Disclose that incentive if you promote your link publicly. Rewards relate only to Intrisal subscriptions, not securities trades.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
