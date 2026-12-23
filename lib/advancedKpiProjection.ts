import { earningsAnnouncementDate, issuerEarningsDate, matchAdvancedEarningsDates } from "@/lib/advancedEarningsDates";
import { unstable_cache } from "next/cache";
import { listFinancialFilings, resolveCik } from "@/lib/edgar";
import { readCachedRelease } from "@/lib/preliminaryEarnings";
import { withSupplementalMetrics } from "@/lib/secAdvanced";
import { readCompanyKpiSeries, readStockKpiProjection, saveStockKpiProjection, type CompanyKpiHistory } from "@/lib/stockStore";

const readEarningsFilings = unstable_cache(async (ticker: string, since: string) => {
  const cik = await resolveCik(ticker);
  if (!cik) return null;
  const filings = await listFinancialFilings(cik, since, false, {
    includeForeignAnnual: true, includeEarningsReleases: true, includeDividendNotices: false,
  });
  return { cik, filings, releases: filings.filter(filing => filing.earningsRelease && filing.filed && filing.date <= filing.filed) };
}, ["advanced-kpi-earnings-filings-v2"], { revalidate: 3600 });

export const readEarningsDate = unstable_cache(async (ticker: string, period: string, currency: string) => {
  const data = await readEarningsFilings(ticker, period);
  if (!data) return null;
  const deadline = Date.parse(period) + 120 * 86_400_000;
  const candidates = data.releases.filter(filing => filing.date >= period && Date.parse(filing.date) <= deadline)
    .sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4);
  for (const filing of candidates) {
    const release = await readCachedRelease(filing.cik ?? data.cik, filing.accession, filing.filed!, currency).catch(() => null);
    if (release?.periodEnd === period) return earningsAnnouncementDate(filing);
  }
  return null;
}, ["advanced-kpi-earnings-date-v2"], { revalidate: 3600 });

export async function loadAdvancedKpiDates(ticker: string, metrics?: CompanyKpiHistory[] | Promise<CompanyKpiHistory[]>) {
  const [stored, series] = await Promise.all([
    readStockKpiProjection(ticker).catch(() => undefined),
    metrics ?? readCompanyKpiSeries(ticker).then(rows => withSupplementalMetrics(ticker, rows)),
  ]);
  const periods = [...new Set(series.flatMap(metric => metric.dates))].sort();
  const cached = stored?.kpi_projection?.earningsDates;
  const first = periods.find(period => !cached?.[period] && !issuerEarningsDate(ticker, period));
  const data = first ? await readEarningsFilings(ticker, first).catch(() => null) : null;
  const { inferred, direct } = matchAdvancedEarningsDates(ticker, series, data?.filings ?? []);
  const earningsDates = { ...inferred, ...cached, ...direct };
  if (stored && (!first || data) && (!cached || periods.some(p => cached[p] !== earningsDates[p]))) {
    await saveStockKpiProjection(ticker, stored.kpi_revision, { earningsDates }).catch(() => false);
  }
  return earningsDates;
}
