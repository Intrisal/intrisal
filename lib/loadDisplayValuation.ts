import { CAPEX_CONCEPTS, loadCompanyFacts, withPredecessorFacts } from "@/lib/edgar";
import { readTicker, readCachedPrices, readIndexedFinancialFilings, readMarketSessions, isStoredFund } from "@/lib/stockStore";
import { recoverValuationInputs } from "@/lib/secSupplement";
import { prepareValuationReview, sharesOnPriceBasis } from "@/lib/valuationReview";
import { continuousDisplayDays, supplementFilingDates, filingShares, displayValues, trailingFacts, type DisplayHistory } from "@/lib/displayValuation";
import { DAY_MS } from "@/lib/fiscalQuarter";
import { asmlHistory } from "@/lib/asmlFundamentals";

// These companies moved to a new SEC registrant, so their earlier cash flows are filed under the old one.
const PREDECESSOR_CIK: Record<string, number> = { BLK: 1364742, MRVL: 1058057 };

export async function loadDisplayValuation(ticker: string): Promise<DisplayHistory> {
  const result: DisplayHistory = { fcfYield: [], evGrossProfit: [] };
  const row = await readTicker(ticker);
  const company = row?.edgar_snapshot && recoverValuationInputs(ticker, row.edgar_snapshot);
  if (!row || !company?.cik || isStoredFund(row) || company.periodFrequency === "annual"
    || (company.reportingCurrency ?? "USD") !== "USD" || ticker.endsWith(".TO")) return result;
  const [cachedPrices, indexed, facts, cachedSessions] = await Promise.all([
    readCachedPrices(ticker, true), readIndexedFinancialFilings(ticker), ticker === "ASML" ? null
      : loadCompanyFacts(company.cik).then(current => PREDECESSOR_CIK[ticker] ? withPredecessorFacts(current, PREDECESSOR_CIK[ticker]) : current), readMarketSessions(),
  ]);
  const latestSession = cachedSessions.at(-1);
  const prices = latestSession && cachedPrices && cachedPrices.asOf < latestSession
    ? await readCachedPrices(ticker, true, latestSession) : cachedPrices;
  if (!prices?.rawCloses || prices.dates.at(-1) !== prices.asOf) return result;
  // The daily calendar cache can lag the hourly quote cache after a close.
  // A quote can also be older than the newest session. Value it at its own close,
  // as the EV/NOPAT and P/E charts do, and let the page show that date.
  const sessions = prices.asOf > (cachedSessions.at(-1) ?? "")
    ? await readMarketSessions(prices.asOf) : cachedSessions.filter(date => date <= prices.asOf);
  if (prices.asOf !== sessions.at(-1)) return result;
  const filings = facts ? supplementFilingDates(indexed, facts) : indexed;
  // A missing filing index must never roll the current quote back to an older balance sheet.
  // Some insurers and property companies have no operating income line, but still report cash flow.
  const quarters = [...new Set([...company.operatingIncome.ends, ...company.revenue.ends])].sort();
  const latestQuarter = (company.operatingIncome.ends.length ? company.operatingIncome : company.revenue).ends.at(-1);
  if (!latestQuarter || !filings.some(f => f.date === latestQuarter)) return result;
  // Use the same session, split basis and debt policy as EV/NOPAT.
  // Keep independent inputs where nonpositive NOPAT prevents a multiple.
  const review = prepareValuationReview(ticker, company, prices);
  const dailyEV = new Map(review.dailyHistory(filings, true).flatMap(({ date, point }) =>
    point ? [[date, point] as const] : []));
  const shareHistory: Record<string, [string, number][]> = require("../data/shares-outstanding.json");
  const observations = shareHistory[ticker] ?? [];
  const basis = sharesOnPriceBasis({ balances: company.balances, operatingIncome: { ends: quarters, values: [] } }, prices);
  const trailing = facts ? trailingFacts(facts, CAPEX_CONCEPTS, ticker) : asmlHistory(company).asmlTrailing;
  const timeline = filings.filter(f => f.date < f.filed && Number.isFinite(Date.parse(f.filed))).sort((a, b) => a.filed.localeCompare(b.filed));
  let next = 0;
  let period: typeof timeline[number] | undefined;
  let amounts: ReturnType<typeof trailing> | undefined;
  let previous = "";
  let cover: ReturnType<typeof filingShares> = null;
  const start = `${Number(prices.asOf.slice(0, 4)) - 11}-01-01`;
  const tradingDates = new Set(sessions);
  for (const [index, date] of prices.dates.entries()) {
    if (date < start || !tradingDates.has(date)) continue;
    while (timeline[next]?.filed < date) {
      const filing = timeline[next++];
      if (!period || filing.date > period.date) period = filing;
    }
    if (!period) continue;
    const quarter = period.date;
    // SEC can accept a report a day after the indexed date, so look again until its cash flow is public.
    if (previous !== quarter || (amounts?.fcf == null && Date.parse(date) - Date.parse(period.filed) <= 10 * DAY_MS)) {
      amounts = trailing(quarter, date);
      const stored = company.balances[quarter];
      cover = stored && stored.reportedShares == null && (stored.sharesEstimated || !stored.shares)
        ? filingShares(observations, quarter, period.filed) : null;
      previous = quarter;
    }
    const stored = company.balances[quarter];
    const balance = cover && stored ? { ...stored, reportedShares: cover.billions } : stored;
    const close = prices.rawCloses[index];
    const shares = cover?.billions ?? basis.shares.get(quarter);
    const marketCap = shares && close && close > 0 && Date.parse(date) - Date.parse(period.filed) <= 185 * DAY_MS
      ? close * shares * basis.factorAfter(cover?.asOf ?? quarter) / basis.factorAfter(date) : null;
    // KDP's pre-merger cash flows and prices have different share bases.
    const fcf = ticker === "KDP" && quarter < "2019-09-30" ? null : amounts?.fcf ?? null;
    const grossProfit = amounts?.grossProfit ?? null;
    const values = displayValues(balance, marketCap, fcf, grossProfit);
    if (fcf != null && values.fcfYield != null) {
      result.fcfYield.push({ date, quarter, value: values.fcfYield, amount: fcf });
    }
    const shared = dailyEV.get(date);
    const multiple = shared?.quarter === quarter && grossProfit != null && grossProfit > 0
      ? shared.ev / grossProfit : values.evGrossProfit;
    if (grossProfit != null && multiple != null && Number.isFinite(multiple)) {
      result.evGrossProfit.push({ date, quarter, value: multiple, amount: grossProfit,
        ...(shared?.quarter === quarter && (shared.debtEstimate || shared.sharesEstimated) ? { estimatedEV: true } : {}) });
    }
  }
  return {
    fcfYield: continuousDisplayDays(result.fcfYield, sessions, prices.asOf),
    evGrossProfit: continuousDisplayDays(result.evGrossProfit, sessions, prices.asOf),
  };
}
