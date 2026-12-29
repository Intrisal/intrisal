import type { CompanyFacts, FactPoint, EdgarFundamentals } from "./edgar";
import filingLines from "../data/valuation-filing-lines.json";
import { DAY_MS } from "./fiscalQuarter";

export type DisplayMetric = "fcfYield" | "evGrossProfit";
export type DisplayDay = { date: string; quarter: string; value: number; amount: number };
export type DisplayHistory = Record<DisplayMetric, DisplayDay[]>;

// Allow isolated filing gaps while requiring at least 80% of the
// roughly 250 trading closes per year and coverage in every quarter.
export function hasMedianCoverage(days: readonly { date: string }[], years: number) {
  const end = Date.parse(days.at(-1)?.date ?? "");
  const quarters = new Set<number>();
  let count = 0;
  for (const day of days) {
    const age = (end - Date.parse(day.date)) / DAY_MS;
    if (age <= 0 || age > years * 365.25) continue;
    quarters.add(Math.ceil(age * 4 / 365.25));
    count++;
  }
  return count >= years * 200 && quarters.size === years * 4;
}

export function valuationColors(yieldMetric: boolean) {
  return yieldMetric ? { above: "below", below: "above" } as const : { above: "above", below: "below" } as const;
}

export function displayComparison(value: number, median: number, yieldMetric: boolean) {
  const usePoints = yieldMetric && median <= 0;
  const difference = usePoints ? value - median : (value / median - 1) * 100;
  const colors = valuationColors(yieldMetric);
  return { difference, unit: usePoints ? " pp" : "%", side: difference > 0 ? colors.above : difference < 0 ? colors.below : "fair" };
}

export function displayValues(
  balance: EdgarFundamentals["balances"][string] | undefined,
  marketCap: number | null,
  fcf: number | null,
  grossProfit: number | null,
) {
  const empty = { fcfYield: null, evGrossProfit: null };
  if (!balance || marketCap == null || !Number.isFinite(marketCap) || marketCap <= 0
    || (balance.sharesEstimated && balance.reportedShares == null)) return empty;
  const debt = balance.debtStatus === "confirmed_zero" ? 0
    : balance.debtStatus === "unknown" ? null : balance.debt;
  const ev = debt != null && debt >= 0 && balance.cash != null && !balance.debtSource?.startsWith("SEC period only ")
    ? marketCap + debt - balance.cash - (balance.sti ?? 0) : null;
  const yieldValue = fcf == null ? null : 100 * fcf / marketCap;
  const grossMultiple = grossProfit != null && grossProfit > 0 && ev != null && ev > 0 ? ev / grossProfit : null;
  return {
    fcfYield: Number.isFinite(yieldValue) ? yieldValue : null,
    evGrossProfit: Number.isFinite(grossMultiple) ? grossMultiple : null,
  };
}

// Company Facts includes comparative columns. Use only the most recent
// period in each original report, with a matching cash-flow statement.
export function supplementFilingDates(indexed: { date: string; filed: string }[], facts: CompanyFacts) {
  const reports = new Map<string, { date: string; filed: string }>();
  const gaap = facts.facts?.["us-gaap"];
  for (const row of gaap?.NetCashProvidedByUsedInOperatingActivities?.units?.USD ?? []) {
    if (!row.accn || !row.filed || !row.start || !["10-K", "10-Q"].includes(row.form ?? "")
      || row.end >= row.filed || Date.parse(row.filed) - Date.parse(row.end) > 100 * DAY_MS) continue;
    const prior = reports.get(row.accn);
    if (!prior || prior.date < row.end) reports.set(row.accn, { date: row.end, filed: row.filed });
  }
  const known = new Set(indexed.map(f => f.date));
  const additions = [...reports.values()].filter(f => !known.has(f.date));
  return [...indexed, ...additions];
}

// SEC cover pages may report several common classes. The filing backfill
// sums distinct class contexts and rejects conflicting totals. Bind the
// observation to its own report and apply splits from the observation date.
export function filingShares(
  observations: readonly [string, number][], quarter: string, filed: string,
) {
  const point = observations.find(([date, count]) => date >= quarter && date <= filed
    && Date.parse(date) - Date.parse(quarter) <= 75 * DAY_MS && Number.isSafeInteger(count) && count > 0);
  return point ? { asOf: point[0], billions: point[1] / 1e9 } : null;
}

// Only combine matching fiscal periods that were public before this trading close.
export function trailingFacts(facts: CompanyFacts, capexTags: readonly string[], ticker = "") {
  const gaap = facts.facts?.["us-gaap"];
  // These issuer filing tables contain information absent from SEC Company Facts.
  // Airbnb reconciles purchases of property and equipment to cash flow.
  // Thermo Fisher discloses separate product and service costs in XBRL dimensions.
  const statements = filingLines.filter(row => row.symbol === ticker);
  function concept(tag: string, extra: FactPoint[] = []) {
    const observations = [...(gaap?.[tag]?.units?.USD ?? []), ...extra].filter(p =>
      p.start && p.filed && p.filed > p.end && Number.isFinite(p.val) && /^10-[QK](\/A)?$/.test(p.form ?? ""));
    const byEnd = new Map<string, FactPoint[]>();
    for (const point of observations.sort((a, b) => a.filed!.localeCompare(b.filed!))) {
      const rows = byEnd.get(point.end) ?? [];
      rows.push(point);
      byEnd.set(point.end, rows);
    }
    return (end: string, date: string) => {
      const reported = (period: string) => (byEnd.get(period) ?? []).filter(p => p.filed! < date);
      const days = (start: string, finish: string) => (Date.parse(finish) - Date.parse(start)) / DAY_MS + 1;
      const annual = (p: FactPoint) => days(p.start!, p.end) >= 350 && days(p.start!, p.end) <= 380;
      const current = reported(end);
      const year = current.findLast(annual);
      if (year) return year.val;
      // Annual + YTD - prior YTD. Some filings omit the comparative
      // column, so also look in the original prior-year filing. Match
      // fiscal lengths to avoid mixing a standalone Q2 with six months.
      for (const ytd of current.reverse()) {
        const priorEnd = new Date(Date.parse(ytd.start!) - DAY_MS).toISOString().slice(0, 10);
        const prior = reported(priorEnd).findLast(annual);
        if (!prior) continue;
        const duration = days(ytd.start!, end);
        const comparative = observations.findLast(p => p.start === prior.start && p.filed! <= ytd.filed!
          && Math.abs(days(prior.start!, p.end) - duration) <= 7
          && days(p.end, end) >= 351 && days(p.end, end) <= 381);
        if (comparative) return prior.val + ytd.val - comparative.val;
      }
      // Build a year from consecutive standalone quarters. A 10-K
      // usually gives only the full year, so isolate Q4 by subtracting
      // the nine months already disclosed on the same fiscal basis.
      let total = 0;
      let cursor = end;
      for (let i = 0; i < 4; i++) {
        const rows = reported(cursor);
        const q = rows.findLast(p => days(p.start!, cursor) >= 75 && days(p.start!, cursor) <= 105);
        if (q) {
          total += q.val;
          cursor = new Date(Date.parse(q.start!) - DAY_MS).toISOString().slice(0, 10);
          continue;
        }
        const full = rows.findLast(annual);
        if (!full) return null;
        const nineMonths = observations.findLast(p => p.start === full.start && p.filed! <= full.filed!
          && days(p.start!, p.end) >= 255 && days(p.start!, p.end) <= 290
          && days(p.end, cursor) >= 76 && days(p.end, cursor) <= 106);
        if (!nineMonths) return null;
        total += full.val - nineMonths.val;
        cursor = nineMonths.end;
      }
      return days(cursor, end) >= 351 && days(cursor, end) <= 381 ? total : null;
    };
  }
  const cash = concept("NetCashProvidedByUsedInOperatingActivities");
  const spending = capexTags.map(tag => concept(tag));
  const disclosedCapex = concept("FilingCapex", statements.flatMap(row =>
    row.capex == null ? [] : [{ ...row, val: row.capex }]));
  const disclosedGross = concept("FilingGross", statements.flatMap(row =>
    row.gross == null ? [] : [{ ...row, val: row.gross }]));
  if (ticker === "ADP") spending.push(concept("PaymentsToAcquireOtherPropertyPlantAndEquipment"));
  const gross = concept("GrossProfit");
  const sales = ["RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues", "SalesRevenueNet"].map(tag => concept(tag));
  // These issuers present this line as their full cost of revenue,
  // with depreciation separately reported in operating expenses.
  const costs = ["CostOfRevenue", "CostOfGoodsAndServicesSold", "CostOfSales"].map(tag => concept(tag));
  if (["CTSH", "DASH", "EFX", "GDDY", "IONQ", "IQV", "IRM", "LIN", "UBER"].includes(ticker)) {
    costs.push(concept("CostOfGoodsAndServiceExcludingDepreciationDepletionAndAmortization"));
  }
  const goods = concept("CostOfGoodsSold");
  const services = concept("CostOfServices");
  const goodsSales = concept("SalesRevenueGoodsNet");
  const serviceSales = concept("SalesRevenueServicesNet");
  return (end: string, date: string) => {
    const first = (sources: typeof spending) => sources.map(source => source(end, date)).find(v => v != null);
    const cfo = cash(end, date);
    const capex = first(spending) ?? disclosedCapex(end, date);
    const productRevenue = goodsSales(end, date);
    const serviceRevenue = serviceSales(end, date);
    const revenue = first(sales) ?? (productRevenue != null && serviceRevenue != null ? productRevenue + serviceRevenue : null);
    const productCost = goods(end, date);
    const serviceCost = services(end, date);
    const separateCosts = productCost != null && serviceCost != null ? productCost + serviceCost : null;
    const cost = first(costs) ?? separateCosts
      ?? (serviceRevenue == null && serviceCost == null ? productCost : null);
    const profit = gross(end, date) ?? disclosedGross(end, date) ?? (revenue != null && cost != null ? revenue - cost : null);
    return {
      fcf: cfo != null && capex != null ? (cfo - Math.abs(capex)) / 1e9 : null,
      grossProfit: profit != null && profit > 0 ? profit / 1e9 : null,
    };
  };
}
