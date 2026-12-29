"use client";

import { useCallback, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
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
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const bindDialog = useCallback((node: HTMLDialogElement | null) => {
    dialog.current = node;
    if (!node || node.open) return;
    // A modal dialog would make the walkthrough controls inert.
    if (document.querySelector(".walkthrough-layer")) node.show();
    else node.showModal();
  }, []);

  function close() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) dialog.current?.close();
    else setClosing(true);
  }

  return <>
    <button type="button" className="signal-explanation-trigger" aria-haspopup="dialog"
      onClick={() => setOpen(true)}>Signal Guide</button>
    {open && createPortal(
      <dialog ref={bindDialog} className="cmp signal-explanation" aria-labelledby={heading} data-closing={closing}
        onCancel={event => { event.preventDefault(); close(); }}
        onClose={() => { setOpen(false); setClosing(false); }}
        onAnimationEnd={event => {
          if (closing && event.target === event.currentTarget && event.animationName === "cmp-exit") dialog.current?.close();
        }}
        onClick={event => { if (event.target === event.currentTarget) close(); }}>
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
      </dialog>,
      document.body,
    )}
  </>;
}
