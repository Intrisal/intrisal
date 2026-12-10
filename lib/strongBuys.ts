import type { CompanySnapshot } from "@/lib/companyData";
import { trailingGrowth } from "@/lib/fiscalQuarter";
import { displayCompanyName, isKnownFund } from "@/lib/market";
import type { StockSignal } from "@/lib/stockSignal";
import { stockClassification } from "@/lib/sectorCatalog";
import { readQuoteCatalog } from "@/lib/quoteCatalog";
import {
  claimStrongBuysRefresh, listSignalHistoryTickers, publishStrongBuysCache,
  readStrongBuysCache, releaseStrongBuysLease, requestStrongBuysRefresh,
  upsertStrongBuysCacheTicker,
} from "@/lib/stockStore";
import { loadWatchlistSnapshots } from "@/lib/watchlistMetrics";

const LIVE_SIGNALS = new Set<StockSignal>(["Strong Buy", "Buy", "Hold", "Sell"]);

export function strongBuyRow(snap: CompanySnapshot) {
  if (!snap.signal || snap.isFund) return null;
  const overall = snap.overallValuation ?? null;
  const revenueGrowth = trailingGrowth(snap.revenueHistory, snap.filingDates?.revenue);
  return {
    ticker: snap.ticker,
    signalRuleVersion: 2,
    ...stockClassification(snap.ticker),
    name: displayCompanyName(snap.ticker, snap.name),
    signal: snap.signal,
    revenueGrowth,
    price: snap.price,
    change: snap.change,
    gap: overall && Number.isFinite(overall.gap) ? overall.gap : null,
    label: overall?.label ?? null,
    marketCapBillions: snap.marketCapBillions != null && Number.isFinite(snap.marketCapBillions)
      ? snap.marketCapBillions : null,
    caution: revenueGrowth === null || overall === null,
  };
}

export type StrongBuyRow = NonNullable<ReturnType<typeof strongBuyRow>>;
type ScanProgress = { rows: StrongBuyRow[]; tickerCount: number; scanned: number };
const scanListeners = new Set<(progress: ScanProgress) => void>();
let scanProgress: ScanProgress | null = null;

/** Overlay latest closes from price_history onto cached rows (no Marketstack calls). */
async function withLiveQuotes(rows: StrongBuyRow[]): Promise<StrongBuyRow[]> {
  if (!rows.length) return rows;
  const catalog = await readQuoteCatalog().catch(() => null);
  return rows.map((row) => {
    const classification = stockClassification(row.ticker);
    const quote = catalog?.quotes[row.ticker];
    if (!quote || !Number.isFinite(quote.price)) return { ...row, ...classification };
    const prior = row.price;
    const marketCapBillions =
      row.marketCapBillions != null
      && Number.isFinite(row.marketCapBillions)
      && prior != null
      && Number.isFinite(prior)
      && prior > 0
        ? row.marketCapBillions * (quote.price / prior)
        : row.marketCapBillions;
    return {
      ...row,
      ...classification,
      price: quote.price,
      change: Number.isFinite(quote.change) ? quote.change : row.change,
      marketCapBillions: marketCapBillions != null && Number.isFinite(marketCapBillions)
        ? marketCapBillions
        : row.marketCapBillions,
    };
  });
}

async function scanBatch(batch: string[]) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await loadWatchlistSnapshots(batch);
    } catch (error) {
      if (attempt === 3) throw new Error("Strong Buys batch failed", { cause: error });
      await new Promise((resolve) => setTimeout(resolve, 350 * attempt));
    }
  }
}

async function buildStrongBuys() {
  const tickerList = (await listSignalHistoryTickers()).filter((ticker) => !isKnownFund(ticker));
  const batches: string[][] = [];
  for (let i = 0; i < tickerList.length; i += 20) batches.push(tickerList.slice(i, i + 20));
  const rows: StrongBuyRow[] = [];
  let cursor = 0;
  let scanned = 0;
  const workers = await Promise.allSettled(Array.from({ length: Math.min(2, batches.length) }, async () => {
    while (cursor < batches.length) {
      const batch = batches[cursor++]!;
      const snapshots = await scanBatch(batch);
      for (const snapshot of Object.values(snapshots)) {
        const row = strongBuyRow(snapshot);
        if (row) rows.push(row);
      }
      scanned += batch.length;
      if (scanListeners.size) {
        scanProgress = { rows: rows.slice(), tickerCount: tickerList.length, scanned };
        for (const listener of scanListeners) listener(scanProgress);
      }
    }
  }));
  const failure = workers.find((result) => result.status === "rejected");
  if (failure) throw failure.reason;
  return { rows, tickerCount: tickerList.length, computedAt: new Date().toISOString() };
}

async function refreshStrongBuys() {
  const lease = await claimStrongBuysRefresh();
  if (!lease) return null;
  try {
    const snapshot = await buildStrongBuys();
    await publishStrongBuysCache(lease, snapshot);
    // Serve the same DB-cached closes Graph Analysis uses, even right after a scan.
    return { ...snapshot, rows: await withLiveQuotes(snapshot.rows) };
  } catch (error) {
    await releaseStrongBuysLease(lease).catch(() => {});
    throw error;
  }
}

let pending: ReturnType<typeof refreshStrongBuys> | undefined;

export function loadStrongBuys() {
  pending ??= refreshStrongBuys().finally(() => {
    pending = undefined;
    scanProgress = null;
  });
  return pending;
}

export async function getPublishedStrongBuys() {
  const snapshot = await readStrongBuysCache();
  if (!snapshot?.rows || !snapshot.computed_at) return null;
  const hasCurrentSchema = snapshot.rows.every((row) =>
    row != null && row.signalRuleVersion === 2 && typeof row.signal === "string" && Object.prototype.hasOwnProperty.call(row, "revenueGrowth"));
  if (!hasCurrentSchema) {
    await requestStrongBuysRefresh().catch(() => undefined);
    return null;
  }
  const rows = await withLiveQuotes(snapshot.rows);
  return {
    rows, tickerCount: snapshot.ticker_count, computedAt: snapshot.computed_at,
    stale: Date.parse(snapshot.refresh_at) <= Date.now(),
  };
}

export function subscribeStrongBuys(listener: (progress: ScanProgress) => void) {
  scanListeners.add(listener);
  if (scanProgress) listener(scanProgress);
  return () => { scanListeners.delete(listener); };
}

/**
 * After Graph Analysis settles a Current signal for one ticker, recompute that
 * ticker with the same snapshot path the screener uses and patch the published
 * cache immediately so Signal Screener shows the new value without waiting for
 * the next 24h universe rescan.
 */
export async function syncStrongBuyTicker(ticker: string, liveSignal?: StockSignal | null) {
  const snapshots = await loadWatchlistSnapshots([ticker]);
  const snapshot = snapshots[ticker];
  // Prefer the Graph Analysis Current signal when the client just settled it.
  const preferred = liveSignal && LIVE_SIGNALS.has(liveSignal) ? liveSignal : null;
  const forRow = snapshot && preferred ? { ...snapshot, signal: preferred } : snapshot;
  const row = forRow ? strongBuyRow(forRow) : null;
  const patch = await upsertStrongBuysCacheTicker(ticker, row);
  if (patch.reason === "empty") {
    await requestStrongBuysRefresh().catch(() => undefined);
  }
  return { ticker, row, ...patch };
}
