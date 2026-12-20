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
const OPTION_RE = /\b(CALL|PUT|OPTION)\b|\b\d{6}[CP]\d{8}\b/i;
const SHORT_RE = /\b(SHORT|SOLD SHORT)\b/i;
const LABELED_SHARES_RE = /(?:shares|share|qty|quantity|units|quantit[eé])\s*[:\-]?\s*\$?(-?\d[\d,]*(?:\.\d+)?)|(-?\d[\d,]*(?:\.\d+)?)\s*(?:shares|share|shs|units)\b/i;
const LABELED_AVG_RE = /(?:average cost basis|average price paid|average unit cost|average cost(?:\s*\/\s*unit)?|avg\.?\s*cost|avg\.?\s*price|average price|price paid|cost\s*\/\s*share|cost per share|cost basis per share|unit cost|trade price|trd prc|prix moyen|co[uû]t unitaire(?: moyen)?)\s*[:\-]?\s*\$?(-?\d[\d,]*(?:\.\d+)?)/i;
const LABELED_BOOK_RE = /(?:book value|book cost|total cost|cost basis(?!\s*per share)|valeur comptable|co[uû]t comptable)\s*[:\-]?\s*\$?(-?\d[\d,]*(?:\.\d+)?)/i;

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
  labeledShares: boolean;
}): "high" | "medium" | "low" {
  if (!opts.shares || opts.shares <= 0) return "low";
  if (opts.exactTicker && opts.labeledShares && !opts.fuzzy) return "high";
  if (opts.exactTicker && !opts.ambiguousNumbers && !opts.fuzzy) return "high";
  if (opts.exactTicker || !opts.fuzzy) return "medium";
  return "low";
}

function labeledNumber(text: string, pattern: RegExp) {
  const match = text.match(pattern);
  if (!match) return null;
  return parseNumber(match[1] || match[2] || "");
}

function isLabelTicker(tokens: string[], index: number) {
  const token = tokens[index]?.toUpperCase() ?? "";
  const prev = tokens[index - 1]?.toUpperCase() ?? "";
  const next = tokens[index + 1]?.toUpperCase() ?? "";
  return (token === "COST" && (/^(AVERAGE|AVG|BOOK|TOTAL|UNIT)$/.test(prev) || /^(BASIS|SHARE|PER|UNIT)$/.test(next)))
    || (token === "VALUE" && /^(MARKET|BOOK|MKT|TOTAL)$/.test(prev))
    || (token === "PRICE" && /^(AVG|AVERAGE|LAST|MARKET|PAID)$/.test(prev));
}

function lineHasTicker(line: string) {
  const tokens = tokenize(line);
  return tokens.some((token, index) => !NOISE_RE.test(token) && !isLabelTicker(tokens, index) && matchCoveredTicker(token));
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

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    lineNo += 1;
    const accountHit = line.match(ACCOUNT_RE);
    if (accountHit && !/\$/.test(line) && tokenize(line).length <= 6) {
      accountContext = accountHit[1].toUpperCase().replace(/\s+/g, " ");
    }

    const tokens = tokenize(line);
    if (!tokens.length) continue;
    if (/^(CASH|TOTAL|SUBTOTAL)$/i.test(tokens[0]) && !tokens.some(token => matchCoveredTicker(token))) continue;

    let tickerMatch: ReturnType<typeof matchCoveredTicker> = null;
    let tickerTokenIndex = -1;
    for (let i = 0; i < tokens.length; i++) {
      if (NOISE_RE.test(tokens[i]) || isLabelTicker(tokens, i)) continue;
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

    const nearby = [line];
    for (let ahead = index + 1; ahead < lines.length && nearby.length < 4; ahead++) {
      if (lineHasTicker(lines[ahead]) || ACCOUNT_RE.test(lines[ahead])) break;
      nearby.push(lines[ahead]);
    }
    const context = nearby.join(" ");

    const numberTokens = tokens
      .filter((_, i) => i !== tickerTokenIndex)
      .map(parseNumber)
      .filter((n): n is number => n !== null && n > 0);

    const currencyToken = tokens.find(t => CURRENCY_RE.test(t));
    const currency = currencyToken ? parseCurrency(currencyToken) : null;
    const picked = pickSharesAndPrices(numberTokens);
    const labeledShares = labeledNumber(context, LABELED_SHARES_RE);
    const labeledAvg = labeledNumber(context, LABELED_AVG_RE);
    const labeledBook = labeledNumber(context, LABELED_BOOK_RE);
    const shares = labeledShares ?? picked.shares;
    let avgCost = labeledAvg;
    let derivedAvg = false;
    if (avgCost === null && labeledBook && shares && shares > 0) {
      avgCost = Math.round((labeledBook / shares) * 10000) / 10000;
      derivedAvg = true;
    }
    const marketPrice = picked.marketPrice;
    const marketValue = picked.marketValue;
    const option = OPTION_RE.test(context);
    const short = SHORT_RE.test(context) || (shares !== null && shares < 0);

    const ambiguousNumbers = numberTokens.length >= 4 && labeledShares === null;
    const conf = confidenceFor({
      exactTicker: tickerMatch.exact,
      shares: shares !== null && shares > 0 ? shares : null,
      ambiguousNumbers,
      fuzzy: !tickerMatch.exact,
      labeledShares: labeledShares !== null,
    });

    const warnings: string[] = ["From screenshot OCR — verify before confirming"];
    if (!tickerMatch.exact) warnings.push(`Ticker inferred from OCR (“${tickerMatch.from}” → ${tickerMatch.ticker})`);
    if (ambiguousNumbers) warnings.push("Multiple numbers on the line — quantity may be wrong");
    if (shares === null || shares <= 0) warnings.push("Could not read share quantity");
    if (derivedAvg) warnings.push("Average cost calculated from labeled book value and shares");
    if (option) warnings.push("Option rows are skipped");
    if (short) warnings.push("Short positions are skipped");
    if (conf === "low") warnings.push("Low OCR confidence");
    else if (conf === "medium") warnings.push("Medium OCR confidence");

    const listingHint = listingHintForTicker(tickerMatch.ticker);
    const unsupported = option || short || shares === null || shares <= 0;

    rows.push({
      line: lineNo,
      ticker: tickerMatch.ticker,
      shares: shares && shares > 0 ? shares : 0,
      avgCost: option || short ? null : avgCost,
      currency,
      account: accountContext,
      marketPrice,
      marketValue,
      warnings,
      unsupported,
      listingHint,
      confidence: unsupported ? "low" : conf,
      ocrSource: context,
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
