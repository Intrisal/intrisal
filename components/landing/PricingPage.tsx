"use client";

import Lenis from "lenis";
import "lenis/dist/lenis.css";
import Link from "next/link";
import { PricingChart, FeaturePreviews } from "./PricingArtwork";
import { useEffect, useRef, useState } from "react";
import { PublicPageShell } from "./PublicPageShell";
import type { BillingAccessStatus } from "@/lib/billing";
import type { BillingPlan } from "@/lib/stripe";
import { ResearchDisclaimer } from "@/components/ResearchDisclaimer";
import { useSessionUser } from "@/lib/useSessionUser";
import "@/components/landing/pricing.css";

export function PricingPage() {
  const features = useRef<HTMLElement>(null);
  const [plan, setPlan] = useState<BillingPlan>("yearly");
  const { user, loading: userLoading } = useSessionUser();
  const [billing, setBilling] = useState<BillingAccessStatus | null>(null);
  const [billingLoading, setBillingLoading] = useState(false);
  const [busyPlan, setBusyPlan] = useState<BillingPlan | "portal" | "trial" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const section = features.current;
    if (!section) return;
    const motion = matchMedia("(prefers-reduced-motion: no-preference)");
    const wide = matchMedia("(min-width: 801px) and (min-height: 700px)");
    const cards = section.querySelectorAll("article");
    let lenis: Lenis | undefined;

    const updateCards = () => {
      const height = window.innerHeight;
      const clamp = (value: number) => Math.min(1, Math.max(0, value));
      if (wide.matches) {
        // Start unfolding on approach, then finish while the group is sticky.
        const top = section.getBoundingClientRect().top;
        const progress = clamp((height * .55 - top) / (height * .92));
        section.style.setProperty("--spread", String(progress));
      } else {
        cards.forEach(card => {
          const top = card.getBoundingClientRect().top;
          card.style.setProperty("--arrival", String(clamp((height - top) / (height * .68))));
        });
      }
    };

    const syncMotion = () => {
      lenis?.destroy();
      lenis = undefined;
      section.toggleAttribute("data-motion", motion.matches);
      if (!motion.matches) return;
      lenis = new Lenis({ autoRaf: true, stopInertiaOnNavigate: true });
      lenis.on("scroll", updateCards);
      updateCards();
    };

    syncMotion();
    motion.addEventListener("change", syncMotion);
    window.addEventListener("resize", updateCards);
    return () => {
      motion.removeEventListener("change", syncMotion);
      window.removeEventListener("resize", updateCards);
      lenis?.destroy();
    };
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
        if (data?.subscriptionPlan) setPlan(data.subscriptionPlan);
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
  }, [user?.id]);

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

  const yearly = plan === "yearly";
  const trialOffer = !user || canStartTrial;

  function planCta() {
    if (userLoading || (user && billingLoading && !billing)) {
      return <div className="pricing-cta-skeleton" aria-hidden="true" />;
    }
    if (!user) {
      return <Link prefetch={false} href="/signup" className="pricing-cta">Start {trialLabel}</Link>;
    }
    if (!canStartTrial && !hasScheduledSub && !canSubscribeNow) {
      return <Link prefetch={false} href="/home" className="pricing-cta">Open platform</Link>;
    }
    const action = canStartTrial ? startTrial : hasScheduledSub ? openPortal : () => startCheckout(plan);
    const label = canStartTrial ? `Start ${trialLabel}` : hasScheduledSub ? "Manage scheduled plan" : `Subscribe ${plan}`;
    return (
      <button type="button" className="pricing-cta" disabled={busyPlan !== null} onClick={action}>
        {busyPlan === "trial" ? "Starting trial…" : busyPlan ? "Opening Stripe…" : label}
      </button>
    );
  }

  return (
    <PublicPageShell className="pricing-page">
      <main className="pricing-inner">
        <header className="pricing-hero">
          <h1 className="public-title">One plan. <em>Full access.</em></h1>
          <p>Research stocks, test portfolios and learn at your own pace.</p>
        </header>

        <section className="pricing-panel" aria-label="Intrisal pricing">
          <PricingChart />
          <div className="pricing-controls">
            <div className="pricing-switch" role="group" aria-label="Billing frequency" data-yearly={yearly}>
              {(["monthly", "yearly"] as const).map(interval => (
                <button key={interval} type="button" aria-pressed={plan === interval}
                  disabled={busyPlan !== null} onClick={() => setPlan(interval)}>
                  {interval === "monthly" ? "Monthly" : <>Yearly <span>Save 30%</span></>}
                </button>
              ))}
            </div>
            <div aria-live="polite">
              <div className="pricing-rate"><strong key={plan}>{yearly ? "$4.17" : "$5.99"}</strong> USD / month</div>
              <p>{yearly ? "Billed $49.99 yearly · Save $21.89 a year" : "Billed $5.99 every month"}</p>
            </div>
            {planCta()}
            <small>
              {trialOffer ? "No credit card required" : onTrial ? (
                <>{daysLeftLabel} left in your trial. {hasScheduledSub ? `Your ${billing?.subscriptionPlan ?? ""} plan starts at trial end.` : "Pay when your trial ends."}</>
              ) : billing?.hasAccess ? "You already have full access." : "Cancel anytime through Stripe."}
            </small>
          </div>
        </section>
        {error && <p className="pricing-error" role="alert">{error}</p>}
        <p className="pricing-terms">Paid plans renew automatically until canceled. Cancel anytime in Stripe.</p>

        <section ref={features} className="pricing-included">
          <div className="pricing-stage">
            <h2>Inside Intrisal</h2>
            <FeaturePreviews />
          </div>
        </section>

        <section className="pricing-faq">
          <h2>Common questions</h2>
          <details>
            <summary>How does the free trial work?</summary>
            <p>Create an account, then start your {trialLabel} here. You get full access once per account, with no card required. You can choose a paid plan once the trial starts.</p>
          </details>
          <details>
            <summary>When will I be charged?</summary>
            <p>If you subscribe during your trial, Stripe shows the first charge date before you confirm. Billing starts when the trial ends. Cancel before then to avoid a charge. Without a subscription, access ends automatically.</p>
          </details>
          <details>
            <summary>Can I cancel anytime?</summary>
            <p>Yes. Cancel through the Stripe billing portal before your next renewal. Fees are generally non-refundable except where required by law.</p>
          </details>
          <details>
            <summary>How do referrals work?</summary>
            <p>Share your referral link from your account. Your friend gets a 30-day trial. If they subscribe, you may earn a month of subscription credit, up to 12 months. Disclose this incentive when promoting your link publicly. Rewards apply only to subscriptions.</p>
          </details>
        </section>
        <ResearchDisclaimer className="pricing-legal-note" />
      </main>
    </PublicPageShell>
  );
}
