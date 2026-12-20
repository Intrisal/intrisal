"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ResearchDisclaimer } from "@/components/ResearchDisclaimer";
import type { BillingAccessStatus } from "@/lib/billing";
import type { BillingPlan } from "@/lib/stripe";

export function BillingModal({
  billing,
  onClose,
  onBillingChange,
}: {
  billing: BillingAccessStatus;
  onClose: () => void;
  onBillingChange?: (next: BillingAccessStatus) => void;
}) {
  const [busy, setBusy] = useState<BillingPlan | "portal" | "digest" | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function onKeyDown(ev: KeyboardEvent) {
      if (ev.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const origin = typeof window !== "undefined" ? window.location.origin : "https://intrisal.com";
  const referralUrl = billing.referralCode ? `${origin}/signup?ref=${billing.referralCode}` : null;

  async function copyReferralLink() {
    if (!referralUrl) return;
    try {
      await navigator.clipboard.writeText(referralUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setError("Could not copy the referral link.");
    }
  }

  async function startCheckout(plan: BillingPlan) {
    setError(null);
    setBusy(plan);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan }),
      });
      const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !body.url) throw new Error(body.error || "Could not start checkout.");
      window.location.assign(body.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start checkout.");
      setBusy(null);
    }
  }

  async function openPortal() {
    setError(null);
    setBusy("portal");
    try {
      const res = await fetch("/api/billing/portal", { method: "POST" });
      const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !body.url) throw new Error(body.error || "Could not open billing portal.");
      window.location.assign(body.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open billing portal.");
      setBusy(null);
    }
  }

  async function setDigestOptIn(next: boolean) {
    setError(null);
    setBusy("digest");
    try {
      const res = await fetch("/api/digest/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ digestEmailOptIn: next }),
      });
      const body = (await res.json().catch(() => ({}))) as BillingAccessStatus & { error?: string };
      if (!res.ok) throw new Error(body.error || "Could not update email preference.");
      onBillingChange?.(body);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update email preference.");
    } finally {
      setBusy(null);
    }
  }

  const hasScheduledSub = Boolean(
    billing.subscriptionStatus &&
      ["trialing", "active", "past_due"].includes(billing.subscriptionStatus),
  );
  const planLabel =
    billing.subscriptionPlan === "yearly" ? "Yearly ($49.99/yr)" : "Monthly ($5.99/mo)";
  const daysLeftLabel = `${billing.trialDaysLeft} day${billing.trialDaysLeft === 1 ? "" : "s"}`;

  const statusLine =
    billing.reason === "subscribed"
      ? `Active ${planLabel} plan`
      : billing.reason === "bonus"
        ? "Active via referral free month"
        : billing.reason === "trial" && hasScheduledSub
          ? `${planLabel} scheduled · ${daysLeftLabel} left in free trial before billing starts`
          : billing.reason === "trial"
            ? `${billing.isReferred ? "30-day referred trial" : "7-day free trial"} · ${daysLeftLabel} left`
            : billing.reason === "exempt"
              ? "Complimentary access"
              : billing.reason === "unconfigured"
                ? "Billing setup pending"
                : "Trial ended";

  const showUpgrade =
    (billing.reason === "trial" && !hasScheduledSub) ||
    billing.reason === "expired" ||
    billing.reason === "unconfigured";

  return (
    <div
      className="onboarding-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="billing-modal-title"
      onClick={onClose}
    >
      <div className="onboarding-card billing-modal-card" onClick={(ev) => ev.stopPropagation()}>
        <div className="billing-modal-head">
          <div>
            <p className="onboarding-kicker">Account</p>
            <h2 id="billing-modal-title" className="onboarding-title">
              Billing & Referrals
            </h2>
          </div>
          <button
            type="button"
            className="billing-modal-close"
            aria-label="Close Billing and Referrals"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        {error ? (
          <p className="paywall-error" role="alert">
            {error}
          </p>
        ) : null}

        <section className="billing-section">
          <div className="billing-status-row">
            <div>
              <span className="billing-section-label">Plan status</span>
              <strong className="billing-status-value">{statusLine}</strong>
            </div>
            {billing.hasStripeCustomer ? (
              <button
                type="button"
                className="billing-secondary-btn"
                disabled={busy !== null}
                onClick={() => void openPortal()}
              >
                {busy === "portal" ? "Opening…" : "Manage billing"}
              </button>
            ) : null}
          </div>

          {billing.reason === "trial" && !hasScheduledSub ? (
            <p className="billing-ref-copy">
              Subscribe now and your card is charged when the free trial ends. The subscription period starts then.
            </p>
          ) : null}

          {showUpgrade ? (
            <div className="billing-upgrade-row">
              <button
                type="button"
                className="billing-plan-btn"
                disabled={busy !== null}
                onClick={() => void startCheckout("monthly")}
              >
                <strong>Monthly</strong>
                <span>
                  {busy === "monthly"
                    ? "Redirecting…"
                    : billing.reason === "trial"
                      ? "$5.99 / mo · billed at trial end"
                      : "$5.99 / mo"}
                </span>
              </button>
              <button
                type="button"
                className="billing-plan-btn is-featured"
                disabled={busy !== null}
                onClick={() => void startCheckout("yearly")}
              >
                <strong>Yearly · Save 30%</strong>
                <span>
                  {busy === "yearly"
                    ? "Redirecting…"
                    : billing.reason === "trial"
                      ? "$49.99 / yr · billed at trial end"
                      : "$49.99 / yr"}
                </span>
              </button>
            </div>
          ) : null}

          <label className="billing-digest-toggle">
            <input
              type="checkbox"
              checked={billing.digestEmailOptIn !== false}
              disabled={busy !== null}
              onChange={(ev) => void setDigestOptIn(ev.target.checked)}
            />
            <span>
              Watchlist signal emails
              <small>Sent on days a stock you watch changes signal. Open Intrisal to see what changed. Turn off anytime.</small>
            </span>
          </label>
        </section>

        <section className="billing-section">
          <div className="billing-ref-head">
            <span className="billing-section-label">Refer a friend</span>
            <span className="billing-ref-count">
              {billing.referralMonthsEarned} / {billing.referralLimit} free months earned
            </span>
          </div>
          <p className="billing-ref-copy">
            Share your link below. Your friend gets a 30-day free trial, and once they pay for their first month after their trial ends, you automatically receive one month free (up to {billing.referralLimit} referrals).
          </p>

          {referralUrl ? (
            <div className="billing-ref-box">
              <input
                type="text"
                readOnly
                value={referralUrl}
                aria-label="Your referral link"
                onFocus={(ev) => ev.currentTarget.select()}
              />
              <button type="button" className="billing-copy-btn" onClick={() => void copyReferralLink()}>
                {copied ? "Copied" : "Copy link"}
              </button>
            </div>
          ) : (
            <p className="billing-ref-muted">
              Run the billing SQL migration in Supabase to activate your personal referral link.
            </p>
          )}

          {billing.pendingReferrals > 0 ? (
            <p className="billing-ref-pending">
              {billing.pendingReferrals} referred friend{billing.pendingReferrals === 1 ? "" : "s"} currently in their 30-day trial.
            </p>
          ) : null}

          <p className="billing-ref-muted">
            If you share your link publicly, disclose that you may receive a benefit when someone subscribes. Rewards relate only to Intrisal subscriptions.{" "}
            <Link href="/terms">Terms</Link>
            {" · "}
            <Link href="/privacy">Privacy</Link>
          </p>
        </section>

        <ResearchDisclaimer className="billing-legal-note" compact />
      </div>
    </div>
  );
}
