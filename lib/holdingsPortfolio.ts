import type { HoldingPosition } from "@/components/HoldingsSession";
import { normalizeTicker } from "@/lib/market";

export const DEFAULT_ACCOUNT = "Default";
export const PORTFOLIO_VERSION = 2 as const;

export type PortfolioPayload = {
  portfolioVersion: typeof PORTFOLIO_VERSION;
  positions: HoldingPosition[];
};

const isCashTicker = (ticker: string) => ticker === "cash:USD" || ticker === "cash:CAD";

export function positionAccount(position: { account?: string | null }) {
  const value = position.account?.trim();
  return value || DEFAULT_ACCOUNT;
}

export function positionKey(ticker: string, account?: string | null) {
  return `${ticker}::${positionAccount({ account })}`;
}

export function normalizeHoldingPosition(raw: Partial<HoldingPosition> & { ticker: string }): HoldingPosition {
  const cash = isCashTicker(raw.ticker);
  const ticker = cash ? raw.ticker : normalizeTicker(raw.ticker);
  const account = cash ? DEFAULT_ACCOUNT : positionAccount(raw);
  const currency = raw.currency === "USD" || raw.currency === "CAD" ? raw.currency : undefined;
  return {
    ticker,
    shares: raw.shares ?? 0,
    target: raw.target ?? 0,
    account,
    ...(raw.averagePrice !== undefined ? { averagePrice: raw.averagePrice } : {}),
    ...(currency ? { currency } : {}),
    ...(raw.targetEdited === true ? { targetEdited: true } : {}),
  };
}

function isPosition(value: unknown): value is HoldingPosition {
  if (!value || typeof value !== "object") return false;
  const p = value as Partial<HoldingPosition>;
  return typeof p.ticker === "string"
    && Number.isFinite(p.shares) && (p.shares as number) >= 0
    && Number.isFinite(p.target) && (p.target as number) >= 0 && (p.target as number) <= 100
    && (p.averagePrice === undefined || (Number.isFinite(p.averagePrice) && (p.averagePrice as number) > 0))
    && (p.currency === undefined || p.currency === "USD" || p.currency === "CAD")
    && (p.account === undefined || typeof p.account === "string")
    && (p.targetEdited === undefined || typeof p.targetEdited === "boolean");
}

/** Parse decrypted or localStorage portfolio JSON (legacy array or v2 object). */
export function parsePortfolio(raw: string | null): HoldingPosition[] {
  const saved = JSON.parse(raw ?? "[]") as unknown;
  const list = Array.isArray(saved)
    ? saved
    : saved && typeof saved === "object" && Array.isArray((saved as PortfolioPayload).positions)
      ? (saved as PortfolioPayload).positions
      : null;
  if (!list || list.some(item => !isPosition(item))) {
    throw new Error("Invalid saved holdings");
  }
  return list.map(item => normalizeHoldingPosition(item));
}

export function serializePortfolio(positions: HoldingPosition[]): string {
  const payload: PortfolioPayload = {
    portfolioVersion: PORTFOLIO_VERSION,
    positions: positions.map(normalizeHoldingPosition),
  };
  return JSON.stringify(payload);
}

function mergeHoldingLots(
  positions: HoldingPosition[],
  keyFor: (position: HoldingPosition) => string,
  accountFor: (position: HoldingPosition) => string,
): HoldingPosition[] {
  const byKey = new Map<string, HoldingPosition>();
  for (const position of positions) {
    const next = normalizeHoldingPosition(position);
    const key = keyFor(next);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { ...next, account: accountFor(next) });
      continue;
    }
    const shares = next.shares + existing.shares;
    let averagePrice = next.averagePrice;
    if (existing.shares > 0) {
      if (next.shares === 0) averagePrice = existing.averagePrice;
      else if (existing.averagePrice !== undefined && averagePrice !== undefined) {
        averagePrice = Math.round((
          existing.averagePrice * (existing.shares / shares)
          + averagePrice * (next.shares / shares)
        ) * 10000) / 10000;
      } else {
        averagePrice = undefined;
      }
    }
    const mixedCurrency = Boolean(existing.currency && next.currency && existing.currency !== next.currency);
    byKey.set(key, {
      ...existing,
      ...next,
      shares,
      averagePrice: mixedCurrency ? undefined : averagePrice,
      account: accountFor(next),
      target: Math.max(next.target, existing.target),
      currency: mixedCurrency ? undefined : (next.currency ?? existing.currency),
      ...(existing.targetEdited || next.targetEdited ? { targetEdited: true } : {}),
    });
  }
  return [...byKey.values()];
}

export function mergeHoldingsByKey(positions: HoldingPosition[]): HoldingPosition[] {
  return mergeHoldingLots(
    positions,
    position => positionKey(position.ticker, position.account),
    position => positionAccount(position),
  );
}

/** Combine the same ticker across accounts into one total holding. */
export function mergeHoldingsByTicker(positions: HoldingPosition[]): HoldingPosition[] {
  return mergeHoldingLots(
    positions,
    position => position.ticker,
    () => DEFAULT_ACCOUNT,
  );
}

export type ImportMode = "merge" | "replace";

/** Merge imported rows into existing holdings, or replace non-cash positions. */
export function applyImportedHoldings(
  existing: HoldingPosition[],
  imported: HoldingPosition[],
  mode: ImportMode,
): HoldingPosition[] {
  const cash = existing.filter(p => isCashTicker(p.ticker));
  const base = mode === "replace" ? cash : existing;
  return mergeHoldingsByTicker([...base, ...imported.map(normalizeHoldingPosition)]);
}
