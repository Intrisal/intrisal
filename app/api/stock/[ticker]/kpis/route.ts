import { NextResponse } from "next/server";
import { issuerEarningsDate } from "@/lib/advancedEarningsDates";
import { loadAdvancedKpiDates, readEarningsDate } from "@/lib/advancedKpiProjection";
import { segmentRevenueName } from "@/lib/companyKpiMetrics";
import { readPreliminaryEarnings } from "@/lib/preliminaryEarnings";
import { normalizeTicker } from "@/lib/market";
import { readCompanyKpiSeries } from "@/lib/stockStore";

export async function GET(request: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const ticker = normalizeTicker((await params).ticker);
  try {
    const query = new URL(request.url).searchParams;

    const metrics = await readCompanyKpiSeries(ticker);
    const period = query.get("earningsPeriod");
    const eligible = metrics.filter(m => m.unit === "billions" && m.currency && !/annual\)$/i.test(m.label));
    const latest = eligible.map(m => m.dates.at(-1) ?? "").sort().at(-1);
    const datesRequested = query.has("includeDates") || query.has("earningsDates");
    const [dates, result] = await Promise.all([
      datesRequested ? loadAdvancedKpiDates(ticker, metrics).catch(() => ({})) : {},
      latest ? readPreliminaryEarnings(ticker, eligible[0].currency!, latest) : null,
    ]);
    const earningsDates = { ...dates } as Record<string, string>;
    const release = result?.release;
    if (release?.metrics) {
      for (const metric of eligible) {
        const entry = Object.entries(release.metrics).find(([name]) => name.toLowerCase() === metric.label.toLowerCase());
        const last = metric.dates.at(-1);
        if (!entry || !last || metric.currency !== release.currency || release.periodEnd <= last) continue;
        metric.dates.push(release.periodEnd);
        metric.values.push(entry[1] / 1e9);
        metric.sources?.push({ url: release.source, release: true });
        earningsDates[release.periodEnd] = release.filed;
      }
    }
    if (query.has("earningsDates")) return NextResponse.json({ earningsDates });
    if (!period) return NextResponse.json({ metrics, ...(datesRequested ? { earningsDates } : {}) });
    if (earningsDates[period]) return NextResponse.json({ earningsDate: earningsDates[period] });
    const metric = metrics.find(metric => !segmentRevenueName(metric.label) && metric.dates.includes(period));
    const earningsDate = metric ? issuerEarningsDate(ticker, period) ??
      (await loadAdvancedKpiDates(ticker, metrics).catch(() => null))?.[period] ??
      await readEarningsDate(ticker, period, metric.currency ?? "USD") : null;
    return NextResponse.json({ earningsDate });
  } catch {
    return NextResponse.json({ error: "KPI data unavailable" }, { status: 503 });
  }
}
