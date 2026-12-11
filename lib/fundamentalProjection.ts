import { loadFundamentalRatios, type EdgarFundamentals } from "@/lib/edgar";
import { stockClassification } from "@/lib/sectorCatalog";
import { BUSINESS_QUALITY_VERSION, summarizeBusinessQuality, unavailableBusinessQuality } from "@/lib/businessQuality";
import type { FundamentalProjection } from "@/lib/fundamentalProjectionTypes";
import { marketstackSymbol, type StockHistory } from "@/lib/marketstack";
import { readFundamentalProjection, readPrices, saveFundamentalProjection } from "@/lib/stockStore";

export async function buildFundamentalProjection(
  ticker: string, filing: EdgarFundamentals, prices?: StockHistory | null,
): Promise<FundamentalProjection> {
  const currency = filing.reportingCurrency ?? "USD";
  const quoteCurrency = marketstackSymbol(ticker).endsWith(".TO") ? "CAD" : "USD";
  const history = prices === undefined ? await readPrices(ticker, Infinity) : prices;
  const { businessQuality, roicHistory: _roicHistory, ...charts } = await loadFundamentalRatios(
    ticker, currency, true, filing.periodFrequency === "annual", history,
    ticker === "SKHY" && filing.periodFrequency === "quarterly", false, currency === quoteCurrency,
  );
  const quality_checks = businessQuality ?? unavailableBusinessQuality("Required filing data unavailable.");
  return {
    ticker,
    source_accession: filing.filingAccession ?? null,
    latest_period: filing.revenue.ends.at(-1) ?? null,
    charts,
    quality_checks,
    quality_summary: summarizeBusinessQuality(quality_checks, stockClassification(ticker).industry === "Banks"),
  };
}

export async function refreshFundamentalProjection(ticker: string, filing: EdgarFundamentals, force = false) {
  if (!force) {
    const previous = await readFundamentalProjection(ticker, "source_accession,latest_period,quality_summary");
    if (previous?.quality_summary?.version === BUSINESS_QUALITY_VERSION && previous.source_accession === (filing.filingAccession ?? null)
      && previous.latest_period === (filing.revenue.ends.at(-1) ?? null)) return false;
  }
  await saveFundamentalProjection(await buildFundamentalProjection(ticker, filing));
  return true;
}
