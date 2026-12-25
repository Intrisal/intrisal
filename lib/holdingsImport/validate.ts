import { DEFAULT_ACCOUNT } from "@/lib/holdingsPortfolio";
import type { HoldingPosition } from "@/components/HoldingsSession";
import { markHedgedHoldings, type HedgeContext } from "./hedged";
import type { ImportPreviewRow, ImportSummary, NormalizedImportRow, OcrConfidence } from "./types";

const AVG_TOLERANCE = 1e-6;

function weakerConfidence(left?: OcrConfidence, right?: OcrConfidence): OcrConfidence | undefined {
  const rank = { high: 3, medium: 2, low: 1 } as const;
  if (!left) return right;
  if (!right) return left;
  return rank[left] <= rank[right] ? left : right;
}

function uniqueWarnings(rows: NormalizedImportRow[]) {
  return [...new Set(rows.flatMap(row => row.warnings.filter(warning =>
    !/Duplicate ticker \+ account in file/i.test(warning),
  )))];
}

function combinedAverage(rows: NormalizedImportRow[]) {
  const lots = rows.filter(row => row.shares > 0);
  if (!lots.length || lots.some(row => row.avgCost === null)) return null;
  const shares = lots.reduce((sum, row) => sum + row.shares, 0);
  if (!(shares > 0)) return null;
  return Math.round((lots.reduce((sum, row) => sum + (row.avgCost as number) * row.shares, 0) / shares) * 10000) / 10000;
}

function combinedCurrency(rows: NormalizedImportRow[]) {
  const currencies = [...new Set(rows.map(row => row.currency).filter(Boolean))];
  return currencies.length === 1 ? currencies[0] ?? null : null;
}

function combinedMarketValue(rows: NormalizedImportRow[]) {
  if (rows.some(row => row.marketValue === null)) return null;
  return rows.reduce((sum, row) => sum + (row.marketValue as number), 0);
}

function combinedMarketPrice(rows: NormalizedImportRow[]) {
  const prices = [...new Set(rows.map(row => row.marketPrice).filter((price): price is number => price !== null))];
  return prices.length === 1 ? prices[0] : null;
}

/** Roll the same ticker from every account into one total holding. */
export function combineImportRowsByTicker(rows: NormalizedImportRow[]): NormalizedImportRow[] {
  const groups = new Map<string, NormalizedImportRow[]>();
  for (const row of rows) {
    const ticker = row.ticker || `line:${row.line}`;
    const existing = [...groups.entries()].find(([key, group]) => (
      key === ticker || key.startsWith(`${ticker}::`)
    ) && (!row.currency || group.every(item => !item.currency || item.currency === row.currency)));
    if (existing) existing[1].push(row);
    else groups.set(`${ticker}::${row.currency ?? ""}`, [row]);
  }

  return [...groups.values()].map(group => {
    const lots = collapseRepeatedLots(group);
    const first = lots[0];
    if (lots.length === 1) return { ...first, account: DEFAULT_ACCOUNT };

    const shares = lots.reduce((sum, row) => sum + row.shares, 0);
    const avgCost = combinedAverage(lots);
    const warnings = uniqueWarnings(lots);
    if (avgCost === null && lots.some(row => row.shares > 0 && row.avgCost === null) && lots.some(row => row.avgCost !== null)) {
      warnings.push("Average cost missing on some lots");
    }
    const currencies = [...new Set(lots.map(row => row.currency).filter(Boolean))];
    if (currencies.length > 1) warnings.push("Currency differs across lots");

    return {
      ...first,
      shares,
      avgCost,
      currency: combinedCurrency(lots),
      account: DEFAULT_ACCOUNT,
      marketPrice: combinedMarketPrice(lots),
      marketValue: combinedMarketValue(lots),
      warnings,
      unsupported: lots.every(row => row.unsupported) || !(shares > 0) || !first.ticker,
      listingHint: lots.find(row => row.listingHint !== "other")?.listingHint ?? first.listingHint,
      confidence: lots.reduce<OcrConfidence | undefined>(
        (current, row) => weakerConfidence(current, row.confidence),
        undefined,
      ),
      ocrSource: lots.map(row => row.ocrSource).filter(Boolean).join("\n") || first.ocrSource,
    };
  });
}

/** The same holding can be read twice. Keep one copy when shares and value match. */
function collapseRepeatedLots(rows: NormalizedImportRow[]) {
  const kept: NormalizedImportRow[] = [];
  for (const row of rows) {
    const index = kept.findIndex(item => {
      if (item.ticker !== row.ticker || !(item.shares > 0) || !(row.shares > 0)) return false;
      const sameValue = item.marketValue !== null && row.marketValue !== null
        && Math.abs(item.marketValue - row.marketValue) / Math.max(item.marketValue, row.marketValue) <= 0.01;
      const sameShares = Math.abs(item.shares - row.shares) / Math.max(item.shares, row.shares) <= 0.005;
      return sameShares || sameValue;
    });
    if (index < 0) {
      kept.push(row);
      continue;
    }
    const current = kept[index];
    const droppedPrefix = String(Math.max(current.shares, row.shares)).endsWith(String(Math.min(current.shares, row.shares)));
    const fullerShares = droppedPrefix
      ? (current.shares >= row.shares ? current : row)
      : null;
    const richer = fullerShares
      ?? ((row.currency && !current.currency) || (row.avgCost !== null && current.avgCost === null) ? row : current);
    kept[index] = {
      ...richer,
      currency: richer.currency ?? current.currency ?? row.currency,
      avgCost: richer.avgCost ?? current.avgCost ?? row.avgCost,
      marketValue: richer.marketValue ?? current.marketValue ?? row.marketValue,
    };
  }
  return kept;
}

function existingTickerTotals(existing: HoldingPosition[]) {
  const totals = new Map<string, { shares: number; averagePrice: number | null }>();
  for (const position of existing) {
    if (position.ticker === "cash:USD" || position.ticker === "cash:CAD") continue;
    const current = totals.get(position.ticker);
    if (!current) {
      totals.set(position.ticker, {
        shares: position.shares,
        averagePrice: position.averagePrice ?? null,
      });
      continue;
    }
    const shares = current.shares + position.shares;
    const nextAvg = position.averagePrice ?? null;
    let averagePrice: number | null = nextAvg;
    if (current.shares > 0) {
      if (position.shares === 0) averagePrice = current.averagePrice;
      else if (current.averagePrice !== null && nextAvg !== null && shares > 0) {
        averagePrice = Math.round((
          current.averagePrice * (current.shares / shares) + nextAvg * (position.shares / shares)
        ) * 10000) / 10000;
      } else {
        averagePrice = null;
      }
    }
    totals.set(position.ticker, { shares, averagePrice });
  }
  return totals;
}

function sameAverage(left: number | null, right: number | null) {
  if (left === null || right === null) return left === right;
  return Math.abs(left - right) < AVG_TOLERANCE;
}

export function buildImportPreview(
  rows: NormalizedImportRow[],
  existing: HoldingPosition[],
  hedge: HedgeContext = {},
): { rows: ImportPreviewRow[]; summary: ImportSummary } {
  const combined = markHedgedHoldings(combineImportRowsByTicker(rows), hedge);
  const seen = new Map<string, number>();
  const existingByTicker = existingTickerTotals(existing);

  const preview: ImportPreviewRow[] = combined.map(row => {
    const key = `${row.ticker || `line:${row.line}`}::${row.currency ?? ""}`;
    const prior = seen.get(key);
    seen.set(key, (prior ?? 0) + 1);
    const match = existingByTicker.get(row.ticker);
    const identicalExisting = Boolean(
      match
      && match.shares === row.shares
      && sameAverage(match.averagePrice, row.avgCost),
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

  for (const row of preview) {
    const key = `${row.ticker || `line:${row.line}`}::${row.currency ?? ""}`;
    if ((seen.get(key) ?? 0) > 1) {
      row.duplicateInFile = true;
      if (!row.warnings.includes("Duplicate ticker in file")) {
        row.warnings = [...row.warnings, "Duplicate ticker in file"];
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
  return combineImportRowsByTicker(rows.filter(row => row.selected && !row.unsupported))
    .map(row => ({
      ticker: row.ticker,
      shares: row.shares,
      target: 0,
      account: DEFAULT_ACCOUNT,
      ...(row.avgCost !== null ? { averagePrice: row.avgCost } : {}),
      ...(row.currency ? { currency: row.currency } : {}),
    }));
}
