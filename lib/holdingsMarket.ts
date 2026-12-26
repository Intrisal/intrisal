import type { StockQuote } from "@/lib/useMarketData";
import type { StockSignal } from "@/lib/stockSignal";

export type HoldingsQuoteCatalog = {
  quotes: Record<string, StockQuote>;
  names: Record<string, string>;
  signals?: Record<string, { signal: StockSignal; caution: boolean }>;
  adjustedPe?: Record<string, number>;
};

export type HoldingsFxRate = { cadPerUsd: number; date: string };

const emptyCatalog: HoldingsQuoteCatalog = { quotes: {}, names: {} };
let lastQuoteCatalog = emptyCatalog;
let lastFx: HoldingsFxRate | null = null;
let quotesRequest: Promise<HoldingsQuoteCatalog> | null = null;
let fxRequest: Promise<HoldingsFxRate> | null = null;

export function peekHoldingsQuotes() {
  return lastQuoteCatalog;
}

export function peekHoldingsFx() {
  return lastFx;
}

export function holdingsQuotesReady(catalog = lastQuoteCatalog) {
  return Object.keys(catalog.quotes).length > 0;
}

export async function loadHoldingsQuotes(): Promise<HoldingsQuoteCatalog> {
  if (!quotesRequest) {
    quotesRequest = fetch("/api/market/holdings-quotes")
      .then(async (response) => {
        if (!response.ok) throw new Error("Holdings quote refresh failed");
        const next = await response.json() as HoldingsQuoteCatalog;
        if (!next.quotes || !next.names) throw new Error("Invalid holdings quotes");
        lastQuoteCatalog = {
          quotes: { ...lastQuoteCatalog.quotes, ...next.quotes },
          names: { ...lastQuoteCatalog.names, ...next.names },
          signals: next.signals ?? lastQuoteCatalog.signals,
          adjustedPe: next.adjustedPe ?? lastQuoteCatalog.adjustedPe,
        };
        return lastQuoteCatalog;
      })
      .finally(() => {
        quotesRequest = null;
      });
  }
  return quotesRequest;
}

export async function loadHoldingsFx(): Promise<HoldingsFxRate> {
  if (!fxRequest) {
    fxRequest = fetch("/api/market/usd-cad")
      .then(async (response) => {
        if (!response.ok) throw new Error("Exchange rate unavailable");
        const rate = await response.json() as HoldingsFxRate;
        if (!Number.isFinite(rate.cadPerUsd) || rate.cadPerUsd <= 0) throw new Error("Exchange rate unavailable");
        lastFx = rate;
        return rate;
      })
      .finally(() => {
        fxRequest = null;
      });
  }
  return fxRequest;
}

export function prefetchHoldingsMarket() {
  void loadHoldingsQuotes().catch(() => {});
  void loadHoldingsFx().catch(() => {});
}
