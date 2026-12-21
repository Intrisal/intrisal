"use client";

import { useEffect, useId, useRef, useState } from "react";
import { displayCompanyName } from "@/lib/market";

type DescriptionResult = {
  ticker: string;
  name: string;
  description: string | null;
  source: string | null;
  form: string | null;
  asOf: string | null;
};

function isSecSource(source: string) {
  return /^https:\/\/(?:[^./]+\.)*sec\.gov(?:[/:?#]|$)/i.test(source);
}

export function CompanyDescriptionButton({ ticker, isFund }: { ticker: string; isFund: boolean }) {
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
        aria-controls={panelId}
        onClick={() => void toggle()}
      >i</button>
        <section className="company-description-popover" id={panelId} aria-label="Company description" role="dialog"
          data-open={open} inert={!open}>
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
          {!isFund && profile?.source && !isSecSource(profile.source) && (
            <a href={profile.source} target="_blank" rel="noreferrer">
              Source{profile.form ? ` · ${profile.form}` : ""}{profile.asOf ? ` · ${new Date(profile.asOf + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" })}` : ""}
            </a>
          )}
        </section>
    </div>
  );
}
