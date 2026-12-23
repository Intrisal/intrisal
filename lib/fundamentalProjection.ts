import { loadFundamentalRatios, type CompanyFacts, type EdgarFundamentals } from "@/lib/edgar";
import type { FundamentalProjection } from "@/lib/fundamentalProjectionTypes";
import { marketstackSymbol, type StockHistory } from "@/lib/marketstack";
import { readFundamentalProjection, readPrices, saveFundamentalProjection } from "@/lib/stockStore";

export async function buildFundamentalProjection(
  ticker: string, filing: EdgarFundamentals, prices?: StockHistory | null, facts?: CompanyFacts,
): Promise<FundamentalProjection> {
  const currency = filing.reportingCurrency ?? "USD";
  const quoteCurrency = marketstackSymbol(ticker).endsWith(".TO") ? "CAD" : "USD";
  const history = prices === undefined ? await readPrices(ticker, Infinity) : prices;
  const storedRevenue = filing.source === "edgar" && filing.periodFrequency !== "annual"
    && filing.revenue.ends.length ? filing.revenue : undefined;
  const { roicHistory: _roicHistory, ...charts } = await loadFundamentalRatios(
    ticker, currency, true, filing.periodFrequency === "annual", history,
    ticker === "SKHY" && filing.periodFrequency === "quarterly", false, currency === quoteCurrency, 0, facts, storedRevenue,
    filing.balances,
  );
  let quarterlyCharts: FundamentalProjection["quarterly_charts"] = null;
  if (filing.periodFrequency !== "annual") {
    if (ticker === "SKHY" && filing.periodFrequency === "quarterly") {
      quarterlyCharts = charts;
    } else {
      const { roicHistory: _quarterlyRoic, ...ratios } = await loadFundamentalRatios(
        ticker, currency, true, false, history, true, false, currency === quoteCurrency, 0, facts, storedRevenue,
        filing.balances,
      );
      quarterlyCharts = ratios;
    }
  }
  return {
    ticker,
    source_accession: filing.filingAccession ?? null,
    latest_period: filing.revenue.ends.at(-1) ?? null,
    charts,
    quarterly_charts: quarterlyCharts,
    quarterly_currency: quarterlyCharts ? currency : null,
  };
}

export async function refreshFundamentalProjection(ticker: string, filing: EdgarFundamentals, force = false, facts?: CompanyFacts) {
  if (!force) {
    const previous = await readFundamentalProjection(ticker, "source_accession,latest_period,quarterly_charts,metrics:charts->capitalMetrics");
    if (previous?.metrics && previous.source_accession === (filing.filingAccession ?? null)
      && previous.latest_period === (filing.revenue.ends.at(-1) ?? null)
      && (filing.periodFrequency === "annual" || previous.quarterly_charts)) return false;
  }
  await saveFundamentalProjection(await buildFundamentalProjection(ticker, filing, undefined, facts));
  return true;
}
