"use client";

import { useEffect, useState } from "react";
import { sanitizeHistory } from "@/lib/stockSignal";

/** Mirrors /api/market/history — kept local so the client never imports the server Marketstack module. */
export type StockHistory = {
  symbol: string;
  ticker: string;
  dates: string[];
  closes: number[];
  rawCloses?: (number | null)[];
  volumes?: (number | null)[];
  rawHighs?: (number | null)[];
  rawLows?: (number | null)[];
  price: number;
  change: number;
  high52: number;
  low52: number;
  allTimeClosingHigh?: number | null;
  asOf?: string;
  earliestDate?: string;
  hasOlder?: boolean;
  source: "marketstack" | "unavailable";
};

export type StockQuote = {
  ticker: string;
  name?: string;
  price: number;
  change: number;
  date: string;
  source: "marketstack" | "unavailable";
};

export type HistoryState = {
  history: StockHistory | null;
  loading: boolean;
  error: string | null;
  notFound?: boolean;
  loadOlder: () => void;
  loadingOlder: boolean;
};

type QuotesState = {
  quotes: Record<string, StockQuote>;
  names: Record<string, string>;
  loading: boolean;
  error: string | null;
};

/** Session cache so reopening / switching tickers can paint the chart immediately. */
const stockHistoryCache = new Map<string, { history: StockHistory; fetchedAt: number }>();
const HISTORY_FRESH_MS = 60_000;
const HISTORY_CACHE_LIMIT = 48;

function cacheHistory(id: string, history: StockHistory) {
  stockHistoryCache.delete(id);
  stockHistoryCache.set(id, { history, fetchedAt: Date.now() });
  if (stockHistoryCache.size > HISTORY_CACHE_LIMIT) {
    const oldest = stockHistoryCache.keys().next().value;
    if (oldest) stockHistoryCache.delete(oldest);
  }
}

/** Live daily history for one ticker (charts, SMAs, 52-week range). */
export function useStockHistory(ticker: string, latestCloseDate?: string): HistoryState {
  const id = ticker.trim().toUpperCase();
  const cached = stockHistoryCache.get(id)?.history ?? null;
  const needsNewClose = Boolean(latestCloseDate && cached && (cached.asOf ?? "") < latestCloseDate);
  const [history, setHistory] = useState<StockHistory | null>(cached);
  const [loading, setLoading] = useState(Boolean(id) && !cached);
  const [error, setError] = useState<string | null>(null);
  const [missingId, setMissingId] = useState("");
  const [activeId, setActiveId] = useState(id);
  const [olderRequest, setOlderRequest] = useState<{ id: string } | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);

  // Swap to the warm cache during render so ticker changes do not paint one empty frame.
  if (id !== activeId) {
    setActiveId(id);
    setHistory(cached);
    setLoading(Boolean(id) && !cached);
    setError(null);
    setMissingId("");
    setOlderRequest(null);
    setLoadingOlder(false);
  }

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    const nextId = ticker.trim().toUpperCase();
    if (!nextId) {
      setHistory(null);
      setLoading(false);
      setError(null);
      return;
    }

    const entry = stockHistoryCache.get(nextId);
    const warm = entry?.history ?? null;
    if (warm) {
      setHistory(warm);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    if (entry && !needsNewClose && Date.now() - entry.fetchedAt < HISTORY_FRESH_MS) return;
    setMissingId("");

    const view = warm && warm.earliestDate === undefined ? "" : "&view=chart";
    fetch("/api/market/history?symbol=" + encodeURIComponent(nextId) + view, { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) {
          if (!cancelled) setMissingId(res.status === 404 ? nextId : "");
          throw new Error(body.error || res.statusText);
        }
        return sanitizeHistory(body as StockHistory);
      })
      .then((data) => {
        if (cancelled) return;
        setMissingId("");
        const current = stockHistoryCache.get(nextId)?.history;
        if (current && ((current.asOf ?? "") > (data.asOf ?? "") ||
          (data.hasOlder && current.earliestDate === undefined && current.asOf === data.asOf))) {
          setHistory(current);
          setLoading(false);
          return;
        }
        cacheHistory(nextId, data);
        setHistory(data);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (!warm) setHistory(null);
        setLoading(false);
        setError(err instanceof Error ? err.message : "Failed to load market data");
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [ticker, needsNewClose]);

  useEffect(() => {
    if (!id || olderRequest?.id !== id || !history?.hasOlder) return;
    const controller = new AbortController();
    setLoadingOlder(true);
    setError(null);
    fetch("/api/market/history?symbol=" + encodeURIComponent(id), { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error || res.statusText);
        return sanitizeHistory(body as StockHistory);
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        cacheHistory(id, data);
        setLoadingOlder(false);
        setHistory(data);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setLoadingOlder(false);
        setError(err instanceof Error ? err.message : "Could not load older prices");
      });
    return () => controller.abort();
  }, [id, olderRequest, history?.hasOlder]);

  function loadOlder() {
    if (history?.hasOlder && !loadingOlder) setOlderRequest({ id });
  }

  return { history, loading, error, notFound: Boolean(id) && missingId === id && !history?.closes.length, loadOlder, loadingOlder };
}

/** Live quotes for a watchlist / panel of tickers. */
export function useQuotes(tickers: string[]): QuotesState {
  const key = tickers.map((tk) => tk.trim().toUpperCase()).filter(Boolean).sort().join(",");
  const [data, setData] = useState<Pick<QuotesState, "quotes" | "names">>({ quotes: {}, names: {} });
  const [loading, setLoading] = useState(Boolean(key));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!key) {
      setData({ quotes: {}, names: {} });
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    // No polling — EOD only needs a refresh about once a day (server disk cache).
    const symbols = key.split(",");
    const batches: string[][] = [];
    for (let i = 0; i < symbols.length; i += 60) batches.push(symbols.slice(i, i + 60));
    Promise.all(batches.map(async batch => {
        const res = await fetch("/api/market/quotes?symbols=" + encodeURIComponent(batch.join(",")));
        const body = await res.json();
        if (!res.ok) throw new Error(body.error || res.statusText);
        return body as Pick<QuotesState, "quotes" | "names">;
      }))
      .then((results) => {
        if (cancelled) return;
        setData({
          quotes: Object.assign({}, ...results.map(result => result.quotes)),
          names: Object.assign({}, ...results.map(result => result.names)),
        });
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setData({ quotes: {}, names: {} });
        setLoading(false);
        setError(err instanceof Error ? err.message : "Failed to load quotes");
      });

    return () => {
      cancelled = true;
    };
  }, [key]);

  return { ...data, loading, error };
}
