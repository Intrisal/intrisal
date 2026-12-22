import { NextResponse } from "next/server";
import { monitoredCron } from "@/lib/monitoredCron";
import { readPublishedRatingTickers, readLatestPriceDate, readPendingAdvancedKpiProjections, readPendingStockRatings, readTicker, readValuationReview } from "@/lib/stockStore";
import { refreshStoredValuations } from "@/lib/companyData";
import { canReviewValuation } from "@/lib/valuationReview";
import { loadAdvancedKpiDates } from "@/lib/advancedKpiProjection";
import { loadCurrentStockRatings } from "@/lib/watchlistMetrics";
import { syncChangedScreenerRows } from "@/lib/strongBuys";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function run(request: Request) {

  const deadline = Date.now() + 250_000;
  const pending = await readPendingStockRatings(420);
  const workers = 4;
  const retryRun = new URL(request.url).pathname.endsWith("/retry");
  if (retryRun && !pending.length) return NextResponse.json({ queued: 0, checked: 0 });
  let checked = 0;
  let failed = 0;
  for (let i = 0; i < pending.length && Date.now() < deadline; i += workers) {
    const batch = pending.slice(i, i + workers).map(({ ticker }) => ticker);
    const results = await Promise.allSettled(batch.map(async ticker => {
      const stored = await readTicker(ticker);
      if (stored?.edgar_snapshot && canReviewValuation(ticker, stored.edgar_snapshot)) {
        const [close, review] = await Promise.all([readLatestPriceDate(ticker), readValuationReview(ticker)]);
        if (close && review.current?.priceAsOf !== close) {
          await refreshStoredValuations(ticker, stored.edgar_snapshot);
        }
      }
      await loadCurrentStockRatings([ticker], true);
    }));
    const published = new Set((await readPublishedRatingTickers(batch)).map(row => row.ticker));
    for (const [index, result] of results.entries()) {
      if (result.status === "fulfilled" && published.has(batch[index])) checked++;
      else {
        failed++;
        console.error("Nightly stock calculation did not publish", batch[index],
          result.status === "rejected" ? result.reason : "queued for retry");
      }
    }
  }
  for (let i = 0; i < 4 && Date.now() < deadline; i++) {
    if (!await syncChangedScreenerRows(120)) break;
  }
  if (!retryRun && Date.now() < deadline) {
    const kpiQueue = await readPendingAdvancedKpiProjections(16);
    for (let i = 0; i < kpiQueue.length && Date.now() < deadline; i += 4) {
      await Promise.allSettled(kpiQueue.slice(i, i + 4).map(({ ticker }) => loadAdvancedKpiDates(ticker)));
    }
  }
  const summary = { queued: pending.length, checked, failed, unattempted: pending.length - checked - failed };
  if (failed || summary.unattempted) console.warn("Nightly stock calculation incomplete", summary);
  else console.info("Nightly stock calculation complete", summary);
  return NextResponse.json(summary);
}

export const GET = monitoredCron("current-stock-ratings", run);
