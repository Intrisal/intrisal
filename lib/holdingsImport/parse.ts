import { mappingComplete } from "./detect";
import { normalizeImportRows } from "./normalize";
import { parseHoldingsTabular } from "./tabular";
import type { ColumnMapping, DetectedFormat, NormalizedImportRow } from "./types";
import { buildImportPreview } from "./validate";
import type { HoldingPosition } from "@/components/HoldingsSession";
import type { RawImportRow } from "./types";

export type ParsedCsv = {
  headers: string[];
  rows: RawImportRow[];
  detected: DetectedFormat;
};

export function parseHoldingsCsv(text: string): ParsedCsv {
  return parseHoldingsTabular(text, { preferHeader: true });
}

export function normalizeParsedCsv(
  parsed: ParsedCsv,
  mapping: ColumnMapping,
  existing: HoldingPosition[],
  defaultAccount?: string,
) {
  if (!mappingComplete(mapping)) {
    throw new Error("Map at least Ticker and Shares columns before preview.");
  }
  const normalized: NormalizedImportRow[] = normalizeImportRows(parsed.rows, mapping, { defaultAccount });
  return buildImportPreview(normalized, existing, { broker: parsed.detected.broker });
}
