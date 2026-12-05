"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { BillingAccessStatus } from "@/lib/billing";
import { navigateWithCurtain } from "@/lib/routeTransition";
import { useSessionUser } from "@/lib/useSessionUser";

/** Hero CTAs — guests create/sign in; signed-in users open the platform. */
export function LandingHeroActions() {
  const { user, loading } = useSessionUser();
  const [billing, setBilling] = useState<BillingAccessStatus | null>(null);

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

  if (loading) {
    return <div className="landing-hero-actions" aria-hidden="true" style={{ minHeight: 92 }} />;
  }

  if (user) {
    const hasAccess = billing?.hasAccess === true;
    const showTrialCta = billing != null && !billing.hasAccess;

    return (
      <div className="landing-hero-actions">
        {hasAccess ? (
          <button
            type="button"
            className="landing-btn landing-btn-primary"
            onClick={() => void navigateWithCurtain("/home", "to-platform")}
          >
            Open platform
          </button>
        ) : null}
        {showTrialCta ? (
          <Link href="/pricing" className="landing-btn landing-btn-primary">
            Start 7-day free trial
          </Link>
        ) : null}
        {!hasAccess && !showTrialCta ? (
          <div className="landing-btn landing-btn-primary" aria-hidden="true" style={{ opacity: 0.4 }}>
            …
          </div>
        ) : null}
        <p className="landing-signed-as">Signed in as {user.name}</p>
      </div>
    );
  }

  return (
    <div className="landing-hero-actions">
      <Link href="/pricing" className="landing-btn landing-btn-primary">
        Start 7-day free trial
      </Link>
      <Link href="/login" className="landing-auth-alt">
        Sign in
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 8h10M9 4l4 4-4 4" />
        </svg>
      </Link>
    </div>
  );
}
