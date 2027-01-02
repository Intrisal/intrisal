import type { CompanyFacts, FactPoint, EdgarFundamentals } from "./edgar";
import recoveredFilings from "../data/valuation-sec-filings.json" with { type: "json" };
import filingLines from "../data/valuation-filing-lines.json" with { type: "json" };
import spendingLines from "../data/capital-spending-lines.json" with { type: "json" };
import { DAY_MS } from "@/lib/fiscalQuarter";

export type DisplayMetric = "fcfYield" | "evGrossProfit";
export type DisplayDay = { date: string; quarter: string; value: number; amount: number; estimatedEV?: boolean };
export type DisplayHistory = Record<DisplayMetric, DisplayDay[]>;

// Keep only the run ending at the current close. Missing inputs and missing
// prices both omit a session, independently for each metric.
export function continuousDisplayDays(days: DisplayDay[], sessions: readonly string[], asOf: string) {
  if (days.at(-1)?.date !== asOf || sessions.at(-1) !== asOf) return [];
  let session = sessions.length - 1;
  let start = days.length - 1;
  while (start > 0 && session > 0) {
    const prior = days[start - 1].date;
    if (sessions[session - 1] !== prior) break;
    if (Date.parse(days[start].date) - Date.parse(prior) > 7 * DAY_MS) break;
    start--;
    session--;
  }
  return days.slice(start);
}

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

export const FAIR_VALUE_PERCENT = 10;

export function displayComparison(value: number, median: number, yieldMetric: boolean) {
  const usePoints = yieldMetric && median <= 0;
  const difference = usePoints ? value - median : (value / median - 1) * 100;
  const colors = valuationColors(yieldMetric);
  const percent = usePoints ? 0 : Number(difference.toFixed(10));
  const side = percent > FAIR_VALUE_PERCENT ? colors.above : percent < -FAIR_VALUE_PERCENT ? colors.below : "fair";
  return { difference, unit: usePoints ? " pp" : "%", side };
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
function splitOperatingCashFlows(facts: CompanyFacts) {
  const gaap = facts.facts?.["us-gaap"];
  const totals = gaap?.NetCashProvidedByUsedInOperatingActivities?.units?.USD ?? [];
  const combined: FactPoint[] = [];
  const discontinued = gaap?.CashProvidedByUsedInOperatingActivitiesDiscontinuedOperations?.units?.USD ?? [];
  for (const row of gaap?.NetCashProvidedByUsedInOperatingActivitiesContinuingOperations?.units?.USD ?? []) {
    const matches = (p: FactPoint) => p.accn === row.accn && p.start === row.start && p.end === row.end && p.filed === row.filed;
    if (!row.accn || totals.some(matches)) continue;
    const parts = discontinued.filter(matches);
    if (parts.length === 1) combined.push({ ...row, val: row.val + parts[0].val });
  }
  return combined;
}

export function supplementFilingDates(indexed: { date: string; filed: string }[], facts: CompanyFacts) {
  const reports = new Map<string, { date: string; filed: string }>();
  const totals = facts.facts?.["us-gaap"]?.NetCashProvidedByUsedInOperatingActivities?.units?.USD ?? [];
  for (const row of [...totals, ...splitOperatingCashFlows(facts)]) {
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

/**
 * Capital spending under the lines the issuer's own cash-flow statement uses. Each option lists the
 * lines that make up the total; "?" marks a line that only some reports show. An issuer that changed
 * its tags has one option per layout, and every report uses the first option it fully matches.
 */
export function statementSpending(rows: (tag: string) => FactPoint[], options: readonly (readonly string[])[]) {
  const key = (p: FactPoint) => [p.accn, p.start, p.end, p.filed].join("|");
  const result = new Map<string, FactPoint>();
  for (const option of options) {
    const lines = option.map(tag => new Map(rows(tag.replace("?", "")).map(p => [key(p), p])));
    for (const [id, first] of lines[0]) {
      if (result.has(id)) continue;
      const parts = lines.map(line => line.get(id));
      if (parts.some((part, i) => !part && !option[i].endsWith("?"))) continue;
      result.set(id, { ...first, val: parts.reduce((sum, part) => sum + (part?.val ?? 0), 0) });
    }
  }
  return [...result.values()];
}

type Recovered = { ticker: string; accn: string; end: string; filed: string; form: string; rows: { tag: string; start: string; val: number }[] };

/** SEC's facts for one tag, plus the same tag from filings that Company Facts is missing. */
function usdRows(facts: CompanyFacts, ticker: string, tag: string): FactPoint[] {
  const filed = facts.facts?.["us-gaap"]?.[tag]?.units?.USD ?? [];
  const missing = (recoveredFilings as Recovered[]).filter(report => report.ticker === ticker);
  return [...filed, ...missing.flatMap(({ rows, accn, end, filed: date, form }) => rows
    .filter(row => row.tag === tag && !filed.some(p => p.accn === accn && p.start === row.start && p.end === end))
    .map(row => ({ accn, end, filed: date, form, start: row.start, val: row.val })))];
}

/**
 * Capital spending from the issuer's own statement, where the standard tags miss it or hold another
 * amount. Lines SEC Company Facts leaves out are read from the filing by backfill-capital-spending.mjs.
 */
export function issuerCapitalSpending(facts: CompanyFacts, ticker: string): { points: FactPoint[]; replacesTags: boolean } {
  const options = (spendingLines as Record<string, string[][]>)[ticker];
  const disclosed = filingLines.flatMap(row => row.symbol === ticker && row.capex != null ? [{ ...row, val: row.capex }] : []);
  const tagged = options ? statementSpending(tag => usdRows(facts, ticker, tag), options) : [];
  return { points: [...disclosed, ...tagged.filter(p => !disclosed.some(row => row.accn === p.accn && row.end === p.end && row.start === p.start))],
    replacesTags: options != null };
}

// Only combine matching fiscal periods that were public before this trading close.
export function trailingFacts(facts: CompanyFacts, capexTags: readonly string[], ticker = "") {
  const gaap = facts.facts?.["us-gaap"];
  // These issuer filing tables contain information absent from SEC Company Facts.
  // Airbnb reconciles purchases of property and equipment to cash flow.
  // Thermo Fisher discloses separate product and service costs in XBRL dimensions.
  const statements = filingLines.filter(row => row.symbol === ticker);
  function concept(tag: string, extra: FactPoint[] = []) {
    const observations = [...usdRows(facts, ticker, tag), ...extra].filter(p =>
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
  const cash = concept("NetCashProvidedByUsedInOperatingActivities", splitOperatingCashFlows(facts));
  const issuerSpending = issuerCapitalSpending(facts, ticker);
  const spending = [concept("StatementCapex", issuerSpending.points),
    ...(issuerSpending.replacesTags ? [] : capexTags).map(tag => concept(tag))];
  const disclosedGross = concept("FilingGross", statements.flatMap(row =>
    row.gross == null ? [] : [{ ...row, val: row.gross }]));
  // Use alternate tags only where the cash-flow statement identifies
  // the line as the issuer's complete capital spending.
  if (["ADP", "LLY"].includes(ticker)) spending.push(concept("PaymentsToAcquireOtherPropertyPlantAndEquipment"));
  if (["VZ", "ROP", "HOOD", "INCY"].includes(ticker)) spending.push(concept("PaymentsToAcquireOtherProductiveAssets"));
  // These issuers changed tags between their annual and interim reports.
  // Only bridge non-overlapping periods, after trying each tag on its own.
  if (["TT", "SOFI", "MKC", "CRH", "BAX"].includes(ticker)) {
    const alternate = ticker === "BAX" ? "PaymentsToAcquireOtherProductiveAssets" : "PaymentsToAcquirePropertyPlantAndEquipment";
    const productive = gaap?.PaymentsToAcquireProductiveAssets?.units?.USD ?? [];
    const additional = (gaap?.[alternate]?.units?.USD ?? []).filter(p =>
      !productive.some(other => other.start === p.start && other.end === p.end && other.filed === p.filed));
    spending.push(concept("PaymentsToAcquireProductiveAssets", additional));
  }
  const gross = concept("GrossProfit");
  // A revenue tag change can strand the prior annual total (AMZN Q3
  // 2018). Bridge only when the comparative YTD agrees as of filing.
  const contractTag = "RevenueFromContractWithCustomerExcludingAssessedTax";
  const contracts = gaap?.[contractTag]?.units?.USD ?? [];
  const priorSales: FactPoint[] = [];
  for (const tag of ["SalesRevenueNet", "Revenues"]) {
    const legacy = gaap?.[tag]?.units?.USD ?? [];
    for (const year of legacy) {
      if (!year.start || !year.filed || year.form !== "10-K" || year.end >= year.filed
        || contracts.some(p => p.end === year.end && p.start === year.start && p.filed! <= year.filed!)) continue;
      const match = contracts.filter(p => p.form === "10-Q").sort((a, b) => a.filed!.localeCompare(b.filed!)).find(p => p.start === year.start && p.end < year.end && p.filed! > year.filed!
        && legacy.some(old => old.start === p.start && old.end === p.end && old.val === p.val && old.filed! <= p.filed!));
      if (match) priorSales.push({ ...year, filed: match.filed });
    }
  }
  const sales = [
    concept(contractTag, priorSales),
    concept("Revenues"),
    concept("SalesRevenueNet"),
  ];
  // These issuers present this line as their full cost of revenue,
  // with depreciation separately reported in operating expenses.
  const costs = ["CostOfRevenue", "CostOfGoodsAndServicesSold", "CostOfSales"].map(tag => concept(tag));
  if (["BALL", "CASY", "CTSH", "DASH", "EFX", "EXPE", "GDDY", "HWM", "IONQ",
    "IQV", "IRM", "KMI", "KR", "LIN", "MSCI", "NEM", "UBER"].includes(ticker)) {
    costs.push(concept("CostOfGoodsAndServiceExcludingDepreciationDepletionAndAmortization"));
  }
  const goods = concept("CostOfGoodsSold");
  const services = concept("CostOfServices");
  const goodsSales = concept("SalesRevenueGoodsNet");
  const serviceSales = concept("SalesRevenueServicesNet");
  return (end: string, date: string) => {
    const first = (sources: typeof spending) => sources.map(source => source(end, date)).find(v => v != null);
    const cfo = cash(end, date);
    const capex = first(spending);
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
