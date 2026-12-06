"use client";

import Lenis from "lenis";
import { useEffect, useLayoutEffect, useState } from "react";
import { LandingClose, LandingDemos } from "@/components/landing/LandingDemos";
import { LandingHeroActions } from "@/components/landing/LandingHeroActions";
import { LandingTopbar } from "@/components/landing/LandingTopbar";
import { decideLandingSky, LANDING_INTRO_MS, SKY_PAN_MS } from "@/components/landing/intro";
import { WordmarkIntro } from "@/components/landing/WordmarkIntro";
import "lenis/dist/lenis.css";
import "@/components/landing/landing.css";
import "@/components/landing/pricing.css";

type SkyMode = "pending" | "intro" | "pan-left";

/**
 * Public Intrisal landing — a brand-first hero, then
 * demos sampled from the platform. Product dashboard files stay untouched; app lives at /home.
 */
export function LandingPage() {
  const [ready, setReady] = useState(false);
  const [skyMode, setSkyMode] = useState<SkyMode>("pending");

  useEffect(() => {
    const lenis = new Lenis({
      autoRaf: true,
      anchors: true,
      stopInertiaOnNavigate: true,
    });

    return () => lenis.destroy();
  }, []);

  useLayoutEffect(() => {
    // Cached decision survives Strict Mode remount — prevents back→twirl.
    setSkyMode(decideLandingSky());
  }, []);

  useEffect(() => {
    if (skyMode === "pending") return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setReady(true);
      return;
    }
    const wait = skyMode === "pan-left" ? SKY_PAN_MS : LANDING_INTRO_MS;
    const timer = window.setTimeout(() => setReady(true), wait);
    return () => window.clearTimeout(timer);
  }, [skyMode]);

  // Pending / pan returns must not park the brand large — that caused the choppy shrink.
  const skipIntro = skyMode !== "intro";

  return (
    <div
      className={
        "landing landing-home" +
        (skyMode === "pending" ? " is-sky-hold" : "") +
        (skyMode === "intro" ? " is-sky-intro" : "") +
        (skyMode === "pan-left" ? " is-sky-pan-left" : "") +
        (ready ? " is-ready" : "")
      }
      data-theme="dark"
    >
      <div className="landing-blue-backdrop" aria-hidden="true" />
      <LandingTopbar />
      <div className="landing-scroll">
        <main>
          <section className="landing-hero" aria-label="Intrisal">
            <div className="landing-hero-inner">
              <WordmarkIntro ready={ready} skipIntro={skipIntro} />
              <div className="landing-hero-rest">
                <h2 className="landing-headline">Explore rule-based research signals.</h2>
                <p className="landing-support">
                  Watchlists, signal screener, and portfolio tracking, kept readable.
                </p>
                <LandingHeroActions />
              </div>
            </div>
            <a className="landing-scroll-cue" href="#graph-analysis">
              <span>See it work</span>
              <i aria-hidden="true" />
            </a>
          </section>
          <LandingDemos />
        </main>
        <LandingClose />
      </div>
    </div>
  );
}
