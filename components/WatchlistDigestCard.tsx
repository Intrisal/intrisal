"use client";

import { useEffect, useRef, useState, type AnimationEvent, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { WatchlistDigest } from "@/lib/watchlistDigest";
import { stockSignalClass } from "@/lib/stockSignal";

function formatChangeDate(date: string) {
  const parsed = Date.parse(date + "T00:00:00Z");
  if (!Number.isFinite(parsed)) return date;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(parsed));
}

function daysAgoIso(days: number) {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
}

const DEMO_DIGEST: WatchlistDigest = {
  sinceDate: daysAgoIso(7),
  untilDate: daysAgoIso(0),
  tickerCount: 8,
  quietWeek: false,
  changes: [
    { ticker: "AAPL", name: "Apple", date: daysAgoIso(2), from: "Hold", to: "Buy", reasons: ["The stock fell below a moving average."] },
    { ticker: "MSFT", name: "Microsoft", date: daysAgoIso(3), from: "Buy", to: "Strong Buy", reasons: ["The stock became undervalued."] },
    { ticker: "GOOG", name: "Google", date: daysAgoIso(5), from: "Buy", to: "Hold", reasons: ["The stock became overvalued."] },
  ],
  currentSignals: [],
};

export function WatchlistDigestCard({
  onOpenTicker,
  onOpenWatchlist,
  onSettled,
  sandbox = false,
}: {
  onOpenTicker: (ticker: string) => void;
  onOpenWatchlist: () => void;
  onSettled?: () => void;
  sandbox?: boolean;
}) {
  const [digest, setDigest] = useState<WatchlistDigest | null>(sandbox ? DEMO_DIGEST : null);
  const [loading, setLoading] = useState(!sandbox);
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const onSettledRef = useRef(onSettled);
  onSettledRef.current = onSettled;

  function loadDigest(showSpinner: boolean) {
    if (sandbox) {
      setDigest(DEMO_DIGEST);
      setLoading(false);
      return;
    }
    if (showSpinner) setLoading(true);
    return fetch("/api/digest/watchlist", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: WatchlistDigest | null) => {
        setDigest(data);
      })
      .catch(() => {
        if (showSpinner) setDigest(null);
      })
      .finally(() => {
        if (showSpinner) setLoading(false);
      });
  }

  useEffect(() => {
    if (sandbox) {
      setDigest(DEMO_DIGEST);
      setLoading(false);
      onSettledRef.current?.();
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetch("/api/digest/watchlist", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: WatchlistDigest | null) => {
        if (!cancelled) setDigest(data);
      })
      .catch(() => {
        if (!cancelled) setDigest(null);
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
          onSettledRef.current?.();
        }
      });
    return () => {
      cancelled = true;
    };
  }, [sandbox]);

  useEffect(() => {
    if (sandbox) return;
    setClosing(false);
    setOpen(false);
  }, [sandbox]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(ev: KeyboardEvent) {
      if (ev.key === "Escape") requestClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, closing]);

  function requestClose() {
    if (!open || closing) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setOpen(false);
      return;
    }
    setClosing(true);
  }

  function onPanelAnimationEnd(ev: AnimationEvent<HTMLElement>) {
    if (ev.target !== ev.currentTarget) return;
    if (!closing) return;
    setOpen(false);
    setClosing(false);
  }

  function openPanel() {
    setClosing(false);
    setOpen(true);
    // Read the latest recorded signal changes when the panel opens.
    void loadDigest(false);
  }

  if (loading || !digest || digest.tickerCount === 0) return null;

  const rows = digest.quietWeek ? [] : digest.changes.slice(0, 8);
  const count = digest.changes.length;

  return (
    <>
      <button
        type="button"
        className="watchlist-digest-launch"
        onClick={openPanel}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        Weekly Digest
      </button>

      {open ? createPortal(
        <div
          className={"watchlist-digest-overlay" + (closing ? " is-closing" : "")}
          role="dialog"
          aria-modal="true"
          aria-labelledby="watchlist-digest-title"
          onAnimationEnd={onPanelAnimationEnd}
        >
          <div className="watchlist-digest-panel">
            <header className="watchlist-digest-panel-head">
              <button
                type="button"
                className="watchlist-digest-back"
                onClick={requestClose}
                aria-label="Back to home"
              >
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M13 8H3M7 4 3 8l4 4" />
                </svg>
                Back
              </button>
              <div className="watchlist-digest-panel-titles">
                <p className="watchlist-digest-kicker">This week</p>
                <h2 id="watchlist-digest-title" className="watchlist-digest-title">
                  {digest.quietWeek
                    ? "No signal changes"
                    : `${count} signal change${count === 1 ? "" : "s"}`}
                </h2>
                <p className="watchlist-digest-sub">
                  {digest.quietWeek
                    ? "Your watched names held steady over the last 7 days."
                    : "Rule-based rating flips on names you already watch."}
                </p>
              </div>
            </header>

            {rows.length ? (
              <ul className="watchlist-digest-list">
                {rows.map((row, index) => (
                  <li
                    key={`${row.ticker}-${row.date}-${row.from}-${row.to}`}
                    style={{ "--digest-i": index } as CSSProperties}
                  >
                    <button
                      type="button"
                      className="watchlist-digest-row"
                      onClick={() => {
                        requestClose();
                        window.setTimeout(() => onOpenTicker(row.ticker), 220);
                      }}
                    >
                      <span className="watchlist-digest-ticker">{row.ticker}</span>
                      <span className="watchlist-digest-signals">
                        <span className={"watchlist-digest-signal " + (stockSignalClass(row.from) ?? "")}>
                          {row.from}
                        </span>
                        <span className="watchlist-digest-arrow" aria-hidden="true">
                          →
                        </span>
                        <span className={"watchlist-digest-signal " + (stockSignalClass(row.to) ?? "")}>
                          {row.to}
                        </span>
                      </span>
                      <span className="watchlist-digest-date">{formatChangeDate(row.date)}</span>
                      <span className="watchlist-digest-reason">{row.reasons.join(" ")}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="watchlist-digest-quiet">
                <p>No flips this week. Open a watched name anytime for the latest research signal.</p>
              </div>
            )}

            <button
              type="button"
              className="watchlist-digest-btn"
              onClick={() => {
                requestClose();
                window.setTimeout(() => onOpenWatchlist(), 220);
              }}
            >
              Open full watchlist
            </button>
          </div>
        </div>,
        document.body,
      ) : null}
    </>
  );
}
