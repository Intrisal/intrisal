"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type RefObject } from "react";
import type { InvestDraft } from "@/lib/holdingsActionPlan";

const InvestFlow = dynamic(() => import("./InvestFlow"), { ssr: false });

export type { InvestDraft };
export type InvestActions = {
  ownerId: string;
  onOpenTicker: (ticker: string) => void;
  onHoldings: (draft?: InvestDraft) => void;
};

function motionReduced() {
  return document.documentElement.dataset.reduced === "true"
    || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function InvestLauncher({ resume, reveal = true, onOpen, ...actions }: InvestActions & {
  resume: RefObject<boolean>;
  reveal?: boolean;
  onOpen?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [due, setDue] = useState(false);
  const [pulse, setPulse] = useState<"open" | "close" | null>(null);
  const pulseTimer = useRef<number | null>(null);
  const preferenceKey = `intrisal.invest.v1.${actions.ownerId}`;
  useEffect(() => {
    void import("./InvestFlow");
  }, []);
  useEffect(() => {
    if (resume.current) {
      resume.current = false;
      setOpen(true);
    }
    try {
      const review = Number(localStorage.getItem(preferenceKey + ".review"));
      setDue(review > 0 && review <= Date.now());
    } catch { /* Storage is not required for discovery. */ }
  }, [resume, preferenceKey]);
  useEffect(() => () => {
    if (pulseTimer.current !== null) window.clearTimeout(pulseTimer.current);
  }, []);
  function playPulse(kind: "open" | "close") {
    if (motionReduced()) return;
    if (pulseTimer.current !== null) window.clearTimeout(pulseTimer.current);
    setPulse(kind);
    pulseTimer.current = window.setTimeout(() => {
      setPulse(null);
      pulseTimer.current = null;
    }, kind === "open" ? 280 : 320);
  }
  return <>
    <button
      type="button"
      className="home-invest-start"
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label={due ? "Invest: weekly risk review is due" : "Invest: plan a deposit"}
      data-tooltip={due ? "Weekly risk review is due" : "Plan a new deposit"}
      data-pending={reveal ? undefined : "true"}
      data-reminder={due || undefined}
      data-pulse={pulse || undefined}
      disabled={!reveal}
      onClick={() => {
        onOpen?.();
        playPulse("open");
        setOpen(true);
      }}
    >
      <span className="invest-coin-face" aria-hidden="true">
        <svg viewBox="0 0 16 16" fill="none">
          <path d="M8 2.2v11.6" />
          <path d="M10.9 5.1C10.5 4.1 9.4 3.6 8 3.6c-1.7 0-2.9.8-2.9 2.1 0 1.4 1.2 1.9 2.9 2.3s3 .9 3 2.3c0 1.3-1.3 2.1-3 2.1-1.5 0-2.7-.6-3.1-1.7" />
        </svg>
      </span>
    </button>
    {open && <InvestFlow {...actions} preferenceKey={preferenceKey}
      onClose={() => { setOpen(false); setDue(false); playPulse("close"); }}
      onOpenTicker={ticker => {
        resume.current = true;
        actions.onOpenTicker(ticker);
      }} />}
  </>;
}
