import summaries from "@/data/company-description-summaries.json";
import { exchangeOf, isCanadianFund, isKnownFund, normalizeTicker } from "@/lib/market";
import { isCoveredHoldingTicker } from "./coveredTickers";
import type { ImportPreviewRow, NormalizedImportRow } from "./types";

export const HEDGED_HOLDING = "Hedged";

const CANADIAN_STOCKS = new Set([
  ...Object.entries(summaries as Record<string, { form?: string }>)
    .filter(([, row]) => row.form === "40-F")
    .map(([ticker]) => normalizeTicker(ticker)),
  "SHOP", "CNQ", "SU", "CM", "ENB", "CP", "CNI", "TRI",
]);

export type HedgeContext = {
  broker?: string | null;
  quotes?: Record<string, number>;
  cadPerUsd?: number | null;
};

function unitPrice(row: Pick<NormalizedImportRow, "marketPrice" | "marketValue" | "shares" | "avgCost">) {
  if (row.marketPrice && row.marketPrice > 0) return row.marketPrice;
  if (row.marketValue && row.shares > 0) return row.marketValue / row.shares;
  if (row.avgCost && row.avgCost > 0) return row.avgCost;
  return null;
}

export function isCanadianStockTicker(ticker: string) {
  const id = normalizeTicker(ticker);
  if (!id) return false;
  if (id.endsWith(".TO") || id.endsWith(".V") || id.endsWith(".CN") || id.endsWith(".TSX")) return true;
  if (exchangeOf(id) === "TSX" && !isCanadianFund(id)) return true;
  return CANADIAN_STOCKS.has(id) || CANADIAN_STOCKS.has(id.replace(/\.TO$/, ""));
}

function looksHedgedLabel(row: Pick<NormalizedImportRow, "ticker" | "listingHint" | "ocrSource" | "warnings">) {
  if (row.listingHint === "cdr") return true;
  const text = `${row.ticker} ${row.ocrSource ?? ""} ${row.warnings.join(" ")}`;
  return /\b(CDR|CAD[- ]?HEDGED|CURRENCY[- ]?HEDGED)\b/i.test(text) || /\.NE\b/i.test(row.ticker);
}

function isHedgeCandidate(row: NormalizedImportRow) {
  if (!row.ticker || row.shares <= 0) return false;
  if (!isCoveredHoldingTicker(row.ticker)) return false;
  if (isCanadianFund(row.ticker) || isKnownFund(row.ticker) || isCanadianStockTicker(row.ticker)) return false;
  return row.currency === "CAD" || looksHedgedLabel(row);
}

function quoteMismatch(row: NormalizedImportRow, context: HedgeContext) {
  const quote = context.quotes?.[normalizeTicker(row.ticker)] ?? context.quotes?.[row.ticker];
  const cadPerUsd = context.cadPerUsd;
  const price = unitPrice(row);
  if (!quote || !cadPerUsd || !price) return false;
  const expected = quote * cadPerUsd;
  return Math.abs(price - expected) / expected > 0.35;
}

function quoteMatches(row: NormalizedImportRow, context: HedgeContext) {
  const quote = context.quotes?.[normalizeTicker(row.ticker)] ?? context.quotes?.[row.ticker];
  const cadPerUsd = context.cadPerUsd;
  const price = unitPrice(row);
  if (!quote || !cadPerUsd || !price) return false;
  const expected = quote * cadPerUsd;
  return Math.abs(price - expected) / expected <= 0.35;
}

/** CAD-hedged US stock receipts reuse the US ticker. Keep USD stocks, Canadian stocks, and Canadian ETFs. */
export function isHedgedStockHolding(
  row: NormalizedImportRow,
  rows: NormalizedImportRow[],
  context: HedgeContext = {},
) {
  if (!isHedgeCandidate(row)) return false;
  if (looksHedgedLabel(row)) return true;
  const usdTwin = rows.find(item => item.ticker === row.ticker && item.currency === "USD" && item.shares > 0);
  if (usdTwin) return true;
  if (quoteMismatch(row, context)) return true;
  if (quoteMatches(row, context)) return false;
  return context.broker === "wealthsimple" && row.currency === "CAD";
}

export function markHedgedHoldings<T extends NormalizedImportRow>(rows: T[], context: HedgeContext = {}): T[] {
  return rows.map(row => {
    const warnings = row.warnings.filter(warning => warning !== HEDGED_HOLDING);
    if (!isHedgedStockHolding({ ...row, warnings }, rows, context)) {
      return warnings.length === row.warnings.length ? row : { ...row, warnings };
    }
    return {
      ...row,
      warnings: [...warnings, HEDGED_HOLDING],
      unsupported: true,
      ...("selected" in row ? { selected: false } : {}),
    };
  });
}

export function hedgedHoldingsMessage(tickers: string[]) {
  const names = [...new Set(tickers.filter(Boolean))];
  if (!names.length) return "";
  if (names.length === 1) {
    return `The hedged ${names[0]} holding is unavailable to add because hedged stocks are not available on the platform.`;
  }
  const list = names.length === 2
    ? `${names[0]} and ${names[1]}`
    : `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
  return `The hedged ${list} holdings are unavailable to add because hedged stocks are not available on the platform.`;
}

export function hedgedHoldingTickers(rows: Array<Pick<ImportPreviewRow, "ticker" | "warnings">>) {
  return rows.filter(row => row.warnings.includes(HEDGED_HOLDING)).map(row => row.ticker);
}
