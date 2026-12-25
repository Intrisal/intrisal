import universe from "@/lib/marketstackUniverse.json";
import { CATALOG, isCanadianFund, normalizeTicker } from "@/lib/market";

/** Covered Intrisal symbols for holdings import validation (CATALOG + Marketstack universe + Canadian ETFs). */
const COVERED = new Set<string>([
  ...CATALOG.map(([ticker]) => normalizeTicker(ticker)),
  ...universe.stocks.map(normalizeTicker),
  ...universe.etfs.map(normalizeTicker),
]);

let coveredListCache: string[] | null = null;
let platformTickers = new Set<string>();

/** Platform tickers with stored research coverage, including names outside the ranked import universe. */
export function setPlatformHoldingTickers(tickers: Iterable<string>) {
  platformTickers = new Set([...tickers].map(normalizeTicker).filter(Boolean));
  coveredListCache = null;
}

/** Sorted covered tickers for OCR whitelist matching. */
export function coveredHoldingTickers(): readonly string[] {
  if (!coveredListCache) {
    const all = new Set<string>([...COVERED, ...platformTickers]);
    for (const id of all) {
      if (isCanadianFund(id) && !id.includes(".")) all.add(`${id}.TO`);
    }
    coveredListCache = [...all].sort((a, b) => b.length - a.length || a.localeCompare(b));
  }
  return coveredListCache;
}

export function isCoveredHoldingTicker(ticker: string) {
  const id = normalizeTicker(ticker);
  if (COVERED.has(id) || platformTickers.has(id) || isCanadianFund(id)) return true;
  // Accept exchange-qualified Canadian forms that normalize into covered names.
  if (id.endsWith(".TO") && (COVERED.has(id.slice(0, -3)) || platformTickers.has(id.slice(0, -3)) || isCanadianFund(id.slice(0, -3)))) return true;
  return false;
}

export function listingHintForTicker(rawTicker: string): "us" | "tsx" | "cdr" | "other" {
  const id = rawTicker.trim().toUpperCase();
  if (/\.NE(?:\b|$)/.test(id) || /\bCDR\b/.test(id) || id.includes(":NE")) return "cdr";
  if (id.endsWith(".TO") || id.endsWith(".TSX") || isCanadianFund(normalizeTicker(id))) return "tsx";
  if (/^[A-Z][A-Z0-9.]{0,9}$/.test(normalizeTicker(id))) return "us";
  return "other";
}
