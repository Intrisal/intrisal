import { needsOperatingReview } from "@/lib/secSupplement";
import { cachedMarketData, rememberMarketData } from "@/lib/marketReadCache";
import { unstable_cache } from "next/cache";
import { buildAdjustedPeHistory, loadAdjustedPeHistory } from "@/lib/adjustedPe";
import { buildDailyValuationHistory, loadDailyValuationHistory } from "@/lib/dailyValuation";
import { SecRequestError } from "@/lib/edgar";
import { readPrices, readRatingSeries, readStockValuationProjection, readStockValuationVersion, saveStockValuationProjection, type StockValuationProjection } from "@/lib/stockStore";
import { canAppendValuation, pricePrefixHash } from "@/lib/valuationAppend";
import { valuationCacheTag } from "@/lib/valuationCache";

export async function loadRatingValuation(ticker: string) {
  const version = ticker === "ASML" ? undefined : await readStockValuationVersion(ticker);
  if (version && version.valuation_revision === version.revision) {
    const series = await readRatingSeries(ticker, version.revision);
    if (series) return series;
  }
  const projection = await loadStockValuation(ticker, true, version);
  return { ev: projection.daily.daily, pe: projection.adjustedPe.daily };
}

const pending = new Map<string, Promise<StockValuationProjection>>();
const readPublishedProjection = unstable_cache(async (ticker: string, revision: number) => {
  const row = await readStockValuationProjection(ticker);
  if (row?.revision !== revision || row.valuation_revision !== revision || !row.valuation_projection) {
    throw new Error("Valuation projection changed during refresh");
  }
  return row.valuation_projection;
}, ["published-stock-valuation-v3"], { revalidate: 3600 });

export async function loadStockValuation(ticker: string, refreshInputs = false, checkedVersion?: Awaited<ReturnType<typeof readStockValuationVersion>>): Promise<StockValuationProjection> {
  // Published ASML projections predate the discrete 6-K series.
  if (ticker === "ASML") {
    const [daily, adjustedPe] = await Promise.all([loadDailyValuationHistory(ticker), loadAdjustedPeHistory(ticker)]);
    return { daily, adjustedPe };
  }
  // Check the small revision before reading a potentially multi-year chart payload.
  const version = checkedVersion ?? await (refreshInputs ? readStockValuationVersion : unstable_cache(readStockValuationVersion, ["stock-valuation-version-v2"], {
    revalidate: 15, tags: ["stock-valuations", valuationCacheTag(ticker)],
  }))(ticker);
  if (version && version.valuation_revision === version.revision) {
    const published = await readPublishedProjection(ticker, version.revision).catch(() => null);
    if (published) {
      if (needsOperatingReview(ticker) && !published.daily.daily.length) {
        const daily = await loadDailyValuationHistory(ticker).catch(() => null);
        if (daily?.daily.length) return { ...published, daily };
      }
      return published;
    }
  }
  // A stale chart is only an optimization for a refresh. On a cold
  // worker rebuild from validated prices rather than downloading a stale chart.
  const row = refreshInputs && version && version.valuation_revision !== version.revision
    ? { ...version, valuation_projection: null }
    : await readStockValuationProjection(ticker);
  if (row?.valuation_projection && row.revision === row.valuation_revision) return row.valuation_projection;
  if (!refreshInputs && row?.valuation_projection) return row.valuation_projection;

  const key = `${ticker}:${row?.revision}`;
  const existing = pending.get(key);
  if (existing) return existing;
  const work = (async () => {
    const history = await readPrices(ticker, Infinity);
    const prices = Promise.resolve(history);
    const cached = row?.valuation_revision != null && !row.valuation_projection
      ? await cachedMarketData<{ revision: number; projection: StockValuationProjection }>("valuation", ticker) : null;
    const previous = row?.valuation_projection ?? (cached && cached.revision === row?.valuation_revision ? cached.projection : null);
    const prior = history && previous?.inputs && canAppendValuation(history, previous.inputs)
      ? { asOf: previous.inputs.asOf, daily: previous.daily, adjustedPe: previous.adjustedPe } : undefined;
    const [daily, adjustedPe] = await Promise.all([
      buildDailyValuationHistory(ticker, prices, prior).catch((error: unknown) => {
        if (error instanceof SecRequestError && error.status === 404) {
          return { daily: [], unavailable: { reason: "SEC filing history is unavailable for this stock." } };
        }
        throw error;
      }),
      buildAdjustedPeHistory(ticker, prices, prior),
    ]);
    const projection = { daily, adjustedPe, inputs: history
      ? { asOf: history.asOf, priceHash: pricePrefixHash(history, history.dates.length) } : undefined };
    if (!row) return projection;
    if (await saveStockValuationProjection(ticker, row.revision, projection)) {
      await rememberMarketData("valuation", ticker, { revision: row.revision, projection });
      return projection;
    }
    const latest = await readStockValuationProjection(ticker);
    if (latest?.valuation_projection && latest.revision === latest.valuation_revision) return latest.valuation_projection;
    throw new Error("Valuation inputs changed while the chart was being prepared");
  })().finally(() => pending.delete(key));
  pending.set(key, work);
  return work;
}
