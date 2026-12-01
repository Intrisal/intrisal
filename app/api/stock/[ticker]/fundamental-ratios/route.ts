import { unstable_cache } from "next/cache";
import { NextResponse } from "next/server";
import { loadFundamentalRatios, REPORTING_CURRENCIES } from "@/lib/edgar";
import { readCompanyKpiHistory } from "@/lib/stockStore";
import { normalizeTicker } from "@/lib/market";
import { supportsAdvancedKpis } from "@/lib/advancedKpis";

const readRatios = unstable_cache(loadFundamentalRatios, ["fundamental-ratios"], { revalidate: 86400 });

export async function GET(request: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const ticker = normalizeTicker((await params).ticker);
  const requestedCurrency = new URL(request.url).searchParams.get("currency");
  const currency = REPORTING_CURRENCIES.find((value) => value === requestedCurrency);
  if (!currency || !/^[A-Z][A-Z0-9]{0,7}(?:[.-][A-Z0-9]{1,3})?$/.test(ticker)) {
    return NextResponse.json({ error: "Invalid ticker or currency" }, { status: 400 });
  }
  try {
    const kpi = supportsAdvancedKpis(ticker) ? null : await readCompanyKpiHistory(ticker);
    const ratios = await readRatios(ticker, currency, kpi == null);
    return NextResponse.json({ ...ratios, kpi });
  } catch {
    return NextResponse.json({ error: "Filing data unavailable" }, { status: 503 });
  }
}
