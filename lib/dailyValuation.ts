import { recoverValuationInputs } from "@/lib/secSupplement";
import { unstable_cache } from "next/cache";
import { listFinancialFilings } from "@/lib/edgar";
import { DAY_MS } from "@/lib/fiscalQuarter";
import { isStoredFund, readCachedPrices, readMarketSessions, readTicker } from "@/lib/stockStore";
import { cacheStockValuation, valuationFilingsTag } from "@/lib/valuationCache";
import { valuationInputHash } from "@/lib/valuationAppend";
import { canReviewValuation, prepareValuationReview, type DailyValuation } from "@/lib/valuationReview";
import { asmlHistory } from "@/lib/asmlFundamentals";

export type DailyValuationHistory = {
  daily: DailyValuation[];
  unavailable?: { reason: string; breakDate?: string; availableSince?: string };
  /** Set when the multiple comes from a foreign filer's own currency and share basis. */
  basis?: { currency: string; frequency: "annual" | "quarterly"; note: string };
};
export type DailyValuationProjection = DailyValuationHistory & { filingHash?: string; sessionHash?: string };

const valuationBreakReasons: Record<string, string> = {
  "nonpositive NOPAT": "Trailing 12-month operating profit after tax was zero or negative.",
  "nonconsecutive operating quarters": "One or more quarterly operating income figures are missing.",
  "invalid NOPAT data": "One or more quarterly operating income figures are unusable.",
  "missing cash": "A reported cash balance is missing.",
  "missing debt": "A usable debt balance is missing.",
  "missing usable shares": "A usable shares outstanding figure is missing.",
  "missing usable closing price": "A usable closing price is missing.",
  "nonpositive or invalid EV": "Enterprise value was zero, negative, or could not be calculated.",
  "near-zero NOPAT": "Operating profit after tax was too close to zero for a meaningful multiple.",
  "missing tax rate": "A usable tax rate is missing from the filings.",
  "missing exchange rate": "A Federal Reserve exchange rate is missing.",
  "unverified share count": "The share count could not be matched to the listed security.",
  "outdated financial filing": "The financial filing was too old to use for that trading date.",
};

export function continuousDailyHistory(daily: DailyValuation[], latest: string, marketDates: string[], firstPriceDate: string, chartOnly = false): DailyValuationHistory {
  const last = daily.at(-1);
  if (!last || last.date !== latest) {
    return { daily: [], unavailable: { reason: "No quarterly financial filing matches the available trading history." } };
  }
  if (!last.point) {
    return { daily: [], unavailable: {
      reason: valuationBreakReasons[last.reason ?? ""] ?? "EV/NOPAT could not be calculated at the latest close.",
      breakDate: last.date,
    } };
  }

  let start = daily.length - 1;
  let marketIndex = marketDates.findLastIndex((date) => date < latest);
  let reason = daily[0].date === firstPriceDate
    ? "Stored closing prices do not extend far enough back."
    : "Earlier trading dates have no matching financial filing with four reported operating quarters.";
  let breakDate: string | undefined;
  while (start > 0) {
    const next = daily[start];
    const previous = daily[start - 1];
    while (marketIndex >= 0 && marketDates[marketIndex] >= next.date) marketIndex--;
    if (marketIndex >= 0 && marketDates[marketIndex] > previous.date) {
      reason = "A trading session is missing a closing price.";
      breakDate = marketDates[marketIndex];
      break;
    }
    if (Date.parse(next.date) - Date.parse(previous.date) > 7 * DAY_MS) {
      reason = "There is a gap of more than a week between stored closing prices.";
      break;
    }
    if (!previous.point) {
      reason = valuationBreakReasons[previous.reason ?? ""] ?? "EV/NOPAT could not be calculated for an earlier trading session.";
      breakDate = previous.date;
      break;
    }
    start--;
  }

  if (chartOnly) return { daily: daily.slice(start) };
  // Measure five calendar years independent of the number of trading sessions.
  const fiveYearsBefore = new Date(latest + "T00:00:00Z");
  fiveYearsBefore.setUTCFullYear(fiveYearsBefore.getUTCFullYear() - 5);
  const availableSince = daily[start].date;
  return Date.parse(availableSince) <= fiveYearsBefore.getTime()
    ? { daily: daily.slice(start) }
    : { daily: [], unavailable: { reason, breakDate, availableSince } };
}

export async function buildDailyValuationHistory(
  ticker: string, prices?: ReturnType<typeof readCachedPrices>,
  prior?: { asOf: string; daily: DailyValuationProjection }, chartOnly = false,
): Promise<DailyValuationProjection> {
  const stored = await readTicker(ticker);
  const edgar = stored?.edgar_snapshot && recoverValuationInputs(ticker, stored.edgar_snapshot);
  const cik = edgar?.cik ?? stored?.cik;
  if (isStoredFund(stored)) return { daily: [], unavailable: { reason: "EV/NOPAT history is unavailable for funds." } };
  if (!cik || !edgar) return { daily: [], unavailable: { reason: "Company financial filings are missing." } };
  if (edgar.reportingCurrency && edgar.reportingCurrency !== "USD") {
    return { daily: [], unavailable: {
      reason: `This company reports in ${edgar.reportingCurrency}. EV/NOPAT history currently supports USD financials.`,
    } };
  }
  if (!canReviewValuation(ticker, edgar)) return { daily: [], unavailable: { reason: "EV/NOPAT history is unavailable for this stock." } };
  if (edgar.operatingIncome.ends.length < 4) return { daily: [], unavailable: { reason: "Fewer than four quarters of operating income are available." } };
  const [history, marketDates] = await Promise.all([prices ?? readCachedPrices(ticker, true), readMarketSessions()]);
  if (!history?.dates.length) return { daily: [], unavailable: { reason: "Daily closing prices are missing." } };
  const start = `${Number(history.dates[0].slice(0, 4)) - 1}-01-01`;
  // Foreign issuers can disclose quarterly financials on 6-Ks rather than 10-Qs.
  // prepareValuationReview maps only filings whose report date matches a usable
  // operating-income quarter, so unrelated 6-K announcements are ignored.
  const readFilings = unstable_cache(listFinancialFilings, ["daily-valuation-sec-filings-v3", ticker, edgar.filingAccession ?? ""], {
    revalidate: 3600, tags: [valuationFilingsTag(ticker)],
  });
  const reports = ticker === "ASML" ? asmlHistory(edgar).asmlFilings : await readFilings(cik, start, false, {
    includeForeignAnnual: true,
    includeSixK: true,
  });
  const filings = [...reports, ...(edgar.exhibitFilings ?? [])];
  const filingHash = valuationInputHash(["normalized-tax-v1", edgar, filings]);
  const sessionHash = valuationInputHash(marketDates.filter(date => date <= history.asOf));
  const canAppend = prior && prior.daily.daily.length > 0 && prior.daily.filingHash === filingHash
    && prior.daily.sessionHash === valuationInputHash(marketDates.filter(date => date <= prior.asOf));
  const tail = prepareValuationReview(ticker, edgar, history).dailyHistory(filings, true, canAppend ? prior.asOf : undefined);
  const daily = canAppend ? [...prior.daily.daily, ...tail] : tail;
  return { ...continuousDailyHistory(daily, history.asOf, marketDates, history.dates[0], chartOnly), filingHash, sessionHash };
}

export const loadDailyValuationHistory = cacheStockValuation("daily-valuation-v8", buildDailyValuationHistory);

export async function loadDailyValuation(ticker: string, prices?: ReturnType<typeof readCachedPrices>) {
  return (await (prices ? buildDailyValuationHistory(ticker, prices) : loadDailyValuationHistory(ticker))).daily;
}

export const loadChartHistory = cacheStockValuation("valuation-chart-short-v1",
  (ticker: string) => buildDailyValuationHistory(ticker, undefined, undefined, true));
