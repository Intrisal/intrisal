"use client";

import dynamic from "next/dynamic";
import { useEffect, useState, type RefObject } from "react";
import type { InvestDraft } from "@/lib/holdingsActionPlan";

const InvestFlow = dynamic(() => import("./InvestFlow"), { ssr: false });

export type { InvestDraft };
export type InvestActions = {
  ownerId: string;
  onOpenTicker: (ticker: string) => void;
  onHoldings: (draft?: InvestDraft) => void;
};

export function InvestLauncher({ resume, reveal = true, ...actions }: InvestActions & { resume: RefObject<boolean>; reveal?: boolean }) {
  const [open, setOpen] = useState(false);
  const [due, setDue] = useState(false);
  const preferenceKey = `intrisal.invest.v1.${actions.ownerId}`;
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
  return <>
    <button
      type="button"
      className="home-invest-start"
      aria-haspopup="dialog"
      aria-expanded={open}
      data-pending={reveal ? undefined : "true"}
      data-reminder={due || undefined}
      disabled={!reveal}
      onClick={() => setOpen(true)}
    >
      {due ? "Review risk" : "Invest"}
    </button>
    {open && <InvestFlow {...actions} preferenceKey={preferenceKey}
      onClose={() => { setOpen(false); setDue(false); }}
      onOpenTicker={ticker => {
        resume.current = true;
        actions.onOpenTicker(ticker);
      }} />}
  </>;
}
