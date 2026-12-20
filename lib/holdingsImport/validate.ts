import { positionKey } from "@/lib/holdingsPortfolio";
import type { HoldingPosition } from "@/components/HoldingsSession";
import type { ImportPreviewRow, ImportSummary, NormalizedImportRow } from "./types";

export function buildImportPreview(
  rows: NormalizedImportRow[],
  existing: HoldingPosition[],
): { rows: ImportPreviewRow[]; summary: ImportSummary } {
  const seen = new Map<string, number>();
  const existingByKey = new Map(
    existing.map(p => [positionKey(p.ticker, p.account), p] as const),
  );

  const preview: ImportPreviewRow[] = rows.map(row => {
    const key = positionKey(row.ticker, row.account);
    const prior = seen.get(key);
    seen.set(key, (prior ?? 0) + 1);
    const match = existingByKey.get(key);
    const identicalExisting = Boolean(
      match
      && match.shares === row.shares
      && (match.averagePrice ?? null) === row.avgCost,
    );
    // Covered screenshot holdings with a share count start selected so they are not dropped.
    const selected = !row.unsupported && row.shares > 0 && row.confidence !== "low";
    return {
      ...row,
      selected,
      duplicateInFile: false,
      identicalExisting,
    };
  });

  // Mark every row that shares a ticker+account with another in this file.
  for (const row of preview) {
    const key = positionKey(row.ticker, row.account);
    if ((seen.get(key) ?? 0) > 1) {
      row.duplicateInFile = true;
      if (!row.warnings.includes("Duplicate ticker + account in file")) {
        row.warnings = [...row.warnings, "Duplicate ticker + account in file"];
      }
    }
  }

  const summary = summarizeImport(preview);
  return { rows: preview, summary };
}

export function summarizeImport(rows: ImportPreviewRow[]): ImportSummary {
  let imported = 0;
  let skipped = 0;
  let warned = 0;
  let unsupported = 0;
  for (const row of rows) {
    if (row.unsupported) unsupported += 1;
    if (!row.selected || row.unsupported) {
      skipped += 1;
      continue;
    }
    imported += 1;
    if (row.warnings.length || row.duplicateInFile || row.identicalExisting) warned += 1;
  }
  return { total: rows.length, imported, skipped, warned, unsupported };
}

export function previewRowsToPositions(rows: ImportPreviewRow[]): HoldingPosition[] {
  return rows
    .filter(row => row.selected && !row.unsupported)
    .map(row => ({
      ticker: row.ticker,
      shares: row.shares,
      target: 0,
      account: row.account,
      ...(row.avgCost !== null ? { averagePrice: row.avgCost } : {}),
      ...(row.currency ? { currency: row.currency } : {}),
    }));
}
