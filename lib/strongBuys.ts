import { unstable_cache } from "next/cache";
import type { CompanySnapshot } from "@/lib/companyData";
import { momentumOf, rsi14, type Momentum } from "@/lib/rsi";
import { minimumTrailingGrowthByYear, trailingGrowth } from "@/lib/fiscalQuarter";
import { displayCompanyName, isDisplayQuarantinedTicker, isKnownFund } from "@/lib/market";
import { stockClassification } from "@/lib/sectorCatalog";
import { readQuoteCatalog, readRatingCatalog } from "@/lib/quoteCatalog";
import { applyRiskOutlookSignal, capSignalWithoutValuation } from "@/lib/stockSignal";
import { currentRiskAssessments } from "@/lib/currentBusinessRisk";
import type { MuseTag } from "@/lib/museDisruption";
import {
  claimStrongBuysRefresh, listSignalHistoryTickers, publishStrongBuysCache,
  patchStrongBuysRows, readPendingScreenerRatings,
  readRecentPriceHistories, readStrongBuysCache, releaseStrongBuysLease, requestStrongBuysRefresh,
} from "@/lib/stockStore";
import { loadScreenerSnapshots } from "@/lib/watchlistMetrics";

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
    minimumRevenueGrowthByYears: minimumTrailingGrowthByYear(snap.revenueHistory, snap.filingDates?.revenue ?? []),
    price: snap.price,
    priceAsOf: snap.priceAsOf,
    change: snap.change,
    adjustedTtmPe: snap.adjustedTtmPe ?? null,
    gap: overall && Number.isFinite(overall.gap) ? overall.gap : null,
    label: overall?.label ?? null,
    marketCapBillions: snap.marketCapBillions != null && Number.isFinite(snap.marketCapBillions)
      ? snap.marketCapBillions : null,
    caution: snap.signalCaution ?? (revenueGrowth === null || overall === null),
  };
}

export type StrongBuyRow = NonNullable<ReturnType<typeof strongBuyRow>> & {
  businessRisk?: MuseTag["exposure"] | null;
  momentum?: Momentum | null;
};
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
      priceAsOf: quote.date,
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
      return await loadScreenerSnapshots(batch);
    } catch (error) {
      if (attempt === 3) throw new Error("Strong Buys batch failed", { cause: error });
      await new Promise((resolve) => setTimeout(resolve, 350 * attempt));
    }
  }
}

async function buildStrongBuys() {
  const tickerList = (await listSignalHistoryTickers()).filter(
    (ticker) => !isKnownFund(ticker) && !isDisplayQuarantinedTicker(ticker),
  );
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

/** RSI needs price history, so read it once per closing date and keep only the result. */
const readMomentum = unstable_cache(async (tickers: string[], _closeDate: string) => {
  const states: Record<string, Momentum | null> = {};
  for (let i = 0; i < tickers.length; i += 40) {
    const histories = await readRecentPriceHistories(tickers.slice(i, i + 40), true);
    for (const [ticker, history] of histories) {
      states[ticker] = momentumOf(history ? rsi14(history.closes).at(-1) : null);
    }
  }
  return states;
}, ["research-momentum-v1"], { revalidate: 21600 });

export async function getPublishedStrongBuys() {
  const [snapshot, assessments] = await Promise.all([readStrongBuysCache(), currentRiskAssessments()]);
  if (!snapshot?.rows || !snapshot.computed_at) return null;
  const hasCurrentSchema = snapshot.rows.every((row) =>
    row != null && row.signalRuleVersion === 2 && typeof row.signal === "string" && Object.prototype.hasOwnProperty.call(row, "revenueGrowth"));
  if (!hasCurrentSchema) {
    await requestStrongBuysRefresh().catch(() => undefined);
    return null;
  }
  const rows = snapshot.rows.map(row => applyRiskOutlookSignal({
    ...row,
    ...stockClassification(row.ticker),
    signal: capSignalWithoutValuation(row.signal, Number.isFinite(row.gap)),
  }, assessments.get(row.ticker)?.rule));
  const cachedTickers = new Set(rows.map(row => row.ticker));
  const missingHighRisk = [...assessments].filter(([ticker, assessment]) => assessment.rule === "force-sell" && !cachedTickers.has(ticker) &&
    !isKnownFund(ticker) && !isDisplayQuarantinedTicker(ticker)).map(([ticker]) => ticker);
  if (missingHighRisk.length) {
    const additional = await loadScreenerSnapshots(missingHighRisk).catch(() => ({} as Record<string, CompanySnapshot>));
    for (const stock of Object.values(additional)) {
      const row = strongBuyRow(applyRiskOutlookSignal(stock, "force-sell"));
      if (row) rows.push(row);
    }
  }
  const ratings = rows.some(row => row.adjustedTtmPe === undefined)
    ? await readRatingCatalog().catch(() => null) : null;
  const closeDate = rows.reduce((latest, row) => (row.priceAsOf ?? "") > latest ? row.priceAsOf! : latest, "");
  // Momentum is optional. The list still loads if price history is unavailable.
  const momentum: Record<string, Momentum | null> =
    await readMomentum(rows.map(row => row.ticker).sort(), closeDate).catch(() => ({}));
  return {
    rows: rows.map(row => ({
      ...row,
      momentum: momentum[row.ticker] ?? null,
      adjustedTtmPe: row.adjustedTtmPe === undefined ? ratings?.adjustedPe[row.ticker] ?? null : row.adjustedTtmPe,
      businessRisk: assessments.get(row.ticker)?.level ?? null,
    })),
    tickerCount: snapshot.ticker_count, computedAt: snapshot.computed_at,
    stale: Date.parse(snapshot.refresh_at) <= Date.now(),
  };
}

export function subscribeStrongBuys(listener: (progress: ScanProgress) => void) {
  scanListeners.add(listener);
  if (scanProgress) listener(scanProgress);
  return () => { scanListeners.delete(listener); };
}

export async function syncChangedScreenerRows(limit: number) {
  const pending = await readPendingScreenerRatings(limit);
  if (!pending.length) return 0;
  const snapshots = await loadScreenerSnapshots(pending.map(row => row.ticker));
  const rows = Object.values(snapshots)
    .filter((snapshot) => !isDisplayQuarantinedTicker(snapshot.ticker))
    .map(strongBuyRow)
    .filter(row => row !== null);
  const versions = Object.fromEntries(pending.map(({ ticker, revision }) => [ticker, revision]));
  await patchStrongBuysRows(rows, versions);
  return pending.length;
}
