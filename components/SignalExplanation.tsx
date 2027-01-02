"use client";

import { useId, useState } from "react";
import { createPortal } from "react-dom";
import { MotionDialog } from "@/components/MotionDialog";
import { stockSignalClass, type SignalFactorAvailability, type StockSignal } from "@/lib/stockSignal";

const factors = [
  ["averages", "Moving averages (SMAs)", "Compares the price with its past averages when enough trading history is available."],
  ["valuation", "Current valuation", "Compares what investors pay today with the stock’s historical valuation."],
  ["roic", "Return on invested capital", "Looks at how much profit the business earns on the capital it uses."],
  ["revenue", "Revenue growth", "Looks at whether the company’s sales are growing."],
  ["businessRisk", "Business Model Risk", "Considers threats to how the company makes money, such as competitive pressure."],
  ["cyclicality", "Cyclicality", "Considers how sensitive the business is to cycles and where it appears to be in that cycle."],
] as const;

export function SignalExplanation({ ticker, isFund, signal, availability, riskOverride, cycleCap, loading }: {
  ticker: string;
  isFund: boolean;
  signal: StockSignal | null;
  availability?: SignalFactorAvailability;
  riskOverride?: boolean;
  cycleCap?: boolean;
  loading: boolean;
}) {
  const heading = useId();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const close = () => setOpen(false);

  return <>
    <button type="button" className="signal-explanation-trigger" aria-haspopup="dialog"
      onClick={() => { setMounted(true); setOpen(true); }}>Signal Guide</button>
    {mounted && createPortal(
      <MotionDialog open={open} onClose={close} onClosed={() => setMounted(false)} className="cmp signal-explanation" labelledBy={heading}>
        <div className="cmp-shell">
          <header className="cmp-top">
            <h2 id={heading}>Signal Guide</h2>
            <button type="button" aria-label="Close Signal Guide" onClick={close}>×</button>
          </header>
          <div className="signal-guide-summary">
            <div>
              <small>{isFund ? "Fund" : "Stock"} · {ticker}</small>
              <p>{isFund ? "This fund’s signal is based on price trends." : "See which inputs went into this rating."}</p>
            </div>
            <strong className={stockSignalClass(signal)}>{loading ? "Loading…" : signal ?? "Unavailable"}</strong>
          </div>
          <ul className="signal-explanation-factors">
            {(isFund ? factors.slice(0, 1) : factors).map(([key, title, description]) => {
              const applied = (key === "businessRisk" && riskOverride) || (key === "cyclicality" && cycleCap);
              const available = availability?.[key];
              const status = loading ? "Checking" : applied ? "Rule applied"
                : available === true ? "Included"
                : available === false ? "Unavailable" : signal ? "Unconfirmed" : "No rating";
              return <li key={key}>
                <h3>{title}</h3>
                <span className="signal-guide-status" data-status={status}>{status}</span>
                <p>{description}</p>
              </li>;
            })}
          </ul>
          <p>{signal
            ? "Included factors were supplied to the rating calculation. Unavailable factors had no usable input."
            : "No current rating has been published for this ticker."}</p>
        </div>
      </MotionDialog>,
      document.body,
    )}
  </>;
}
