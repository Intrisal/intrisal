"use client";

import { Inter, Newsreader } from "next/font/google";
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
import "./market-theme.css";
import "./market.css";
import "./home.css";
import "./research.css";

const headline = Newsreader({ subsets: ["latin"], weight: "400", variable: "--headline" });
const sans = Inter({ subsets: ["latin"], variable: "--sans" });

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
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (motion.matches || !("IntersectionObserver" in window)) return;

    // Keep the server-rendered page visible even if scripts load late or a visitor jumps to an anchor.
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        if (entry.boundingClientRect.top > 0) entry.target.classList.add("landing-arrival");
      }
    });
    const sections = [
      ".research-kicker", ".research-inner h2", ".research-lead", ".kpi-lab", ".company-financials article",
      ".profile-picker", ".risk-report", ".market-features h2", ".tool-index", ".screener .feature-sheet",
      ".replay-controls", ".replay-totals", ".replay-plot", ".replay-disclosure",
      ".learn-preview > div", ".market-close", ".market-footer",
    ];
    page.current?.querySelectorAll(sections.join(",")).forEach(element => observer.observe(element));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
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
  const action = pending ? "loading" : hasAccess ? "open" : user && (!billing || billing.trialUsed) ? "pricing" : "trial";

  return (
    <div ref={page} className={`market-page intrisal-home ${headline.variable} ${sans.variable}`} data-theme="dark" data-intro={intro}>
      <LandingTopbar user={user} billing={billing} />
      <main>
        <ResearchDemo>
          <LandingHeroActions action={action} />
        </ResearchDemo>
        <CompanyResearch />
        <RiskProfiles />
        <ToolExplorer />
        <SignalReplay />
        <LearnDemo />
        <section className="market-close">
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
