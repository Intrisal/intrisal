import { earningsAnnouncementDate, issuerEarningsDate, matchAdvancedEarningsDates } from "@/lib/advancedEarningsDates";
import { unstable_cache } from "next/cache";
import { listFinancialFilings, resolveCik } from "@/lib/edgar";
import { readCachedRelease } from "@/lib/preliminaryEarnings";
import { NextResponse } from "next/server";
import { normalizeTicker } from "@/lib/market";
import { readCompanyKpiSeries } from "@/lib/stockStore";

const readEarningsFilings = unstable_cache(async (ticker: string, since: string) => {
  const cik = await resolveCik(ticker);
  if (!cik) return null;
  const filings = await listFinancialFilings(cik, since, false, {
    includeForeignAnnual: true, includeEarningsReleases: true, includeDividendNotices: false,
  });
  return { cik, filings, releases: filings.filter(filing => filing.earningsRelease && filing.filed && filing.date <= filing.filed) };
}, ["advanced-kpi-earnings-filings-v2"], { revalidate: 3600 });

const readEarningsDate = unstable_cache(async (ticker: string, period: string, currency: string) => {
  const data = await readEarningsFilings(ticker, period);
  if (!data) return null;
  const deadline = Date.parse(period) + 120 * 86_400_000;
  const candidates = data.releases.filter(filing => filing.date >= period && Date.parse(filing.date) <= deadline)
    .sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4);
  for (const filing of candidates) {
    const release = await readCachedRelease(data.cik, filing.accession, filing.filed!, currency).catch(() => null);
    if (release?.periodEnd === period) return earningsAnnouncementDate(filing);
  }
  return null;
}, ["advanced-kpi-earnings-date-v2"], { revalidate: 3600 });

export async function GET(request: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const ticker = normalizeTicker((await params).ticker);
  try {
    const metrics = await readCompanyKpiSeries(ticker);
    const query = new URL(request.url).searchParams;
    if (query.has("earningsDates")) {
      const periods = [...new Set(metrics.flatMap(metric => metric.dates))].sort();
      const first = periods.find(period => !issuerEarningsDate(ticker, period));
      const data = first ? await readEarningsFilings(ticker, first).catch(() => null) : null;
      const earningsDates = matchAdvancedEarningsDates(ticker, metrics, data?.filings ?? []).dates;
      return NextResponse.json({ earningsDates });
    }
    const period = query.get("earningsPeriod");
    if (!period) return NextResponse.json({ metrics });
    const metric = metrics.find(metric => metric.dates.includes(period));
    const earningsDate = metric ? issuerEarningsDate(ticker, period) ?? await readEarningsDate(ticker, period, metric.currency ?? "USD") : null;
    return NextResponse.json({ earningsDate });
  } catch {
    return NextResponse.json({ error: "KPI data unavailable" }, { status: 503 });
  }
}
