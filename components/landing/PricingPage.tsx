"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  markComingFromAuth,
  resetLandingSkyDecision,
  SKY_PAN_MS,
} from "@/components/landing/intro";
import { Stars } from "@/components/Stars";
import type { BillingAccessStatus } from "@/lib/billing";
import type { BillingPlan } from "@/lib/stripe";
import { useSessionUser } from "@/lib/useSessionUser";
import "@/components/landing/landing.css";
import "@/components/landing/pricing.css";

const PLAN_FEATURES = [
  "Buy, Hold, Strong Buy, and Sell signals across tracked stocks",
  "5-year EV/NOPAT and Adjusted TTM P/E valuation history",
  "Full quarterly & TTM fundamentals and segment KPIs",
  "Live SEC EDGAR filing summaries and dividend history",
  "Portfolio Simulation, Watchlist, and encrypted Holdings sync",
  "Interactive visual investing lessons in Learn",
];

export function PricingPage() {
  const { user, loading: userLoading } = useSessionUser();
  const [ready, setReady] = useState(false);
  const [billing, setBilling] = useState<BillingAccessStatus | null>(null);
  const [busyPlan, setBusyPlan] = useState<BillingPlan | "portal" | null>(null);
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
      return;
    }
    let cancelled = false;
    fetch("/api/billing/status", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: BillingAccessStatus | null) => {
        if (!cancelled) setBilling(data);
      })
      .catch(() => {
        if (!cancelled) setBilling(null);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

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

  const isSubscribed = billing?.reason === "subscribed";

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
            Start with a <strong>7-day free trial</strong> with no credit card required. Upgrade anytime to keep uninterrupted access.
          </p>
        </header>

        {error ? (
          <p className="pricing-error" role="alert">
            {error}
          </p>
        ) : null}

        <section className="pricing-grid" aria-label="Subscription plans">
          {/* Monthly plan */}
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
              Full platform access, billed monthly. Cancel anytime from your billing portal.
            </p>

            {userLoading ? (
              <div className="pricing-cta-skeleton" aria-hidden="true" />
            ) : !user ? (
              <Link href="/signup" className="pricing-cta pricing-cta-secondary">
                Start 7-day free trial
              </Link>
            ) : isSubscribed && billing?.subscriptionPlan === "monthly" ? (
              <button
                type="button"
                className="pricing-cta pricing-cta-secondary"
                disabled={busyPlan !== null}
                onClick={() => void openPortal()}
              >
                {busyPlan === "portal" ? "Opening portal…" : "Manage current plan"}
              </button>
            ) : (
              <button
                type="button"
                className="pricing-cta pricing-cta-secondary"
                disabled={busyPlan !== null}
                onClick={() => void startCheckout("monthly")}
              >
                {busyPlan === "monthly" ? "Redirecting to Stripe…" : "Choose Monthly"}
              </button>
            )}
          </article>

          {/* Yearly plan — highlighted with 30% discount */}
          <article className="pricing-card is-featured">
            <div className="pricing-card-head">
              <h2>Yearly</h2>
              <span className="pricing-discount-pill">Save 30%</span>
            </div>
            <div className="pricing-price-row">
              <span className="pricing-currency">$</span>
              <span className="pricing-amount">49.99</span>
              <span className="pricing-period">USD / year</span>
            </div>
            <p className="pricing-card-note">
              Same full access for <strong>$4.17/mo</strong> billed annually.{" "}
              <span className="pricing-compare">
                <s>$71.88</s> Save $21.89/yr
              </span>
            </p>

            {userLoading ? (
              <div className="pricing-cta-skeleton" aria-hidden="true" />
            ) : !user ? (
              <Link href="/signup" className="pricing-cta pricing-cta-primary">
                Start 7-day free trial
              </Link>
            ) : isSubscribed && billing?.subscriptionPlan === "yearly" ? (
              <button
                type="button"
                className="pricing-cta pricing-cta-primary"
                disabled={busyPlan !== null}
                onClick={() => void openPortal()}
              >
                {busyPlan === "portal" ? "Opening portal…" : "Manage current plan"}
              </button>
            ) : (
              <button
                type="button"
                className="pricing-cta pricing-cta-primary"
                disabled={busyPlan !== null}
                onClick={() => void startCheckout("yearly")}
              >
                {busyPlan === "yearly" ? "Redirecting to Stripe…" : "Choose Yearly · Save 30%"}
              </button>
            )}
          </article>
        </section>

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
            <h3>7-day free trial on every new account</h3>
            <p>
              Explore the full platform for 7 days from the moment you sign up without entering payment details. One free trial per account.
            </p>
          </div>
          <div className="pricing-perk">
            <p className="pricing-perk-kicker">Referral program</p>
            <h3>Give a month free, get a month free</h3>
            <p>
              Share your personal referral link from your account. Your friend gets a 30-day free trial, and once they pay for their first month after their trial ends, you get a month free too (up to 12 referrals).
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
