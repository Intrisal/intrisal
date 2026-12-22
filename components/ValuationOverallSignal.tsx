"use client";

import { valuationDisplayStatus } from "@/lib/valuationSignal";

export function ValuationOverallSignal({ evGap, peGap, loading }: {
  evGap: number | null;
  peGap: number | null;
  loading: boolean;
}) {
  const { label, side } = loading
    ? { label: "Loading valuation…", side: "unavailable" }
    : valuationDisplayStatus(evGap, peGap);
  const glow = side === "below" || side === "above";

  return (
    <div className="valuation-overall" data-side={side}>
      <p className="valuation-overall-kicker">Overall valuation</p>
      <div className="valuation-overall-row" role="status">
        <span className={glow ? "valuation-overall-label stock-status-glow" : "valuation-overall-label"}>
          {label}
          {glow && <span className="stock-status-shimmer" aria-hidden="true">{label}</span>}
        </span>
      </div>
    </div>
  );
}
