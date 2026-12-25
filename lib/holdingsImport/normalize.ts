import { DEFAULT_ACCOUNT } from "@/lib/holdingsPortfolio";
import { normalizeTicker } from "@/lib/market";
import { holdingSymbol, UNAVAILABLE_HOLDING, UNRECOGNIZABLE_HOLDING } from "./availability";
import { isCoveredHoldingTicker, listingHintForTicker } from "./coveredTickers";
import type { ColumnMapping, ImportCurrency, NormalizedImportRow, RawImportRow } from "./types";

function cell(row: RawImportRow, header: string | undefined) {
  if (!header) return "";
  const value = row[header];
  return value == null ? "" : String(value).trim();
}

function parseNumber(raw: string): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[$£€,\s]/g, "").replace(/^\((.+)\)$/, "-$1");
  if (!cleaned || cleaned === "-" || cleaned === "—") return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

function parseCurrency(raw: string): ImportCurrency | null {
  const value = raw.trim().toUpperCase();
  if (value === "USD" || value === "US$" || value === "$USD") return "USD";
  if (value === "CAD" || value === "C$" || value === "CA$" || value === "$CAD") return "CAD";
  return null;
}

function stripExchangePrefix(raw: string) {
  // NASDAQ:AAPL / TSE:VFV / NYSE:BRK.B → ticker only
  const matched = raw.trim().match(/^(?:[A-Z]{2,10}:)?(.+)$/i);
  return (matched?.[1] ?? raw).trim();
}

function parseSharesExact(raw: string): { shares: number | null; warning?: string } {
  if (!raw) return { shares: null, warning: "Missing shares" };
  // "14.2198 shares" / "Qty 10" → keep the numeric token.
  const numeric = raw.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
  const cleaned = (numeric?.[0] ?? raw.replace(/,/g, "").trim()).trim();
  if (!cleaned) return { shares: null, warning: "Missing shares" };
  if (!/^-?\d+(?:\.\d+)?$/.test(cleaned)) {
    const value = Number(cleaned);
    if (!Number.isFinite(value)) return { shares: null, warning: "Invalid shares" };
    return { shares: value, warning: "Shares parsed with lossy formatting" };
  }
  const shares = Number(cleaned);
  if (!Number.isFinite(shares) || shares < 0) return { shares: null, warning: "Invalid shares" };
  return { shares };
}

const VALUE_TOLERANCE = 0.02; // absolute currency units
const VALUE_TOLERANCE_PCT = 0.002; // 0.2%

export function normalizeImportRows(
  rows: RawImportRow[],
  mapping: ColumnMapping,
  options?: { defaultAccount?: string },
): NormalizedImportRow[] {
  const defaultAccount = options?.defaultAccount?.trim() || DEFAULT_ACCOUNT;
  const out: NormalizedImportRow[] = [];

  rows.forEach((row, index) => {
    const line = index + 2; // header is line 1
    const warnings: string[] = [];
    const rawTicker = cell(row, mapping.ticker);
    const sharesRaw = cell(row, mapping.shares);
    const avgRaw = cell(row, mapping.avgCost);
    const currencyRaw = cell(row, mapping.currency);
    const accountRaw = cell(row, mapping.account);
    const marketPrice = parseNumber(cell(row, mapping.marketPrice));
    const marketValue = parseNumber(cell(row, mapping.marketValue));

    if (!rawTicker && !sharesRaw && !avgRaw && !accountRaw) return;

    const { shares, warning: sharesWarning } = parseSharesExact(sharesRaw);
    if (sharesWarning) warnings.push(sharesWarning);

    const ticker = rawTicker ? normalizeTicker(stripExchangePrefix(rawTicker)) : "";
    const recognized = Boolean(ticker && (isCoveredHoldingTicker(ticker) || holdingSymbol(ticker)));
    if (!rawTicker || !recognized) {
      warnings.push(UNRECOGNIZABLE_HOLDING);
    }
    if (shares === null) {
      warnings.push("Missing or invalid shares");
    }

    const listingHint = rawTicker ? listingHintForTicker(stripExchangePrefix(rawTicker)) : "other";

    const avgCost = parseNumber(avgRaw);
    if (avgRaw && avgCost === null) warnings.push("Invalid average cost");
    if (avgCost !== null && avgCost <= 0) warnings.push("Average cost must be greater than zero");

    const currency = parseCurrency(currencyRaw);
    if (currencyRaw && !currency) warnings.push("Unrecognized currency");

    const account = accountRaw || defaultAccount;
    const unsupported = !recognized || !isCoveredHoldingTicker(ticker);
    if (recognized && unsupported) warnings.push(UNAVAILABLE_HOLDING);

    // Reconciliation: shares * market price ≈ market value (warn only; never correct).
    if (shares !== null && marketPrice !== null && marketValue !== null && shares > 0 && marketPrice > 0) {
      const implied = shares * marketPrice;
      const delta = Math.abs(implied - marketValue);
      const tol = Math.max(VALUE_TOLERANCE, Math.abs(marketValue) * VALUE_TOLERANCE_PCT);
      if (delta > tol) {
        warnings.push("Shares × price does not match market value");
      }
    }

    out.push({
      line,
      ticker: ticker || rawTicker.toUpperCase(),
      shares: shares ?? 0,
      avgCost: avgCost !== null && avgCost > 0 ? avgCost : null,
      currency,
      account,
      marketPrice,
      marketValue,
      warnings,
      unsupported: unsupported || shares === null || !ticker,
      listingHint,
    });
  });

  return out;
}
