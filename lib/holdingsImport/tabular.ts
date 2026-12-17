import Papa from "papaparse";
import { buildMappingFromHeaders, detectBrokerFormat, looksLikeHeaderRow, mappingComplete } from "./detect";
import type { ParsedCsv } from "./parse";
import type { ColumnMapping, RawImportRow } from "./types";

function pickDelimiter(text: string) {
  const sample = text.slice(0, 4000);
  const tabs = (sample.match(/\t/g) ?? []).length;
  const commas = (sample.match(/,/g) ?? []).length;
  const semis = (sample.match(/;/g) ?? []).length;
  if (tabs >= commas && tabs >= semis && tabs > 0) return "\t";
  if (semis > commas) return ";";
  return ",";
}

function matrixToRows(headers: string[], matrix: string[][]): RawImportRow[] {
  return matrix.map(cells => {
    const row: RawImportRow = {};
    headers.forEach((header, i) => {
      row[header] = String(cells[i] ?? "").trim();
    });
    return row;
  }).filter(row => Object.values(row).some(value => value !== ""));
}

function looksLikeTickerCell(value: string) {
  const cleaned = value.trim().toUpperCase().replace(/^.*:/, "");
  return /^[A-Z][A-Z0-9.]{0,9}$/.test(cleaned) && cleaned.length <= 10;
}

function looksLikeNumberCell(value: string) {
  const cleaned = value.replace(/[$£€,\s]/g, "").replace(/^\((.+)\)$/, "-$1");
  return /^-?\d+(?:\.\d+)?$/.test(cleaned);
}

/** Infer Ticker/Shares columns when the paste has no header row. */
export function inferHeaderlessMapping(width: number, sampleRows: string[][]): {
  headers: string[];
  mapping: ColumnMapping;
} {
  const headers = Array.from({ length: width }, (_, i) => `Column ${i + 1}`);
  const mapping: ColumnMapping = {};
  if (width < 2) return { headers, mapping };

  const scores = Array.from({ length: width }, () => ({ ticker: 0, shares: 0, avg: 0 }));
  for (const row of sampleRows.slice(0, 12)) {
    row.forEach((cell, i) => {
      if (!cell?.trim()) return;
      if (looksLikeTickerCell(cell)) scores[i].ticker += 1;
      if (looksLikeNumberCell(cell)) {
        const n = Number(cell.replace(/[,$]/g, ""));
        if (n > 0 && n < 1_000_000) scores[i].shares += 1;
        if (n >= 1) scores[i].avg += 1;
      }
    });
  }

  let tickerIdx = scores.reduce((best, score, i) => score.ticker > scores[best].ticker ? i : best, 0);
  if (scores[tickerIdx].ticker === 0) tickerIdx = 0;
  let sharesIdx = scores.reduce((best, score, i) => {
    if (i === tickerIdx) return best;
    return score.shares > scores[best === tickerIdx ? (tickerIdx + 1) % width : best].shares ? i : best;
  }, tickerIdx === 0 ? 1 : 0);
  if (sharesIdx === tickerIdx) sharesIdx = tickerIdx === 0 ? 1 : 0;

  headers[tickerIdx] = "Ticker";
  headers[sharesIdx] = "Shares";
  mapping.ticker = "Ticker";
  mapping.shares = "Shares";

  // Optional third numeric column → avg cost when present.
  const avgIdx = scores.findIndex((score, i) => i !== tickerIdx && i !== sharesIdx && score.avg > 0);
  if (avgIdx >= 0) {
    headers[avgIdx] = "Avg Price";
    mapping.avgCost = "Avg Price";
  }

  return { headers, mapping };
}

function parseMatrix(text: string, delimiter: string) {
  const result = Papa.parse<string[]>(text, {
    header: false,
    skipEmptyLines: "greedy",
    delimiter,
  });
  return (result.data ?? [])
    .map(row => row.map(cell => String(cell ?? "").trim()))
    .filter(row => row.some(cell => cell !== ""));
}

/**
 * Universal tabular parser for CSV uploads and broker table pastes.
 * Handles tabs/commas/semicolons, BOM, header or headerless copies, and any Symbol/Qty layout.
 */
export function parseHoldingsTabular(text: string, options?: { preferHeader?: boolean }): ParsedCsv {
  const trimmed = text.replace(/^\uFEFF/, "").trim();
  if (!trimmed) throw new Error("No table text to import.");

  const delimiter = pickDelimiter(trimmed);
  const matrix = parseMatrix(trimmed, delimiter);
  if (!matrix.length) throw new Error("Could not read any rows.");

  const width = Math.max(...matrix.map(row => row.length));
  if (width < 2) throw new Error("Need at least two columns (ticker and shares).");

  const first = matrix[0] ?? [];
  const useHeader = options?.preferHeader !== false && looksLikeHeaderRow(first);

  if (useHeader) {
    const headers = first.map((cell, i) => cell || `Column ${i + 1}`);
    // Deduplicate blank/duplicate headers so Papa-style objects stay unique.
    const uniqueHeaders = headers.map((header, index) => {
      const base = header.trim() || `Column ${index + 1}`;
      const prior = headers.slice(0, index).filter(h => h === base).length;
      return prior ? `${base} (${prior + 1})` : base;
    });
    const rows = matrixToRows(uniqueHeaders, matrix.slice(1));
    if (!rows.length) throw new Error("Table has a header but no data rows.");
    return { headers: uniqueHeaders, rows, detected: detectBrokerFormat(uniqueHeaders) };
  }

  const inferred = inferHeaderlessMapping(width, matrix);
  const rows = matrixToRows(inferred.headers, matrix);
  const detected = detectBrokerFormat(inferred.headers);
  // Ensure inferred ticker/shares win when headers were synthetic.
  const mapping = {
    ...detected.mapping,
    ...inferred.mapping,
  };
  return {
    headers: inferred.headers,
    rows,
    detected: {
      broker: mappingComplete(mapping) ? "generic" : "custom",
      mapping: mappingComplete(mapping) ? mapping : buildMappingFromHeaders(inferred.headers),
      confidence: mappingComplete(mapping) ? "generic" : "custom",
    },
  };
}
