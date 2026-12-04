import { unstable_cache } from "next/cache";
import { listFinancialFilings } from "@/lib/edgar";
import { DAY_MS } from "@/lib/fiscalQuarter";
import { isStoredFund, readPrices, readTicker } from "@/lib/stockStore";
import { canReviewValuation, prepareValuationReview, type DailyValuation } from "@/lib/valuationReview";

const cachedFilings = unstable_cache(listFinancialFilings, ["daily-valuation-sec-filings"], { revalidate: 3600 });
const fullPrices = unstable_cache((ticker: string) => readPrices(ticker, Infinity), ["valuation-full-prices"], {
  revalidate: 60, tags: ["stock-prices"],
});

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

export const loadDailyValuation = unstable_cache(async (ticker: string) => {
  const stored = await readTicker(ticker);
  const edgar = stored?.edgar_snapshot;
  const cik = edgar?.cik ?? stored?.cik;
  if (isStoredFund(stored) || !cik || !edgar || (edgar.reportingCurrency ?? "USD") !== "USD" || !canReviewValuation(ticker, edgar)) {
    return [];
  }
  const [history, market] = await Promise.all([fullPrices(ticker), fullPrices("SPY")]);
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
  return continuousDailyHistory(daily, history.asOf, market?.dates ?? []);
}, ["daily-valuation-v2"], { revalidate: 300, tags: ["stock-valuations"] });

export const loadLatestDailyValuation = unstable_cache(async (ticker: string) => {
  const latest = (await loadDailyValuation(ticker)).findLast(({ point }) => point !== null);
  if (!latest?.point) return null;
  return { date: latest.date, multiple: latest.point.ev_nopat };
}, ["latest-daily-valuation-v2"], { revalidate: 300, tags: ["stock-valuations"] });
