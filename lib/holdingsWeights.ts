import type { HoldingPosition as Position } from "@/components/HoldingsSession";
import { mergeHoldingsByKey, parsePortfolio } from "@/lib/holdingsPortfolio";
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
  return parsePortfolio(raw);
}

export function readLocalHoldings(storageKey: string): Position[] {
  const unified = localStorage.getItem(storageKey);
  const saved = unified === null
    ? [...readPositions(localStorage.getItem(storageKey + ".USD")), ...readPositions(localStorage.getItem(storageKey + ".CAD"))]
    : readPositions(unified);
  return mergeHoldingsByKey(saved.map(position => ({
    ...position,
    ticker: cashCurrency(position.ticker) ? position.ticker : normalizeTicker(position.ticker),
  })));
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

/** A default 0% target stays quiet until that holding's target has been edited. */
export function holdingTargetIsSet(position: { target: number; targetEdited?: boolean }) {
  return position.targetEdited === true || position.target > 0;
}

/** Turn current market values into target weights that add up to 100%. */
export function targetsFromCurrentWeights(values: number[]): number[] {
  const total = values.reduce((sum, value) => sum + (value > 0 ? value : 0), 0);
  if (!(total > 0)) return values.map(() => 0);
  const raw = values.map(value => (value > 0 ? value : 0) / total * 100);
  const rounded = raw.map(roundWeight);
  const drift = roundWeight(100 - rounded.reduce((sum, value) => sum + value, 0));
  if (drift !== 0) {
    let index = 0;
    for (let i = 1; i < raw.length; i++) if (raw[i] > raw[index]) index = i;
    rounded[index] = roundWeight(Math.max(0, rounded[index] + drift));
  }
  return rounded;
}
