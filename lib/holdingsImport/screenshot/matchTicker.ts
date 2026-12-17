import { normalizeTicker } from "@/lib/market";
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
};

/** Tokens that look like words / issuer names, not tickers. */
const WORD_NOISE = /^(DIREXION|VANGUARD|ISHARES|FIDELITY|SCHWAB|BLACKROCK|INVESCO|SPDR|GLOBAL|ETF|INC|CORP|LTD|CLASS|SERIES|TRUST|FUND|HOLDINGS|APPLE|MICROSOFT|AMAZON|NVIDIA|GOOGLE|META|TESLA)$/i;

function looksLikeTickerToken(cleaned: string) {
  if (!cleaned || cleaned.length > 10) return false;
  if (WORD_NOISE.test(cleaned)) return false;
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
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9.-]/g, "");
  if (!cleaned || !looksLikeTickerToken(cleaned)) return null;

  const direct = normalizeTicker(cleaned);
  if (isCoveredHoldingTicker(direct)) {
    // Single-letter covered tickers (A, C, D, …) only when the OCR token is exactly that letter.
    if (direct.length === 1 && cleaned !== direct) return null;
    return {
      ticker: normalizeTicker(direct),
      exact: cleaned === direct || cleaned === `${direct}.TO`,
      from: cleaned,
    };
  }

  // Same-length glyph confusions only (AAP1 → AAPL). Never shorten DIREXION → D.
  for (const variant of expandSameLengthVariants(cleaned)) {
    const id = normalizeTicker(variant);
    if (!isCoveredHoldingTicker(id)) continue;
    if (id.length === 1) continue;
    if (id.length !== cleaned.replace(/\.TO$/, "").length && id.length !== cleaned.length) continue;
    return { ticker: normalizeTicker(id), exact: false, from: cleaned };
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
