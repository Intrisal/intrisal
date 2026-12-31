import { unstable_cache } from "next/cache";
import { NextResponse } from "next/server";
import { loadFundamentalRatios, REPORTING_CURRENCIES, type ReportingCurrency } from "@/lib/edgar";
import { normalizeTicker } from "@/lib/market";

import { marketstackSymbol } from "@/lib/marketstack";
import { readCachedPrices, readFundamentalProjection, readTicker } from "@/lib/stockStore";

const readRatios = unstable_cache(async (ticker: string, currency: ReportingCurrency, frequency: string | null) => {
  const quoteCurrency = marketstackSymbol(ticker).endsWith(".TO") ? "CAD" : "USD";
  const history = await readCachedPrices(ticker, true).catch(() => null);
  return loadFundamentalRatios(ticker, currency, true, frequency === "annual", history, frequency === "quarterly", false, currency === quoteCurrency);
}, ["fundamental-ratios-v19"], {
  revalidate: 86400, tags: ["fundamental-ratios", "stock-prices"],
});

function readStoredCharts(ticker: string, quarterly: boolean) {
  const select = quarterly ? "quarterly_charts,quarterly_currency,latest_period" : "charts,quarterly_charts,quarterly_currency,latest_period";
  return unstable_cache(() => readFundamentalProjection(ticker, select), ["fundamental-charts-v10", ticker, select], {
    revalidate: 300, tags: ["fundamental-projection:" + ticker],
  })();
}

export async function GET(request: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const ticker = normalizeTicker((await params).ticker);
  const paramsUrl = new URL(request.url).searchParams;
  const requestedCurrency = paramsUrl.get("currency");
  const currency = REPORTING_CURRENCIES.find((value) => value === requestedCurrency);
  if (!/^[A-Z][A-Z0-9]{0,7}(?:[.-][A-Z0-9]{1,3})?$/.test(ticker) || (requestedCurrency && !currency)) {
    return NextResponse.json({ error: "Invalid ticker or currency" }, { status: 400 });
  }
  try {
    const quarterly = paramsUrl.get("period") === "quarterly";
    const stored = await readStoredCharts(ticker, quarterly).catch(() => null);
    if (stored?.charts) {
      const charts = stored.charts;
      const latest = stored.latest_period;
      if (!quarterly && latest && (charts.roic?.ends?.at(-1) ?? "") < latest) {
        const filing = (await readTicker(ticker).catch(() => null))?.edgar_snapshot;
        if (filing?.revenue.ends.at(-1) === latest) {
          const updated = await readRatios(ticker, filing.reportingCurrency ?? "USD",
            filing.periodFrequency === "annual" ? "annual" : null).catch(() => null);
          if (updated?.roic.ends.at(-1) === latest) return NextResponse.json({ ...charts, roic: updated.roic });
        }
      }
      return NextResponse.json(charts);
    }
    const asOf = paramsUrl.get("asOf");
    if (stored?.quarterly_charts && (!currency || stored.quarterly_currency === currency)
      && (!asOf || (stored.latest_period ?? "") >= asOf)) return NextResponse.json(stored.quarterly_charts);
    const filing = currency ? null : (await readTicker(ticker))?.edgar_snapshot;
    if (!currency && !filing) return NextResponse.json(null, { status: 404 });
    const frequency = paramsUrl.get("frequency") ?? filing?.periodFrequency;
    const ratios = await readRatios(ticker, currency ?? filing?.reportingCurrency ?? "USD",
      frequency === "annual" ? "annual" : quarterly || (frequency === "quarterly" && ticker === "SKHY") ? "quarterly" : null);
    const { roicHistory: _roicHistory, ...charts } = ratios;
    return NextResponse.json(charts);
  } catch {
    return NextResponse.json({ error: "Filing data unavailable" }, { status: 503 });
  }
}


