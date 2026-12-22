"use client";

import { useEffect, useMemo, useState } from "react";
import type { CompanySnapshot, GraphOverview } from "@/lib/companyData";
import type { WatchlistRow } from "@/lib/watchlistMetrics";

type State<T = CompanySnapshot> = {
  snapshot: T | null;
  loading: boolean;
  error: string | null;
  notFound?: boolean;
};

type BatchState<T = CompanySnapshot> = {
  snapshots: Record<string, T>;
  loading: boolean;
  error: string | null;
};

const SNAPSHOT_REFRESH_MS = 5 * 60_000;
const FUNDAMENTAL_REFRESH_MS = 60_000;
const fundamentalSnapshots = new Map<string, { snapshot: CompanySnapshot; fetchedAt: number }>();
const pendingFundamentals = new Map<string, Promise<CompanySnapshot>>();

function loadFundamentalSnapshot(ticker: string) {
  const cached = fundamentalSnapshots.get(ticker);
  if (cached && Date.now() - cached.fetchedAt < FUNDAMENTAL_REFRESH_MS / 2) return Promise.resolve(cached.snapshot);
  const pending = pendingFundamentals.get(ticker);
  if (pending) return pending;
  const request = fetch("/api/stock/" + encodeURIComponent(ticker) + "?view=fundamental", { cache: "no-store" })
    .then(async (response) => {
      if (!response.ok) {
        throw Object.assign(new Error("Filing data could not be loaded"), { status: response.status });
      }
      const snapshot = await response.json() as CompanySnapshot;
      if (snapshot.preliminaryEarnings === undefined && cached?.snapshot.preliminaryEarnings) {
        const release = cached.snapshot.preliminaryEarnings;
        const formalEnd = snapshot.quarterlyFundamentals?.revenue.ends.at(-1) ?? snapshot.filingDates?.revenue.at(-1) ?? "";
        if (release.periodEnd > formalEnd && release.currency === (snapshot.reportingCurrency ?? "USD")) {
          snapshot.preliminaryEarnings = release;
        }
      }
      if (!snapshot.projectedFundamentals && cached?.snapshot.projectedFundamentals
        && snapshot.reportingCurrency === cached.snapshot.reportingCurrency
        && snapshot.quarterlyFundamentals?.revenue.ends.at(-1) === cached.snapshot.quarterlyFundamentals?.revenue.ends.at(-1)
        && snapshot.filingDates?.revenue.at(-1) === cached.snapshot.filingDates?.revenue.at(-1)) {
        snapshot.projectedFundamentals = cached.snapshot.projectedFundamentals;
      }
      fundamentalSnapshots.delete(ticker);
      fundamentalSnapshots.set(ticker, { snapshot, fetchedAt: Date.now() });
      if (fundamentalSnapshots.size > 8) {
        const oldest = fundamentalSnapshots.keys().next().value;
        if (oldest) fundamentalSnapshots.delete(oldest);
      }
      return snapshot;
    }).finally(() => pendingFundamentals.delete(ticker));
  pendingFundamentals.set(ticker, request);
  return request;
}

export function prefetchFundamentalSnapshot(ticker: string) {
  if (ticker) void loadFundamentalSnapshot(ticker).catch(() => {});
}

let lastWatchlistMetrics: Record<string, WatchlistRow> = {};

function recheckWhileVisible(load: () => Promise<void>, interval = SNAPSHOT_REFRESH_MS) {
  let lastRefresh = Date.now();
  function refresh() {
    if (document.visibilityState !== "visible" || Date.now() - lastRefresh < 30_000) return;
    lastRefresh = Date.now();
    void load();
  }
  const timer = window.setInterval(refresh, interval);
  document.addEventListener("visibilitychange", refresh);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", refresh);
  };
}

/** Loads merged Marketstack + EDGAR data and optionally rechecks an open stock page. */
export function useCompanySnapshot(ticker: string, refreshWhileVisible?: boolean): State;
export function useCompanySnapshot(ticker: string, refreshWhileVisible: boolean, overview: boolean, fundamental?: boolean): State<CompanySnapshot | GraphOverview>;
export function useCompanySnapshot(ticker: string, refreshWhileVisible = false, overview = false, fundamental = false): State<CompanySnapshot | GraphOverview> {
  const [snapshot, setSnapshot] = useState<CompanySnapshot | GraphOverview | null>(null);
  const [settledTicker, setSettledTicker] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [missingRequest, setMissingRequest] = useState<string | null>(null);

  const id = ticker.trim().toUpperCase();
  const requestKey = id + (fundamental ? "?view=fundamental" : overview ? "?view=overview" : "");
  useEffect(() => {
    if (!id) {
      setSnapshot(null);
      setSettledTicker("");
      return;
    }

    setError(null);

    const controller = new AbortController();
    let inFlight = false;
    async function load() {
      if (inFlight) return;
      inFlight = true;
      try {
        if (fundamental) {
          const body = await loadFundamentalSnapshot(id);
          if (!controller.signal.aborted) {
            setSnapshot(body);
            setMissingRequest(null);
            setError(null);
          }
          return;
        }
        const res = await fetch("/api/stock/" + encodeURIComponent(id) + (overview ? "?view=overview" : ""), {
          cache: "no-store", signal: controller.signal,
        });
        const body = await res.json();
        if (controller.signal.aborted) return;
        setMissingRequest(res.status === 404 ? requestKey : null);
        if (!res.ok) throw new Error(body.error || res.statusText);
        setSnapshot(body as CompanySnapshot | GraphOverview);
        setError(null);
      } catch (err) {
        if (controller.signal.aborted) return;
        if (fundamental) {
          setMissingRequest(err instanceof Error && "status" in err && err.status === 404 ? requestKey : null);
        }
        setSnapshot((previous) => previous?.ticker === id ? previous : null);
        setError(err instanceof Error ? err.message : "Failed to load fundamentals");
      } finally {
        inFlight = false;
        if (!controller.signal.aborted) setSettledTicker(requestKey);
      }
    }

    void load();
    const stopRechecking = refreshWhileVisible
      ? recheckWhileVisible(load, fundamental ? FUNDAMENTAL_REFRESH_MS : SNAPSHOT_REFRESH_MS) : undefined;
    return () => {
      controller.abort();
      stopRechecking?.();
    };
  }, [id, overview, requestKey, refreshWhileVisible, fundamental]);

  const prefetched = fundamental ? fundamentalSnapshots.get(id)?.snapshot : undefined;
  return {
    snapshot: prefetched ?? snapshot,
    loading: !prefetched && requestKey !== settledTicker,
    error,
    notFound: missingRequest === requestKey,
  };
}

/** Batch load for watchlist / valuation tables. Watchlist reads stored metrics in one request. */
export function useCompanySnapshots(tickers: string[]) {
  return useBatchSnapshots<CompanySnapshot>(tickers, false);
}

export function useWatchlistRows(tickers: string[]) {
  return useBatchSnapshots<WatchlistRow>(tickers, true);
}

function useBatchSnapshots<T>(tickers: string[], includeWatchlistMetrics: boolean): BatchState<T> {
  const key = useMemo(
    () =>
      [...new Set(tickers.map((t) => t.trim().toUpperCase()).filter(Boolean))]
        .sort()
        .join(","),
    [tickers],
  );
  const [snapshots, setSnapshots] = useState<Record<string, T>>(() =>
    includeWatchlistMetrics ? lastWatchlistMetrics as Record<string, T> : {});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!key) {
      setSnapshots({});
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    const controller = new AbortController();
    let watchlistInFlight = false;
    async function load() {
      // Watchlist: one stored-metrics request. Other panels: small sequential batches.
      if (includeWatchlistMetrics) {
        if (watchlistInFlight) return;
        watchlistInFlight = true;
        try {
          const params = new URLSearchParams({ symbols: key, view: "watchlist", compact: "1" });
          const res = await fetch("/api/fundamentals?" + params, { signal: controller.signal });
          if (!res.ok) throw new Error("Failed to load fundamentals");
          const { snapshots: next } = await res.json() as { snapshots: Record<string, T> };
          if (!next || !key.split(",").every(ticker => next[ticker])) throw new Error("Incomplete quote refresh");
          if (!cancelled) {
            lastWatchlistMetrics = { ...lastWatchlistMetrics, ...next as Record<string, WatchlistRow> };
            setSnapshots(current => ({ ...current, ...next }));
            setError(null);
            setLoading(false);
          }
        } catch (err) {
          if (!cancelled) {
            setError(err instanceof Error ? err.message : "Failed to load fundamentals");
            setLoading(false);
          }
        } finally {
          watchlistInFlight = false;
        }
        return;
      }

      const symbols = key.split(",");
      setSnapshots({});
      for (let start = 0; start < symbols.length && !cancelled; start += 4) {
        const batch = symbols.slice(start, start + 4).join(",");
        try {
          const params = new URLSearchParams({ symbols: batch });
          const res = await fetch("/api/fundamentals?" + params, { signal: controller.signal });
          if (!res.ok) throw new Error("Failed to load fundamentals");
          const { snapshots: next } = await res.json() as { snapshots: Record<string, T> };
          if (!cancelled) setSnapshots((prev) => ({ ...prev, ...next }));
        } catch (err) {
          if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load fundamentals");
        }
      }
      if (!cancelled) setLoading(false);
    }
    void load();
    const stopRechecking = includeWatchlistMetrics ? recheckWhileVisible(load) : undefined;

    return () => {
      cancelled = true;
      controller.abort();
      stopRechecking?.();
    };
  }, [key, includeWatchlistMetrics]);

  return { snapshots, loading, error };
}
