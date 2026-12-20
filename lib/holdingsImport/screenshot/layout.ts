import { DEFAULT_ACCOUNT } from "@/lib/holdingsPortfolio";
import { listingHintForTicker } from "../coveredTickers";
import { normHeader } from "../detect";
import { matchCoveredTicker } from "./matchTicker";
import type { OcrExtractedRow } from "./extractRows";
import type { ImportCurrency } from "../types";

export type OcrWord = {
  text: string;
  confidence: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
};

type ColumnRole =
  | "ticker"
  | "shares"
  | "closedShares"
  | "avgCost"
  | "bookValue"
  | "marketPrice"
  | "marketValue"
  | "currency"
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

const OPTION_RE = /\b(CALL|PUT|OPT|OPTION)\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b|\b\d{6}[CP]\d{8}\b/i;
const SHORT_RE = /\b(SHORT|SOLD SHORT)\b/i;
const CASH_RE = /^(CASH|USD CASH|CAD CASH|TOTAL|SUBTOTAL|BUYING POWER)$/i;
const ACCOUNT_RE = /\b(TFSA|RRSP|FHSA|RESP|LIRA|LIF|RIF|RRIF|MARGIN|NON[- ]?REGISTERED)\b/i;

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
  const cleaned = raw.replace(/[$£€,\s]/g, "").replace(/^\((.+)\)$/, "-$1").replace(/%$/, "");
  if (!cleaned || !/^-?\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

function numbersIn(text: string) {
  return [...text.matchAll(/-?\$?\d[\d,]*(?:\.\d+)?/g)]
    .map(match => parseOcrNumber(match[0]))
    .filter((value): value is number => value !== null);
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
  if (/\b(symbol|ticker|sym|security|symbole)\b/.test(key) && !/\bdescription\b/.test(key)) return "ticker";
  if (/\b(open qty|open quantity|quantity|qty|shares|units|position|quantite)\b/.test(key) && !/\bclosed\b/.test(key)) {
    return "shares";
  }
  if (/\b(cost basis per share|cost per share|cost share|average cost basis|average price paid|average cost|avg cost|avg price|average price|average cost unit|average unit cost|price paid|unit cost|trade price|trd prc|avg price|cost price|prix moyen|cout unitaire|cout unitaire moyen)\b/.test(key)) {
    return "avgCost";
  }
  if (/\b(book value|book cost|total cost|cost basis total|adjusted book|total book|valeur comptable|cout comptable)\b/.test(key)) return "bookValue";
  if (key === "cost basis" || key === "cost" || key === "cst") return "bookValue";
  if (/\b(market value|mkt value|current value|current balance|market val|position value|valeur marchande)\b/.test(key)) return "marketValue";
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
  { phrase: "symbol", role: "ticker" },
  { phrase: "ticker", role: "ticker" },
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
      if (role !== "ignore") matched = { role, label, end: index + 1 };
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
  const roles = new Set(columns.map(column => column.role));
  return (roles.has("ticker") || roles.has("shares") || roles.has("stackedValueQty"))
    && (roles.has("shares") || roles.has("stackedValueQty") || roles.has("avgCost") || roles.has("bookValue") || roles.has("marketValue"));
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

function firstPositive(values: number[]) {
  return values.find(value => value > 0) ?? null;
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

function tickerFromLine(line: OcrLine) {
  for (let index = 0; index < line.words.length; index++) {
    const word = line.words[index];
    const prev = line.words[index - 1]?.text.toUpperCase() ?? "";
    const next = line.words[index + 1]?.text.toUpperCase() ?? "";
    const token = word.text.toUpperCase();
    if ((token === "COST" && (/^(AVERAGE|AVG|BOOK|TOTAL|UNIT)$/.test(prev) || /^(BASIS|SHARE|PER|UNIT)$/.test(next)))
      || (token === "VALUE" && /^(MARKET|BOOK|MKT|TOTAL)$/.test(prev))
      || (token === "PRICE" && /^(AVG|AVERAGE|LAST|MARKET|PAID)$/.test(prev))) {
      continue;
    }
    const match = matchCoveredTicker(word.text);
    if (match) return match;
  }
  const joined = line.words.slice(0, 3).map(word => word.text).join("");
  return matchCoveredTicker(joined);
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
}): OcrExtractedRow {
  const warnings = ["From screenshot OCR — verify before confirming"];
  let unsupported = false;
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
  if (opts.derivedAvg) warnings.push("Average cost calculated from labeled book value and shares");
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
    .map(word => ({ value: parseOcrNumber(word.text), x: centerX(word) }))
    .filter((item): item is { value: number; x: number } => item.value !== null)
    .sort((a, b) => a.x - b.x);
  if (numbers.length !== numeric.length) return null;
  const values: Partial<Record<ColumnRole, number>> = {};
  numeric.forEach((column, index) => {
    values[column.role] = numbers[index].value;
  });
  return values;
}

function rowFromColumns(line: OcrLine, columns: Column[], lineNo: number, account: string): OcrExtractedRow | null {
  if (CASH_RE.test(line.text.trim()) || OPTION_RE.test(line.text)) {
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
  const tickerMatch = tickerText.split(/\s+/).map(matchCoveredTicker).find(Boolean) ?? tickerFromLine(line);
  if (!tickerMatch) return null;

  const read = (role: ColumnRole) => {
    const column = columns.find(item => item.role === role);
    return column ? cellText(line.words, column, columns) : "";
  };
  const ordered = orderedColumnNumbers(line.words, columns);

  const stackedQty = numbersIn(read("stackedValueQty"));
  const stackedPrice = numbersIn(read("stackedPriceCost"));
  const shares = (ordered?.shares && ordered.shares > 0 ? ordered.shares : null)
    ?? firstPositive(numbersIn(read("shares")))
    ?? (stackedQty.length >= 2 ? stackedQty[stackedQty.length - 1] : stackedQty[0] ?? null);
  const closed = firstPositive(numbersIn(read("closedShares")));
  if ((shares === null || shares === 0) && closed && closed > 0) return null;

  let avgCost = (ordered?.avgCost && ordered.avgCost > 0 ? ordered.avgCost : null)
    ?? firstPositive(numbersIn(read("avgCost")));
  if (avgCost === null && stackedPrice.length >= 2) avgCost = stackedPrice[stackedPrice.length - 1];
  const bookValue = (ordered?.bookValue && ordered.bookValue > 0 ? ordered.bookValue : null)
    ?? firstPositive(numbersIn(read("bookValue")));
  const marketPrice = (ordered?.marketPrice && ordered.marketPrice > 0 ? ordered.marketPrice : null)
    ?? firstPositive(numbersIn(read("marketPrice")))
    ?? (stackedPrice.length ? stackedPrice[0] : null);
  const marketValue = (ordered?.marketValue && ordered.marketValue > 0 ? ordered.marketValue : null)
    ?? firstPositive(numbersIn(read("marketValue")))
    ?? (stackedQty.length >= 2 ? stackedQty[0] : null);
  const derived = deriveAverage(shares, avgCost, bookValue, marketPrice);
  const labeledShares = Boolean(read("shares") || read("stackedValueQty"));

  return buildRow({
    line: lineNo,
    ticker: tickerMatch.ticker,
    exact: tickerMatch.exact,
    from: tickerMatch.from,
    shares,
    avgCost: derived.avgCost,
    derivedAvg: derived.derived,
    marketPrice,
    marketValue,
    currency: currencyFrom(read("currency") || line.text),
    account,
    source: line.text,
    labeledShares,
    short: SHORT_RE.test(line.text) || (shares !== null && shares < 0),
    option: OPTION_RE.test(line.text),
  });
}

function labeledValue(text: string, label: RegExp) {
  const match = text.match(label);
  if (!match) return null;
  return parseOcrNumber(match[1] ?? "");
}

function rowFromCard(lines: OcrLine[], start: number, lineNo: number, account: string): { row: OcrExtractedRow | null; next: number } {
  const line = lines[start];
  const tickerMatch = tickerFromLine(line);
  if (!tickerMatch) return { row: null, next: start + 1 };
  const block = [line];
  let next = start + 1;
  while (next < lines.length && block.length < 4 && !tickerFromLine(lines[next]) && !ACCOUNT_RE.test(lines[next].text)) {
    block.push(lines[next]);
    next += 1;
  }
  const text = block.map(item => item.text).join(" ");
  if (CASH_RE.test(line.text.trim())) return { row: null, next };
  const shares = labeledValue(text, /(?:shares|share|qty|quantity|units)\s*[:\-]?\s*\$?(-?\d[\d,]*(?:\.\d+)?)/i)
    ?? labeledValue(text, /(-?\d[\d,]*(?:\.\d+)?)\s*(?:shares|share|shs|units)\b/i);
  const avgCost = labeledValue(text, /(?:average cost basis|average price paid|average unit cost|average cost(?:\s*\/\s*unit)?|avg\.?\s*cost|avg\.?\s*price|average price|price paid|cost\s*\/\s*share|cost per share|cost basis per share|unit cost|trade price|trd prc|prix moyen|co[uû]t unitaire(?: moyen)?)\s*[:\-]?\s*\$?(-?\d[\d,]*(?:\.\d+)?)/i);
  const bookValue = labeledValue(text, /(?:book value|book cost|total cost|cost basis(?!\s*per share)|valeur comptable|co[uû]t comptable)\s*[:\-]?\s*\$?(-?\d[\d,]*(?:\.\d+)?)/i);
  const marketValue = labeledValue(text, /(?:market value|mkt value)\s*[:\-]?\s*\$?(-?\d[\d,]*(?:\.\d+)?)/i);
  const looseNumbers = numbersIn(text).filter(value => value !== shares);
  const canInferShares = shares === null && looseNumbers.length >= 2;
  const inferredShares = shares ?? (canInferShares
    ? (looseNumbers.find(value => value > 0 && value < 1_000_000 && (Number.isInteger(value) || value < 100_000)) ?? null)
    : null);
  const derived = deriveAverage(inferredShares, avgCost, bookValue, null);
  return {
    row: buildRow({
      line: lineNo,
      ticker: tickerMatch.ticker,
      exact: tickerMatch.exact,
      from: tickerMatch.from,
      shares: inferredShares,
      avgCost: derived.avgCost,
      derivedAvg: derived.derived,
      marketPrice: null,
      marketValue,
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

function dedupe(rows: OcrExtractedRow[]) {
  const byKey = new Map<string, OcrExtractedRow>();
  const rank = { high: 3, medium: 2, low: 1 } as const;
  for (const row of rows) {
    const key = `${row.ticker}::${row.account}`;
    const prev = byKey.get(key);
    if (!prev || rank[row.confidence] > rank[prev.confidence]
      || (rank[row.confidence] === rank[prev.confidence] && row.shares > prev.shares)
      || (prev.avgCost === null && row.avgCost !== null)) {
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
    const accountHit = line.text.match(ACCOUNT_RE);
    if (accountHit && !/\$/.test(line.text) && line.words.length <= 6) {
      account = accountHit[1].toUpperCase().replace(/\s+/g, " ");
    }
    const phrases = headerPhrases(line);
    if (looksLikeHeader(phrases)) {
      columns = phrases;
      continue;
    }
    if (columns) {
      if (!tickerFromLine(line)) continue;
      const words = [...line.words];
      let look = index + 1;
      while (look < lines.length && !tickerFromLine(lines[look]) && !looksLikeHeader(headerPhrases(lines[look]))) {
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

  if (rows.some(row => row.shares > 0)) return dedupe(rows);

  const cards: OcrExtractedRow[] = [];
  let cursor = 0;
  while (cursor < lines.length) {
    const line = lines[cursor];
    const accountHit = line.text.match(ACCOUNT_RE);
    if (accountHit && !/\$/.test(line.text) && line.words.length <= 6) {
      account = accountHit[1].toUpperCase().replace(/\s+/g, " ");
      cursor += 1;
      continue;
    }
    const card = rowFromCard(lines, cursor, cursor + 1, account);
    if (card.row) cards.push(card.row);
    cursor = card.row ? card.next : cursor + 1;
  }
  return dedupe(cards.length ? cards : rows);
}

function headerColumnsFromText(line: string): Column[] | null {
  const lower = line.toLowerCase();
  const found: Column[] = [];
  for (const candidate of HEADER_PHRASES) {
    const at = lower.indexOf(candidate.phrase);
    if (at < 0) continue;
    if (found.some(column => at < column.x1 && at + candidate.phrase.length > column.x0)) continue;
    found.push({
      role: candidate.role,
      label: candidate.phrase,
      x0: at,
      x1: at + candidate.phrase.length,
      cx: at + candidate.phrase.length / 2,
    });
  }
  found.sort((a, b) => a.x0 - b.x0);
  return looksLikeHeader(found) ? found : null;
}

/** Read a holdings table from OCR text that kept column spacing. */
export function extractHoldingsFromAlignedOcrText(
  text: string,
  options?: { defaultAccount?: string },
): OcrExtractedRow[] {
  const rawLines = text.split(/\r?\n/).map(line => line.replace(/\t/g, "    ")).filter(line => line.trim());
  let columns: Column[] | null = null;
  let account = options?.defaultAccount?.trim() || DEFAULT_ACCOUNT;
  const rows: OcrExtractedRow[] = [];
  rawLines.forEach((line, index) => {
    const accountHit = line.match(ACCOUNT_RE);
    if (accountHit && !/\$/.test(line) && line.trim().split(/\s+/).length <= 6) {
      account = accountHit[1].toUpperCase().replace(/\s+/g, " ");
    }
    const header = headerColumnsFromText(line);
    if (header) {
      columns = header;
      return;
    }
    if (!columns) return;
    const words: OcrWord[] = [];
    const pattern = /\S+/g;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(line))) {
      words.push({
        text: match[0],
        confidence: 90,
        x0: match.index,
        y0: index * 20,
        x1: match.index + match[0].length,
        y1: index * 20 + 12,
      });
    }
    const row = rowFromColumns({ words, text: line.trim(), y: index }, columns, index + 1, account);
    if (row) rows.push(row);
  });
  return dedupe(rows);
}

export function mergeOcrRows(primary: OcrExtractedRow[], fallback: OcrExtractedRow[]) {
  return dedupe([...primary, ...fallback]);
}
