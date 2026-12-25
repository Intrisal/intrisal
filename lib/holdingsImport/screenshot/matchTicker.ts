import { normalizeTicker } from "@/lib/market";
import { holdingSymbol } from "../availability";
import { coveredHoldingTickers, isCoveredHoldingTicker } from "../coveredTickers";

/** Common OCR glyph swaps — only applied at the same character length. */
const OCR_CONFUSIONS: Record<string, string[]> = {
  "0": ["O"],
  O: ["0"],
  "1": ["I", "L"],
  I: ["1", "L"],
  L: ["1", "I"],
  "5": ["S"],
  S: ["5"],
  "8": ["B"],
  B: ["8"],
  "2": ["Z"],
  Z: ["2"],
  "6": ["G"],
  G: ["6"],
  E: ["F"],
  F: ["E"],
  M: ["N", "V"],
  N: ["M"],
  V: ["M"],
};

/** Tokens that look like words / issuer names, not tickers. */
const WORD_NOISE = /^(DIREXION|VANGUARD|ISHARES|FIDELITY|SCHWAB|BLACKROCK|INVESCO|SPDR|GLOBAL|ETF|INC|CORP|LTD|CLASS|SERIES|TRUST|FUND|HOLDINGS|APPLE|MICROSOFT|AMAZON|NVIDIA|GOOGLE|META|TESLA)$/i;

/** Column labels and card captions. "Avg" must never complete to AVGO. */
const LABEL_TOKENS = /^(AVG|AVERAGE|QTY|QUANTITY|QTE|MKT|LAST|OPEN|CLOSED|BOOK|UNIT|UNITS|PORT|SHARES|SHARE|SHS|PRICE|VALUE|COST|TOTAL|SYMBOL|TICKER|SYM|MARKET|CASH|CLOSE|BID|ASK|DAY|GAIN|LOSS|RETURN)$/i;

function looksLikeTickerToken(cleaned: string) {
  if (!cleaned || cleaned.length > 10) return false;
  // META is both the company name and the ticker. Keep the symbol when it is covered.
  if (WORD_NOISE.test(cleaned) && !isCoveredHoldingTicker(cleaned)) return false;
  // Real tickers are short symbols, optionally with .TO / .U class suffixes.
  return /^[A-Z][A-Z0-9]{0,5}(?:[.-][A-Z0-9]{1,3})?$/.test(cleaned);
}

function expandSameLengthVariants(token: string, max = 16): string[] {
  const upper = token.toUpperCase().replace(/[^A-Z0-9.-]/g, "");
  if (!upper || !looksLikeTickerToken(upper)) return [];
  const out = new Set<string>([upper]);
  const queue = [upper];
  while (queue.length && out.size < max) {
    const current = queue.shift()!;
    for (let i = 0; i < current.length; i++) {
      const swaps = OCR_CONFUSIONS[current[i]];
      if (!swaps) continue;
      for (const swap of swaps) {
        const next = current.slice(0, i) + swap + current.slice(i + 1);
        if (next.length !== upper.length || out.has(next)) continue;
        out.add(next);
        queue.push(next);
      }
      if (out.size >= max) break;
    }
  }
  return [...out];
}

export type TickerMatch = {
  ticker: string;
  exact: boolean;
  from: string;
};

/**
 * Match a raw OCR token to a covered Intrisal ticker.
 * Strict on purpose: never map company names / long words onto 1-letter tickers.
 */
export function matchCoveredTicker(raw: string): TickerMatch | null {
  const token = raw.trim();
  const letters = token.replace(/[^A-Za-z]/g, "");
  // Mixed case and short lowercase tokens are OCR noise, not holdings symbols.
  if (letters && letters !== letters.toUpperCase() && letters !== letters.toLowerCase()) return null;
  if (letters && letters === letters.toLowerCase() && letters.length <= 3) return null;
  const cleaned = token.toUpperCase().replace(/[^A-Z0-9.-]/g, "");
  if (!cleaned || LABEL_TOKENS.test(cleaned) || !looksLikeTickerToken(cleaned)) return null;

  const direct = normalizeTicker(cleaned);
  if (isCoveredHoldingTicker(direct)) {
    // Single-letter covered tickers (A, C, D, …) only when the OCR token is exactly that letter.
    if (direct.length <= 2 && token !== direct) return null;
    // "cost" and "Cost" are labels. Costco's ticker is accepted only as COST.
    if (direct === "COST" && raw.trim() !== "COST") return null;
    return {
      ticker: normalizeTicker(direct),
      exact: cleaned === direct || cleaned === `${direct}.TO`,
      from: cleaned,
    };
  }

  // Same-length glyph confusions only (AAP1 → AAPL). Never shorten DIREXION → D.
  const glyphHits = new Set<string>();
  for (const variant of expandSameLengthVariants(cleaned)) {
    const id = normalizeTicker(variant);
    if (!isCoveredHoldingTicker(id)) continue;
    if (id.length === 1) continue;
    if (id.length !== cleaned.replace(/\.TO$/, "").length && id.length !== cleaned.length) continue;
    glyphHits.add(normalizeTicker(id));
  }
  if (glyphHits.size === 1) {
    const ticker = [...glyphHits][0];
    return { ticker, exact: false, from: cleaned };
  }

  // Truncation completion: AAP → AAPL only if unique and token has 3+ chars.
  if (cleaned.length >= 3 && cleaned.length <= 5 && !cleaned.includes(".")) {
    const completions = coveredHoldingTickers().filter(t => {
      const id = normalizeTicker(t);
      return id.startsWith(cleaned) && id.length <= cleaned.length + 2 && id.length > 1;
    });
    const unique = [...new Set(completions.map(normalizeTicker))];
    if (unique.length === 1 && isCoveredHoldingTicker(unique[0])) {
      return { ticker: unique[0], exact: false, from: cleaned };
    }
  }

  return null;
}

/** Repair one OCR substitution on the leading ticker token only. SUP in a company name must not become SAP. */
export function repairLeadingTicker(raw: string): TickerMatch | null {
  // Keep the original casing. A lowercase "p" from a header must not become ticker P.
  return matchCoveredTicker(raw);
}

/** Covered ticker, or a ticker-shaped symbol Intrisal does not cover. */
export function matchHoldingSymbol(raw: string): TickerMatch | null {
  const covered = matchCoveredTicker(raw);
  if (covered) return covered;
  const symbol = holdingSymbol(raw);
  if (!symbol || isCoveredHoldingTicker(symbol)) return null;
  return { ticker: symbol, exact: true, from: symbol };
}

/** Lowercase OCR of a holding symbol, only when that token leads a holding card. */
export function matchOcrHoldingSymbol(raw: string, line = ""): TickerMatch | null {
  const direct = matchHoldingSymbol(raw);
  if (direct) return direct;
  const token = raw.trim();
  const letters = token.replace(/[^A-Za-z]/g, "");
  if (letters.length < 3 || letters !== letters.toLowerCase()) return null;
  if (!/\$/.test(line) && !/\bshares?\b/i.test(line)) return null;
  const letterTokens = line.trim().split(/\s+/).filter(item => /[A-Za-z]/.test(item));
  const index = letterTokens.findIndex(item => item === token || item.replace(/[^A-Za-z0-9.-]/g, "") === token);
  const leads = index === 0 || (index === 1 && letterTokens[0].replace(/[^A-Za-z]/g, "").length <= 3);
  if (!leads) return null;
  if (letterTokens.some(item => matchCoveredTicker(item))) return null;
  return matchHoldingSymbol(token.toUpperCase());
}
