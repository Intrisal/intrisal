"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { BrandLogo } from "@/components/BrandLogo";
import { BellIcon } from "@/components/Icons";
import { ALERT_SIGNALS } from "@/lib/signalAlerts";
import { stockSignalClass, type StockSignal } from "@/lib/stockSignal";
import { usePresence } from "@/lib/usePresence";

const SHORT_SIGNAL: Record<StockSignal, string> = {
  "Strong Buy": "Strong Buy",
  Buy: "Buy",
  Hold: "Hold",
  Sell: "Sell",
};

export function SignalAlertButton({
  ticker,
  companyName,
  activeSignals,
  onSave,
  variant = "pill",
  disabled = false,
}: {
  ticker: string;
  companyName?: string;
  activeSignals: StockSignal[];
  onSave: (signals: StockSignal[]) => void;
  variant?: "pill" | "icon" | "chip";
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { mounted, closing } = usePresence(open, 170);
  const [draft, setDraft] = useState<StockSignal[]>(activeSignals);
  const hasAlert = activeSignals.length > 0;
  const leadSignal = activeSignals[0];

  useEffect(() => {
    if (open) setDraft(activeSignals);
  }, [open, activeSignals]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  function toggleSignal(sig: StockSignal) {
    setDraft((prev) =>
      prev.includes(sig)
        ? prev.filter((s) => s !== sig)
        : ALERT_SIGNALS.filter((s) => prev.includes(s) || s === sig),
    );
  }

  function handleSave() {
    onSave(draft);
    setOpen(false);
  }

  function handleClear() {
    onSave([]);
    setOpen(false);
  }

  const label = hasAlert
    ? `Alert active for ${ticker}: ${activeSignals.join(", ")}`
    : `Set signal alert for ${ticker}`;

  const className =
    variant === "chip"
      ? "watch-alert-chip" +
        (hasAlert ? " is-active" : "") +
        (leadSignal ? " " + (stockSignalClass(leadSignal) ?? "") : "")
      : variant === "icon"
        ? "watch-alert-btn" + (hasAlert ? " is-active" : "")
        : "stock-alert-button" + (hasAlert ? " is-active" : "");

  return (
    <>
      <button
        type="button"
        className={className}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={label}
        data-tooltip={label}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        <BellIcon filled={hasAlert} />
        {variant === "pill" && (
          <span>{hasAlert ? `Alert (${activeSignals.length})` : "Alert"}</span>
        )}
        {variant === "chip" && (
          <span className="watch-alert-chip-label">
            {hasAlert
              ? activeSignals.length === 1
                ? SHORT_SIGNAL[activeSignals[0]!]
                : activeSignals.length === 2
                  ? activeSignals.map((s) => SHORT_SIGNAL[s]).join(" · ")
                  : `${activeSignals.length} signals`
              : "Set alert"}
          </span>
        )}
      </button>

      {mounted && typeof document !== "undefined"
        ? createPortal(
            <div
              className={"alert-modal-backdrop" + (closing ? " is-closing" : "")}
              role="dialog"
              aria-modal="true"
              aria-label={`Signal alert for ${ticker}`}
              onClick={(e) => {
                if (e.target === e.currentTarget) setOpen(false);
              }}
            >
              <div className="alert-modal">
                <header className="alert-modal-head">
                  <div className="alert-modal-title">
                    <span className="watch-card-logo" aria-hidden="true">
                      <BrandLogo tk={ticker} />
                    </span>
                    <div>
                      <h3>
                        {ticker} <span className="alert-modal-sep" aria-hidden="true">|</span> Signal Alert
                      </h3>
                      {companyName && <p>{companyName}</p>}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="sim-receipt-close"
                    onClick={() => setOpen(false)}
                    aria-label="Close"
                  >
                    ×
                  </button>
                </header>

                <p className="alert-modal-sub">
                  Notify me when <b>{ticker}</b> hits any of these signals:
                </p>

                <div className="alert-signal-grid" role="group" aria-label="Choose signals">
                  {ALERT_SIGNALS.map((sig) => {
                    const selected = draft.includes(sig);
                    return (
                      <button
                        key={sig}
                        type="button"
                        className={
                          "alert-signal-pill " +
                          stockSignalClass(sig) +
                          (selected ? " is-selected" : "")
                        }
                        aria-pressed={selected}
                        onClick={() => toggleSignal(sig)}
                      >
                        <span className="alert-signal-check" aria-hidden="true">
                          {selected ? "✓" : ""}
                        </span>
                        <span>{sig}</span>
                      </button>
                    );
                  })}
                </div>

                <footer className="alert-modal-actions">
                  {hasAlert ? (
                    <button
                      type="button"
                      className="sim-receipt-btn"
                      onClick={handleClear}
                    >
                      Clear alert
                    </button>
                  ) : (
                    <span />
                  )}
                  <div className="alert-modal-right">
                    <button
                      type="button"
                      className="sim-receipt-btn"
                      onClick={() => setOpen(false)}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="sim-receipt-btn is-primary"
                      onClick={handleSave}
                    >
                      {draft.length ? "Save alert" : "Remove alert"}
                    </button>
                  </div>
                </footer>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
