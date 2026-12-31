"use client";

import { valuationDisplayStatus } from "@/lib/valuationSignal";

const LOW_TRAILING_PE = 18;
const HIGH_TRAILING_PE = 35;

export function ValuationOverallSignal({ ticker, trailingPe, evGap, peGap, loading }: {
  ticker: string;
  trailingPe: number | null;
  evGap: number | null;
  peGap: number | null;
  loading: boolean;
}) {
  const { label, side } = loading
    ? { label: "Loading valuation…", side: "unavailable" }
    : valuationDisplayStatus(evGap, peGap);
  const glow = side === "below" || side === "above";
  const pe = !loading && trailingPe !== null && Number.isFinite(trailingPe) && trailingPe > 0
    ? trailingPe : null;
  const lowPe = pe !== null && pe < LOW_TRAILING_PE;

  return (
    <div className="valuation-overall" data-side={side}>
      <p className="valuation-overall-kicker">Overall valuation</p>
      <div className="valuation-overall-row" role="status">
        <span className={glow ? "valuation-overall-label stock-status-glow" : "valuation-overall-label"}>
          {label}
          {glow && <span className="stock-status-shimmer" aria-hidden="true">{label}</span>}
        </span>
      </div>
      {pe !== null && (lowPe || pe > HIGH_TRAILING_PE) && (
        <details className="valuation-premium" data-pe={lowPe ? "low" : "high"}>
          <summary>
            <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M4 16V12M10 16V8M16 16V4" />
            </svg>
            {ticker} · {lowPe ? "Low" : "High"} P/E · {pe.toFixed(1)}×
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="m4 6 4 4 4-4" />
            </svg>
          </summary>
          <div className="valuation-premium-guide">
            <div>
              <strong>{lowPe ? "Why the price could increase" : "Why investors pay more"}</strong>
              {lowPe
                ? `If ${ticker}’s earnings grow faster than investors expected or risks to the business fade, investors could quickly start paying more for each dollar of earnings. This rapid multiple expansion could push the share price up significantly.`
                : `A high P/E means investors see ${ticker} as a high-quality business with a lasting edge over competitors and expect profits to grow faster than average.`}
            </div>
            <div>
              <strong>{lowPe ? "Why investors are paying less" : "Why the price could drop"}</strong>
              {lowPe
                ? `${ticker}’s earnings could be growing slower than the market average, or investors see risks to the company’s business model, future profits, or both.`
                : `Investors already expect strong growth. Even if profits rise, ${ticker} shares could fall sharply if growth slows or the company forecasts weaker earnings than investors expected.`}
            </div>
          </div>
        </details>
      )}
    </div>
  );
}
