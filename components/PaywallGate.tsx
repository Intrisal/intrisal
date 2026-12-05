"use client";

import { useState } from "react";
import type { BillingAccessStatus } from "@/lib/billing";
import type { BillingPlan } from "@/lib/stripe";
import { ResearchDisclaimer } from "@/components/ResearchDisclaimer";
import { signOutAndReload } from "@/lib/useSessionUser";

export function PaywallGate({
  billing,
  userEmail,
}: {
  billing: BillingAccessStatus;
  userEmail?: string | null;
}) {
  const [busyPlan, setBusyPlan] = useState<BillingPlan | "portal" | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  const endedLabel = billing.isReferred
    ? "Your 30-day referred free trial has ended"
    : "Your 7-day free trial has ended";

  return (
    <div className="paywall-backdrop" role="dialog" aria-modal="true" aria-labelledby="paywall-title">
      <div className="paywall-card">
        <div className="paywall-head">
          <p className="paywall-kicker">Continue with Intrisal</p>
          <h2 id="paywall-title" className="paywall-title">
            {billing.subscriptionStatus === "canceled"
              ? "Your subscription has ended"
              : endedLabel}
          </h2>
          <p className="paywall-sub">
            Add a payment method to keep full access to stock signals, valuation history, fundamentals, SEC filings, simulation, and holdings. Each account includes one free trial.
          </p>
        </div>

        {error ? (
          <p className="paywall-error" role="alert">
            {error}
          </p>
        ) : null}

        <div className="paywall-plans">
          <article className="paywall-plan">
            <div className="paywall-plan-top">
              <h3>Monthly</h3>
              <span className="paywall-plan-tag">Flexible</span>
            </div>
            <div className="paywall-price">
              <strong>$5.99</strong>
              <span>USD / month</span>
            </div>
            <p className="paywall-plan-note">
              Renews monthly until canceled in the Stripe billing portal. Generally non-refundable except where required by law.
            </p>
            <button
              type="button"
              className="paywall-btn paywall-btn-secondary"
              disabled={busyPlan !== null}
              onClick={() => void startCheckout("monthly")}
            >
              {busyPlan === "monthly" ? "Redirecting to Stripe…" : "Continue with Monthly"}
            </button>
          </article>

          <article className="paywall-plan is-featured">
            <div className="paywall-plan-top">
              <h3>Yearly</h3>
              <span className="paywall-save-pill">Save 30%</span>
            </div>
            <div className="paywall-price">
              <strong>$49.99</strong>
              <span>USD / year</span>
            </div>
            <p className="paywall-plan-note">
              $4.17/mo equivalent billed annually · 30% less than paying monthly for 12 months. Renews until canceled.
            </p>
            <button
              type="button"
              className="paywall-btn paywall-btn-primary"
              disabled={busyPlan !== null}
              onClick={() => void startCheckout("yearly")}
            >
              {busyPlan === "yearly" ? "Redirecting to Stripe…" : "Continue with Yearly"}
            </button>
          </article>
        </div>

        <ResearchDisclaimer className="paywall-legal-note" compact />

        <footer className="paywall-foot">
          <span className="paywall-account">
            {userEmail ? `Signed in as ${userEmail}` : "Signed in"}
          </span>
          <div className="paywall-foot-actions">
            {billing.hasStripeCustomer ? (
              <button
                type="button"
                className="paywall-link-btn"
                disabled={busyPlan !== null}
                onClick={() => void openPortal()}
              >
                {busyPlan === "portal" ? "Opening…" : "Manage billing"}
              </button>
            ) : null}
            <button
              type="button"
              className="paywall-link-btn"
              onClick={() => void signOutAndReload()}
            >
              Sign out
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
