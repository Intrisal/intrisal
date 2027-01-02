import { annualRange } from "@/lib/annualRange";
import { isCanadianFund, normalizeTicker } from "@/lib/market";

// Marketstack is called by the scheduled price worker.
const BASE = "https://api.marketstack.com/v2";

export type EodBar = {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  rawClose?: number;
  volume: number | null;
};

export type StockHistory = {
  symbol: string;
  ticker: string;
  dates: string[];
  closes: number[];
  rawCloses?: (number | null)[];
  price: number;
  change: number;
  high52: number;
  low52: number;
  asOf: string;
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

function apiKey() {
  return process.env.MARKETSTACK_API_KEY?.trim() ?? "";
}

/**
 * Temporary quota pause. Flip to false to resume Marketstack.
 * `MARKETSTACK_REQUESTS_PAUSED=true` still pauses refreshes after that.
 */
export const MARKETSTACK_PAUSE_ACTIVE = true;

/** Marketstack stays paused while the temporary quota hold is active. */
export function marketstackRequestsPaused() {
  return MARKETSTACK_PAUSE_ACTIVE || process.env.MARKETSTACK_REQUESTS_PAUSED === "true";
}

export function marketstackSymbol(ticker: string) {
  const id = normalizeTicker(ticker);
  if (id.endsWith(".TO")) return id;
  const symbol = id.replace(/\./g, "-");
  return isCanadianFund(id) ? symbol + ".TO" : symbol;
}

export function hasMarketstackKey() {
  return Boolean(apiKey());
}

export class MarketstackQuotaError extends Error {}

async function marketstackGet<T>(pathName: string, params: Record<string, string>, timeout = 6_000,
  onResponse?: (headers: Headers) => void,
): Promise<T> {
  if (marketstackRequestsPaused()) {
    throw new Error("Marketstack requests are temporarily paused");
  }
  const key = apiKey();
  if (!key) throw new Error("MARKETSTACK_API_KEY is not set");

  const url = new URL(BASE + pathName);
  url.searchParams.set("access_key", key);
  for (const [name, value] of Object.entries(params)) {
    if (value) url.searchParams.set(name, value);
  }

  const res = await fetch(url.toString(), {
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(timeout),
  });
  onResponse?.(res.headers);

  if (res.status === 429) throw new MarketstackQuotaError("Marketstack rate or usage limit reached");
  const body = (await res.json()) as T & { error?: { code?: string; message?: string } };
  if (!res.ok || body.error) {
    if (["usage_limit_reached", "rate_limit_reached"].includes(body.error?.code ?? "")) {
      throw new MarketstackQuotaError("Marketstack rate or usage limit reached");
    }
    const message = body.error?.message || res.statusText || "Marketstack request failed";
    throw new Error(message);
  }
  return body;
}

export async function fetchMarketstackDividendPayments(symbols: string[], dateFrom: string) {
  let remaining: number | null = null;
  const result = await marketstackGet<{
    data?: { symbol?: string; payment_date?: string | null; dividend?: number }[];
    pagination?: { total?: number };
  }>("/dividends", { symbols: symbols.join(","), date_from: dateFrom, limit: "1000", sort: "DESC" }, 8_000,
  headers => {
    const quota = headers.get("x-quota-remaining");
    if (quota && /^\d+$/.test(quota)) remaining = Number(quota);
  });
  return { rows: result.data ?? [], remaining, total: result.pagination?.total };
}

type EodResponse = {
  pagination?: { total?: number; count?: number; limit?: number; offset?: number };
  data?: Array<{
    symbol?: string;
    exchange?: string;
    date?: string;
    open?: number;
    high?: number;
    low?: number;
    close?: number;
    adj_close?: number;
    volume?: number | null;
    adj_volume?: number | null;
  }>;
};

function toDay(iso: string) {
  return iso.slice(0, 10);
}

function yearsAgoIso(years: number) {
  const d = new Date();
  d.setUTCFullYear(d.getUTCFullYear() - years);
  return d.toISOString().slice(0, 10);
}

/** Split-adjusted volume, which Marketstack sometimes leaves blank. */
function sharesTraded(row: { volume?: number | null; adj_volume?: number | null }) {
  return row.adj_volume || row.volume || null;
}

function isValidClose(close: number | null | undefined): close is number {
  return typeof close === "number" && Number.isFinite(close) && close > 0;
}

function buildHistory(ticker: string, bars: EodBar[]): StockHistory {
  // Marketstack occasionally returns close=0 on halt/holiday glitches — drop those bars
  // so charts don't spike to the axis (seen on META 2026-04-07/08 and 2026-06-04).
  const sorted = [...bars]
    .filter((bar) => isValidClose(bar.close))
    .sort((a, b) => a.date.localeCompare(b.date));
  const dates = sorted.map((bar) => bar.date);
  const closes = sorted.map((bar) => bar.close);
  const price = closes[closes.length - 1];
  const prev = closes.length > 1 ? closes[closes.length - 2] : price;
  const change = prev ? ((price - prev) / prev) * 100 : 0;
  return {
    symbol: marketstackSymbol(ticker),
    ticker: ticker.toUpperCase(),
    dates,
    closes,
    rawCloses: sorted.map((bar) => bar.rawClose ?? null),
    price,
    change,
    ...annualRange(dates, closes, price, sorted),
    asOf: dates[dates.length - 1] ?? "",
    source: "marketstack",
  };
}

/** One request per symbol. Overlap the most recent stored day to capture corrections. */
export async function fetchStockHistory(ticker: string, lastDate?: string): Promise<StockHistory | null> {
  const earliest = yearsAgoIso(1);
  const dateFrom = lastDate && lastDate > earliest ? lastDate : earliest;
  const symbol = marketstackSymbol(ticker);
  const data = await marketstackGet<EodResponse>("/eod", {
    symbols: symbol,
    date_from: dateFrom,
    sort: "ASC",
    limit: "1000",
  });
  const bars = new Map<string, EodBar>();
  for (const row of data.data ?? []) {
    if (!isValidClose(row.close) || !row.date) continue;
    if (symbol.endsWith(".TO") && row.exchange !== "XTSE") continue;
    const date = toDay(row.date);
    const close = isValidClose(row.adj_close) ? row.adj_close : row.close;
    bars.set(date, {
      date, close, rawClose: row.close,
      open: row.open ?? close, high: row.high ?? close, low: row.low ?? close, volume: sharesTraded(row),
    });
  }
  return bars.size ? buildHistory(ticker, [...bars.values()]) : null;
}

/**
 * Batch EOD transport to reduce HTTP round trips. Marketstack bills each symbol.
 * Shrink batches for longer date ranges so their bars fit on one response page.
 */
export async function fetchBatchLatestEod(
  tickers: string[],
  dateFrom: string,
  dateTo: string,
): Promise<{ barsByTicker: Map<string, EodBar[]>; failure?: unknown }> {
  const byTicker = new Map<string, Map<string, EodBar>>();
  const symbolToTickers = new Map<string, string[]>();
  for (const raw of tickers) {
    const ticker = raw.trim().toUpperCase();
    const sym = marketstackSymbol(ticker).toUpperCase();
    const list = symbolToTickers.get(sym) ?? [];
    list.push(ticker);
    symbolToTickers.set(sym, list);
  }
  const uniqueSymbols = [...symbolToTickers.keys()];
  const days = (Date.parse(dateTo) - Date.parse(dateFrom)) / 86_400_000 + 1;
  const batchSize = Math.min(100, Math.max(1, Math.floor(1000 / days)));
  let failure: unknown;
  for (let offset = 0; offset < uniqueSymbols.length; offset += batchSize) {
    const batch = uniqueSymbols.slice(offset, offset + batchSize);
    let data: EodResponse;
    try {
      data = await marketstackGet<EodResponse>("/eod", {
        symbols: batch.join(","),
        date_from: dateFrom,
        date_to: dateTo,
        sort: "ASC",
        limit: "1000",
      });
      if ((data.pagination?.total ?? 0) > (data.data?.length ?? 0)) {
        throw new Error("Marketstack returned an incomplete EOD batch");
      }
    } catch (error) {
      failure = error;
      break;
    }
    for (const row of data.data ?? []) {
      if (!isValidClose(row.close) || !row.date || !row.symbol) continue;
      const matched = symbolToTickers.get(row.symbol.toUpperCase());
      if (!matched) continue;
      if (row.symbol.toUpperCase().endsWith(".TO") && row.exchange !== "XTSE") continue;
      const date = toDay(row.date);
      const close = isValidClose(row.adj_close) ? row.adj_close : row.close;
      const bar: EodBar = {
        date, close, rawClose: row.close,
        open: row.open ?? close, high: row.high ?? close, low: row.low ?? close, volume: sharesTraded(row),
      };
      for (const ticker of matched) {
        let map = byTicker.get(ticker);
        if (!map) {
          map = new Map();
          byTicker.set(ticker, map);
        }
        map.set(date, bar);
      }
    }
  }
  const result = new Map<string, EodBar[]>();
  for (const [ticker, map] of byTicker) {
    result.set(ticker, [...map.values()].sort((a, b) => a.date.localeCompare(b.date)));
  }
  return { barsByTicker: result, failure };
}

type MarketstackEtfReport = {
  attributes?: { ticker?: string; end_report_period?: string; date_report_period?: string };
  holdings?: Array<{ investment_security?: { name?: string; isin?: string; percent_value?: string } }>;
};

export async function requestMarketstackEtfHoldings(ticker: string) {
  if (!hasMarketstackKey() || marketstackRequestsPaused()) return null;
  const symbol = marketstackSymbol(ticker);
  const result = await marketstackGet<{ output?: MarketstackEtfReport; code?: string }>("/etfholdings", { ticker: symbol }, 16_000);
  // The holdings service returns HTTP 200 for an unsupported symbol.
  const report = result.output;
  return report?.attributes?.ticker?.toUpperCase() === symbol.toUpperCase() && Array.isArray(report.holdings) ? report : null;
}
