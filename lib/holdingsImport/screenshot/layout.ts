import { DEFAULT_ACCOUNT } from "@/lib/holdingsPortfolio";
import { holdingSymbol, UNAVAILABLE_HOLDING, UNRECOGNIZABLE_HOLDING } from "../availability";
import { isCoveredHoldingTicker, listingHintForTicker } from "../coveredTickers";
import { normHeader } from "../detect";
import { matchCoveredTicker, matchHoldingSymbol, matchOcrHoldingSymbol, pickHoldingSymbol } from "./matchTicker";
import { matchCoveredCompanyName } from "./names";
import { averageCostFromAllTimeReturn, holdingNumbersAgree, holdingsNumbersIn, inferSharesPriceValue, parseAllTimeReturnText, parseHoldingQuantity, recoverSharesFromPriceValue, reconcileHoldingNumbers, sharesLookDecimalShifted } from "./reconcile";
import { accountFromHoldingsText, dropSpuriousScreenshotHoldings, isAccountTitleLine, positionFromBrokerLine, repairHoldingsOcrText, type OcrExtractedRow } from "./extractRows";
import type { ImportCurrency } from "../types";

export type OcrWord = {
  text: string;
  confidence: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  symbols?: Array<{ text: string; x0: number; x1: number }>;
};

type ColumnRole =
  | "ticker"
  | "shares"
  | "closedShares"
  | "avgCost"
  | "bookValue"
  | "marketPrice"
  | "marketValue"
  | "allTimeReturn"
  | "currency"
  | "account"
  | "stackedValueQty"
  | "stackedPriceCost"
  | "ignore";

type OcrLine = {
  words: OcrWord[];
  text: string;
  y: number;
};

type Column = {
  role: ColumnRole;
  label: string;
  x0: number;
  x1: number;
  cx: number;
};

const OPTION_RE = /\b(CALL|PUT|OPT|OPTION)\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b|\b\d{6}[CP]\d{8}\b|\b[CP]\d{1,5}\.\d{2,4}\b/i;
const SHORT_RE = /\b(SHORT|SOLD SHORT)\b/i;
const BOND_RE = /\bBOND\b|\bCUSIP\b|\bCORP\s+\d|\b[A-Z]{2}[A-Z0-9]{9}\d\b/i;
const CASH_RE = /^(CASH|USD CASH|CAD CASH|TOTAL|SUBTOTAL|BUYING POWER)$/i;
const ACCOUNT_RE = /\b(TFSA|RRSP|FHSA|RESP|LIRA|LIF|RIF|RRIF|MARGIN|NON[- ]?REGISTERED)\b/i;
const EXCHANGE_RE = /\b(NYSE|NASDAQ|SMART|ARCA|AMEX|BATS|TSE|TSX|NASDAQ\.NMS)\b/i;

function centerX(word: OcrWord) {
  return (word.x0 + word.x1) / 2;
}

function centerY(word: OcrWord) {
  return (word.y0 + word.y1) / 2;
}

function height(word: OcrWord) {
  return Math.max(1, word.y1 - word.y0);
}

export function parseOcrNumber(raw: string): number | null {
  if (/%/.test(raw)) return null;
  const quantity = parseHoldingQuantity(raw);
  if (quantity !== null) return quantity;
  const cleaned = raw.replace(/[$£€,\s]/g, "").replace(/^\((.+)\)$/, "-$1");
  if (!cleaned || !/^-?\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

function numbersIn(text: string) {
  return holdingsNumbersIn(text);
}

export function groupWordsIntoLines(words: OcrWord[]): OcrLine[] {
  const usable = words.filter(word => word.text.trim());
  if (!usable.length) return [];
  const sorted = [...usable].sort((a, b) => centerY(a) - centerY(b) || a.x0 - b.x0);
  const heights = sorted.map(height).sort((a, b) => a - b);
  const medianHeight = heights[Math.floor(heights.length / 2)] ?? 12;
  const tolerance = Math.max(8, medianHeight * 0.62);
  const lines: OcrWord[][] = [];
  for (const word of sorted) {
    const line = lines.find(existing => Math.abs(centerY(existing[0]) - centerY(word)) <= tolerance);
    if (line) line.push(word);
    else lines.push([word]);
  }
  return lines.map(lineWords => {
    const ordered = [...lineWords].sort((a, b) => a.x0 - b.x0);
    return {
      words: ordered,
      text: ordered.map(word => word.text.trim()).filter(Boolean).join(" "),
      y: ordered.reduce((sum, word) => sum + centerY(word), 0) / ordered.length,
    };
  }).sort((a, b) => a.y - b.y);
}

function foldHeader(label: string) {
  return normHeader(label)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/#/g, "")
    .replace(/['’]/g, "")
    .replace(/&/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function classifyHoldingsHeader(label: string): ColumnRole {
  const key = foldHeader(label);
  if (!key) return "ignore";
  if (/\bclosed\b/.test(key) && /\b(qty|quantity|shares)\b/.test(key)) return "closedShares";
  if (/(mkt|market|mv)?\s*(value|val)?\s*\/?\s*(qty|quantity|qte)/.test(key) && /(qty|quantity|qte)/.test(key) && /(mkt|market|mv|value|val)/.test(key)) {
    return "stackedValueQty";
  }
  if ((/\blast\b/.test(key) && /\bavg\b/.test(key)) || key === "price cost" || (/\bprice\b/.test(key) && /\bcost\b/.test(key) && !/\bpaid\b/.test(key) && !/\bprice cost\b/.test(key) && key !== "cost price")) {
    return "stackedPriceCost";
  }
  if (/\b(symbol|ticker|sym|security|symbole|instrument|instruments|holdings|holding)\b/.test(key) && !/\bdescription\b/.test(key)) return "ticker";
  if (/\b(account|accounts|compte)\b/.test(key)) return "account";
  if (/\b(today|todays|today s|day)\b/.test(key) && /\b(return|retum|rotum|retrn|tum)\b/.test(key)) return "ignore";
  if ((/\ball\s*time\b|\balltime\b|\ball\s*tae\b|\ball\s*tme\b/.test(key)) && (/\b(return|retum|rotum|retrn|tum)\b/.test(key) || key === "all time" || key === "alltime")) {
    return "allTimeReturn";
  }
  if (/\b(allocation|acc allocation|today s return|todays return|today return|day return|change|p l|pnl|pal|gain|loss)\b/.test(key)) return "ignore";
  if (/\b(open qty|open quantity|quantity|qty|shares|units|position|quantite)\b/.test(key) && !/\bclosed\b/.test(key)) {
    return "shares";
  }
  if (/\b(cost basis per share|cost per share|cost share|average cost basis|average price paid|average cost|avg cost|avg price|average price|average cost unit|average unit cost|price paid|unit cost|trade price|trd prc|avg price|cost price|prix moyen|cout unitaire|cout unitaire moyen)\b/.test(key)) {
    return "avgCost";
  }
  if (/\b(book value|book cost|total cost|cost basis total|adjusted book|total book|valeur comptable|cout comptable)\b/.test(key)) return "bookValue";
  if (key === "cost basis" || key === "cost" || key === "cst") return "bookValue";
  if (/\b(market value|mkt value|current value|current balance|market val|position value|total value|valeur marchande)\b/.test(key)) return "marketValue";
  if (key === "total") return "marketValue";
  if (/\b(last price|market price|most recent price|last|price)\b/.test(key) && !/\bpaid\b/.test(key)) return "marketPrice";
  if (/\b(currency|ccy|devise)\b/.test(key)) return "currency";
  return "ignore";
}

const HEADER_PHRASES = ([
  { phrase: "cost basis per share", role: "avgCost" },
  { phrase: "average cost per share", role: "avgCost" },
  { phrase: "average cost unit", role: "avgCost" },
  { phrase: "average unit cost", role: "avgCost" },
  { phrase: "average cost basis", role: "avgCost" },
  { phrase: "average price paid", role: "avgCost" },
  { phrase: "cout unitaire moyen", role: "avgCost" },
  { phrase: "cost basis total", role: "bookValue" },
  { phrase: "adjusted book value", role: "bookValue" },
  { phrase: "most recent price", role: "marketPrice" },
  { phrase: "mkt value qty", role: "stackedValueQty" },
  { phrase: "market value qty", role: "stackedValueQty" },
  { phrase: "last avg price", role: "stackedPriceCost" },
  { phrase: "closed quantity", role: "closedShares" },
  { phrase: "open quantity", role: "shares" },
  { phrase: "closed qty", role: "closedShares" },
  { phrase: "open qty", role: "shares" },
  { phrase: "avg price", role: "avgCost" },
  { phrase: "average price", role: "avgCost" },
  { phrase: "average cost", role: "avgCost" },
  { phrase: "avg cost", role: "avgCost" },
  { phrase: "price paid", role: "avgCost" },
  { phrase: "cost share", role: "avgCost" },
  { phrase: "cost per share", role: "avgCost" },
  { phrase: "trade price", role: "avgCost" },
  { phrase: "unit cost", role: "avgCost" },
  { phrase: "cost price", role: "avgCost" },
  { phrase: "trd prc", role: "avgCost" },
  { phrase: "prix moyen", role: "avgCost" },
  { phrase: "book value", role: "bookValue" },
  { phrase: "book cost", role: "bookValue" },
  { phrase: "valeur comptable", role: "bookValue" },
  { phrase: "cout comptable", role: "bookValue" },
  { phrase: "total cost", role: "bookValue" },
  { phrase: "cost basis", role: "bookValue" },
  { phrase: "market value", role: "marketValue" },
  { phrase: "mkt value", role: "marketValue" },
  { phrase: "current value", role: "marketValue" },
  { phrase: "current balance", role: "marketValue" },
  { phrase: "last price", role: "marketPrice" },
  { phrase: "market price", role: "marketPrice" },
  { phrase: "mv qty", role: "stackedValueQty" },
  { phrase: "value qty", role: "stackedValueQty" },
  { phrase: "price cost", role: "stackedPriceCost" },
  { phrase: "last avg", role: "stackedPriceCost" },
  { phrase: "total value", role: "marketValue" },
  { phrase: "total", role: "marketValue" },
  { phrase: "alloc", role: "ignore" },
  { phrase: "ccy", role: "currency" },
  { phrase: "acc allocation", role: "ignore" },
  { phrase: "todays return", role: "ignore" },
  { phrase: "p l", role: "ignore" },
  { phrase: "all time return", role: "allTimeReturn" },
  { phrase: "alltime return", role: "allTimeReturn" },
  { phrase: "symbol", role: "ticker" },
  { phrase: "ticker", role: "ticker" },
  { phrase: "instrument", role: "ticker" },
  { phrase: "holdings", role: "ticker" },
  { phrase: "holding", role: "ticker" },
  { phrase: "account", role: "account" },
  { phrase: "allocation", role: "ignore" },
  { phrase: "change", role: "ignore" },
  { phrase: "quantity", role: "shares" },
  { phrase: "quantite", role: "shares" },
  { phrase: "shares", role: "shares" },
  { phrase: "units", role: "shares" },
  { phrase: "position", role: "shares" },
  { phrase: "qty", role: "shares" },
  { phrase: "price", role: "marketPrice" },
  { phrase: "last", role: "marketPrice" },
  { phrase: "currency", role: "currency" },
] as { phrase: string; role: ColumnRole }[]).sort((a, b) => b.phrase.split(" ").length - a.phrase.split(" ").length || b.phrase.length - a.phrase.length);

function expandHeaderWords(words: OcrWord[]): OcrWord[] {
  const expanded: OcrWord[] = [];
  for (const word of words) {
    const parts = word.text.split("/").map(part => part.trim()).filter(Boolean);
    if (parts.length < 2) {
      expanded.push(word);
      continue;
    }
    const width = Math.max(1, (word.x1 - word.x0) / parts.length);
    parts.forEach((part, index) => {
      expanded.push({
        ...word,
        text: part,
        x0: word.x0 + index * width,
        x1: word.x0 + (index + 1) * width,
      });
    });
  }
  return expanded;
}

function headerPhrases(line: OcrLine): Column[] {
  const words = expandHeaderWords(line.words);
  const columns: Column[] = [];
  let index = 0;
  while (index < words.length) {
    let matched: { role: ColumnRole; label: string; end: number } | null = null;
    for (const candidate of HEADER_PHRASES) {
      const parts = candidate.phrase.split(" ");
      if (index + parts.length > words.length) continue;
      const label = words.slice(index, index + parts.length).map(word => word.text).join(" ");
      if (foldHeader(label) === candidate.phrase) {
        matched = { role: candidate.role, label, end: index + parts.length };
        break;
      }
    }
    if (!matched) {
      const label = words[index].text;
      const role = classifyHoldingsHeader(label);
      if (role !== "ignore" || /^(allocation|alloc|change|return|pnl|pal)$/i.test(foldHeader(label))) matched = { role, label, end: index + 1 };
    }
    if (!matched) {
      index += 1;
      continue;
    }
    const slice = words.slice(index, matched.end);
    columns.push({
      role: matched.role,
      label: matched.label,
      x0: slice[0].x0,
      x1: slice[slice.length - 1].x1,
      cx: (slice[0].x0 + slice[slice.length - 1].x1) / 2,
    });
    index = matched.end;
  }
  return columns;
}

function looksLikeHeader(columns: Column[]) {
  const labeled = columns.filter(column => column.role !== "ignore" && column.role !== "currency" && column.role !== "account");
  const roles = new Set(labeled.map(column => column.role));
  return labeled.length >= 2
    && (roles.has("ticker") || roles.has("shares") || roles.has("stackedValueQty"))
    && (roles.has("shares") || roles.has("stackedValueQty") || roles.has("avgCost") || roles.has("bookValue") || roles.has("marketValue") || roles.has("marketPrice"));
}

function columnsOverlap(left: Column, right: Column) {
  const gap = Math.min(left.x1, right.x1) - Math.max(left.x0, right.x0);
  return gap > -18 || Math.abs(left.cx - right.cx) < 36;
}

/** Webull and Moomoo put Mkt Value over Qty, and Last over Avg Price. */
function stackedHeaderFromLines(top: OcrLine, bottom: OcrLine | undefined): Column[] | null {
  if (!bottom) return null;
  const upper = headerPhrases(top);
  const lower = headerPhrases(bottom);
  if (!upper.length || !lower.length) return null;
  const roles = new Set([...upper, ...lower].map(column => column.role));
  if (!roles.has("ticker") || !(roles.has("shares") || roles.has("stackedValueQty"))) return null;
  if (!(roles.has("marketValue") || roles.has("marketPrice") || roles.has("avgCost") || roles.has("stackedPriceCost"))) return null;

  const used = new Set<Column>();
  const columns: Column[] = [];
  for (const low of lower) {
    const mate = upper.find(high => !used.has(high) && columnsOverlap(high, low));
    if (mate && mate.role === "marketValue" && low.role === "shares") {
      used.add(mate);
      columns.push({
        role: "stackedValueQty",
        label: `${mate.label} ${low.label}`,
        x0: Math.min(mate.x0, low.x0),
        x1: Math.max(mate.x1, low.x1),
        cx: (mate.cx + low.cx) / 2,
      });
      continue;
    }
    if (mate && (mate.role === "marketPrice" || mate.role === "avgCost") && (low.role === "avgCost" || low.role === "marketPrice")) {
      used.add(mate);
      columns.push({
        role: "stackedPriceCost",
        label: `${mate.label} ${low.label}`,
        x0: Math.min(mate.x0, low.x0),
        x1: Math.max(mate.x1, low.x1),
        cx: (mate.cx + low.cx) / 2,
      });
      continue;
    }
    columns.push(low);
  }
  for (const high of upper) {
    if (!used.has(high) && !columns.some(column => column.role === high.role && columnsOverlap(column, high))) columns.push(high);
  }
  columns.sort((a, b) => a.cx - b.cx);
  return looksLikeHeader(columns) && columns.some(column => column.role === "stackedValueQty" || column.role === "stackedPriceCost")
    ? columns
    : null;
}

function isIndexNameNumber(words: OcrWord[], index: number) {
  if (parseOcrNumber(words[index]?.text ?? "") === null) return false;
  const prev = words[index - 1]?.text.toUpperCase().replace(/[^A-Z0-9&]/g, "") ?? "";
  const prev2 = words[index - 2]?.text.toUpperCase().replace(/[^A-Z0-9&]/g, "") ?? "";
  return /^(S&P|SP|NASDAQ|RUSSELL|TSX|DOW)$/.test(prev) || (prev === "P" && prev2 === "S") || (prev === "&" && prev2 === "S");
}

function numericMinX(columns: Column[]) {
  const numeric = columns
    .filter(column => NUMERIC_ROLES.includes(column.role) || column.role === "stackedValueQty" || column.role === "stackedPriceCost")
    .sort((a, b) => a.x0 - b.x0);
  if (!numeric.length) return 0;
  return numeric[0].x0 - 48;
}

/** Bare integers of 1000 or more usually lost their decimal cents. Tokens that already show a decimal or comma stay unchanged. */
function restoreLostCents(value: number | null, raw: string | undefined) {
  if (!value || !raw || /[.,]/.test(raw)) return value;
  if (value >= 1000 && Number.isInteger(value)) return value / 100;
  return value;
}

function rawForValue(words: OcrWord[], value: number | null) {
  if (value === null) return undefined;
  return words.find(word => parseOcrNumber(word.text) === value)?.text;
}

function nearly(left: number, right: number, tolerance = 0.03) {
  if (!(left > 0) || !(right > 0)) return false;
  return Math.abs(left - right) / Math.max(left, right) <= tolerance;
}

function columnFor(word: OcrWord, columns: Column[]) {
  let best = columns[0];
  let bestDist = Infinity;
  for (const column of columns) {
    const dist = Math.abs(centerX(word) - column.cx);
    if (dist < bestDist) {
      best = column;
      bestDist = dist;
    }
  }
  return best;
}

function cellText(words: OcrWord[], column: Column, columns: Column[]) {
  return words
    .filter(word => columnFor(word, columns) === column)
    .sort((a, b) => centerY(a) - centerY(b) || a.x0 - b.x0)
    .map(word => word.text)
    .join(" ");
}

function deriveAverage(shares: number | null, avgCost: number | null, bookValue: number | null, marketPrice: number | null) {
  if (avgCost && avgCost > 0) return { avgCost, derived: false };
  if (!shares || shares <= 0 || !bookValue || bookValue <= 0) return { avgCost: null, derived: false };
  const perShare = bookValue / shares;
  if (!Number.isFinite(perShare) || perShare <= 0) return { avgCost: null, derived: false };
  if (marketPrice && bookValue < marketPrice * 1.5 && Math.abs(bookValue - marketPrice) / Math.max(marketPrice, 1) < 0.35) {
    // A "cost basis" figure that matches the share price is already a per-share cost.
    return { avgCost: bookValue, derived: false };
  }
  return { avgCost: Math.round(perShare * 10000) / 10000, derived: true };
}

function currencyFrom(text: string): ImportCurrency | null {
  if (/\b(USD|US\$)\b/i.test(text)) return "USD";
  if (/\b(CAD|C\$|CA\$)\b/i.test(text)) return "CAD";
  return null;
}

function looksLikeTickerToken(line: OcrLine) {
  const first = line.words[0]?.text.trim() ?? "";
  return /^[A-Z][A-Z0-9.]{1,6}$/.test(first) && !/^(USD|CAD|TFSA|RRSP|FHSA|QTY|TOTAL)$/.test(first);
}

function isHoldingLabelLine(text: string) {
  const trimmed = text.trim();
  // OPEN is Opendoor. Only "Open Qty" style headers are labels.
  if (/^open\s+(qty|quantity|positions?|orders?)\b/i.test(trimmed)) return true;
  if (/^open\b/i.test(trimmed)) return false;
  return /^(avg\.?|average|shares?|qty|quantity|units|market|mkt|book|cost|price|last|closed|total)\b/i.test(trimmed);
}

function stripLeadingLogoWords(words: OcrWord[]) {
  const kept = [...words];
  while (kept.length > 1) {
    const lead = kept[0];
    const leadMatch = matchOcrHoldingSymbol(lead.text, kept.map(word => word.text).join(" ")) ?? matchHoldingSymbol(lead.text);
    if (!leadMatch || isCoveredHoldingTicker(leadMatch.ticker) || leadMatch.ticker.length > 3) break;
    const laterSymbol = kept.slice(1).some(word => matchCoveredTicker(word.text) || matchOcrHoldingSymbol(word.text, kept.map(item => item.text).join(" ")));
    if (!laterSymbol) break;
    kept.shift();
  }
  return kept;
}

function tickerFromLine(line: OcrLine, next = "") {
  if (isHoldingLabelLine(line.text) || isAccountTitleLine(line.text, next)) return null;
  const words = stripLeadingLogoWords(line.words);
  const text = words.map(word => word.text).join(" ");
  const picked = pickHoldingSymbol(words.map(word => word.text), text);
  const match = picked?.match ?? matchCoveredTicker(words.slice(0, 3).map(word => word.text).join("")) ?? matchCoveredCompanyName(text);
  // A 2-3 letter uncovered token without a holding quote is logo noise, not a holding.
  if (match && !isCoveredHoldingTicker(match.ticker) && match.ticker.length <= 3 && !hasHoldingQuote(`${line.text} ${next}`)) return null;
  return match;
}

function hasHoldingQuote(text: string) {
  return /(?:^|[^+\-])\$\s*\d/.test(text) || /\$\s*\d[\d,.]*\s*(USD|CAD)\b/i.test(text);
}

function sameHolding(line: OcrLine, ticker: string) {
  const match = tickerFromLine(line);
  return Boolean(match && match.ticker === ticker);
}

function buildRow(opts: {
  line: number;
  ticker: string;
  exact: boolean;
  from: string;
  shares: number | null;
  avgCost: number | null;
  derivedAvg: boolean;
  marketPrice: number | null;
  marketValue: number | null;
  currency: ImportCurrency | null;
  account: string;
  source: string;
  labeledShares: boolean;
  short: boolean;
  option: boolean;
  avgNote?: string;
}): OcrExtractedRow {
  const warnings = ["From screenshot OCR — verify before confirming"];
  let unsupported = false;
  const covered = isCoveredHoldingTicker(opts.ticker);
  if (!opts.ticker || (!covered && !holdingSymbol(opts.ticker))) {
    unsupported = true;
    warnings.push(UNRECOGNIZABLE_HOLDING);
  } else if (!covered) {
    unsupported = true;
    warnings.push(UNAVAILABLE_HOLDING);
  }
  if (opts.option) {
    unsupported = true;
    warnings.push("Option rows are skipped");
  } else if (opts.short || (opts.shares !== null && opts.shares < 0)) {
    unsupported = true;
    warnings.push("Short positions are skipped");
  } else if (opts.shares === null || opts.shares <= 0) {
    unsupported = true;
    warnings.push("Could not read share quantity");
  }
  if (!opts.exact) warnings.push(`Ticker inferred from OCR (“${opts.from}” → ${opts.ticker})`);
  if (opts.derivedAvg) warnings.push(opts.avgNote ?? "Average cost calculated from labeled book value and shares");
  const confidence = unsupported || !opts.shares || opts.shares <= 0
    ? "low"
    : opts.exact && opts.labeledShares
      ? "high"
      : "medium";
  if (confidence === "medium") warnings.push("Medium OCR confidence");
  if (confidence === "low") warnings.push("Low OCR confidence");
  return {
    line: opts.line,
    ticker: opts.ticker,
    shares: opts.shares && opts.shares > 0 ? opts.shares : 0,
    avgCost: opts.avgCost,
    currency: opts.currency,
    account: opts.account,
    marketPrice: opts.marketPrice,
    marketValue: opts.marketValue,
    warnings,
    unsupported,
    listingHint: listingHintForTicker(opts.ticker),
    confidence,
    ocrSource: opts.source,
  };
}

const NUMERIC_ROLES: ColumnRole[] = ["shares", "closedShares", "avgCost", "bookValue", "marketPrice", "marketValue"];

/** When a row has one number per numeric column, trust left-to-right order over nearest header center. */
function orderedColumnNumbers(words: OcrWord[], columns: Column[]) {
  if (columns.some(column => column.role === "stackedValueQty" || column.role === "stackedPriceCost")) return null;
  const numeric = columns
    .filter(column => NUMERIC_ROLES.includes(column.role))
    .sort((a, b) => a.cx - b.cx);
  if (numeric.length < 2) return null;
  const numbers = words
    .filter((word, index) => !isIndexNameNumber(words, index))
    .map(word => ({ value: parseOcrNumber(word.text), x: centerX(word) }))
    .filter((item): item is { value: number; x: number } => item.value !== null)
    .sort((a, b) => a.x - b.x);
  if (numbers.length !== numeric.length) return null;
  const values: Partial<Record<ColumnRole, number>> = {};
  numeric.forEach((column, index) => {
    const raw = words.find(word => parseOcrNumber(word.text) === numbers[index].value)?.text;
    const money = column.role === "avgCost" || column.role === "bookValue" || column.role === "marketPrice" || column.role === "marketValue";
    values[column.role] = money ? restoreLostCents(numbers[index].value, raw) ?? numbers[index].value : numbers[index].value;
  });
  return values;
}

function columnNumber(words: OcrWord[], role: ColumnRole, columns: Column[]) {
  const column = columns.find(item => item.role === role);
  if (!column) return null;
  const minX = numericMinX(columns);
  const candidates = words
    .filter((word, index) => !isIndexNameNumber(words, index) && centerX(word) >= minX && columnFor(word, columns) === column)
    .map(word => ({ value: parseOcrNumber(word.text), dist: Math.abs(centerX(word) - column.cx) }))
    .filter((item): item is { value: number; dist: number } => item.value !== null && (role === "shares" ? item.value !== 0 : item.value > 0))
    .sort((a, b) => a.dist - b.dist);
  return candidates[0]?.value ?? null;
}

function rowFromColumns(line: OcrLine, columns: Column[], lineNo: number, account: string): OcrExtractedRow | null {
  if (CASH_RE.test(line.text.trim()) || OPTION_RE.test(line.text) || BOND_RE.test(line.text)) {
    const optionTicker = tickerFromLine(line);
    if (OPTION_RE.test(line.text) && optionTicker) {
      return buildRow({
        line: lineNo,
        ticker: optionTicker.ticker,
        exact: optionTicker.exact,
        from: optionTicker.from,
        shares: null,
        avgCost: null,
        derivedAvg: false,
        marketPrice: null,
        marketValue: null,
        currency: currencyFrom(line.text),
        account,
        source: line.text,
        labeledShares: false,
        short: false,
        option: true,
      });
    }
    if (!tickerFromLine(line)) return null;
  }

  const tickerColumn = columns.find(column => column.role === "ticker");
  const tickerText = tickerColumn ? cellText(line.words, tickerColumn, columns) : line.text;
  const tickerMatches = tickerText.split(/\s+/).map(token => matchOcrHoldingSymbol(token, line.text)).filter((match): match is NonNullable<typeof match> => Boolean(match));
  const tickerMatch = tickerFromLine(line)
    ?? tickerMatches.find(match => match.exact && isCoveredHoldingTicker(match.ticker))
    ?? pickHoldingSymbol(tickerText.split(/\s+/), line.text)?.match
    ?? tickerMatches.find(match => match.exact)
    ?? tickerMatches[0];
  if (!tickerMatch) {
    const hasNumbers = numbersIn(line.text).length >= 2 || /\$\s*\d/.test(line.text);
    if (!hasNumbers) return null;
    return buildRow({
      line: lineNo,
      ticker: "",
      exact: false,
      from: tickerText,
      shares: columnNumber(line.words, "shares", columns),
      avgCost: null,
      derivedAvg: false,
      marketPrice: null,
      marketValue: null,
      currency: currencyFrom(line.text),
      account,
      source: line.text,
      labeledShares: Boolean(columnNumber(line.words, "shares", columns)),
      short: false,
      option: false,
    });
  }

  const read = (role: ColumnRole) => {
    const column = columns.find(item => item.role === role);
    return column ? cellText(line.words, column, columns) : "";
  };
  const ordered = orderedColumnNumbers(line.words, columns);

  const stackedQty = numbersIn(read("stackedValueQty"));
  const stackedPrice = numbersIn(read("stackedPriceCost"));
  const shares = (ordered?.shares && ordered.shares > 0 ? ordered.shares : null)
    ?? columnNumber(line.words, "shares", columns)
    ?? (stackedQty.length >= 2 ? stackedQty[stackedQty.length - 1] : stackedQty[0] ?? null);
  const closed = columnNumber(line.words, "closedShares", columns);
  if ((shares === null || shares === 0) && closed && closed > 0) return null;

  let avgCost = (ordered?.avgCost && ordered.avgCost > 0 ? ordered.avgCost : null)
    ?? columnNumber(line.words, "avgCost", columns);
  if (avgCost === null && stackedPrice.length >= 2) avgCost = stackedPrice[stackedPrice.length - 1];
  else avgCost = restoreLostCents(avgCost, rawForValue(line.words, avgCost));
  const bookValue = restoreLostCents(
    (ordered?.bookValue && ordered.bookValue > 0 ? ordered.bookValue : null) ?? columnNumber(line.words, "bookValue", columns),
    rawForValue(line.words, (ordered?.bookValue && ordered.bookValue > 0 ? ordered.bookValue : null) ?? columnNumber(line.words, "bookValue", columns)),
  );
  const marketPrice = restoreLostCents(
    (ordered?.marketPrice && ordered.marketPrice > 0 ? ordered.marketPrice : null)
      ?? columnNumber(line.words, "marketPrice", columns)
      ?? (stackedPrice.length ? stackedPrice[0] : null),
    rawForValue(line.words, (ordered?.marketPrice && ordered.marketPrice > 0 ? ordered.marketPrice : null) ?? columnNumber(line.words, "marketPrice", columns) ?? (stackedPrice[0] ?? null)),
  );
  const marketValue = restoreLostCents(
    (ordered?.marketValue && ordered.marketValue > 0 ? ordered.marketValue : null)
      ?? columnNumber(line.words, "marketValue", columns)
      ?? (stackedQty.length >= 2 ? stackedQty[0] : null),
    rawForValue(line.words, (ordered?.marketValue && ordered.marketValue > 0 ? ordered.marketValue : null) ?? columnNumber(line.words, "marketValue", columns) ?? (stackedQty.length >= 2 ? stackedQty[0] : stackedQty[0] ?? null)),
  );
  const inferred = inferSharesPriceValue(numbersIn(line.text));
  const bookFits = Boolean(shares && avgCost && bookValue && nearly(shares * avgCost, bookValue));
  const marketFits = Boolean(shares && marketPrice && marketValue && nearly(shares * marketPrice, marketValue, 0.04));
  const labeledFits = bookFits || marketFits;
  const shifted = !labeledFits && (
    sharesLookDecimalShifted(shares, marketPrice ?? inferred.marketPrice, marketValue ?? inferred.marketValue)
    || sharesLookDecimalShifted(shares, inferred.marketPrice, inferred.marketValue)
  );
  const repaired = reconcileHoldingNumbers({
    shares: labeledFits ? shares : (shifted ? (inferred.shares ?? shares) : (shares ?? inferred.shares)),
    avgCost: labeledFits || bookFits ? avgCost : (avgCost ?? inferred.avgCost),
    marketPrice: labeledFits ? marketPrice : (marketPrice ?? inferred.marketPrice),
    marketValue: labeledFits ? marketValue : (marketValue ?? inferred.marketValue),
    bookValue,
  });
  const repairedFits = Boolean(
    (repaired.shares && repaired.avgCost && repaired.bookValue && nearly(repaired.shares * repaired.avgCost, repaired.bookValue))
    || (repaired.shares && repaired.marketPrice && repaired.marketValue && nearly(repaired.shares * repaired.marketPrice, repaired.marketValue, 0.04)),
  );
  const useInference = !labeledFits && !repairedFits && Boolean(inferred.shares && inferred.shares > 0);
  let repairedShares = useInference ? inferred.shares : (repaired.shares ?? shares);
  const avgPlausible = Boolean(avgCost && avgCost > 0
    && !(marketValue && avgCost >= marketValue)
    && !(repaired.marketValue && avgCost >= repaired.marketValue)
    && (!(repaired.marketPrice ?? marketPrice) || (avgCost > (repaired.marketPrice ?? marketPrice)! * 0.15 && avgCost < (repaired.marketPrice ?? marketPrice)! * 4))
    && (!(bookValue && shares) || nearly(shares * avgCost, bookValue) || !marketPrice));
  const priceNow = repaired.marketPrice ?? marketPrice;
  const avgCopiedPrice = Boolean(avgCost && priceNow && Math.abs(avgCost - priceNow) < 0.001 && inferred.avgCost && Math.abs(inferred.avgCost - priceNow) > 0.001);
  let repairedAvg = labeledFits && avgCost && !avgCopiedPrice
    ? avgCost
    : avgPlausible && !avgCopiedPrice
      ? avgCost
      : (inferred.avgCost ?? repaired.avgCost ?? avgCost);
  const repairedPrice = useInference ? (inferred.marketPrice ?? repaired.marketPrice) : (repaired.marketPrice ?? marketPrice);
  const repairedValue = useInference ? (inferred.marketValue ?? repaired.marketValue) : (repaired.marketValue ?? marketValue);
  if (repairedAvg === null && repairedPrice) {
    const near = numbersIn(line.text).filter(value => value > repairedPrice * 0.7 && value < repairedPrice * 1.3 && Math.abs(value - repairedPrice) > 0.001);
    if (near.length === 1) repairedAvg = near[0];
  }
  if ((!repairedShares || repairedShares <= 0) && repairedPrice) {
    const candidates = numbersIn(line.text).filter(value => value > 0 && value < repairedPrice * 0.5
      && (repairedAvg === null || Math.abs(value - repairedAvg) > 0.001));
    if (candidates.length === 1) repairedShares = candidates[0];
  }
  if (!repairedShares || repairedShares <= 0) {
    const numbers = numbersIn(line.text);
    for (let i = 0; i < numbers.length && (!repairedShares || repairedShares <= 0); i++) {
      for (let j = i + 1; j < numbers.length; j++) {
        const left = numbers[i];
        const right = numbers[j];
        if (Math.abs(left - right) / Math.max(left, right) > 0.35) continue;
        const smaller = numbers.filter(value => value > 0 && value < Math.min(left, right) * 0.75);
        if (smaller.length === 1) {
          repairedShares = smaller[0];
          break;
        }
      }
    }
  }
  const repairedBook = repaired.bookValue ?? bookValue;
  const chosenAvg = repairedAvg;
  const derived = deriveAverage(repairedShares, chosenAvg, repairedBook, repairedPrice);
  const labeledShares = Boolean(read("shares") || read("stackedValueQty"));
  const brokerPosition = positionFromBrokerLine(line.text);
  const leadingJunk = /^\d{1,2}$/.test(line.words[0]?.text.trim() ?? "");
  const columnShares = leadingJunk && repairedShares && repairedShares !== shares
    ? repairedShares
    : ((shares !== null && shares !== 0 ? shares : null) ?? brokerPosition ?? repairedShares);
  const priceForShares = marketPrice ?? repairedPrice;
  const valueForShares = marketValue ?? repairedValue;
  let recoveredShares = columnShares;
  if (recoveredShares !== null && recoveredShares > 0 && priceForShares && valueForShares) {
    const recovered = recoverSharesFromPriceValue(recoveredShares, priceForShares, valueForShares);
    if (recovered && recovered > 0) recoveredShares = recovered;
  }
  if ((!recoveredShares || recoveredShares <= 0 || (priceForShares && valueForShares && Math.abs(recoveredShares * priceForShares - valueForShares) / valueForShares > 0.04))
    && repairedShares && repairedShares > 0
    && (!priceForShares || !valueForShares || Math.abs(repairedShares * priceForShares - valueForShares) / valueForShares <= 0.04)) {
    recoveredShares = repairedShares;
  }
  const accountColumn = read("account");
  const rowAccount = accountFromHoldingsText(accountColumn) ?? accountFromHoldingsText(line.text) ?? account;
  const showsCost = columns.some(column => column.role === "avgCost" || column.role === "bookValue" || column.role === "stackedPriceCost");
  const allTimeColumn = columns.find(column => column.role === "allTimeReturn");
  const valueForAverage = marketValue ?? repairedValue;
  const priceForAverage = marketPrice ?? repairedPrice;
  const labeledAverage = showsCost ? derived.avgCost : null;
  const returnAverage = labeledAverage === null && allTimeColumn
    ? averageCostFromAllTimeReturn(
      recoveredShares,
      priceForAverage,
      valueForAverage,
      line.text,
      cellText(line.words, allTimeColumn, columns),
    )
    : null;

  return buildRow({
    line: lineNo,
    ticker: tickerMatch.ticker,
    exact: tickerMatch.exact,
    from: tickerMatch.from,
    shares: recoveredShares,
    avgCost: labeledAverage ?? returnAverage,
    derivedAvg: labeledAverage !== null ? derived.derived : returnAverage !== null,
    avgNote: labeledAverage === null && returnAverage !== null ? "Average cost calculated from total value and all-time return" : undefined,
    marketPrice: priceForAverage,
    marketValue: valueForAverage,
    currency: currencyFrom(read("currency") || line.text),
    account: rowAccount,
    source: line.text,
    labeledShares: labeledShares || recoveredShares !== null,
    short: SHORT_RE.test(line.text) || (recoveredShares !== null && recoveredShares < 0),
    option: OPTION_RE.test(line.text) || BOND_RE.test(line.text),
  });
}

function labeledValue(text: string, label: RegExp) {
  const match = text.match(label);
  if (!match) return null;
  return parseOcrNumber(match[1] ?? "");
}

function labeledShareCount(text: string) {
  const repaired = repairHoldingsOcrText(text);
  return labeledValue(repaired, /(?:qty|quantity|units|quantit[eé])\s*[:\-]?\s*\$?(-?\d[\d,]*(?:\.\d+)?)/i)
    ?? labeledValue(repaired, /(?:shares|share)\s*[:\-]?\s*(?!\$)(-?\d[\d,]*(?:\.\d+)?)/i)
    ?? labeledValue(repaired, /(-?\d[\d,]*(?:\.\d+)?)\s*(?:shares|share|shs|units)\b/i);
}

function labeledMarketFromSharesLine(text: string) {
  return labeledValue(text, /\bshares?\s*\$\s*(-?\d[\d,]*(?:\.\d+)?)/i);
}

function rowFromCard(lines: OcrLine[], start: number, lineNo: number, account: string): { row: OcrExtractedRow | null; next: number } {
  const line = lines[start];
  const tickerMatch = tickerFromLine(line, lines[start + 1]?.text ?? "");
  if (!tickerMatch) {
    const nextLine = lines[start + 1];
    const context = nextLine ? `${line.text} ${nextLine.text}` : line.text;
    const unreadable = /\$\s*\d/.test(line.text)
      && /\bshares?\b/i.test(context)
      && !/\b\d[\d,]*(?:\.\d+)?\s*shares?\b/i.test(line.text)
      && !isHoldingLabelLine(line.text)
      && !/^(holdings|stocks|total|cash)\b/i.test(line.text);
    if (!unreadable) return { row: null, next: start + 1 };
    return {
      row: buildRow({
        line: lineNo,
        ticker: "",
        exact: false,
        from: line.text,
        shares: labeledShareCount(context),
        avgCost: null,
        derivedAvg: false,
        marketPrice: null,
        marketValue: labeledValue(context, /\$\s*(-?\d[\d,]*(?:\.\d+)?)/i),
        currency: currencyFrom(context),
        account,
        source: context,
        labeledShares: labeledShareCount(context) !== null,
        short: false,
        option: false,
      }),
      next: nextLine && /\bshares?\b/i.test(nextLine.text) ? start + 2 : start + 1,
    };
  }
  const block = [line];
  let next = start + 1;
  while (next < lines.length && block.length < 7 && !ACCOUNT_RE.test(lines[next].text) && !looksLikeHeader(headerPhrases(lines[next]))) {
    const nextTicker = tickerFromLine(lines[next]);
    if (nextTicker && nextTicker.ticker !== tickerMatch.ticker) break;
    if (!nextTicker && looksLikeTickerToken(lines[next]) && !isHoldingLabelLine(lines[next].text) && !/\bshares?\b/i.test(lines[next].text)) break;
    block.push(lines[next]);
    next += 1;
  }
  const text = block.map(item => item.text).join(" ");
  if (CASH_RE.test(line.text.trim())) return { row: null, next };
  const shares = labeledShareCount(text)
    ?? (/\bshares?\b/i.test(text) ? numbersIn(line.text).find(value => value > 0 && value < 1_000_000) ?? null : null);
  const avgCost = labeledValue(text, /(?:average cost basis|average price paid|average unit cost|average cost(?:\s*\/\s*unit)?|avg\.?\s*cost|avg\.?\s*price|average price|price paid|cost\s*\/\s*share|cost per share|cost basis per share|unit cost|trade price|trd prc|prix moyen|co[uû]t unitaire(?: moyen)?)\s*[:\-]?\s*\$?(-?\d[\d,]*(?:\.\d+)?)/i);
  const bookValue = labeledValue(text, /(?:book value|book cost|total cost|cost basis(?!\s*per share)|valeur comptable|co[uû]t comptable)\s*[:\-]?\s*\$?(-?\d[\d,]*(?:\.\d+)?)/i);
  const marketValue = labeledValue(text, /(?:market value|mkt value)\s*[:\-]?\s*\$?(-?\d[\d,]*(?:\.\d+)?)/i)
    ?? labeledMarketFromSharesLine(text);
  const inferred = inferSharesPriceValue(numbersIn(text));
  const repaired = reconcileHoldingNumbers({
    shares: shares ?? inferred.shares,
    avgCost,
    marketPrice: inferred.marketPrice,
    marketValue: marketValue ?? inferred.marketValue,
    bookValue,
  });
  const keptShares = shares ?? repaired.shares;
  const keptAvg = avgCost ?? (repaired.avgCost && repaired.marketValue && Math.abs(repaired.avgCost - repaired.marketValue) / repaired.marketValue < 0.02 ? null : repaired.avgCost);
  const derived = deriveAverage(keptShares, keptAvg, repaired.bookValue, repaired.marketPrice);
  return {
    row: buildRow({
      line: lineNo,
      ticker: tickerMatch.ticker,
      exact: tickerMatch.exact,
      from: tickerMatch.from,
      shares: keptShares,
      avgCost: derived.avgCost,
      derivedAvg: derived.derived,
      marketPrice: repaired.marketPrice && keptShares && Math.abs(repaired.marketPrice - keptShares) < 1e-6 ? null : repaired.marketPrice,
      marketValue: repaired.marketValue,
      currency: currencyFrom(text),
      account,
      source: text,
      labeledShares: shares !== null,
      short: SHORT_RE.test(text),
      option: OPTION_RE.test(text),
    }),
    next,
  };
}

function rowRank(row: OcrExtractedRow) {
  const rank = { high: 3, medium: 2, low: 1 } as const;
  const sharesAreMarketValue = Boolean(row.marketValue && row.shares > 0 && Math.abs(row.shares - row.marketValue) / row.marketValue < 0.02);
  const sharesArePrice = Boolean(row.marketPrice && row.shares > 0 && Math.abs(row.shares - row.marketPrice) / row.marketPrice < 0.02);
  const quoteCopiedAsValue = Boolean(row.marketPrice && row.marketValue && row.shares > 1.05
    && Math.abs(row.marketValue - row.marketPrice) / row.marketPrice < 0.03);
  return rank[row.confidence]
    + (row.shares > 0 ? 4 : 0)
    + (row.avgCost !== null && (/\b(avg|average|cost|book)\b/i.test(row.ocrSource) || row.warnings.some(warning => warning.includes("calculated from"))) ? 6 : 0)
    + (!quoteCopiedAsValue && holdingNumbersAgree(row) ? 8 : 0)
    + (row.account !== DEFAULT_ACCOUNT ? 5 : 0)
    + (/\b\d[\d,]*(?:\.\d+)?\s*shares?\b/i.test(row.ocrSource) ? 8 : 0)
    + (row.unsupported ? 0 : 1)
    - (sharesAreMarketValue ? 20 : 0)
    - (sharesArePrice ? 16 : 0);
}

function dedupe(rows: OcrExtractedRow[]) {
  const byKey = new Map<string, OcrExtractedRow>();
  for (const row of rows) {
    if (!row.ticker && !row.warnings.includes(UNRECOGNIZABLE_HOLDING)) continue;
    if (row.ticker && !isCoveredHoldingTicker(row.ticker) && !holdingSymbol(row.ticker)) continue;
    const base = row.ticker ? `${row.ticker}::${row.account}` : `line:${row.line}::${row.account}`;
    const existing = [...byKey.entries()].find(([key, item]) => key === base || key.startsWith(`${base}::`));
    const prev = existing?.[1];
    const distinctDefault = Boolean(prev && row.account === DEFAULT_ACCOUNT && prev.shares > 0 && row.shares > 0
      && Math.abs(prev.shares - row.shares) / Math.max(prev.shares, row.shares) > 0.02);
    const key = distinctDefault ? `${base}::${row.shares}` : (existing?.[0] ?? base);
    const sameShares = Boolean(prev && prev.shares > 0 && prev.shares === row.shares);
    if (prev && sameShares && prev.avgCost !== null && row.avgCost === null) continue;
    if (!prev || rowRank(row) > rowRank(prev)
      || (rowRank(row) === rowRank(prev) && prev.avgCost === null && row.avgCost !== null)) {
      byKey.set(key, row);
    }
  }
  return [...byKey.values()];
}

/** Read holdings from OCR word boxes, using broker column headers when they are visible. */
export function extractHoldingsFromOcrLayout(
  words: OcrWord[],
  options?: { defaultAccount?: string },
): OcrExtractedRow[] {
  const lines = groupWordsIntoLines(words);
  if (!lines.length) return [];
  let account = options?.defaultAccount?.trim() || DEFAULT_ACCOUNT;
  let columns: Column[] | null = null;
  const rows: OcrExtractedRow[] = [];

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const lineAccount = accountFromHoldingsText(line.text);
    if (lineAccount && !/\$/.test(line.text) && line.words.length <= 6) {
      account = lineAccount;
    }
    const stackedHeader = stackedHeaderFromLines(line, lines[index + 1]);
    if (stackedHeader) {
      columns = stackedHeader;
      index += 1;
      continue;
    }
    const phrases = headerPhrases(line);
    if (looksLikeHeader(phrases)) {
      columns = phrases;
      continue;
    }
    if (columns) {
      const holding = tickerFromLine(line);
      if (!holding) continue;
      const words = [...line.words];
      let look = index + 1;
      const stacked = columns.some(column => column.role === "stackedValueQty" || column.role === "stackedPriceCost");
      const rowComplete = !stacked && numbersIn(line.text).length >= 3;
      while (look < lines.length && !looksLikeHeader(headerPhrases(lines[look])) && !stackedHeaderFromLines(lines[look], lines[look + 1])) {
        const nextTicker = tickerFromLine(lines[look]);
        const nextLead = matchCoveredTicker(lines[look].words[0]?.text ?? "");
        if (nextLead || (nextTicker && nextTicker.ticker !== holding.ticker)) break;
        if (!nextTicker && looksLikeTickerToken(lines[look]) && !isHoldingLabelLine(lines[look].text)) break;
        if (rowComplete && !nextTicker && !isHoldingLabelLine(lines[look].text) && numbersIn(lines[look].text).length === 0) break;
        if (rowComplete && !sameHolding(lines[look], holding.ticker)) break;
        words.push(...lines[look].words);
        look += 1;
      }
      const combined: OcrLine = {
        words,
        text: [line.text, ...lines.slice(index + 1, look).map(item => item.text)].join(" "),
        y: line.y,
      };
      const row = rowFromColumns(combined, columns, index + 1, account);
      if (row) rows.push(row);
      index = look - 1;
    }
  }

  if (rows.some(row => row.shares > 0)) return dropSpuriousScreenshotHoldings(dedupe(rows));

  const cards: OcrExtractedRow[] = [];
  let cursor = 0;
  while (cursor < lines.length) {
    const line = lines[cursor];
    const lineAccount = accountFromHoldingsText(line.text);
    if (lineAccount && !/\$/.test(line.text) && line.words.length <= 6) {
      account = lineAccount;
      cursor += 1;
      continue;
    }
    const card = rowFromCard(lines, cursor, cursor + 1, account);
    if (card.row) cards.push(card.row);
    cursor = card.row ? card.next : cursor + 1;
  }
  return dropSpuriousScreenshotHoldings(dedupe(cards.length ? cards : rows));
}

function headerColumnsFromText(line: string): Column[] | null {
  const lower = line.toLowerCase().replace(/[\/_.-]+/g, " ");
  const found: Column[] = [];
  for (const candidate of HEADER_PHRASES) {
    let from = 0;
    while (from < lower.length) {
      const at = lower.indexOf(candidate.phrase, from);
      if (at < 0) break;
      from = at + candidate.phrase.length;
      if (found.some(column => at < column.x1 && at + candidate.phrase.length > column.x0)) continue;
      found.push({
        role: candidate.role,
        label: candidate.phrase,
        x0: at,
        x1: at + candidate.phrase.length,
        cx: at + candidate.phrase.length / 2,
      });
      break;
    }
  }
  found.sort((a, b) => a.x0 - b.x0);
  return looksLikeHeader(found) ? found : null;
}

/** Read a holdings table from OCR text that kept column spacing. */
export function extractHoldingsFromAlignedOcrText(
  text: string,
  options?: { defaultAccount?: string },
): OcrExtractedRow[] {
  const rawLines = repairHoldingsOcrText(text).split(/\r?\n/).map(line => line.replace(/\t/g, "    ")).filter(line => line.trim());
  let columns: Column[] | null = null;
  let account = options?.defaultAccount?.trim() || DEFAULT_ACCOUNT;
  const rows: OcrExtractedRow[] = [];
  rawLines.forEach((line, index) => {
    const lineAccount = accountFromHoldingsText(line);
    if (lineAccount && !/\$/.test(line) && line.trim().split(/\s+/).length <= 6) {
      account = lineAccount;
    }
    const header = headerColumnsFromText(line);
    if (header) {
      columns = header;
      return;
    }
    if (!columns) return;
    const cleaned = line
      .replace(/\bS\s*&\s*P\s*\d{2,4}\b/gi, match => " ".repeat(match.length))
      .replace(/\b(?:NASDAQ|RUSSELL|TSX|DOW)\s*\d{2,4}\b/gi, match => " ".repeat(match.length));
    const words: OcrWord[] = [];
    const pattern = /\S+/g;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(cleaned))) {
      words.push({
        text: match[0],
        confidence: 90,
        x0: match.index,
        y0: index * 20,
        x1: match.index + match[0].length,
        y1: index * 20 + 12,
      });
    }
    const row = rowFromColumns({ words, text: cleaned.trim(), y: index }, columns, index + 1, account);
    if (row) rows.push(row);
  });
  return dropSpuriousScreenshotHoldings(dedupe(rows), text);
}

function columnRoleFromHeader(line: string): ColumnRole | null {
  const role = classifyHoldingsHeader(line);
  return role === "ignore" || role === "ticker" ? null : role;
}

/** Rebuild rows when OCR reads a holdings table one column at a time. */
export function extractHoldingsFromColumnOcrText(
  text: string,
  options?: { defaultAccount?: string },
): OcrExtractedRow[] {
  const lines = repairHoldingsOcrText(text).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const tickers: { match: NonNullable<ReturnType<typeof matchCoveredTicker>> | null; line: number }[] = [];
  const columns = new Map<ColumnRole, number[]>();
  let account = options?.defaultAccount?.trim() || DEFAULT_ACCOUNT;
  let role: ColumnRole | null = null;

  lines.forEach((line, index) => {
    const accountHit = line.match(ACCOUNT_RE);
    if (accountHit && !/\$/.test(line) && line.split(/\s+/).length <= 6) {
      account = accountHit[1].toUpperCase().replace(/\s+/g, " ");
    }
    const headerRole = columnRoleFromHeader(line);
    if (headerRole) {
      role = headerRole;
      if (!columns.has(headerRole)) columns.set(headerRole, []);
      return;
    }
    const first = line.split(/\s+/)[0] ?? "";
    const ticker = pickHoldingSymbol(line.split(/\s+/), line)?.match ?? matchCoveredCompanyName(line);
    const numbers = numbersIn(line);
    const uncoveredTicker = !ticker && /^[A-Z][A-Z0-9.]{1,6}$/.test(first.toUpperCase()) && numbers.length === 0;
    if ((ticker || uncoveredTicker) && numbers.length === 0) {
      tickers.push({ match: ticker, line: index + 1 });
      role = null;
      return;
    }
    if (role === "allTimeReturn") {
      const parsed = parseAllTimeReturnText(line);
      if (parsed.amount !== null) columns.get(role)?.push(parsed.amount);
      return;
    }
    if (role && numbers.length === 1 && line.split(/\s+/).length <= 2) {
      columns.get(role)?.push(numbers[0]);
    }
  });

  const shares = columns.get("shares") ?? [];
  if (tickers.length < 2 || shares.length !== tickers.length) return [];

  return dropSpuriousScreenshotHoldings(dedupe(tickers.flatMap((ticker, index) => {
    if (!ticker.match) {
      return [buildRow({
        line: ticker.line,
        ticker: "",
        exact: false,
        from: "",
        shares: shares[index] ?? null,
        avgCost: null,
        derivedAvg: false,
        marketPrice: columns.get("marketPrice")?.[index] ?? null,
        marketValue: columns.get("marketValue")?.[index] ?? null,
        currency: null,
        account,
        source: "",
        labeledShares: true,
        short: false,
        option: false,
      })];
    }
    const repaired = reconcileHoldingNumbers({
      shares: shares[index] ?? null,
      avgCost: columns.get("avgCost")?.[index] ?? null,
      marketPrice: columns.get("marketPrice")?.[index] ?? null,
      marketValue: columns.get("marketValue")?.[index] ?? null,
      bookValue: columns.get("bookValue")?.[index] ?? null,
    });
    const derived = deriveAverage(repaired.shares, repaired.avgCost, repaired.bookValue, repaired.marketPrice);
    const allTime = columns.get("allTimeReturn") ?? [];
    const returnAverage = derived.avgCost === null && allTime.length === tickers.length
      ? averageCostFromAllTimeReturn(repaired.shares, repaired.marketPrice, repaired.marketValue, "", String(allTime[index] ?? ""))
      : null;
    return buildRow({
      line: ticker.line,
      ticker: ticker.match.ticker,
      exact: ticker.match.exact,
      from: ticker.match.from,
      shares: repaired.shares,
      avgCost: derived.avgCost ?? returnAverage,
      derivedAvg: derived.avgCost !== null ? derived.derived : returnAverage !== null,
      avgNote: derived.avgCost === null && returnAverage !== null ? "Average cost calculated from total value and all-time return" : undefined,
      marketPrice: repaired.marketPrice,
      marketValue: repaired.marketValue,
      currency: null,
      account,
      source: ticker.match.ticker,
      labeledShares: true,
      short: false,
      option: false,
    });
  })), text);
}

export function mergeOcrRows(primary: OcrExtractedRow[], fallback: OcrExtractedRow[]) {
  return dedupe([...primary, ...fallback]);
}
