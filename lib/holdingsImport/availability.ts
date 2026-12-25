import { isCoveredHoldingTicker } from "./coveredTickers";
import { HEDGED_HOLDING } from "./hedged";

export const UNAVAILABLE_HOLDING = "Unavailable";
export const UNRECOGNIZABLE_HOLDING = "Unrecognizable stock or ETF";
export { HEDGED_HOLDING };

const NON_SYMBOL = /^(USD|CAD|US|CA|TFSA|RRSP|FHSA|RESP|LIRA|LIF|RIF|RRIF|MARGIN|CASH|ETF|ETFS|STOCK|STOCKS|CRYPTO|NYSE|NASDAQ|SMART|ARCA|AMEX|BATS|TSE|TSX|NMS|AVG|AVERAGE|QTY|QUANTITY|SHARES|SHARE|SHS|PRICE|VALUE|COST|TOTAL|SYMBOL|TICKER|SYM|MARKET|CLOSE|BID|ASK|DAY|GAIN|LOSS|RETURN|OPEN|CLOSED|BOOK|UNIT|UNITS|PORT|HOLDINGS|POSITIONS|HOME|PORTFOLIO|WATCHLIST|MARKETS)$/i;

const WORD_NOISE = /^(DIREXION|VANGUARD|ISHARES|FIDELITY|SCHWAB|BLACKROCK|INVESCO|SPDR|GLOBAL|INC|CORP|LTD|CLASS|SERIES|TRUST|FUND|APPLE|MICROSOFT|AMAZON|NVIDIA|GOOGLE|META|TESLA)$/i;

/** A ticker-shaped symbol, whether or not Intrisal covers it. Single letters stay unmatched. */
export function holdingSymbol(raw: string): string | null {
  const token = raw.trim();
  const letters = token.replace(/[^A-Za-z]/g, "");
  if (!letters || letters !== letters.toUpperCase()) return null;
  const cleaned = token.toUpperCase().replace(/[^A-Z0-9.-]/g, "");
  if (cleaned.length < 2 || cleaned.length > 10) return null;
  if (NON_SYMBOL.test(cleaned) || WORD_NOISE.test(cleaned)) return null;
  if (!/^[A-Z][A-Z0-9]{1,5}(?:[.-][A-Z0-9]{1,3})?$/.test(cleaned)) return null;
  const letterCount = (cleaned.match(/[A-Z]/g) ?? []).length;
  const digitCount = (cleaned.match(/\d/g) ?? []).length;
  if (letterCount < 2 || digitCount > letterCount) return null;
  // "$7,708.91" can OCR as S7708.91. Share-class suffixes stay letters, not cents.
  if (/\.\d{2}$/.test(cleaned)) return null;
  return cleaned;
}

export function isRecognizedHoldingSymbol(raw: string) {
  const symbol = holdingSymbol(raw);
  return Boolean(symbol);
}

export function holdingAvailabilityMessage(row: {
  ticker: string;
  unsupported: boolean;
  warnings: string[];
}): string | null {
  if (!row.unsupported) return null;
  if (row.warnings.includes(UNRECOGNIZABLE_HOLDING)) return UNRECOGNIZABLE_HOLDING;
  if (row.warnings.includes(HEDGED_HOLDING)) return HEDGED_HOLDING;
  if (row.warnings.includes(UNAVAILABLE_HOLDING)) return UNAVAILABLE_HOLDING;
  if (!row.ticker || (!holdingSymbol(row.ticker) && !isCoveredHoldingTicker(row.ticker))) return UNRECOGNIZABLE_HOLDING;
  if (!isCoveredHoldingTicker(row.ticker)) return UNAVAILABLE_HOLDING;
  return null;
}

export function isReviewOnlyHolding(row: { ticker: string; warnings: string[]; unsupported: boolean }) {
  return Boolean(holdingAvailabilityMessage(row));
}

export function reclassifyHoldingCoverage<T extends {
  ticker: string;
  shares: number;
  unsupported: boolean;
  warnings: string[];
  selected?: boolean;
  confidence?: string;
}>(row: T): T {
  const hedged = row.warnings.includes(HEDGED_HOLDING);
  const warnings = row.warnings.filter(warning => warning !== UNAVAILABLE_HOLDING && warning !== UNRECOGNIZABLE_HOLDING);
  const covered = Boolean(row.ticker && isCoveredHoldingTicker(row.ticker));
  const recognized = covered || Boolean(row.ticker && holdingSymbol(row.ticker));
  if (!recognized) warnings.push(UNRECOGNIZABLE_HOLDING);
  else if (!covered) warnings.push(UNAVAILABLE_HOLDING);
  const structural = !(row.shares > 0) || row.warnings.some(warning =>
    /Option rows|Short positions|Could not read share|Missing or invalid shares|Missing shares|Invalid shares/i.test(warning),
  );
  const unsupported = !covered || !recognized || structural || hedged;
  return {
    ...row,
    warnings,
    unsupported,
    ...(row.selected === undefined ? {} : { selected: !unsupported && row.confidence !== "low" }),
  };
}

export function unavailableHoldingsMessage(tickers: string[]) {
  const names = [...new Set(tickers.filter(Boolean))];
  if (!names.length) return "";
  if (names.length === 1) {
    return `${names[0]} is unavailable to add because it is not available on the platform.`;
  }
  const list = names.length === 2
    ? `${names[0]} and ${names[1]}`
    : `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
  return `${list} are unavailable to add because they are not available on the platform.`;
}
