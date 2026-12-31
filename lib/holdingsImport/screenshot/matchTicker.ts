import { normalizeTicker } from "@/lib/market";
import { holdingSymbol } from "../availability";
import { isCoveredHoldingTicker } from "../coveredTickers";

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
const LABEL_TOKENS = /^(AVG|AVERAGE|QTY|QUANTITY|QTE|MKT|LAST|CLOSED|BOOK|UNIT|UNITS|PORT|SHARES|SHARE|SHS|PRICE|VALUE|COST|TOTAL|SYMBOL|TICKER|SYM|MARKET|CASH|CLOSE|BID|ASK|DAY|GAIN|LOSS|RETURN)$/i;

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

  // Same-length glyph confusions only (AAP1 → AAPL, VETA → META). Never shorten DIREXION → D.
  // Two-letter tokens stay as read. WV is not rewritten as WM.
  if (cleaned.replace(/\.TO$/, "").length <= 2) return null;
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

  // A shorter token is not completed into a longer covered ticker.
  // SOX stays SOX. It does not become SOXX, and COW does not become COWZ.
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

function priceTokenIndex(tokens: string[]) {
  const dollar = tokens.findIndex(token => /\$\s*\d/.test(token) || token === "$");
  if (dollar >= 0) return dollar;
  return tokens.findIndex(token => /^\d[\d,]*\.\d{2}$/.test(token.replace(/[^0-9.]/g, "")));
}

/**
 * Choose the holding symbol on a card line.
 * A logo can OCR as a short fake ticker in front of the real symbol, so the
 * symbol nearest the price wins, and a covered ticker beats an uncovered one.
 */
export function pickHoldingSymbol(tokens: string[], line: string): { match: TickerMatch; index: number } | null {
  const candidates: Array<{ match: TickerMatch; index: number }> = [];
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index] ?? "";
    const match = matchCoveredTicker(token) ?? matchOcrHoldingSymbol(token, line);
    if (!match || match.ticker.length < 2) continue;
    const letters = token.replace(/[^A-Za-z]/g, "");
    // Lowercase logo OCR such as "iin" must not become LIN through a glyph swap.
    if (letters.length <= 3 && letters === letters.toLowerCase() && !match.exact) continue;
    candidates.push({ match, index });
  }
  if (!candidates.length) return null;
  // Logos often OCR as a short uncovered symbol in front of the real ticker.
  const withoutLogo = candidates.filter(item => {
    const laterSymbol = candidates.some(other => other.index > item.index);
    if (!laterSymbol || isCoveredHoldingTicker(item.match.ticker)) return true;
    return item.match.ticker.length > 3;
  });
  const rankedCandidates = withoutLogo.length ? withoutLogo : candidates;
  const covered = rankedCandidates.filter(item => isCoveredHoldingTicker(item.match.ticker));
  const pool = covered.length ? covered : rankedCandidates;
  const priceAt = priceTokenIndex(tokens);
  if (priceAt < 0) return pool[0] ?? null;
  const beforePrice = pool.filter(item => item.index < priceAt);
  const ranked = (beforePrice.length ? beforePrice : pool).slice().sort((left, right) => {
    // A logo often OCRs as a short fake symbol. Prefer the longer holding ticker.
    if (!covered.length && left.match.ticker.length !== right.match.ticker.length) {
      return right.match.ticker.length - left.match.ticker.length;
    }
    const leftDistance = Math.abs(priceAt - left.index);
    const rightDistance = Math.abs(priceAt - right.index);
    return leftDistance - rightDistance || right.index - left.index;
  });
  return ranked[0] ?? null;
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
