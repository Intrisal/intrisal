import { revalidateTag, unstable_cache } from "next/cache";
import { getCompanySnapshot, refreshCompanyFilings, type CompanySnapshot } from "@/lib/companyData";
import { readPreliminaryEarnings } from "@/lib/preliminaryEarnings";
import { readPeriodClose, readFundamentalProjection } from "@/lib/stockStore";
import { valuationCacheTag, valuationFilingsTag } from "@/lib/valuationCache";

function reportedPeriod(snapshot: CompanySnapshot) {
  return snapshot.quarterlyFundamentals?.revenue.ends.at(-1) ?? snapshot.filingDates?.revenue.at(-1) ?? "";
}

const refreshFormal = unstable_cache(async (ticker: string, _accession: string) =>
  refreshCompanyFilings(ticker), ["formal-earnings-reconciliation-v2"], { revalidate: 30 });

export async function refreshFormalEarnings(ticker: string, accession: string) {
  const status = await refreshFormal(ticker, accession);
  if (status === "updated" || status === "projected") {
    revalidateTag("fundamental-projection:" + ticker, { expire: 0 });
    revalidateTag("fundamental-ratios", { expire: 0 });
    revalidateTag(valuationCacheTag(ticker), { expire: 0 });
    revalidateTag(valuationFilingsTag(ticker), { expire: 0 });
  }
  return status;
}

export async function getFundamentalSnapshot(ticker: string, isFund: boolean) {
  const readProjection = () => readFundamentalProjection(ticker, "charts,quarterly_charts,quarterly_currency,latest_period")
    .catch(() => null);
  const initialProjection = isFund ? null : readProjection();
  let snapshot = await getCompanySnapshot(ticker, isFund);
  if (snapshot.isFund || snapshot.sources.fundamentals !== "edgar") return snapshot;
  const formalPeriod = reportedPeriod(snapshot);
  const earnings = snapshot.fundamentalFrequency === "annual" ? null
    : await readPreliminaryEarnings(ticker, snapshot.reportingCurrency ?? "USD", formalPeriod);
  let projected = await initialProjection;
  if (earnings?.formalAccession) {
    try {
      const status = await refreshFormalEarnings(ticker, earnings.formalAccession);
      if (status !== "excluded") {
        [snapshot, projected] = await Promise.all([getCompanySnapshot(ticker, isFund), readProjection()]);
      }
    } catch (error) {
      // Company Facts can lag the filing. Keep the last complete series and retry on the next request.
      console.warn("Could not reconcile formal earnings for " + ticker, error);
    }
  }

  const period = reportedPeriod(snapshot);
  let release = earnings?.release;
  if (release && release.periodEnd > period && release.averageBasicShares && release.fcf != null
    && release.currency === "USD" && !ticker.endsWith(".TO") && !snapshot.fundamentalEpsShareBasis) {
    const close = await readPeriodClose(ticker, release.periodEnd).catch(() => undefined);
    if (close) release = { ...release, periodClose: close };
  }
  return {
    ...snapshot,
    preliminaryEarnings: release && release.periodEnd > period ? release : earnings?.releaseUnavailable ? undefined : null,
    projectedFundamentals: projected?.charts && (!period || (projected.latest_period ?? "") >= period) ? {
      charts: projected.charts,
      quarterly_charts: projected.quarterly_charts,
      quarterly_currency: projected.quarterly_currency,
    } : undefined,
  };
}
