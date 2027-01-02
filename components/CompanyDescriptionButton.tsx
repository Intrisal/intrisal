"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import { MotionSettings } from "@/components/MotionSettings";
import { MENU_MOTION } from "@/components/StockChartMotion";
import { displayCompanyName } from "@/lib/market";

type DescriptionResult = {
  ticker: string;
  name: string;
  description: string | null;
};

export function CompanyDescriptionButton({ ticker }: { ticker: string }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [profile, setProfile] = useState<DescriptionResult | null>(null);
  const [failed, setFailed] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const displayName = displayCompanyName(ticker, profile?.name);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        if (root.current?.contains(document.activeElement)) trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (!next || profile?.ticker === ticker || loading) return;
    setLoading(true);
    setFailed(false);
    try {
      // no-store so pronoun/name cleanup changes are not stuck behind an old browser cache.
      const response = await fetch(`/api/stock/${encodeURIComponent(ticker)}/description`, { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load company description");
      const payload = await response.json() as DescriptionResult;
      setProfile(payload);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="company-description-control" ref={root}>
      <button
        className="company-description-toggle"
        ref={trigger}
        type="button"
        aria-label={`Company description for ${ticker}`}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => void toggle()}
      >i</button>
      <MotionSettings>
      <AnimatePresence>
        {open && <motion.section key="description" {...MENU_MOTION} className="company-description-popover" id={panelId} aria-label="Company description" role="dialog"
          data-open>
          <div className="company-description-popover-head">
            <strong>{displayName}</strong>
            <button type="button" className="company-description-popover-close" aria-label="Close company description" onClick={() => {
              setOpen(false);
              trigger.current?.focus();
            }}>×</button>
          </div>
          {loading ? <p className="company-description-status" role="status">Loading description…</p>
            : failed ? <p className="company-description-status">Description couldn’t be loaded. Try again.</p>
              : profile?.description ? <p>{profile.description}</p>
                : <p className="company-description-status">Company description unavailable.</p>}
        </motion.section>}
      </AnimatePresence>
      </MotionSettings>
    </div>
  );
}
