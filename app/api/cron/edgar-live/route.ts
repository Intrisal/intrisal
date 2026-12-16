import { unstable_cache } from "next/cache";
import { NextResponse } from "next/server";
import { canRefreshCompanyFilings } from "@/lib/companyData";
import { readCurrentSecFilings } from "@/lib/currentSecFilings";
import { refreshFormalEarnings } from "@/lib/fundamentalSnapshot";
import { monitoredCron } from "@/lib/monitoredCron";
import { readPreliminaryEarnings } from "@/lib/preliminaryEarnings";
import { saveReleaseMetrics, hasStockStore, requestStrongBuysRefresh, trackedFilingIssuers } from "@/lib/stockStore";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const warmRelease = unstable_cache(async (ticker: string, currency: string, period: string, _accession: string) => {
  const result = await readPreliminaryEarnings(ticker, currency, period);
  if (result.releaseUnavailable) throw new Error("Could not verify the latest earnings exhibit");
  if (result.release) await saveReleaseMetrics(ticker, result.release);
  return Boolean(result.release);
}, ["warm-edgar-earnings-release-v3"], { revalidate: 240 });

async function run() {
  if (!hasStockStore()) return NextResponse.json({ error: "Stock storage unavailable" }, { status: 503 });
  const startedAt = Date.now();
  const [{ filings, failedFeeds }, issuers] = await Promise.all([
    readCurrentSecFilings(startedAt),
    trackedFilingIssuers(),
  ]);
  const periodic = new Map<number, (typeof filings)[number]>();
  const releases = new Map<number, (typeof filings)[number]>();
  for (const filing of filings) {
    const baseForm = filing.form.replace(/\/A$/, "");
    const isEarningsExhibit = baseForm === "8-K" || baseForm === "6-K";
    if (isEarningsExhibit && baseForm !== filing.form) continue;
    const map = isEarningsExhibit ? releases : periodic;
    if (!map.has(filing.cik)) map.set(filing.cik, filing);
  }

  const formal = issuers.flatMap(issuer => {
    const filing = periodic.get(issuer.cik);
    return filing && issuer.accession !== filing.accession
      && canRefreshCompanyFilings(issuer.ticker, issuer.source, issuer.frequency)
      ? [{ ticker: issuer.ticker, kind: "formal" as const, accession: filing.accession, published: filing.published }] : [];
  });
  const exhibits = issuers.flatMap(issuer => {
    const filing = releases.get(issuer.cik);
    return filing && issuer.period && issuer.source && issuer.frequency !== "annual"
      ? [{ ticker: issuer.ticker, kind: "release" as const, accession: filing.accession, published: filing.published, period: issuer.period, currency: issuer.currency ?? "USD" }] : [];
  });
  const jobs = [...formal, ...exhibits].sort((a, b) => b.published - a.published);
  let attempted = 0;
  let updated = 0;
  let errors = failedFeeds;
  await Promise.all(Array.from({ length: Math.min(3, jobs.length) }, async () => {
    while (attempted < jobs.length && Date.now() - startedAt < 40_000) {
      const job = jobs[attempted++];
      try {
        if (job.kind === "release") {
          await warmRelease(job.ticker, job.currency, job.period, job.accession);
        } else {
          const status = await refreshFormalEarnings(job.ticker, job.accession);
          if (status === "updated" || status === "projected") updated++;
        }
      } catch (error) {
        errors++;
        console.warn("Live SEC refresh could not process " + job.ticker, error);
      }
    }
  }));
  if (updated) await requestStrongBuysRefresh().catch(() => { errors++; });
  return NextResponse.json({ attempted, updated, errors, deferred: jobs.length - attempted },
    { status: failedFeeds === 6 ? 502 : 200 });
}

export const GET = monitoredCron("edgar-live", run);
