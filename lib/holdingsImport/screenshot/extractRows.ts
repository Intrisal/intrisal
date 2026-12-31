import { DEFAULT_ACCOUNT } from "@/lib/holdingsPortfolio";
import { holdingSymbol, UNAVAILABLE_HOLDING, UNRECOGNIZABLE_HOLDING } from "../availability";
import { isCoveredHoldingTicker, listingHintForTicker } from "../coveredTickers";
import { matchCoveredTicker, matchHoldingSymbol, matchOcrHoldingSymbol, pickHoldingSymbol } from "./matchTicker";
import { matchCoveredCompanyName } from "./names";
import { averageCostFromAllTimeReturn, holdingNumbersAgree, holdingsNumbersIn, inferSharesPriceValue, marketValueBeforeAllTimeReturn, parseHoldingQuantity, recoverSharesFromPriceValue, reconcileHoldingNumbers, restoreDroppedMoneyCents, screenshotShowsAllTimeReturn } from "./reconcile";
import type { ImportCurrency, NormalizedImportRow } from "../types";

export type OcrExtractedRow = NormalizedImportRow & {
  confidence: "high" | "medium" | "low";
  ocrSource: string;
};

const ACCOUNT_RE = /\b(TFSA|RRSP|FHSA|RESP|LIRA|LIF|RIF|RRIF|MARGIN|NON[- ]?REGISTERED|CASH)\b/i;
const EXCHANGE_RE = /\b(NYSE|NASDAQ|SMART|ARCA|AMEX|BATS|TSE|TSX|NASDAQ\.NMS)\b/i;

/** Repair share labels that OCR splits or damages, including "{share" for "1 share". */
export function repairHoldingsOcrText(text: string) {
  return text
    .replace(/\{(?=\s*shares?\b)/gi, "1")
    .replace(/\bI(?=\s*shares?\b)/g, "1")
    .replace(/(\d)(shares?)\b/gi, "$1 $2")
    .replace(/(\d),\.(?=\d{3}(?:\D|$))/g, "$1,")
    .replace(/\b(\d{1,3}),(\d{4,})\b/g, "$1.$2");
}

/** Account titles such as "RR Cullinan" are not holdings. */
export function isAccountTitleLine(line: string, next = "") {
  if (/\$|\d/.test(line) || /\bshares?\b/i.test(line)) return false;
  const tokens = line.trim().split(/\s+/)
    .map(token => token.replace(/^[^A-Za-z]+|[^A-Za-z.'-]+$/g, ""))
    .filter(token => /[A-Za-z]/.test(token));
  if (tokens.length !== 2) return false;
  const lead = holdingSymbol(tokens[0] ?? "");
  if (!lead || isCoveredHoldingTicker(lead)) return false;
  if (!/^[A-Z][a-z][A-Za-z.'-]*$/.test(tokens[1] ?? "")) return false;
  const nextTokens = next.trim().split(/\s+/).filter(Boolean);
  const nextTicker = pickHoldingSymbol(nextTokens, next)?.match.ticker ?? matchCoveredCompanyName(next)?.ticker ?? null;
  if (nextTicker && nextTicker !== lead) return true;
  if (/\b\d[\d,]*(?:\.\d+)?\s*shares?\b|\b(qty|quantity|units)\b/i.test(next)) return false;
  return true;
}

/** Read a registered or cash account name, including common OCR damage. */
export function accountFromHoldingsText(text: string): string | null {
  const value = text.replace(/[^A-Za-z -]/g, " ").replace(/\s+/g, " ").trim();
  if (!value) return null;
  const hits = [
    { name: "FHSA", index: value.search(/\bFHSA\b/i) },
    { name: "RRSP", index: value.search(/\bRRSP\b/i) },
    { name: "RESP", index: value.search(/\bRESP\b/i) },
    { name: "TFSA", index: value.search(/\bTFSA\b|\bTSA\b|\bFSA\b/i) },
    { name: "Non-registered", index: value.search(/n[o0][nr][-\s]?reg/i) },
    { name: "MARGIN", index: value.search(/\bMARGIN\b/i) },
  ].filter(hit => hit.index >= 0).sort((a, b) => a.index - b.index);
  if (hits[0]) return hits[0].name;
  if (/\bCASH\b/i.test(value) && value.split(" ").length <= 3) return "CASH";
  return null;
}

/** IBKR-style rows end with Position and P&L after an exchange name. */
export function positionFromBrokerLine(text: string): number | null {
  const lead = text.trim().split(/\s+/).find(token => /[A-Za-z]/.test(token)) ?? "";
  const tickerLead = Boolean(matchHoldingSymbol(lead));
  if (!EXCHANGE_RE.test(text) && !(tickerLead && !/\$/.test(text) && /[+-]\d/.test(text))) return null;
  const structured = text.match(/(-?\d[\d,]*(?:\.\d+)?)\s+[+-]\d[\d,]*(?:\.\d+)?\s+(-?\d[\d,]*(?:\.\d+)?\s*[KMB]?)\s+[+-]?\$?-?\d[\d,]*(?:\.\d+)?\s*$/i);
  if (structured) return parseHoldingQuantity(structured[2].replace(/\s+/g, ""));
  const match = text.match(/(-?\d[\d,]*(?:\.\d+)?\s*[KMB]?)\s+[+-]?\$?-?\d[\d,]*(?:\.\d+)?\s*$/i);
  if (!match) return null;
  return parseHoldingQuantity(match[1].replace(/\s+/g, ""));
}

function numberCount(line: string) {
  return (line.match(/\d[\d,.]*/g) ?? []).length;
}

function holdingLineLooksComplete(line: string) {
  return numberCount(line) >= 4 || (numberCount(line) >= 3 && /\$\s*\d/.test(line));
}

function labeledShareLine(line: string) {
  return /\b\d[\d,]*(?:\.\d+)?\s*(shares?|qty|quantity|units)\b|\b(shares?|qty|quantity|units)\s*[:\-]?\s*\d/i.test(line);
}

function lineHasExactCoveredTicker(line: string) {
  return tokenize(line).some(token => matchCoveredTicker(token)?.exact);
}

function continuationLine(line: string) {
  // "iin 13.8534 shares" is logo noise in front of the quantity for the ticker above.
  if (labeledShareLine(line) && !lineHasExactCoveredTicker(line)) return true;
  if (lineTicker(line)) return false;
  // "1,363.5767 shares +$11,380.68 (+24.02%)" belongs to the ticker above it.
  if (labeledShareLine(line)) return true;
  if (/^\$\s*\d[\d,]*(?:\.\d+)?\s*(USD|CAD|US\$|C\$)?$/i.test(line)) return true;
  if (/^[+-]\s*\$?\s*\d/.test(line)) return true;
  const lead = line.split(/\s+/).find(token => /[A-Za-z]{2,}/.test(token)) ?? "";
  if (/^[A-Za-z][A-Za-z0-9.]{1,6}$/.test(lead) && /\d/.test(line) && !/^(NYSE|NASDAQ|SMART|ARCA|AMEX|BATS|TSE|TSX|TFSA|RRSP|FHSA|RESP|USD|CAD)$/i.test(lead)) {
    return false;
  }
  // A later holding still has its own price and quantity, even when the symbol was misread.
  if (/\$\s*\d/.test(line) && numberCount(line) >= 3) return false;
  if (/^(positions|balances|orders|holdings|instrument|home|portfolio|watchlist|markets|net liquidation)\b/i.test(line)) return false;
  const tokens = line.split(/\s+/).filter(Boolean);
  return tokens.length > 0 && tokens.length <= 6 && tokens.every(token => /^[-+($€£]?[\d.,]+%?\)?$/.test(token) || /^(NYSE|NASDAQ|SMART|ARCA|AMEX|NMS)$/i.test(token));
}

/** Sparse OCR often splits a holdings row into a ticker line and the numbers under it. */
export function joinBrokenHoldingLines(text: string) {
  const lines = repairHoldingsOcrText(text).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const joined: string[] = [];
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (!lineTicker(line, lines[index + 1] ?? "") || holdingLineLooksComplete(line)) {
      joined.push(line);
      continue;
    }
    const parts = [line];
    let next = index + 1;
    while (next < lines.length && parts.length < 7 && continuationLine(lines[next])) {
      parts.push(lines[next]);
      next += 1;
    }
    joined.push(parts.join(" "));
    index = next - 1;
  }
  return joined.join("\n");
}

const CURRENCY_RE = /(?<![A-Za-z])(USD|CAD|US\$|C\$|CA\$)(?![A-Za-z])/i;
const NOISE_RE = /^(SYMBOL|TICKER|QTY|QUANTITY|SHARES|PRICE|VALUE|ACCOUNT|AVG|AVERAGE|MARKET|HOLDINGS|POSITIONS|DESCRIPTION|NAME|CLOSED|PORTFOLIO|TOTAL|BALANCE|DIREXION|VANGUARD|ISHARES|FIDELITY|SCHWAB|BLACKROCK|INVESCO)$/i;
const OPTION_RE = /\b(CALL|PUT|OPTION)\b|\b\d{6}[CP]\d{8}\b|\b[CP]\d{1,5}\.\d{2,4}\b/i;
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

function repairShareText(text: string) {
  // "1,.363.5767" is "1,363.5767" with a stray dot after the thousands comma.
  // "24,6351" is "24.6351" with the decimal read as a comma.
  return repairHoldingsOcrText(text);
}

function labeledNumber(text: string, pattern: RegExp) {
  const match = repairShareText(text).match(pattern);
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

function hasHoldingQuote(text: string) {
  return /(?:^|[^+\-])\$\s*\d/.test(text) || /\$\s*\d[\d,.]*\s*(USD|CAD)\b/i.test(text);
}

function lineTicker(line: string, next = "") {
  if (isAccountTitleLine(line, next)) return null;
  const tokens = tokenize(line);
  const picked = pickHoldingSymbol(tokens, line);
  const ticker = picked?.match.ticker ?? matchCoveredCompanyName(line)?.ticker ?? null;
  if (ticker && !isCoveredHoldingTicker(ticker) && ticker.length <= 3 && !hasHoldingQuote(`${line} ${next}`)) return null;
  return ticker;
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
  return tokens.some((token, index) => !NOISE_RE.test(token) && !isLabelTicker(tokens, index) && matchOcrHoldingSymbol(token, line))
    || Boolean(matchCoveredCompanyName(line));
}

function looksLikeUnreadableHolding(line: string, next = "") {
  if (continuationLine(line) || lineHasTicker(line) || isHoldingHeader(line)) return false;
  // Share and return lines belong to the holding above them, even when that ticker was missed.
  if (/\b\d[\d,]*(?:\.\d+)?\s*shares?\b/i.test(line) || /^[+-]\s*\$?\s*\d/.test(line)) return false;
  const context = `${line} ${next}`.trim();
  const hasMoney = /\$\s*\d/.test(line);
  const hasShares = /\b\d[\d,]*(?:\.\d+)?\s*shares?\b/i.test(context);
  return hasMoney && hasShares;
}

function isHoldingHeader(line: string) {
  return /^(holdings|stocks|etfs|crypto|total|subtotal|cash|positions|balances|orders|instrument|home|portfolio|watchlist|markets)\b/i.test(line.trim());
}

function unreadableHoldingRow(line: string, context: string, lineNo: number, account: string): OcrExtractedRow {
  const shares = labeledNumber(context, LABELED_SHARES_RE);
  const currencyToken = tokenize(context).find(token => CURRENCY_RE.test(token));
  const dollars = [...context.matchAll(/\$\s*(\d[\d,]*(?:\.\d+)?)/g)].map(match => Number(match[1].replace(/,/g, ""))).filter(value => value > 0);
  return {
    line: lineNo,
    ticker: "",
    shares: shares && shares > 0 ? shares : 0,
    avgCost: null,
    currency: currencyToken ? parseCurrency(currencyToken) : null,
    account,
    marketPrice: null,
    marketValue: dollars[0] ?? null,
    warnings: ["From screenshot OCR — verify before confirming", UNRECOGNIZABLE_HOLDING],
    unsupported: true,
    listingHint: "other",
    confidence: "low",
    ocrSource: context,
  };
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
  const lines = joinBrokenHoldingLines(repairHoldingsOcrText(text)).split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const rows: OcrExtractedRow[] = [];
  let accountContext = defaultAccount;
  let lineNo = 1;
  let headerShowsCost = false;
  const documentShowsAllTime = screenshotShowsAllTimeReturn(repairHoldingsOcrText(text));

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    lineNo += 1;
    if (/\b(quantity|qty|symbol|instrument|holdings|position|price|value)\b/i.test(line) && !/\$?\d/.test(line)) {
      headerShowsCost = /\b(avg|average|cost|book|prix moyen|co[uû]t)\b/i.test(line);
    }
    const lineAccount = accountFromHoldingsText(line);
    if (lineAccount && !/\$/.test(line) && tokenize(line).length <= 6) {
      accountContext = lineAccount;
    } else if (lineAccount && /\d/.test(line)) {
      accountContext = lineAccount;
    }

    const tokens = tokenize(line);
    if (!tokens.length) continue;
    if (isAccountTitleLine(line, lines[index + 1] ?? "")) continue;
    if (/^(CASH|TOTAL|SUBTOTAL)$/i.test(tokens[0]) && !tokens.some(token => matchOcrHoldingSymbol(token, line))) continue;

    const symbolPick = pickHoldingSymbol(tokens, line);
    let tickerMatch: ReturnType<typeof matchOcrHoldingSymbol> = symbolPick?.match ?? null;
    let tickerTokenIndex = symbolPick?.index ?? -1;
    if (!tickerMatch) {
      tickerMatch = matchCoveredCompanyName(line);
      tickerTokenIndex = tickerMatch ? 0 : -1;
    }
    if (tickerMatch && !isCoveredHoldingTicker(tickerMatch.ticker) && tickerMatch.ticker.length <= 3
      && !hasHoldingQuote(`${line} ${lines[index + 1] ?? ""}`)) {
      tickerMatch = null;
      tickerTokenIndex = -1;
    }
    if (!tickerMatch || tickerTokenIndex < 0) {
      const next = lines[index + 1] ?? "";
      if (isAccountTitleLine(line, next)) continue;
      if (looksLikeUnreadableHolding(line, next)) {
        const context = continuationLine(next) || /\bshares?\b/i.test(next) ? `${line} ${next}` : line;
        rows.push(unreadableHoldingRow(line, context, lineNo, accountContext));
      }
      continue;
    }

    const nearby = [line];
    for (let ahead = index + 1; ahead < lines.length && nearby.length < 4; ahead++) {
      const nextTicker = lineTicker(lines[ahead]);
      if (nextTicker && nextTicker !== tickerMatch.ticker) break;
      if (nextTicker && nextTicker === tickerMatch.ticker) break;
      if (ACCOUNT_RE.test(lines[ahead]) && !/\$/.test(lines[ahead])) break;
      if (!nextTicker && /^[A-Z][A-Z0-9.]{1,6}\b/.test(lines[ahead]) && numbersFrom(lines[ahead]).length === 0) break;
      if (numbersFrom(line).length >= 2 && !nextTicker && !/^(avg\.?|average|shares?|qty|quantity|market|book|cost)\b/i.test(lines[ahead])) break;
      nearby.push(lines[ahead]);
    }
    const context = nearby.join(" ");
    const afterTicker = tickerTokenIndex >= 0 ? [tokens.slice(tickerTokenIndex).join(" "), ...nearby.slice(1)].join(" ") : context;

    const numberTokens = numbersFrom(afterTicker);

    const currencyToken = tokens.find(t => CURRENCY_RE.test(t));
    const currency = currencyToken ? parseCurrency(currencyToken) : null;
    const picked = inferSharesPriceValue(numberTokens);
    const quantityBeforePrice = afterTicker.match(/(-?\d[\d,]*(?:\.\d+)?)\s+\$\s*\d/);
    const labeledShares = labeledNumber(context, LABELED_SHARES_RE)
      ?? positionFromBrokerLine(line)
      ?? (quantityBeforePrice ? parseHoldingQuantity(quantityBeforePrice[1]) : null);
    const labeledAvg = labeledNumber(context, LABELED_AVG_RE);
    const labeledBook = labeledNumber(context, LABELED_BOOK_RE);
    const repaired = reconcileHoldingNumbers({
      shares: labeledShares ?? picked.shares,
      avgCost: labeledAvg,
      marketPrice: picked.marketPrice,
      marketValue: picked.marketValue,
      bookValue: labeledBook,
    });
    let shares = labeledShares !== null ? labeledShares : repaired.shares;
    if (labeledShares === null && (!shares || shares <= 0) && picked.marketPrice) {
      const candidates = numberTokens.filter(value => value > 0 && value < picked.marketPrice! * 0.5
        && (picked.avgCost === null || Math.abs(value - picked.avgCost) > 0.001));
      if (candidates.length === 1) shares = candidates[0];
    }
    if (labeledShares === null && (!shares || shares <= 0)) shares = looseShareCount(numberTokens) ?? shares;
    const dollarAmounts = [...afterTicker.matchAll(/\$\s*(\d[\d,]*(?:\.\d+)?)/g)]
      .map(match => restoreDroppedMoneyCents(match[0], Number(match[1].replace(/,/g, "")), context))
      .filter(value => value > 0);
    const dollarPrice = dollarAmounts.find(value => value < 100000) ?? repaired.marketPrice;
    const expectedValue = shares && shares > 0 && dollarPrice ? shares * dollarPrice : null;
    const dollarValue = (expectedValue
      ? dollarAmounts
        .filter(value => Math.abs(value - expectedValue) / expectedValue <= 0.06)
        .sort((a, b) => Math.abs(a - expectedValue) - Math.abs(b - expectedValue))[0]
      : undefined)
      ?? [...dollarAmounts].reverse().find(value => dollarPrice !== null && value > dollarPrice * 1.2 && (!expectedValue || value >= expectedValue * 0.5))
      ?? repaired.marketValue;
    if (shares && shares > 0 && dollarPrice && dollarValue) {
      shares = recoverSharesFromPriceValue(shares, dollarPrice, dollarValue) ?? shares;
    }
    let avgCost = labeledAvg;
    const inferredAvg = picked.avgCost;
    const avgLooksLikeValue = Boolean(inferredAvg && picked.marketValue && Math.abs(inferredAvg - picked.marketValue) / picked.marketValue < 0.02);
    const avgLooksLikeShares = Boolean(inferredAvg && shares && Math.abs(inferredAvg - shares) < 0.0001);
    const avgAgrees = Boolean(shares && picked.marketPrice && picked.marketValue && holdingNumbersAgree({ shares, marketPrice: picked.marketPrice, marketValue: picked.marketValue }));
    const returnOnLine = /%/.test(context);
    if (avgCost === null && inferredAvg && !avgLooksLikeValue && !avgLooksLikeShares && (headerShowsCost || (avgAgrees && !returnOnLine)) && inferredAvg !== picked.marketPrice) {
      avgCost = inferredAvg;
    }
    if (headerShowsCost && avgCost === null && picked.marketPrice) {
      const near = numberTokens.filter(value => value > picked.marketPrice! * 0.7 && value < picked.marketPrice! * 1.3 && Math.abs(value - picked.marketPrice!) > 0.001);
      if (near.length === 1) avgCost = near[0];
    }
    if (headerShowsCost && avgCost === null) {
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
    let derivedFromReturn = false;
    if (avgCost === null && labeledBook && shares && shares > 0) {
      avgCost = Math.round(((repaired.bookValue ?? labeledBook) / shares) * 10000) / 10000;
      derivedAvg = true;
    }
    const marketPrice = repaired.marketPrice;
    const marketValue = repaired.marketValue;
    const returnValue = documentShowsAllTime ? marketValueBeforeAllTimeReturn(context) : null;
    const quotedValue = dollarValue ?? marketValue;
    const quoteFitsShares = Boolean(shares && shares > 0 && (dollarPrice ?? marketPrice) && quotedValue
      && Math.abs(shares * (dollarPrice ?? marketPrice)! - quotedValue) / quotedValue <= 0.06);
    // Mobile cards print the position value, not a unit price. Use that value with the all-time gain.
    const totalForReturn = quoteFitsShares ? quotedValue : (returnValue ?? quotedValue);
    if (documentShowsAllTime && labeledAvg === null && labeledBook === null && shares && shares > 0) {
      const returnAverage = averageCostFromAllTimeReturn(
        shares,
        quoteFitsShares ? (dollarPrice ?? marketPrice) : null,
        totalForReturn,
        context,
      );
      if (returnAverage !== null) {
        avgCost = returnAverage;
        derivedAvg = true;
        derivedFromReturn = true;
      } else if (!headerShowsCost) {
        avgCost = null;
      }
    }
    const option = OPTION_RE.test(context) || /\bBOND\b|\bCUSIP\b|\bCORP\s+\d|\b[A-Z]{2}[A-Z0-9]{9}\d\b/i.test(context);
    const short = SHORT_RE.test(context) || (shares !== null && shares < 0) || (labeledShares !== null && labeledShares < 0);

    const ambiguousNumbers = numberTokens.length >= 4 && labeledShares === null;
    const conf = confidenceFor({
      exactTicker: tickerMatch.exact,
      shares: shares !== null && shares > 0 ? shares : null,
      ambiguousNumbers,
      fuzzy: !tickerMatch.exact,
      labeledShares: labeledShares !== null,
    });

    const warnings: string[] = ["From screenshot OCR — verify before confirming"];
    const covered = isCoveredHoldingTicker(tickerMatch.ticker);
    if (!covered) warnings.push(holdingSymbol(tickerMatch.ticker) ? UNAVAILABLE_HOLDING : UNRECOGNIZABLE_HOLDING);
    if (covered && !tickerMatch.exact) warnings.push(`Ticker inferred from OCR (“${tickerMatch.from}” → ${tickerMatch.ticker})`);
    if (ambiguousNumbers) warnings.push("Multiple numbers on the line — quantity may be wrong");
    if (shares === null || shares <= 0) warnings.push("Could not read share quantity");
    if (derivedFromReturn) warnings.push("Average cost calculated from total value and all-time return");
    else if (derivedAvg) warnings.push("Average cost calculated from labeled book value and shares");
    if (option) warnings.push("Option rows are skipped");
    if (short) warnings.push("Short positions are skipped");
    if (conf === "low") warnings.push("Low OCR confidence");
    else if (conf === "medium") warnings.push("Medium OCR confidence");

    const listingHint = listingHintForTicker(tickerMatch.ticker);
    const unsupported = option || short || shares === null || shares <= 0 || !covered;

    rows.push({
      line: lineNo,
      ticker: tickerMatch.ticker,
      shares: shares && shares > 0 ? shares : 0,
      avgCost: option || short ? null : avgCost,
      currency,
      account: accountFromHoldingsText(line) ?? accountContext,
      marketPrice: derivedFromReturn && totalForReturn && shares
        ? Math.round((totalForReturn / shares) * 10000) / 10000
        : (dollarPrice ?? marketPrice),
      marketValue: derivedFromReturn && totalForReturn ? totalForReturn : (dollarValue ?? marketValue),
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
    if (!row.ticker && !row.warnings.includes(UNRECOGNIZABLE_HOLDING)) continue;
    if (row.ticker && !isCoveredHoldingTicker(row.ticker) && !holdingSymbol(row.ticker) && !row.warnings.includes(UNRECOGNIZABLE_HOLDING)) continue;
    const base = row.ticker ? `${row.ticker}::${row.account}` : `line:${row.line}::${row.account}`;
    const existing = [...byKey.entries()].find(([key]) => key === base || key.startsWith(`${base}::`));
    const prev = existing?.[1];
    const distinctDefault = Boolean(prev && row.account === DEFAULT_ACCOUNT && prev.shares > 0 && row.shares > 0
      && Math.abs(prev.shares - row.shares) / Math.max(prev.shares, row.shares) > 0.02);
    const key = distinctDefault ? `${base}::${row.shares}` : (existing?.[0] ?? base);
    const score = (item: OcrExtractedRow) => rank[item.confidence]
      + (item.shares > 0 ? 4 : 0)
      + (item.avgCost !== null ? 2 : 0)
      + (holdingNumbersAgree(item) ? 6 : 0)
      + (/\b\d[\d,]*(?:\.\d+)?\s*shares?\b/i.test(item.ocrSource) ? 8 : 0)
      - (item.marketValue && item.shares > 0 && Math.abs(item.shares - item.marketValue) / item.marketValue < 0.02 ? 20 : 0);
    if (!prev || distinctDefault || score(row) > score(prev)) byKey.set(key, row);
  }

  return dropSpuriousScreenshotHoldings([...byKey.values()], text);
}

function sameShareCount(left: number, right: number) {
  return left > 0 && right > 0 && Math.abs(left - right) / Math.max(left, right) <= 0.02;
}

function sameMarketValue(left: number | null, right: number | null) {
  return Boolean(left && right && Math.abs(left - right) / Math.max(left, right) <= 0.03);
}

function clearerHolding(left: OcrExtractedRow, right: OcrExtractedRow) {
  const leftCovered = Number(isCoveredHoldingTicker(left.ticker));
  const rightCovered = Number(isCoveredHoldingTicker(right.ticker));
  return leftCovered - rightCovered || left.ticker.length - right.ticker.length;
}

function uncoveredQuoteOnCard(row: OcrExtractedRow, text: string) {
  if (row.marketValue && row.currency) return true;
  if (!text) return Boolean(row.marketValue);
  const lines = joinBrokenHoldingLines(repairHoldingsOcrText(text)).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  for (let index = 0; index < lines.length; index++) {
    const tokens = lines[index].split(/\s+/).filter(token => /[A-Za-z0-9]/.test(token));
    const picked = pickHoldingSymbol(tokens, lines[index])?.match.ticker ?? matchCoveredCompanyName(lines[index])?.ticker ?? null;
    if (picked !== row.ticker) continue;
    if (hasHoldingQuote(`${lines[index]} ${lines[index + 1] ?? ""}`) || numbersFrom(`${lines[index]} ${lines[index + 1] ?? ""}`).length >= 2) return true;
  }
  return false;
}

/** Drop logo OCR such as BW when a real holding on the same card already explains the shares. */
export function dropSpuriousScreenshotHoldings(rows: OcrExtractedRow[], text = ""): OcrExtractedRow[] {
  return rows.filter(row => {
    if (!row.ticker || isCoveredHoldingTicker(row.ticker) || row.warnings.includes(UNRECOGNIZABLE_HOLDING)) return true;
    const logoLike = row.ticker.length <= 3 || !uncoveredQuoteOnCard(row, text);
    if (!logoLike) return true;
    const claimed = rows.some(other => other !== row && other.ticker && other.ticker !== row.ticker
      && sameShareCount(other.shares, row.shares)
      && clearerHolding(other, row) > 0
      && (sameMarketValue(other.marketValue, row.marketValue) || !row.marketValue || !uncoveredQuoteOnCard(row, text)));
    return !claimed;
  });
}
