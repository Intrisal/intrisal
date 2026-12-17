import { parseHoldingsTabular } from "./tabular";
import type { ParsedCsv } from "./parse";

/**
 * High-accuracy import: paste a copied broker positions table (TSV/CSV).
 * Works for any brokerage that copies as text — Wealthsimple, Questrade, IBKR,
 * Schwab, Fidelity, TD, Excel, Google Sheets, etc.
 */
export function parseHoldingsPaste(text: string): ParsedCsv {
  return parseHoldingsTabular(text);
}

export function looksLikeHoldingsPaste(text: string) {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length < 3) return false;
  const lines = trimmed.split(/\r?\n/).filter(Boolean);
  if (!lines.length) return false;
  return /\t/.test(trimmed) || (lines.length >= 2 && /[,;]/.test(trimmed));
}
