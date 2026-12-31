import { foreignIssuers, isForeignIssuer } from "@/lib/foreignQuarter";
import { refreshForeignIssuer } from "@/lib/foreignRefresh";
import { randomUUID } from "node:crypto";
import { after, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { refreshBackfilledAdjustedEps } from "@/lib/adjustedPe";
import { monitoredCron } from "@/lib/monitoredCron";
import { canRefreshCompanyFilings, refreshCompanyFilings } from "@/lib/companyData";
import { loadRecentEarningsIndexes } from "@/lib/edgar";
import { valuationCacheTag, valuationFilingsTag } from "@/lib/valuationCache";
import { claimEdgarRefreshJobs, finishEdgarRefreshJobs, hasStockStore, requestStrongBuysRefresh, trackedFilingIssuers, trackedTickers } from "@/lib/stockStore";
import { loadCurrentStockRatings } from "@/lib/watchlistMetrics";
import { loadAdvancedKpiDates } from "@/lib/advancedKpiProjection";
import { syncChangedScreenerRows } from "@/lib/strongBuys";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const TIME_BUDGET_MS = 48_000;
const BATCH_LIMIT = 50;

/**
 * Check issuers with newly indexed reports first, then continue the regular rotation.
 */
async function run(request: Request) {

  if (!hasStockStore()) return NextResponse.json({ error: "Stock storage unavailable" }, { status: 503 });
  const startedAt = Date.now();
  const indexes = loadRecentEarningsIndexes(startedAt);
  const adjustedEpsRefresh = refreshBackfilledAdjustedEps(startedAt, indexes).catch((error) => {
    console.error("Cron could not check adjusted EPS filings", error);
    return null;
  });
  const [rotation, priority] = await Promise.all([
    trackedTickers(BATCH_LIMIT).catch((error) => {
      console.error("Cron could not load regular filing rotation", error);
      return null;
    }),
    Promise.all([indexes, trackedFilingIssuers()]).then(([{ filings }, issuers]) => {
      const latestByCik = new Map<number, string>();
      // Indexes arrive in date order. The fundamentals importer independently
      // resolves the latest XBRL filing before writing any snapshot.
      for (const { cik, accession, form } of filings) {
        if (form !== "6-K") latestByCik.set(cik, accession);
      }
      return issuers.filter(({ ticker, cik, accession, source, frequency }) => {
        const latest = latestByCik.get(cik);
        return latest !== undefined && latest !== accession && canRefreshCompanyFilings(ticker, source, frequency);
      }).map(({ ticker }) => ticker);
    }).catch((error) => {
      console.error("Cron could not prioritize recent earnings filings", error);
      return null;
    }),
  ]);
  const lease = randomUUID();
  const jobs = await claimEdgarRefreshJobs(
    [...Object.keys(foreignIssuers), ...(priority ?? [])], rotation ?? [], lease, BATCH_LIMIT,
  ).catch((error) => {
    console.error("Cron could not claim EDGAR jobs", error);
    return null;
  });
  if (!jobs) {
    await adjustedEpsRefresh;
    return NextResponse.json({ error: "Unable to claim filings work" }, { status: 502 });
  }

  const results: Array<{ ticker: string; status: string; priority: boolean }> = [];
  for (const { ticker, priority } of jobs) {
    if (Date.now() - startedAt > TIME_BUDGET_MS) break;
    try {
      const status = isForeignIssuer(ticker) ? await refreshForeignIssuer(ticker) : await refreshCompanyFilings(ticker);
      results.push({ ticker, status, priority });
    } catch (error) {
      console.error("Cron filing refresh failed for " + ticker, error);
      results.push({ ticker, status: "error", priority });
    }
  }

  const adjustedEps = await adjustedEpsRefresh;
  const changedTickers = new Set([
    ...results.filter(({ status }) => status === "updated" || status === "projected").map(({ ticker }) => ticker),
    ...(adjustedEps?.results ?? []).filter(({ rows }) => rows > 0).map(({ ticker }) => ticker),
  ]);
  if (changedTickers.size) {
    revalidateTag("fundamental-ratios", { expire: 0 });
    for (const ticker of changedTickers) {
      revalidateTag("fundamental-projection:" + ticker, { expire: 0 });
      revalidateTag(valuationCacheTag(ticker), { expire: 0 });
      revalidateTag(valuationFilingsTag(ticker), { expire: 0 });
    }
    await requestStrongBuysRefresh().catch((error) => console.error("Could not mark Strong Buys stale", error));
    // Inbox writes already queued every ticker; use any remaining time to publish the new ratings.
    after(async () => {
      const tickers = [...changedTickers];
      for (let i = 0; i < tickers.length && Date.now() - startedAt < TIME_BUDGET_MS; i += 8) {
        const batch = tickers.slice(i, i + 8);
        await loadCurrentStockRatings(batch, true);
        if (Date.now() < TIME_BUDGET_MS + startedAt) {
          await Promise.allSettled(batch.map(ticker => loadAdvancedKpiDates(ticker)));
        }
      }
      if (Date.now() < TIME_BUDGET_MS + startedAt) await syncChangedScreenerRows(40);
    });
  }
  const queueSaved = await finishEdgarRefreshJobs(lease,
    results.filter(({ status }) => status !== "error").map(({ ticker }) => ticker),
    results.filter(({ status }) => status === "error").map(({ ticker }) => ticker),
  ).then(() => true).catch((error) => {
    console.error("Cron could not finish EDGAR jobs", error);
    return false;
  });
  const errors = results.filter(({ status }) => status === "error").length +
    (adjustedEps ? adjustedEps.results.filter(({ status }) => status === "error").length + adjustedEps.indexErrors.length : 1);
  const summary = {
    ranAt: new Date().toISOString(),
    attempted: results.length,
    updated: results.filter((r) => r.status === "updated").length,
    errors: errors + Number(priority === null) + Number(rotation === null) + Number(!queueSaved),
    deferred: jobs.length - results.length,
    priorityCandidates: Object.keys(foreignIssuers).length + (priority?.length ?? 0),
    priorityAttempted: results.filter((r) => r.priority).length,
    priorityUpdated: results.filter((r) => r.priority && r.status === "updated").length,
  };
  console.info("EDGAR refresh", summary);
  return NextResponse.json({
    ...summary,
    results,
    adjustedEps: adjustedEps?.results ?? [],
    adjustedEpsEnrolled: adjustedEps?.enrolled,
    adjustedEpsDeferredIssuers: adjustedEps?.deferredIssuers,
    adjustedEpsIndexErrors: adjustedEps?.indexErrors,
  }, { status: !queueSaved || (results.length ? results.every(({ status }) => status === "error") : !rotation && !priority) ? 502 : 200 });
}

export const GET = monitoredCron("edgar", run);
