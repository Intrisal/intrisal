import { CAPEX_CONCEPTS, loadCompanyFacts } from "@/lib/edgar";
import { readTicker, readCachedPrices, readIndexedFinancialFilings, readMarketSessions, isStoredFund } from "@/lib/stockStore";
import { sharesOnPriceBasis } from "@/lib/valuationReview";
import { supplementFilingDates, filingShares, displayValues, trailingFacts, type DisplayHistory } from "@/lib/displayValuation";
import { DAY_MS } from "@/lib/fiscalQuarter";

export async function loadDisplayValuation(ticker: string): Promise<DisplayHistory> {
  const result: DisplayHistory = { fcfYield: [], evGrossProfit: [] };
  const row = await readTicker(ticker);
  const company = row?.edgar_snapshot;
  if (!row || !company?.cik || isStoredFund(row) || company.periodFrequency === "annual"
    || (company.reportingCurrency ?? "USD") !== "USD" || ticker.endsWith(".TO")) return result;
  const [prices, indexed, facts, sessions] = await Promise.all([
    readCachedPrices(ticker, true), readIndexedFinancialFilings(ticker), loadCompanyFacts(company.cik), readMarketSessions(),
  ]);
  if (!prices?.rawCloses || prices.dates.at(-1) !== prices.asOf || prices.asOf < (sessions.at(-1) ?? "")) return result;
  const filings = supplementFilingDates(indexed, facts);
  // A missing filing index must never roll the current quote back to an older balance sheet.
  const latestQuarter = company.operatingIncome.ends.at(-1);
  if (!latestQuarter || !filings.some(f => f.date === latestQuarter && f.filed < prices.asOf)) return result;
  const shareHistory: Record<string, [string, number][]> = require("../data/shares-outstanding.json");
  const observations = shareHistory[ticker] ?? [];
  const basis = sharesOnPriceBasis(company, prices);
  const trailing = trailingFacts(facts, CAPEX_CONCEPTS, ticker);
  const timeline = filings.filter(f => f.date < f.filed && Number.isFinite(Date.parse(f.filed))).sort((a, b) => a.filed.localeCompare(b.filed));
  let next = 0;
  let period: typeof timeline[number] | undefined;
  let amounts: ReturnType<typeof trailing> | undefined;
  let previous = "";
  let cover: ReturnType<typeof filingShares> = null;
  const start = `${Number(prices.asOf.slice(0, 4)) - 11}-01-01`;
  const tradingDates = new Set(sessions);
  for (const [index, date] of prices.dates.entries()) {
    if (date < start || (sessions.length && date >= sessions[0] && !tradingDates.has(date))) continue;
    while (timeline[next]?.filed < date) {
      const filing = timeline[next++];
      if (!period || filing.date > period.date) period = filing;
    }
    if (!period) continue;
    const quarter = period.date;
    if (previous !== quarter) {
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
    // Preserve earlier observations across gaps, never fill missing sessions.
    if (fcf != null && values.fcfYield != null) {
      result.fcfYield.push({ date, quarter, value: values.fcfYield, amount: fcf });
    }
    if (grossProfit != null && values.evGrossProfit != null) {
      result.evGrossProfit.push({ date, quarter, value: values.evGrossProfit, amount: grossProfit });
    }
  }
  // Never present an earlier observation as the current multiple.
  if (result.fcfYield.at(-1)?.date !== prices.asOf) result.fcfYield = [];
  if (result.evGrossProfit.at(-1)?.date !== prices.asOf) result.evGrossProfit = [];
  return result;
}
