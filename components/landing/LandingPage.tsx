"use client";

import Lenis from "lenis";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSessionUser } from "@/lib/useSessionUser";
import Link from "next/link";
import { LandingHeroActions } from "./LandingHeroActions";
import { LandingTopbar } from "./LandingTopbar";
import { ResearchDemo, ToolExplorer, LearnDemo } from "./LandingDemos";
import { CompanyResearch, RiskProfiles, SignalReplay } from "./LandingResearch";
import { useLandingBilling } from "./useLandingBilling";
import "lenis/dist/lenis.css";
import { headline, sans } from "./publicFonts";
import "./market.css";
import "./home.css";
import "./research.css";
import "./riskSection.css";
import "./signalReel.css";

export function LandingPage() {
  const page = useRef<HTMLDivElement>(null);
  const [intro, setIntro] = useState<"waiting" | "playing" | "done" | "skip">("waiting");
  const { user, loading } = useSessionUser({ reuseResolvedSession: true });
  const billing = useLandingBilling(user?.id);

  const pending = loading || (!!user && billing === undefined);
  useLayoutEffect(() => {
    if (intro !== "waiting") return;
    const start = () => setIntro("playing");
    if (!pending) return start();
    // Never block the page on a slow session lookup.
    const timer = window.setTimeout(start, 900);
    return () => clearTimeout(timer);
  }, [intro, pending]);

  useLayoutEffect(() => {
    const root = page.current!;
    const target = root.querySelector<HTMLElement>(".market-nav .market-brand span")!;
    const mark = target.querySelector<HTMLElement>(".nav-wordmark")!;
    if (intro === "done" || intro === "skip") return;
    const finish = () => setIntro("skip");
    if (location.hash || window.scrollY || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finish();
      return;
    }
    // Account resolution and web fonts can move the destination during the entrance.
    const align = () => {
      const rect = target.getBoundingClientRect();
      const size = Math.min(68, Math.max(42, innerWidth * .07));
      mark.style.setProperty("--start-x", innerWidth / 2 - rect.left - rect.width / 2 + "px");
      mark.style.setProperty("--start-y", innerHeight / 2 - rect.top - rect.height / 2 + "px");
      mark.style.setProperty("--start-scale", String(size / parseFloat(getComputedStyle(mark).fontSize)));
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(target);
    observer.observe(target.closest(".market-nav")!);
    const complete = () => setIntro("done");
    mark.addEventListener("animationend", complete);
    const timer = window.setTimeout(complete, 2000);
    const events = ["scroll", "pointerdown", "keydown", "resize"];
    events.forEach(event => window.addEventListener(event, finish, { once: true }));
    return () => {
      observer.disconnect();
      mark.removeEventListener("animationend", complete);
      clearTimeout(timer);
      events.forEach(event => window.removeEventListener(event, finish));
    };
  }, [intro, user, billing]);

  useEffect(() => {
    const root = page.current;
    if (!root || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const lenis = new Lenis({
      autoRaf: true,
      stopInertiaOnNavigate: true,
    });

    let cancelled = false;
    let stopMotion: (() => void) | undefined;
    void import("./landingMotion").then(({ startLandingMotion }) => {
      if (!cancelled) stopMotion = startLandingMotion(root, lenis);
    }).catch(() => {
      // The full page remains visible if the optional animation chunk fails.
    });
    return () => {
      cancelled = true;
      stopMotion?.();
      lenis.destroy();
    };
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
  const action = pending ? "loading" : hasAccess ? "open" : user && (!billing || billing.trialUsed) ? "pricing" : "trial";

  return (
    <div ref={page} className={`market-page intrisal-home ${headline.variable} ${sans.variable}`} data-theme="dark" data-intro={intro}>
      <LandingTopbar user={user} billing={billing} />
      <main>
        <ResearchDemo>
          <LandingHeroActions action={action} />
        </ResearchDemo>
        <SignalReplay />
        <CompanyResearch />
        <RiskProfiles />
        <ToolExplorer />
        <LearnDemo />
        <section id="get-started" className="market-close">
          <svg className="closing-trace" aria-hidden="true" viewBox="0 0 1440 360" preserveAspectRatio="none">
            {Array.from({ length: 9 }, (_, i) => (
              <path key={i} pathLength="1" strokeDasharray="1"
                d={`M-10 ${265 + i * 9} C230 ${80 - i * 12} 300 ${335 + i * 6} 580 260 S980 ${350 - i * 22} 1130 178 S1340 ${149 + i * 16} 1450 20`} />
            ))}
          </svg>
          <h2>What will you research first?</h2>
          <LandingHeroActions action={action} closing />
        </section>
      </main>
      <footer className="market-footer">
        <Link href="/" className="market-brand">Intrisal</Link>
        <p>For educational use only. Simulations and past performance do not predict future results.</p>
        <nav aria-label="Legal">
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
        </nav>
      </footer>
    </div>
  );
}
