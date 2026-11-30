"use client";

import { fmt } from "@/lib/market";
import { overallValuationGap } from "@/lib/valuationSignal";

export function ValuationOverallSignal({
  evGap,
  peGap,
}: {
  evGap: number | null;
  peGap: number | null;
}) {
  const available = evGap != null && peGap != null && Number.isFinite(evGap) && Number.isFinite(peGap);

  const result = available ? overallValuationGap(evGap, peGap) : null;
  const side = result?.side ?? "unavailable";
  const glow = result != null && side !== "fair";

  return (
    <div className="valuation-overall" data-side={side} role="status" aria-live="polite">
      <p className="valuation-overall-kicker">Overall valuation</p>
      <div className="valuation-overall-row">
        {!result ? (
          <span className="valuation-overall-label">Unavailable</span>
        ) : glow ? (
          <span className="valuation-overall-label stock-status-glow">
            {result.label}
            <span className="stock-status-shimmer" aria-hidden="true">{result.label}</span>
          </span>
        ) : (
          <span className="valuation-overall-label">{result.label}</span>
        )}
        {result && <span className="valuation-badge valuation-overall-badge">
          {result.gap > 0 ? "+" : ""}
          {fmt(result.gap, 1)}%
        </span>}
      </div>
    </div>
  );
}
