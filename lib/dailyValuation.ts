import { unstable_cache } from "next/cache";
import { listFinancialFilings } from "@/lib/edgar";
import { isStoredFund, readCachedPrices, readTicker } from "@/lib/stockStore";
import { canReviewValuation, prepareValuationReview, valuationHistorySpanYears } from "@/lib/valuationReview";

const cachedFilings = unstable_cache(listFinancialFilings, ["daily-valuation-sec-filings"], { revalidate: 3600 });

export const loadDailyValuation = unstable_cache(async (ticker: string) => {
  const stored = await readTicker(ticker);
  const edgar = stored?.edgar_snapshot;
  const cik = edgar?.cik ?? stored?.cik;
  if (isStoredFund(stored) || !cik || !edgar || (edgar.reportingCurrency ?? "USD") !== "USD" || !canReviewValuation(ticker, edgar)) {
    return [];
  }
  const calculator = prepareValuationReview(ticker, edgar, null);
  if (calculator.financialQuarters().some(({ negativeOperatingIncome }) => negativeOperatingIncome)) return [];

  const history = await readCachedPrices(ticker);
  if (!history) return [];
  const start = `${Number(history.asOf.slice(0, 4)) - 11}-01-01`;
  // Foreign issuers can disclose quarterly financials on 6-Ks rather than 10-Qs.
  // prepareValuationReview maps only filings whose report date matches a usable
  // operating-income quarter, so unrelated 6-K announcements are ignored.
  const filings = await cachedFilings(cik, start, false, {
    includeForeignAnnual: true,
    includeSixK: true,
  });
  const daily = prepareValuationReview(ticker, edgar, history).dailyHistory(filings);
  const coveredDates = daily.flatMap(({ date, point }) => point ? [{ quarter: date }] : []);
  // Allow a partial first quarter within the minimum five-year window.
  const enoughHistory = valuationHistorySpanYears(coveredDates) >= 4.75 && coveredDates.length >= 1000;
  return enoughHistory ? daily : [];
}, ["daily-valuation-v1"], { revalidate: 300, tags: ["stock-valuations"] });

export const loadLatestDailyValuation = unstable_cache(async (ticker: string) => {
  const latest = (await loadDailyValuation(ticker)).findLast(({ point }) => point !== null);
  if (!latest?.point) return null;
  return { date: latest.date, multiple: latest.point.ev_nopat };
}, ["latest-daily-valuation"], { revalidate: 300, tags: ["stock-valuations"] });
