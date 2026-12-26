import { DEFAULT_ACCOUNT } from "@/lib/holdingsPortfolio";
import { holdingSymbol, UNAVAILABLE_HOLDING } from "../availability";
import { isCoveredHoldingTicker, listingHintForTicker } from "../coveredTickers";
import type { ImportCurrency } from "../types";
import type { OcrExtractedRow } from "./extractRows";

const CURRENCY_TOKEN = /^(USD|CAD|USP|USB|USO|US\$|C\$|CAP|C4D)$/i;

/** True when OCR shows a quantity, average-cost, and total holdings table. */
export function looksLikeQtyCostTable(text: string) {
  return /\bqty\b|\bquantity\b/i.test(text)
    && /\bavg\.?\s*cost\b|\baverage cost\b/i.test(text)
    && /\btotal\b/i.test(text);
}

function currencyFromToken(token: string): ImportCurrency | null {
  const value = token.toUpperCase();
  if (value === "CAD" || value === "CAP" || value === "C$") return "CAD";
  if (value === "C4D") return "CAD";
  if (CURRENCY_TOKEN.test(token)) return "USD";
  return null;
}

function money(raw: string) {
  const value = Number(raw.replace(/,/g, ""));
  return Number.isFinite(value) && value > 0 ? value : null;
}

function quantity(raw: string) {
  const value = Number(raw.replace(/,/g, ""));
  return Number.isFinite(value) && value > 0 ? value : null;
}

/** Uppercase ticker tokens from a crop or row read. Lowercase OCR is a damaged read, not a symbol. */
export function cropTickerSymbols(text: string) {
  const symbols: string[] = [];
  for (const raw of text.trim().split(/\s+/)) {
    const letters = raw.replace(/[^A-Za-z]/g, "");
    if (letters.length < 2 || letters.length > 6) continue;
    if (letters !== letters.toUpperCase()) continue;
    const symbol = holdingSymbol(letters);
    if (symbol && !symbols.includes(symbol)) symbols.push(symbol);
  }
  return symbols;
}

/**
 * Choose the ticker that the row crops actually read.
 * A logo letter stuck on the front, or a shorter prefix, is dropped when the printed symbol was also read.
 */
export function chooseCropTicker(reads: Array<{ text: string; confidence: number }>) {
  const votes = new Map<string, number>();
  const confidence = new Map<string, number>();
  for (const read of reads) {
    const symbols = cropTickerSymbols(read.text);
    for (const symbol of symbols) {
      if (symbol.length >= 4 && symbols.includes(symbol.slice(1))) continue;
      votes.set(symbol, (votes.get(symbol) ?? 0) + 1);
      confidence.set(symbol, Math.max(confidence.get(symbol) ?? 0, read.confidence));
    }
  }
  for (const symbol of [...votes.keys()]) {
    if (symbol.length >= 4 && votes.has(symbol.slice(1))) votes.delete(symbol);
    if ([...votes.keys()].some(other => other !== symbol && other.startsWith(symbol) && other.length > symbol.length)) {
      votes.delete(symbol);
    }
  }
  const longer = [...votes.keys()].filter(symbol => symbol.length >= 3);
  if (longer.length) {
    for (const symbol of [...votes.keys()]) {
      if (symbol.length <= 2) votes.delete(symbol);
    }
  }
  const ranked = [...votes.entries()].sort((left, right) => right[1] - left[1] || right[0].length - left[0].length);
  const best = ranked[0];
  if (!best) return null;
  const [symbol, count] = best;
  // A two-letter ticker needs a repeated uppercase read. One weak crop is not enough.
  if (symbol.length <= 2 && count < 2 && (confidence.get(symbol) ?? 0) < 85) return null;
  return symbol;
}

/** Quantity, average cost, and total from a numeric row read such as `3.1516 $179.95 $578.00`. */
export function tableNumbersFromOcr(text: string) {
  const shares = text.match(/(\d[\d,]*(?:\.\d+)?)\s*\$/)?.[1] ?? null;
  const dollars = [...text.matchAll(/\$\s*(\d[\d,]*(?:\.\d+)?)/g)].map(match => match[1] ?? "").filter(Boolean);
  if (!shares || dollars.length < 2) return null;
  const qty = quantity(shares);
  const avgCost = money(dollars[0] ?? "");
  const marketValue = money(dollars[1] ?? "");
  if (!qty || !avgCost || !marketValue) return null;
  return { shares: qty, avgCost, marketValue, sharesText: shares, avgText: dollars[0], totalText: dollars[1] };
}

export function currencyFromTableText(text: string): ImportCurrency | null {
  const token = text.match(/\b(USD|CAD|USP|USB|USO|CAP|C4D|US\$|C\$)\b/i)?.[1] ?? "";
  return token ? currencyFromToken(token) : null;
}

/**
 * Use the letters that were read. Case may change, but a shorter or damaged
 * token is never completed into a different ticker.
 */
function exactTableTicker(tokens: string[]) {
  const symbols: string[] = [];
  for (const raw of tokens) {
    const token = raw.replace(/[^A-Za-z0-9.-]/g, "");
    if (token.length < 2) continue;
    const letters = token.replace(/[^A-Za-z]/g, "");
    if (!letters) continue;
    const folded = token.toUpperCase();
    const titleCase = token[0] === token[0]?.toUpperCase() && token.slice(1) === token.slice(1).toLowerCase();
    // Lowercase OCR such as "sox" or "cow" is a damaged read, not a ticker to keep.
    if (token === token.toLowerCase()) continue;
    if (token !== folded && !titleCase) continue;
    const symbol = holdingSymbol(folded) ?? (isCoveredHoldingTicker(folded) ? folded : null);
    if (symbol) symbols.push(symbol);
  }
  return symbols.at(-1) ?? null;
}

function tableRow(opts: {
  line: number;
  ticker: string;
  shares: number;
  avgCost: number;
  marketValue: number;
  currency: ImportCurrency | null;
  source: string;
}): OcrExtractedRow {
  const covered = isCoveredHoldingTicker(opts.ticker);
  const warnings = ["From screenshot OCR — verify before confirming", "Average cost read from the holdings table"];
  if (!covered) warnings.push(UNAVAILABLE_HOLDING);
  return {
    line: opts.line,
    ticker: opts.ticker,
    shares: opts.shares,
    avgCost: opts.avgCost,
    currency: opts.currency,
    account: DEFAULT_ACCOUNT,
    marketPrice: null,
    marketValue: opts.marketValue,
    warnings,
    unsupported: !covered,
    listingHint: listingHintForTicker(opts.ticker),
    confidence: covered ? "high" : "low",
    ocrSource: opts.source,
  };
}

/**
 * Read rows shaped like:
 * AMD USD 14.89% 1.3209 $491.18 $563.77
 * The ticker is the symbol printed on that line. No other ticker is inferred.
 */
export function extractHoldingsFromQtyCostTable(text: string): OcrExtractedRow[] {
  if (!looksLikeQtyCostTable(text)) return [];
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const byTicker = new Map<string, OcrExtractedRow>();

  lines.forEach((line, index) => {
    const tokens = line.split(/\s+/).filter(Boolean);
    const currencyAt = tokens.findIndex(token => CURRENCY_TOKEN.test(token.replace(/[^A-Za-z$]/g, "")) || CURRENCY_TOKEN.test(token));
    if (currencyAt <= 0) return;
    const ticker = exactTableTicker(tokens.slice(0, currencyAt));
    if (!ticker) return;
    const currency = currencyFromToken(tokens[currencyAt] ?? "");
    const rest = tokens.slice(currencyAt + 1).join(" ");
    const qtyMatch = rest.match(/(?:^|\s)(\d[\d,]*(?:\.\d+)?)(?=\s+\$)/);
    const dollars = [...rest.matchAll(/\$\s*(\d[\d,]*(?:\.\d+)?)/g)].map(match => money(match[1] ?? "")).filter((value): value is number => value !== null);
    const shares = qtyMatch ? quantity(qtyMatch[1] ?? "") : null;
    const avgCost = dollars[0] ?? null;
    const marketValue = dollars[1] ?? null;
    if (!shares || !avgCost || !marketValue) return;
    const row = tableRow({
      line: index + 1,
      ticker,
      shares,
      avgCost,
      marketValue,
      currency,
      source: line,
    });
    const previous = byTicker.get(ticker);
    if (!previous || (previous.shares === shares && previous.avgCost === avgCost)) byTicker.set(ticker, previous ?? row);
    else if (Math.abs(previous.shares - shares) / Math.max(previous.shares, shares) <= 0.02) byTicker.set(ticker, row);
  });

  return [...byTicker.values()];
}
