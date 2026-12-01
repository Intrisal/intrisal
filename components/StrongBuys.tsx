"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { AnimatedNumber, AnimatedPrice } from "@/components/AnimatedPrice";
import { BrandLogo } from "@/components/BrandLogo";
import { SignalDataWarning } from "@/components/SignalDataWarning";
import type { CompanySnapshot } from "@/lib/companyData";
import { trailingGrowth } from "@/lib/fiscalQuarter";
import { displayCompanyName, fmt } from "@/lib/market";
import { stockSignalClass } from "@/lib/stockSignal";

/** Small enough that /api/fundamentals watchlist batches finish under serverless limits. */
const CHUNK = 25;
const CONCURRENCY = 2;
const CHUNK_RETRIES = 3;
const SWEEP_ROUNDS = 3;
/** After the first fill, re-check current members for exits. */
const MEMBER_REFRESH_MS = 60_000;
/** Full-universe pass for new Strong Buys (joins). */
const UNIVERSE_REFRESH_MS = 5 * 60_000;
/** Bump to invalidate in-memory cache when row shape changes. */
const CACHE_VERSION = 3;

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

/** Survives leaving / revisiting Strong Buys inside the mounted Dashboard shell. */
const strongBuysCache: {
  version: number;
  rows: Record<string, StrongBuyRow>;
  tickers: string[] | null;
  bootstrapped: boolean;
  error: string | null;
} = {
  version: CACHE_VERSION,
  rows: {},
  tickers: null,
  bootstrapped: false,
  error: null,
};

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

function snapshotToRow(snap: CompanySnapshot): StrongBuyRow | null {
  if (snap.signal !== "Strong Buy" || snap.isFund) return null;
  const revenue = !snap.isFund
    ? trailingGrowth(snap.revenueHistory, snap.filingDates?.revenue)
    : null;
  const overall = snap.overallValuation ?? null;
  const caution = revenue === null || overall === null;
  return {
    ticker: snap.ticker,
    name: displayCompanyName(snap.ticker, snap.name),
    price: snap.price,
    change: snap.change,
    gap: overall && Number.isFinite(overall.gap) ? overall.gap : null,
    label: overall?.label ?? null,
    marketCapBillions: snap.marketCapBillions != null && Number.isFinite(snap.marketCapBillions)
      ? snap.marketCapBillions
      : null,
    caution,
  };
}

function rowsEqual(a: StrongBuyRow | undefined, b: StrongBuyRow) {
  return Boolean(
    a
    && a.ticker === b.ticker
    && a.name === b.name
    && a.price === b.price
    && a.change === b.change
    && a.gap === b.gap
    && a.label === b.label
    && a.marketCapBillions === b.marketCapBillions
    && a.caution === b.caution,
  );
}

function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = window.setTimeout(() => resolve(), ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function isAbortError(err: unknown) {
  return err instanceof DOMException && err.name === "AbortError";
}

export function StrongBuysPanel({
  onSelect,
  onBack,
}: {
  onSelect: (ticker: string) => void;
  onBack: () => void;
}) {
  const [rowsByTicker, setRowsByTicker] = useState<Record<string, StrongBuyRow>>(() => ({ ...strongBuysCache.rows }));
  const [scanned, setScanned] = useState(() => (strongBuysCache.bootstrapped ? strongBuysCache.tickers?.length ?? 0 : 0));
  const [total, setTotal] = useState(() => strongBuysCache.tickers?.length ?? 0);
  const [bootstrapping, setBootstrapping] = useState(() => !strongBuysCache.bootstrapped);
  const [error, setError] = useState<string | null>(() => strongBuysCache.error);
  const [sort, setSort] = useState<StrongBuySort>("undervalued");
  const rowsRef = useRef(rowsByTicker);
  rowsRef.current = rowsByTicker;
  const hadCacheOnMount = useRef(strongBuysCache.bootstrapped);

  useEffect(() => {
    strongBuysCache.rows = rowsByTicker;
  }, [rowsByTicker]);

  useEffect(() => {
    strongBuysCache.error = error;
  }, [error]);

  useEffect(() => {
    const abort = new AbortController();
    let cancelled = false;

    function applyChunk(symbols: string[], snapshots: Record<string, CompanySnapshot>) {
      if (cancelled) return;
      setRowsByTicker((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const symbol of symbols) {
          const ticker = symbol.toUpperCase();
          const snap = snapshots[ticker] ?? snapshots[symbol];
          const row = snap ? snapshotToRow(snap) : null;
          if (row) {
            if (!rowsEqual(prev[row.ticker], row)) {
              next[row.ticker] = row;
              changed = true;
            }
          } else if (ticker in next) {
            delete next[ticker];
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }

    async function loadChunkOnce(symbols: string[]) {
      const res = await fetch(
        `/api/fundamentals?view=watchlist&symbols=${encodeURIComponent(symbols.join(","))}&fresh=${Date.now()}`,
        { cache: "no-store", signal: abort.signal },
      );
      const body = await res.json() as { snapshots?: Record<string, CompanySnapshot>; error?: string };
      if (!res.ok) throw new Error(body.error || res.statusText);
      applyChunk(symbols, body.snapshots ?? {});
    }

    async function loadChunk(symbols: string[]) {
      let lastError: Error | null = null;
      for (let attempt = 0; attempt < CHUNK_RETRIES; attempt++) {
        if (cancelled) throw new DOMException("Aborted", "AbortError");
        try {
          await loadChunkOnce(symbols);
          return;
        } catch (err) {
          if (isAbortError(err)) throw err;
          lastError = err instanceof Error ? err : new Error(String(err));
          await sleep(350 * (attempt + 1), abort.signal);
        }
      }
      throw lastError ?? new Error("Could not load Strong Buys chunk");
    }

    /** Run chunks with limited concurrency. Failed chunks are returned, not thrown. */
    async function mapPool(chunks: string[][], onChunk?: (size: number) => void) {
      const failed: string[][] = [];
      let cursor = 0;

      async function worker() {
        while (!cancelled && cursor < chunks.length) {
          if (document.visibilityState === "hidden") {
            await sleep(500, abort.signal);
            continue;
          }
          const index = cursor++;
          const chunk = chunks[index]!;
          try {
            await loadChunk(chunk);
            onChunk?.(chunk.length);
          } catch (err) {
            if (isAbortError(err)) throw err;
            failed.push(chunk);
          }
        }
      }

      const workers = Math.min(CONCURRENCY, Math.max(chunks.length, 1));
      await Promise.all(Array.from({ length: workers }, () => worker()));
      return failed;
    }

    function chunkSymbols(symbols: string[]) {
      const chunks: string[][] = [];
      for (let i = 0; i < symbols.length; i += CHUNK) {
        chunks.push(symbols.slice(i, i + CHUNK));
      }
      return chunks;
    }

    async function sweepSymbols(symbols: string[], onProgress?: (size: number) => void) {
      let pending = chunkSymbols(symbols);
      for (let round = 0; round < SWEEP_ROUNDS && pending.length; round++) {
        if (round > 0) await sleep(750, abort.signal);
        pending = await mapPool(pending, onProgress);
      }
      if (pending.length) {
        const missed = pending.reduce((count, chunk) => count + chunk.length, 0);
        throw new Error(`Could not finish scanning ${missed} tickers`);
      }
    }

    async function refreshMembers() {
      const members = Object.keys(rowsRef.current);
      if (!members.length) return;
      await sweepSymbols(members);
    }

    async function sweepUniverse(tickers: string[], trackProgress: boolean) {
      if (trackProgress) {
        setScanned(0);
        setTotal(tickers.length);
      }
      await sweepSymbols(tickers, (size) => {
        if (trackProgress) {
          setScanned((count) => Math.min(tickers.length, count + size));
        }
      });
      if (trackProgress) setScanned(tickers.length);
    }

    async function ensureTickers() {
      if (strongBuysCache.tickers?.length) {
        setTotal(strongBuysCache.tickers.length);
        return strongBuysCache.tickers;
      }
      const res = await fetch(`/api/signals/tickers?fresh=${Date.now()}`, {
        cache: "no-store",
        signal: abort.signal,
      });
      const body = await res.json() as { tickers?: string[]; error?: string };
      if (!res.ok) throw new Error(body.error || res.statusText);
      const tickers = body.tickers ?? [];
      strongBuysCache.tickers = tickers;
      setTotal(tickers.length);
      return tickers;
    }

    async function run() {
      while (!cancelled) {
        setError(null);
        try {
          const tickers = await ensureTickers();
          if (cancelled) return;

          if (!strongBuysCache.bootstrapped) {
            setBootstrapping(true);
            await sweepUniverse(tickers, true);
            if (cancelled) return;
            strongBuysCache.bootstrapped = true;
            setBootstrapping(false);
          } else {
            setBootstrapping(false);
          }

          let nextMemberRefresh = Date.now() + MEMBER_REFRESH_MS;
          let nextUniverseRefresh = Date.now() + UNIVERSE_REFRESH_MS;
          while (!cancelled) {
            if (document.visibilityState === "hidden") {
              await sleep(1000, abort.signal);
              continue;
            }

            const now = Date.now();
            try {
              if (now >= nextMemberRefresh) {
                await refreshMembers();
                nextMemberRefresh = Date.now() + MEMBER_REFRESH_MS;
                if (cancelled) return;
              }

              if (now >= nextUniverseRefresh) {
                await sweepUniverse(tickers, false);
                nextUniverseRefresh = Date.now() + UNIVERSE_REFRESH_MS;
                if (cancelled) return;
              }
              setError(null);
            } catch (err) {
              if (isAbortError(err)) throw err;
              // Keep the live list; retry the same cadence after a short pause.
              setError(err instanceof Error ? err.message : "Could not refresh Strong Buys");
              nextMemberRefresh = Date.now() + MEMBER_REFRESH_MS;
              nextUniverseRefresh = Date.now() + UNIVERSE_REFRESH_MS;
            }

            await sleep(5000, abort.signal);
          }
        } catch (err) {
          if (cancelled || isAbortError(err)) return;
          setError(err instanceof Error ? err.message : "Could not load Strong Buys");
          if (strongBuysCache.bootstrapped) {
            setBootstrapping(false);
            return;
          }
          // Incomplete first pass: keep progress UI and retry until the universe finishes.
          setBootstrapping(true);
          await sleep(2000, abort.signal);
        }
      }
    }

    function onVisible() {
      if (document.visibilityState === "visible" && Object.keys(rowsRef.current).length) {
        void refreshMembers().catch(() => undefined);
      }
    }
    document.addEventListener("visibilitychange", onVisible);

    void run();
    return () => {
      cancelled = true;
      abort.abort();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const rows = useMemo(() => sortStrongBuys(Object.values(rowsByTicker), sort), [rowsByTicker, sort]);
  const progress = total > 0 ? Math.min(100, Math.round((scanned / total) * 100)) : 0;
  const stillBootstrapping = bootstrapping && !hadCacheOnMount.current;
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
        <div className="strong-buys-sort" role="group" aria-label="Sort Strong Buys">
          <button
            type="button"
            className={sort === "undervalued" ? "is-active" : undefined}
            aria-pressed={sort === "undervalued"}
            onClick={() => setSort("undervalued")}
          >
            Undervalued
          </button>
          <button
            type="button"
            className={sort === "marketCap" ? "is-active" : undefined}
            aria-pressed={sort === "marketCap"}
            onClick={() => setSort("marketCap")}
          >
            Market cap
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
          Scan incomplete — showing {rows.length} so far, still retrying…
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
