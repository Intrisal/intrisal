import { DEFAULT_ACCOUNT } from "@/lib/holdingsPortfolio";
import { listingHintForTicker } from "../coveredTickers";
import { matchCoveredTicker } from "./matchTicker";
import type { ImportCurrency, NormalizedImportRow } from "../types";

export type OcrExtractedRow = NormalizedImportRow & {
  confidence: "high" | "medium" | "low";
  ocrSource: string;
};

const ACCOUNT_RE = /\b(TFSA|RRSP|FHSA|RESP|LIRA|LIF|RIF|RRIF|MARGIN|NON[- ]?REGISTERED|CASH)\b/i;
const CURRENCY_RE = /\b(USD|CAD|US\$|C\$|CA\$)\b/i;
const NOISE_RE = /^(SYMBOL|TICKER|QTY|QUANTITY|SHARES|PRICE|VALUE|ACCOUNT|AVG|AVERAGE|MARKET|HOLDINGS|POSITIONS|DESCRIPTION|NAME|OPEN|CLOSED|PORTFOLIO|TOTAL|BALANCE|DIREXION|VANGUARD|ISHARES|FIDELITY|SCHWAB|BLACKROCK|INVESCO)$/i;

function parseNumber(raw: string): number | null {
  const cleaned = raw.replace(/[$£€,\s]/g, "").replace(/^\((.+)\)$/, "-$1");
  if (!cleaned || !/^-?\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

function parseCurrency(raw: string): ImportCurrency | null {
  const value = raw.toUpperCase();
  if (value.includes("USD") || value === "US$" || value === "$") return "USD";
  if (value.includes("CAD") || value === "C$" || value === "CA$") return "CAD";
  return null;
}

function tokenize(line: string): string[] {
  return line
    .replace(/[|•·]/g, " ")
    .split(/\s+/)
    .map(t => t.trim())
    .filter(Boolean);
}

function pickSharesAndPrices(numbers: number[]): {
  shares: number | null;
  marketPrice: number | null;
  marketValue: number | null;
  avgCost: number | null;
} {
  if (!numbers.length) {
    return { shares: null, marketPrice: null, marketValue: null, avgCost: null };
  }
  // Quantity is usually the first moderate number; large values are market value.
  let shares: number | null = null;
  let marketPrice: number | null = null;
  let marketValue: number | null = null;
  const rest = [...numbers];

  const qtyIdx = rest.findIndex(n => n > 0 && n < 1_000_000 && (Number.isInteger(n) || n < 100_000));
  if (qtyIdx >= 0) {
    shares = rest.splice(qtyIdx, 1)[0];
  }

  if (rest.length) {
    const valueIdx = rest.reduce((best, n, i) => (n > (rest[best] ?? -Infinity) ? i : best), 0);
    if (rest[valueIdx] >= 50) {
      marketValue = rest.splice(valueIdx, 1)[0];
    }
  }
  if (rest.length) marketPrice = rest[0];
  if (rest.length > 1) {
    // Never invent avg cost from unlabeled OCR numbers — leave null.
  }

  return { shares, marketPrice, marketValue, avgCost: null };
}

function confidenceFor(opts: {
  exactTicker: boolean;
  shares: number | null;
  ambiguousNumbers: boolean;
  fuzzy: boolean;
}): "high" | "medium" | "low" {
  if (!opts.shares || opts.shares <= 0) return "low";
  if (opts.exactTicker && !opts.ambiguousNumbers && !opts.fuzzy) return "high";
  if (opts.exactTicker || !opts.fuzzy) return "medium";
  return "low";
}

/**
 * Parse OCR plain text into candidate holding rows.
 * Works across broker UIs by matching covered tickers on each line, then nearby numbers.
 */
export function extractHoldingsFromOcrText(
  text: string,
  options?: { defaultAccount?: string },
): OcrExtractedRow[] {
  const defaultAccount = options?.defaultAccount?.trim() || DEFAULT_ACCOUNT;
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const rows: OcrExtractedRow[] = [];
  let accountContext = defaultAccount;
  let lineNo = 1;

  for (const line of lines) {
    lineNo += 1;
    const accountHit = line.match(ACCOUNT_RE);
    if (accountHit && !/\$/.test(line) && tokenize(line).length <= 6) {
      accountContext = accountHit[1].toUpperCase().replace(/\s+/g, " ");
    }

    const tokens = tokenize(line);
    if (!tokens.length) continue;

    let tickerMatch: ReturnType<typeof matchCoveredTicker> = null;
    let tickerTokenIndex = -1;
    for (let i = 0; i < tokens.length; i++) {
      if (NOISE_RE.test(tokens[i])) continue;
      const match = matchCoveredTicker(tokens[i]);
      if (match) {
        // Prefer longer / earlier exact matches.
        if (!tickerMatch || (match.exact && !tickerMatch.exact) || match.ticker.length > tickerMatch.ticker.length) {
          tickerMatch = match;
          tickerTokenIndex = i;
        }
      }
    }
    if (!tickerMatch || tickerTokenIndex < 0) continue;

    const numberTokens = tokens
      .filter((_, i) => i !== tickerTokenIndex)
      .map(parseNumber)
      .filter((n): n is number => n !== null && n > 0);

    const currencyToken = tokens.find(t => CURRENCY_RE.test(t));
    const currency = currencyToken ? parseCurrency(currencyToken) : null;
    const { shares, marketPrice, marketValue, avgCost } = pickSharesAndPrices(numberTokens);

    const ambiguousNumbers = numberTokens.length >= 4;
    const conf = confidenceFor({
      exactTicker: tickerMatch.exact,
      shares,
      ambiguousNumbers,
      fuzzy: !tickerMatch.exact,
    });

    const warnings: string[] = ["From screenshot OCR — verify before confirming"];
    if (!tickerMatch.exact) warnings.push(`Ticker inferred from OCR (“${tickerMatch.from}” → ${tickerMatch.ticker})`);
    if (ambiguousNumbers) warnings.push("Multiple numbers on the line — quantity may be wrong");
    if (shares === null) warnings.push("Could not read share quantity");
    if (conf === "low") warnings.push("Low OCR confidence");
    else if (conf === "medium") warnings.push("Medium OCR confidence");

    const listingHint = listingHintForTicker(tickerMatch.ticker);

    rows.push({
      line: lineNo,
      ticker: tickerMatch.ticker,
      shares: shares ?? 0,
      avgCost,
      currency,
      account: accountContext,
      marketPrice,
      marketValue,
      warnings,
      unsupported: shares === null || shares <= 0,
      listingHint,
      confidence: conf,
      ocrSource: line,
    });
  }

  // Deduplicate identical ticker+account keeping the highest-confidence / most shares.
  const byKey = new Map<string, OcrExtractedRow>();
  const rank = { high: 3, medium: 2, low: 1 } as const;
  for (const row of rows) {
    const key = `${row.ticker}::${row.account}`;
    const prev = byKey.get(key);
    if (!prev || rank[row.confidence] > rank[prev.confidence]
      || (rank[row.confidence] === rank[prev.confidence] && row.shares > prev.shares)) {
      byKey.set(key, row);
    }
  }

  return [...byKey.values()];
}
