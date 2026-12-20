import { DEFAULT_ACCOUNT } from "@/lib/holdingsPortfolio";
import { isCoveredHoldingTicker, listingHintForTicker } from "../coveredTickers";
import { matchCoveredTicker, repairLeadingTicker } from "./matchTicker";
import { matchCoveredCompanyName } from "./names";
import { holdingNumbersAgree, holdingsNumbersIn, inferSharesPriceValue, reconcileHoldingNumbers } from "./reconcile";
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
const LABELED_SHARES_RE = /(?:qty|quantity|units|quantit[eé])\s*[:\-]?\s*\$?(-?\d[\d,]*(?:\.\d+)?)|(?:shares|share)\s*[:\-]?\s*(?!\$)(-?\d[\d,]*(?:\.\d+)?)|(-?\d[\d,]*(?:\.\d+)?)\s*(?:shares|share|shs|units)\b/i;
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

function numbersFrom(text: string) {
  return holdingsNumbersIn(text);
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
  return parseNumber(match[1] || match[2] || match[3] || "");
}

/** When market value lost a digit, the share count is the leftover number below the average and last price. */
function looseShareCount(numbers: number[]) {
  for (let i = 0; i < numbers.length; i++) {
    for (let j = i + 1; j < numbers.length; j++) {
      const left = numbers[i];
      const right = numbers[j];
      if (!(left > 0) || !(right > 0)) continue;
      if (Math.abs(left - right) / Math.max(left, right) > 0.35) continue;
      const floor = Math.min(left, right) * 0.75;
      const smaller = numbers.filter(value => value > 0 && value < floor);
      if (smaller.length === 1) return smaller[0];
    }
  }
  return null;
}

function lineTicker(line: string) {
  const tokens = tokenize(line);
  const leading = repairLeadingTicker(tokens[0] ?? "");
  if (leading) return leading.ticker;
  if (/^[A-Z][A-Z0-9.]{1,6}$/i.test(tokens[0] ?? "")) return matchCoveredCompanyName(line)?.ticker ?? null;
  for (let i = 1; i < tokens.length; i++) {
    if (NOISE_RE.test(tokens[i]) || isLabelTicker(tokens, i)) continue;
    const match = matchCoveredTicker(tokens[i]);
    if (match?.exact && match.ticker.length > 1) return match.ticker;
  }
  return matchCoveredCompanyName(line)?.ticker ?? null;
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
  return tokens.some((token, index) => !NOISE_RE.test(token) && !isLabelTicker(tokens, index) && matchCoveredTicker(token))
    || Boolean(matchCoveredCompanyName(line));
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

    let tickerMatch: ReturnType<typeof matchCoveredTicker> = repairLeadingTicker(tokens[0] ?? "");
    let tickerTokenIndex = tickerMatch ? 0 : -1;
    const leadingLooksLikeTicker = /^[A-Z][A-Z0-9.]{1,6}$/i.test(tokens[0] ?? "");
    if (!tickerMatch && !leadingLooksLikeTicker) {
      for (let i = 1; i < tokens.length; i++) {
        if (NOISE_RE.test(tokens[i]) || isLabelTicker(tokens, i)) continue;
        const match = matchCoveredTicker(tokens[i]);
        if (match?.exact && match.ticker.length > 1) {
          tickerMatch = match;
          tickerTokenIndex = i;
          break;
        }
      }
    }
    if (!tickerMatch) {
      tickerMatch = matchCoveredCompanyName(line);
      tickerTokenIndex = 0;
    }
    if (!tickerMatch || tickerTokenIndex < 0) continue;

    const nearby = [line];
    for (let ahead = index + 1; ahead < lines.length && nearby.length < 4; ahead++) {
      const nextTicker = lineTicker(lines[ahead]);
      if (nextTicker && nextTicker !== tickerMatch.ticker) break;
      if (ACCOUNT_RE.test(lines[ahead]) && !/\$/.test(lines[ahead])) break;
      if (!nextTicker && /^[A-Z][A-Z0-9.]{1,6}\b/.test(lines[ahead]) && numbersFrom(lines[ahead]).length === 0) break;
      if (numbersFrom(line).length >= 2 && !nextTicker && !/^(avg\.?|average|shares?|qty|quantity|market|book|cost)\b/i.test(lines[ahead])) break;
      nearby.push(lines[ahead]);
    }
    const context = nearby.join(" ");

    const numberTokens = numbersFrom(context);

    const currencyToken = tokens.find(t => CURRENCY_RE.test(t));
    const currency = currencyToken ? parseCurrency(currencyToken) : null;
    const picked = inferSharesPriceValue(numberTokens);
    const labeledShares = labeledNumber(context, LABELED_SHARES_RE);
    const labeledAvg = labeledNumber(context, LABELED_AVG_RE);
    const labeledBook = labeledNumber(context, LABELED_BOOK_RE);
    const repaired = reconcileHoldingNumbers({
      shares: labeledShares ?? picked.shares,
      avgCost: labeledAvg,
      marketPrice: picked.marketPrice,
      marketValue: picked.marketValue,
      bookValue: labeledBook,
    });
    let shares = repaired.shares;
    if ((!shares || shares <= 0) && picked.marketPrice) {
      const candidates = numberTokens.filter(value => value > 0 && value < picked.marketPrice! * 0.5
        && (picked.avgCost === null || Math.abs(value - picked.avgCost) > 0.001));
      if (candidates.length === 1) shares = candidates[0];
    }
    if (!shares || shares <= 0) shares = looseShareCount(numberTokens) ?? shares;
    let avgCost = labeledAvg;
    if (avgCost === null && picked.avgCost && shares && picked.marketPrice && picked.marketValue
      && holdingNumbersAgree({ shares, marketPrice: picked.marketPrice, marketValue: picked.marketValue })) {
      avgCost = picked.avgCost;
    }
    if (avgCost === null && picked.marketPrice) {
      const near = numberTokens.filter(value => value > picked.marketPrice! * 0.7 && value < picked.marketPrice! * 1.3 && Math.abs(value - picked.marketPrice!) > 0.001);
      if (near.length === 1) avgCost = near[0];
    }
    if (avgCost === null) {
      const closePairs: number[][] = [];
      for (let i = 0; i < numberTokens.length; i++) {
        for (let j = i + 1; j < numberTokens.length; j++) {
          const left = numberTokens[i];
          const right = numberTokens[j];
          if (left > 1 && right > 1 && Math.abs(left - right) / Math.max(left, right) <= 0.2) closePairs.push([left, right]);
        }
      }
      if (closePairs.length === 1) avgCost = closePairs[0][0];
    }
    let derivedAvg = false;
    if (avgCost === null && labeledBook && shares && shares > 0) {
      avgCost = Math.round(((repaired.bookValue ?? labeledBook) / shares) * 10000) / 10000;
      derivedAvg = true;
    }
    const marketPrice = repaired.marketPrice;
    const marketValue = repaired.marketValue;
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

  const byKey = new Map<string, OcrExtractedRow>();
  const rank = { high: 3, medium: 2, low: 1 } as const;
  for (const row of rows) {
    if (!isCoveredHoldingTicker(row.ticker)) continue;
    const key = `${row.ticker}::${row.account}`;
    const prev = byKey.get(key);
    const score = (item: OcrExtractedRow) => rank[item.confidence]
      + (item.shares > 0 ? 4 : 0)
      + (item.avgCost !== null ? 2 : 0)
      + (holdingNumbersAgree(item) ? 6 : 0)
      + (/\b\d[\d,]*(?:\.\d+)?\s*shares?\b/i.test(item.ocrSource) ? 8 : 0)
      - (item.marketValue && item.shares > 0 && Math.abs(item.shares - item.marketValue) / item.marketValue < 0.02 ? 20 : 0);
    if (!prev || score(row) > score(prev)) byKey.set(key, row);
  }

  return [...byKey.values()];
}
