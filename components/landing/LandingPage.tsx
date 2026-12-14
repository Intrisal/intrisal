"use client";

import Lenis from "lenis";
import { useEffect } from "react";
import { useSessionUser } from "@/lib/useSessionUser";
import Link from "next/link";
import { LandingHeroActions } from "./LandingHeroActions";
import { LandingTopbar } from "./LandingTopbar";
import { ResearchDemo, Screener, Portfolio, EncryptedHoldings, LearnDemo } from "./LandingDemos";
import { useLandingBilling } from "./useLandingBilling";
import "lenis/dist/lenis.css";
import "./market-theme.css";
import "./market.css";

export function LandingPage() {
  const { user, loading } = useSessionUser({ reuseResolvedSession: true });
  const billing = useLandingBilling(user?.id);

  useEffect(() => {
    const lenis = new Lenis({
      autoRaf: true,
      stopInertiaOnNavigate: true,
    });

    return () => lenis.destroy();
  }, []);

  useEffect(() => {
    const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    const { hash, pathname, search } = window.location;
    if (navigation?.type !== "reload" || hash !== "#graph-analysis") return;

    // Keep the demo anchor usable from links, but start at the hero on refresh.
    window.history.replaceState(window.history.state, "", pathname + search);
    const scrollToHero = () => window.scrollTo({ top: 0, behavior: "instant" });
    scrollToHero();
    window.addEventListener("pageshow", scrollToHero, { once: true });
    return () => window.removeEventListener("pageshow", scrollToHero);
  }, []);

  const hasAccess = billing?.hasAccess === true;
  const pending = loading || (!!user && billing === undefined);
  const action = pending ? "loading" : hasAccess ? "open" : user && (!billing || billing.trialUsed) ? "pricing" : "trial";

  return (
    <div className="market-page" data-theme="dark">
      <LandingTopbar user={user} billing={billing} />
      <main>
        <ResearchDemo>
          <LandingHeroActions action={action} />
        </ResearchDemo>
        <div className="market-features" id="features">
          <Screener />
          <Portfolio />
          <EncryptedHoldings />
          <LearnDemo />
        </div>
        <section className="market-close">
          <h2>Ready to research <em>your next stock?</em></h2>
          <LandingHeroActions action={action} closing />
        </section>
      </main>
      <footer className="market-footer">
        <Link href="/" className="market-brand">Intrisal</Link>
        <p>Sample data for illustration. Intrisal provides educational tools, not investment advice.</p>
        <nav aria-label="Legal">
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
        </nav>
      </footer>
    </div>
  );
}
