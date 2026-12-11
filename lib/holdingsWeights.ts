import type { HoldingPosition as Position } from "@/components/HoldingsSession";
import { isCanadianFund, normalizeTicker } from "@/lib/market";
import type { StockQuote } from "@/lib/useMarketData";

export type Currency = "USD" | "CAD";
export const cashId = (currency: Currency) => `cash:${currency}`;
export const cashCurrency = (id: string): Currency | null =>
  id === cashId("USD") ? "USD" : id === cashId("CAD") ? "CAD" : null;
export const holdingsStorageKey = (ownerId: string) => "intrisal.holdings.v1." + ownerId;

export const roundWeight = (value: number) => Number(value.toFixed(2));

export function rebalanceZone(target: number) {
  // A zero target means no allocation. Positive targets get at least half a point of room.
  const tolerance = target === 0 ? 0 : Math.max(0.5, target * 0.2);
  return {
    lower: Math.round(Math.max(0, target - tolerance) * 2) / 2,
    upper: Math.round(Math.min(100, target + tolerance) * 2) / 2,
  };
}

export function listingCurrency(ticker: string): Currency {
  return cashCurrency(ticker) ?? ((isCanadianFund(ticker) || ticker.endsWith(".TO")) && !/[-.]U(?:\.TO)?$/.test(ticker) ? "CAD" : "USD");
}

export function readPositions(raw: string | null): Position[] {
  const saved: Position[] = JSON.parse(raw ?? "[]");
  if (!Array.isArray(saved) || saved.some(p => !p || typeof p.ticker !== "string" ||
    !Number.isFinite(p.shares) || p.shares < 0 || !Number.isFinite(p.target) || p.target < 0 || p.target > 100 ||
    (p.averagePrice !== undefined && (!Number.isFinite(p.averagePrice) || p.averagePrice <= 0)))) {
    throw new Error("Invalid saved holdings");
  }
  return saved;
}

export function readLocalHoldings(storageKey: string): Position[] {
  const unified = localStorage.getItem(storageKey);
  const saved = unified === null
    ? [...readPositions(localStorage.getItem(storageKey + ".USD")), ...readPositions(localStorage.getItem(storageKey + ".CAD"))]
    : readPositions(unified);
  const byTicker = new Map<string, Position>();
  for (const position of saved) {
    const ticker = cashCurrency(position.ticker) ? position.ticker : normalizeTicker(position.ticker);
    const existing = byTicker.get(ticker);
    const shares = position.shares + (existing?.shares ?? 0);
    let averagePrice = position.averagePrice;
    if (existing && existing.shares > 0) {
      if (position.shares === 0) averagePrice = existing.averagePrice;
      else if (existing.averagePrice !== undefined && averagePrice !== undefined) {
        averagePrice = existing.averagePrice * (existing.shares / shares) + averagePrice * (position.shares / shares);
      } else {
        averagePrice = undefined;
      }
    }
    byTicker.set(ticker, { ticker, shares, averagePrice, target: Math.max(position.target, existing?.target ?? 0) });
  }
  return [...byTicker.values()];
}

export function holdingValuation(position: Position, quote: StockQuote | undefined, currency: Currency, cadPerUsd?: number) {
  const native = listingCurrency(position.ticker);
  const factor = native === currency ? 1 : cadPerUsd ? (currency === "CAD" ? cadPerUsd : 1 / cadPerUsd) : null;
  const cash = cashCurrency(position.ticker);
  const unitPrice = !cash && quote?.source === "marketstack" && Number.isFinite(quote.price) && quote.price > 0 && factor !== null
    ? quote.price * factor : null;
  const value = position.shares === 0 ? 0
    : cash ? (factor === null ? null : position.shares * factor)
    : unitPrice !== null ? position.shares * unitPrice : null;
  return { value, cash, unitPrice, factor };
}

export function holdingDrift(weight: number, target: number) {
  const { lower, upper } = rebalanceZone(target);
  return weight > upper ? "Over" : weight < lower ? "Under" : null;
}
