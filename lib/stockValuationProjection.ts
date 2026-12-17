import { unstable_cache } from "next/cache";
import { buildAdjustedPeHistory } from "@/lib/adjustedPe";
import { buildDailyValuationHistory } from "@/lib/dailyValuation";
import { SecRequestError } from "@/lib/edgar";
import { readPrices, readStockValuationProjection, readStockValuationVersion, saveStockValuationProjection, type StockValuationProjection } from "@/lib/stockStore";
import { canAppendValuation, pricePrefixHash } from "@/lib/valuationAppend";
import { valuationCacheTag } from "@/lib/valuationCache";

const pending = new Map<string, Promise<StockValuationProjection>>();
const readPublishedProjection = unstable_cache(async (ticker: string, revision: number) => {
  const row = await readStockValuationProjection(ticker);
  if (row?.revision !== revision || row.valuation_revision !== revision || !row.valuation_projection) {
    throw new Error("Valuation projection changed during refresh");
  }
  return row.valuation_projection;
}, ["published-stock-valuation-v2"], { revalidate: 3600 });

export async function loadStockValuation(ticker: string, refreshInputs = false): Promise<StockValuationProjection> {
  // Check the small revision before reading a potentially multi-year chart payload.
  const version = await (refreshInputs ? readStockValuationVersion : unstable_cache(readStockValuationVersion, ["stock-valuation-version-v2"], {
    revalidate: 15, tags: ["stock-valuations", valuationCacheTag(ticker)],
  }))(ticker);
  if (version && version.valuation_revision === version.revision) {
    const published = await readPublishedProjection(ticker, version.revision).catch(() => null);
    if (published) return published;
  }
  const row = await readStockValuationProjection(ticker);
  if (row?.valuation_projection && row.revision === row.valuation_revision) return row.valuation_projection;
  if (!refreshInputs && row?.valuation_projection) return row.valuation_projection;

  const key = `${ticker}:${row?.revision}`;
  const existing = pending.get(key);
  if (existing) return existing;
  const work = (async () => {
    const history = await readPrices(ticker, Infinity);
    const prices = Promise.resolve(history);
    const previous = row?.valuation_projection;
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
    if (!row || await saveStockValuationProjection(ticker, row.revision, projection)) return projection;
    const latest = await readStockValuationProjection(ticker);
    if (latest?.valuation_projection && latest.revision === latest.valuation_revision) return latest.valuation_projection;
    throw new Error("Valuation inputs changed while the chart was being prepared");
  })().finally(() => pending.delete(key));
  pending.set(key, work);
  return work;
}
