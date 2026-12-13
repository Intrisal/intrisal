import { NextResponse } from "next/server";
import { issuerEarningsDate } from "@/lib/advancedEarningsDates";
import { loadAdvancedKpiDates, readEarningsDate } from "@/lib/advancedKpiProjection";
import { segmentRevenueName } from "@/lib/companyKpiMetrics";
import { normalizeTicker } from "@/lib/market";
import { readCompanyKpiSeries } from "@/lib/stockStore";

export async function GET(request: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const ticker = normalizeTicker((await params).ticker);
  try {
    const query = new URL(request.url).searchParams;
    if (query.has("earningsDates")) return NextResponse.json({ earningsDates: await loadAdvancedKpiDates(ticker) });
    const metrics = await readCompanyKpiSeries(ticker);
    if (query.has("includeDates")) {
      const earningsDates = await loadAdvancedKpiDates(ticker, metrics).catch(() => ({}));
      return NextResponse.json({ metrics, earningsDates });
    }
    const period = query.get("earningsPeriod");
    if (!period) return NextResponse.json({ metrics });
    const metric = metrics.find(metric => !segmentRevenueName(metric.label) && metric.dates.includes(period));
    const earningsDate = metric ? issuerEarningsDate(ticker, period) ??
      (await loadAdvancedKpiDates(ticker, metrics).catch(() => null))?.[period] ??
      await readEarningsDate(ticker, period, metric.currency ?? "USD") : null;
    return NextResponse.json({ earningsDate });
  } catch {
    return NextResponse.json({ error: "KPI data unavailable" }, { status: 503 });
  }
}
