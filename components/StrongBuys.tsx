"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { AnimatedNumber, AnimatedPrice } from "@/components/AnimatedPrice";
import { BrandLogo } from "@/components/BrandLogo";
import { SignalDataWarning } from "@/components/SignalDataWarning";
import { fmt } from "@/lib/market";
import { stockSignalClass } from "@/lib/stockSignal";

const REFRESH_MS = 60_000;

type StrongBuySort = "undervalued" | "marketCap";

export type StrongBuyRow = {
  ticker: string;
  name: string;
  price: number | null;
  change: number | null;
  gap: number | null;
  label: string | null;
  marketCapBillions: number | null;
  caution: boolean;
};

let cachedRows: StrongBuyRow[] | null = null;

function sortStrongBuys(rows: StrongBuyRow[], sort: StrongBuySort) {
  return [...rows].sort((a, b) => {
    if (a.caution !== b.caution) return a.caution ? 1 : -1;
    if (sort === "marketCap") {
      if (a.marketCapBillions == null && b.marketCapBillions == null) return a.ticker.localeCompare(b.ticker);
      if (a.marketCapBillions == null) return 1;
      if (b.marketCapBillions == null) return -1;
      if (a.marketCapBillions !== b.marketCapBillions) return b.marketCapBillions - a.marketCapBillions;
      return a.ticker.localeCompare(b.ticker);
    }
    if (a.gap == null && b.gap == null) return a.ticker.localeCompare(b.ticker);
    if (a.gap == null) return 1;
    if (b.gap == null) return -1;
    if (a.gap !== b.gap) return a.gap - b.gap;
    return a.ticker.localeCompare(b.ticker);
  });
}

function formatMarketCap(billions: number) {
  if (billions >= 1000) return "$" + fmt(billions / 1000, 2) + "T";
  if (billions >= 100) return "$" + fmt(billions, 0) + "B";
  if (billions >= 10) return "$" + fmt(billions, 1) + "B";
  return "$" + fmt(billions, 2) + "B";
}

function GapPercent({ value }: { value: number }) {
  const sign = value > 0 ? "+" : value < 0 ? "-" : "";
  return <AnimatedNumber value={value} format={(shown) => sign + fmt(Math.abs(shown), 1) + "%"} />;
}

function BackChevron() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path
        d="M10.2 3.2 5.4 8l4.8 4.8"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function StrongBuysPanel({
  onSelect,
  onBack,
}: {
  onSelect: (ticker: string) => void;
  onBack: () => void;
}) {
  const [result, setResult] = useState(cachedRows);
  const [partial, setPartial] = useState<StrongBuyRow[]>([]);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<StrongBuySort>("marketCap");
  const hadCacheOnMount = useRef(cachedRows !== null);

  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    let retryTimer: number | undefined;
    async function refresh() {
      if (pending || document.hidden || controller.signal.aborted) return;
      pending = true;
      try {
        const response = await fetch("/api/signals/strong-buys", { signal: controller.signal });
        if (!response.ok || !response.body) throw new Error("Could not refresh Strong Buys");
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffered = "";
        let complete = false;
        try {
          while (!controller.signal.aborted) {
            const { value, done } = await reader.read();
            if (done) break;
            buffered += value;
            const lines = buffered.split("\n");
            buffered = lines.pop() ?? "";
            for (const line of lines) {
              const data = JSON.parse(line) as {
                rows: StrongBuyRow[]; tickerCount: number; scanned?: number; computedAt?: string; error?: string; retry?: boolean;
              };
              if (data.error) throw new Error(data.error);
              if (data.retry) {
                complete = true;
                window.clearTimeout(retryTimer);
                retryTimer = window.setTimeout(refresh, 3000);
              }
              if (data.computedAt) {
                complete = true;
                cachedRows = data.rows;
                setResult(data.rows);
                setError(null);
              } else if (cachedRows === null && data.scanned != null) {
                setPartial(data.rows);
                setProgress(Math.min(100, Math.round(data.scanned / Math.max(1, data.tickerCount) * 100)));
              }
            }
          }
        } finally {
          await reader.cancel().catch(() => {});
        }
        if (!complete && !controller.signal.aborted) throw new Error("Strong Buys response interrupted");
      } catch {
        if (!controller.signal.aborted) setError("Could not refresh Strong Buys");
      } finally {
        pending = false;
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.clearTimeout(retryTimer);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  const rows = useMemo(() => sortStrongBuys(result ?? partial, sort), [result, partial, sort]);
  const stillBootstrapping = result === null;

  const sortLabel = sort === "marketCap" ? "largest market cap first" : "most undervalued first";

  let cautionStarted = false;

  return (
    <article className="panel strong-buys-panel">
      <header className="strong-buys-head">
        <button type="button" className="strong-buys-back" onClick={onBack} aria-label="Go back">
          <BackChevron />
          <span>Back</span>
        </button>
        <div className="strong-buys-title">
          <h2>Strong Buys</h2>
          <p>
            {stillBootstrapping
              ? `Scanning the market · ${progress}%`
              : `${rows.length} name${rows.length === 1 ? "" : "s"} · ${sortLabel}`}
          </p>
        </div>
        <div className="strong-buys-sort" data-sort={sort} role="group" aria-label="Sort Strong Buys">
          <button
            type="button"
            className={sort === "marketCap" ? "is-active" : undefined}
            aria-pressed={sort === "marketCap"}
            onClick={() => setSort("marketCap")}
          >
            Market cap
          </button>
          <button
            type="button"
            className={sort === "undervalued" ? "is-active" : undefined}
            aria-pressed={sort === "undervalued"}
            onClick={() => setSort("undervalued")}
          >
            Undervalued
          </button>
        </div>
      </header>

      {stillBootstrapping ? (
        <div className="strong-buys-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
          <span style={{ width: `${progress}%` }} />
        </div>
      ) : null}

      {error && !rows.length ? (
        <p className="strong-buys-empty" role="alert">{error}</p>
      ) : null}
      {error && rows.length ? (
        <p className="strong-buys-partial" role="status">
          Refresh delayed · showing the last available results
        </p>
      ) : null}
      {!rows.length && stillBootstrapping && !error ? (
        <p className="strong-buys-empty" role="status">Looking for Strong Buys…</p>
      ) : !rows.length && !error ? (
        <p className="strong-buys-empty">No Strong Buys in the current universe.</p>
      ) : rows.length ? (
        <ul className="strong-buys-list">
          {rows.map((row, index) => {
            const showCautionHeading = row.caution && !cautionStarted;
            if (row.caution) cautionStarted = true;
            return (
              <li key={row.ticker}>
                {showCautionHeading ? (
                  <p className="strong-buys-divider">Includes caution · incomplete revenue or valuation</p>
                ) : null}
                <button
                  type="button"
                  className={"strong-buys-row" + (row.caution ? " is-caution" : "") + (hadCacheOnMount.current ? " is-cached" : "")}
                  style={{ "--sb-delay": `${Math.min(index, 12) * 28}ms` } as CSSProperties}
                  onClick={() => onSelect(row.ticker)}
                >
                  <span className="strong-buys-logo" aria-hidden="true">
                    <BrandLogo tk={row.ticker} />
                  </span>
                  <span className="strong-buys-identity">
                    <strong>{row.ticker}</strong>
                    <small>{row.name}</small>
                  </span>
                  <span className={"strong-buys-signal " + (stockSignalClass("Strong Buy") ?? "")}>
                    <span className="stock-signal-row">
                      Strong Buy
                      {row.caution ? <SignalDataWarning /> : null}
                    </span>
                  </span>
                  <span className="strong-buys-value" data-side={row.gap == null ? undefined : row.gap < -10 ? "below" : row.gap > 10 ? "above" : "fair"}>
                    {sort === "marketCap" ? (
                      row.marketCapBillions != null ? (
                        <>
                          <strong>{formatMarketCap(row.marketCapBillions)}</strong>
                          {row.label && row.gap != null ? (
                            <small>{row.label} · <GapPercent value={row.gap} /></small>
                          ) : (
                            <small className="strong-buys-muted">No valuation</small>
                          )}
                        </>
                      ) : (
                        <small className="strong-buys-muted">No market cap</small>
                      )
                    ) : row.label && row.gap != null ? (
                      <>
                        <strong>{row.label}</strong>
                        <small><GapPercent value={row.gap} /></small>
                      </>
                    ) : (
                      <small className="strong-buys-muted">No valuation</small>
                    )}
                  </span>
                  <span className="strong-buys-price">
                    {row.price != null ? (
                      <>
                        <AnimatedPrice price={row.price} />
                        {row.change != null ? (
                          <small className={row.change >= 0 ? "chg-up" : "chg-dn"}>
                            {row.change >= 0 ? "+" : ""}{fmt(row.change, 2)}%
                          </small>
                        ) : null}
                      </>
                    ) : (
                      <small className="strong-buys-muted">—</small>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </article>
  );
}
