import { unstable_cache } from "next/cache";
import { listFinancialFilings } from "@/lib/edgar";
import { DAY_MS } from "@/lib/fiscalQuarter";
import { isStoredFund, readCachedPrices, readMarketSessions, readTicker } from "@/lib/stockStore";
import { cacheStockValuation } from "@/lib/valuationCache";
import { canReviewValuation, prepareValuationReview, type DailyValuation } from "@/lib/valuationReview";

const cachedFilings = unstable_cache(listFinancialFilings, ["daily-valuation-sec-filings"], { revalidate: 3600 });

function continuousDailyHistory(daily: DailyValuation[], latest: string, marketDates: string[]) {
  const last = daily.at(-1);
  if (!last?.point || last.date !== latest) return [];

  let start = daily.length - 1;
  let marketIndex = marketDates.findLastIndex((date) => date < latest);
  while (start > 0) {
    const next = daily[start];
    const previous = daily[start - 1];
    if (!previous.point || Date.parse(next.date) - Date.parse(previous.date) > 7 * DAY_MS) break;
    while (marketIndex >= 0 && marketDates[marketIndex] >= next.date) marketIndex--;
    if (marketIndex >= 0 && marketDates[marketIndex] > previous.date) break;
    start--;
  }

  // Measure five calendar years independent of the number of trading sessions.
  const fiveYearsBefore = new Date(latest + "T00:00:00Z");
  fiveYearsBefore.setUTCFullYear(fiveYearsBefore.getUTCFullYear() - 5);
  return Date.parse(daily[start].date) <= fiveYearsBefore.getTime() ? daily.slice(start) : [];
}

export const loadDailyValuation = cacheStockValuation("daily-valuation-v3", async (ticker) => {
  const stored = await readTicker(ticker);
  const edgar = stored?.edgar_snapshot;
  const cik = edgar?.cik ?? stored?.cik;
  if (isStoredFund(stored) || !cik || !edgar || (edgar.reportingCurrency ?? "USD") !== "USD" || !canReviewValuation(ticker, edgar)) {
    return [];
  }
  const [history, marketDates] = await Promise.all([readCachedPrices(ticker, true), readMarketSessions()]);
  if (!history) return [];
  const start = `${Number(history.dates[0].slice(0, 4)) - 1}-01-01`;
  // Foreign issuers can disclose quarterly financials on 6-Ks rather than 10-Qs.
  // prepareValuationReview maps only filings whose report date matches a usable
  // operating-income quarter, so unrelated 6-K announcements are ignored.
  const filings = await cachedFilings(cik, start, false, {
    includeForeignAnnual: true,
    includeSixK: true,
  });
  const daily = prepareValuationReview(ticker, edgar, history).dailyHistory(filings, true);
  return continuousDailyHistory(daily, history.asOf, marketDates);
});
