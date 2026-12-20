import type { ColumnMapping, DetectedFormat, ImportBroker, ImportField } from "./types";

export function normHeader(value: string) {
  return value.trim().toLowerCase().replace(/[\s_/.-]+/g, " ");
}

/** Wide alias set so any brokerage CSV/paste maps without a custom fingerprint. */
export const FIELD_ALIASES: Record<ImportField, string[]> = {
  ticker: [
    "ticker", "symbol", "sym", "symbole", "security", "security id", "security symbol",
    "instrument", "instrument symbol", "stock", "stock symbol", "underlying", "code",
    "isin symbol", "trading symbol",
  ],
  shares: [
    "shares", "share", "quantity", "qty", "qty #", "qty owned", "quantity owned", "open qty",
    "open quantity", "units", "unit", "position", "position qty", "filled qty",
    "quantité", "parts", "holdings", "amount of shares", "no of shares", "number of shares",
  ],
  avgCost: [
    "avg price", "average price", "avg cost", "average cost", "average entry price",
    "avg entry", "avg entry price", "cost per share", "unit cost", "book value per share",
    "acb", "adjusted cost base", "average cost basis", "cost basis / share",
    "cost/share", "price paid", "average cost unit", "average cost/unit", "prix moyen", "avg", "average",
  ],
  currency: [
    "currency", "ccy", "curr", "market price currency", "trading currency",
    "quote currency", "devise", "fx",
  ],
  account: [
    "account", "account name", "account type", "account number", "account #",
    "account id", "portfolio", "portfolio name", "registration", "reg type",
    "compte", "holder", "sleeve",
  ],
  marketPrice: [
    "market price", "price", "last", "last price", "last trade", "current price",
    "mark price", "quote", "prix", "close", "closing price",
  ],
  marketValue: [
    "market value", "mkt value", "mv", "current market value", "position value",
    "value", "total value", "valeur marchande", "market val",
  ],
  ignore: [],
};

function findHeader(headers: string[], aliases: string[], used = new Set<string>()) {
  const normalized = headers.map(h => ({ raw: h, key: normHeader(h) }));
  for (const alias of aliases) {
    const hit = normalized.find(h => h.key === alias && !used.has(h.raw));
    if (hit) return hit.raw;
  }
  for (const alias of aliases) {
    const hit = normalized.find(h => h.key.includes(alias) && !used.has(h.raw));
    if (hit) return hit.raw;
  }
  return undefined;
}

export function buildMappingFromHeaders(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = {};
  const used = new Set<string>();
  // Prefer ticker/shares first so "price" aliases don't steal the shares column.
  const order: ImportField[] = [
    "ticker", "shares", "avgCost", "currency", "account", "marketPrice", "marketValue",
  ];
  for (const field of order) {
    const header = findHeader(headers, FIELD_ALIASES[field], used);
    if (header) {
      mapping[field] = header;
      used.add(header);
    }
  }
  return mapping;
}

function hasAny(headers: Set<string>, names: string[]) {
  return names.some(name => headers.has(name) || [...headers].some(h => h.includes(name)));
}

function hasAll(headers: Set<string>, required: string[]) {
  return required.every(name => headers.has(name));
}

/** Detect known brokers when possible; otherwise map any Symbol/Qty-style export. */
export function detectBrokerFormat(headers: string[]): DetectedFormat {
  const keys = new Set(headers.map(normHeader));
  const mapping = buildMappingFromHeaders(headers);

  // Wealthsimple Holdings report.
  if (
    hasAll(keys, ["symbol", "quantity"])
    && hasAny(keys, ["account name", "account type", "account number"])
    && hasAny(keys, ["book value", "book value market", "market value"])
  ) {
    return {
      broker: "wealthsimple",
      mapping: {
        ...mapping,
        account: findHeader(headers, ["account name", "account type", "account", "compte"]) ?? mapping.account,
      },
      confidence: "fingerprint",
    };
  }

  // Questrade Edge / Holdings.
  if (
    hasAny(keys, ["symbol", "ticker"])
    && hasAny(keys, ["open qty", "open quantity", "quantity", "qty"])
    && hasAny(keys, ["avg price", "average price", "average entry price"])
  ) {
    return { broker: "questrade", mapping, confidence: "fingerprint" };
  }

  // Interactive Brokers Flex / Activity Statement positions-ish.
  if (
    hasAny(keys, ["symbol", "ticker"])
    && hasAny(keys, ["quantity", "qty", "position"])
    && hasAny(keys, ["cost basis", "average cost", "avg cost", "cost price"])
  ) {
    return { broker: "generic", mapping, confidence: "fingerprint" };
  }

  // Schwab / Fidelity / TD-style position exports.
  if (
    hasAny(keys, ["symbol", "ticker"])
    && hasAny(keys, ["quantity", "qty", "share quantity", "units"])
  ) {
    return {
      broker: mappingComplete(mapping) ? "generic" : "custom",
      mapping,
      confidence: mappingComplete(mapping) ? "generic" : "custom",
    };
  }

  if (mappingComplete(mapping)) {
    return { broker: "generic", mapping, confidence: "generic" };
  }

  return { broker: "custom", mapping, confidence: "custom" };
}

export function mappingComplete(mapping: ColumnMapping) {
  return Boolean(mapping.ticker && mapping.shares);
}

export function brokerLabel(broker: ImportBroker) {
  switch (broker) {
    case "wealthsimple": return "Wealthsimple";
    case "questrade": return "Questrade";
    case "generic": return "Broker table";
    default: return "Custom mapping";
  }
}

export function sourceLabel(source: "csv" | "paste" | "screenshot") {
  if (source === "screenshot") return "Screenshot draft";
  if (source === "paste") return "Copied table";
  return "CSV";
}

/** True when a cell looks like a column title rather than a ticker/quantity. */
export function looksLikeHeaderRow(cells: string[]) {
  const joined = cells.map(normHeader).filter(Boolean);
  if (!joined.length) return false;
  const aliasHit = joined.some(cell =>
    Object.values(FIELD_ALIASES).flat().some(alias => cell === alias || cell.includes(alias)),
  );
  const tickerLike = joined.filter(cell => /^[a-z][a-z0-9.]{0,9}$/i.test(cell) && cell.length <= 8);
  const numberLike = joined.filter(cell => /^-?\d/.test(cell.replace(/[,$]/g, "")));
  // Headers usually contain alias words and few pure numbers.
  if (aliasHit && numberLike.length <= 1) return true;
  if (aliasHit) return true;
  // All short alpha tokens with no numbers → likely a header.
  return tickerLike.length >= 2 && numberLike.length === 0 && joined.every(c => /[a-z]/i.test(c));
}
