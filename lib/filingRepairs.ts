import type { EdgarFundamentals } from "@/lib/edgar";

const SERIES = ["revenue", "operatingIncome", "dilutedEps", "basicEps", "freeCashFlow", "tax", "pretax"] as const;

/**
 * Some annual reports restate the year's quarters under calendar month ends, so a fiscal
 * quarter appears twice a few days apart. Keep the date that has a balance sheet.
 */
function withoutDuplicateQuarters<T extends EdgarFundamentals>(filing: T): T {
  const ends = [...new Set([...filing.revenue.ends, ...filing.operatingIncome.ends])].sort();
  const dropped = new Set<string>();
  // Amcor's 2025-04-29 8-K carries Berry Global's fiscal 2024 statements, not its own.
  // https://www.sec.gov/Archives/edgar/data/1748790/000110465925041417/
  if (filing.ticker === "AMCR") dropped.add("2024-09-28");
  for (let i = 1; i < ends.length; i++) {
    if (dropped.has(ends[i - 1]) || dropped.has(ends[i])) continue;
    if (Date.parse(ends[i]) - Date.parse(ends[i - 1]) > 10 * 86_400_000) continue;
    const [earlier, later] = [ends[i - 1], ends[i]].map((end) => filing.balances[end]?.cash != null);
    if (earlier !== later) dropped.add(earlier ? ends[i] : ends[i - 1]);
  }
  if (!dropped.size) return filing;
  const result = { ...filing, balances: Object.fromEntries(Object.entries(filing.balances).filter(([end]) => !dropped.has(end))) };
  for (const key of SERIES) {
    const series = result[key];
    if (!series) continue;
    const keep = series.ends.map((end) => !dropped.has(end));
    result[key] = { ...series, ends: series.ends.filter((_, i) => keep[i]), values: series.values.filter((_, i) => keep[i]) };
  }
  return result;
}

/** Some report covers state shares in thousands, leaving one quarter 1,000 times off its neighbours. */
function withShareScale<T extends EdgarFundamentals>(filing: T): T {
  const dates = Object.keys(filing.balances).filter((date) => (filing.balances[date].shares ?? 0) > 0).sort();
  const fixed: Record<string, number> = {};
  for (let i = 1; i < dates.length - 1; i++) {
    const [before, value, after] = [dates[i - 1], dates[i], dates[i + 1]].map((date) => filing.balances[date].shares!);
    for (const scale of [1000, 1 / 1000]) {
      const close = (other: number) => Math.abs(Math.log(value * scale / other)) < 0.1;
      if (close(before) && close(after)) fixed[dates[i]] = value * scale;
    }
  }
  if (!Object.keys(fixed).length) return filing;
  return { ...filing, balances: Object.fromEntries(Object.entries(filing.balances).map(([date, balance]) =>
    [date, fixed[date] == null ? balance : { ...balance, shares: fixed[date] }])) };
}

/** These issuers tag issued shares, including repurchased ones, as shares outstanding. */
const ISSUED_TAGGED_AS_OUTSTANDING = new Set(["BA", "CINF", "CRH", "DIS", "EG", "GL", "IP", "OTIS", "RSG", "TT", "TYL"]);

/**
 * Use the count on the report's cover page where the balance-sheet date was tagged with issued shares.
 * The covers before and after the quarter must agree, so a real issue or split is left alone.
 */
export function withOutstandingShares<T extends EdgarFundamentals>(filing: T, observations?: readonly [string, number][]): T {
  if (!ISSUED_TAGGED_AS_OUTSTANDING.has(filing.ticker)) return filing;
  const file: Record<string, [string, number][]> = observations ? {} : require("../data/shares-outstanding.json");
  const covers = [...(observations ?? file[filing.ticker] ?? [])];
  const { sharesOutstandingAsOf: asOf, sharesOutstandingBillions: latest } = filing;
  if (asOf && latest && !covers.some(([date]) => date >= asOf)) covers.push([asOf, latest * 1e9]);
  const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;
  const balances = Object.fromEntries(Object.entries(filing.balances).map(([end, balance]) => {
    const after = covers.find(([date]) => date > end && days(end, date) <= 75);
    const before = covers.findLast(([date]) => date < end && days(date, end) <= 100);
    const agree = after && before && Math.abs(Math.log(after[1] / before[1])) <= 0.05;
    const count = agree ? after[1] / 1e9 : null;
    return [end, count != null && balance.shares != null && balance.shares / count > 1.04
      ? { ...balance, shares: count, sharesEstimated: false } : balance];
  }));
  return { ...filing, balances };
}

/** Operating income, in billions, for quarters the tagged data leaves out. */
const FILED_OPERATING_INCOME: Record<string, Record<string, number>> = {
  // Total segment income, the basis of PPG's other quarters. Full year less nine months: 2.713 - 2.151 and 2.622 - 2.039.
  // 10-Ks 0000079879-25-000034 and 0000079879-26-000046, with the recast nine months in the September 2025 10-Q.
  PPG: { "2024-12-31": 0.562, "2025-12-31": 0.583 },
  // Pretax income plus interest expense, 2020 full year less nine months.
  VTR: { "2020-12-31": 0.18566 },
};

/** "Senior notes payable and other debt" where only the credit facility was tagged as debt. */
const FILED_DEBT: Record<string, Record<string, number>> = {
  VTR: {
    "2019-09-30": 12.053184, "2020-03-31": 14.172279, "2020-06-30": 12.530036, "2020-09-30": 12.047919,
    "2021-03-31": 11.759299, "2021-06-30": 11.761545, "2021-09-30": 12.078835, "2022-03-31": 12.413743,
    "2022-06-30": 12.32814, "2022-09-30": 12.210984, "2023-03-31": 12.342506, "2023-06-30": 13.35474,
    "2023-09-30": 13.388498,
  },
};

function withFiledFigures<T extends EdgarFundamentals>(filing: T): T {
  const income = FILED_OPERATING_INCOME[filing.ticker], debts = FILED_DEBT[filing.ticker];
  if (!income && !debts) return filing;
  const points = new Map(filing.operatingIncome.ends.map((end, i) => [end, filing.operatingIncome.values[i]]));
  for (const [end, value] of Object.entries(income ?? {})) {
    if (filing.revenue.ends.includes(end) && !points.has(end)) points.set(end, value);
  }
  const ends = [...points.keys()].sort();
  const balances = Object.fromEntries(Object.entries(filing.balances).map(([end, balance]) => {
    const debt = debts?.[end];
    return [end, debt != null && (balance.debt ?? 0) < debt / 2
      ? { ...balance, debt, debtStatus: "reported" as const, debtSource: "SEC balance sheet" } : balance];
  }));
  return { ...filing, balances, operatingIncome: { ...filing.operatingIncome, ends, values: ends.map((end) => points.get(end)!) } };
}

/** Correct known defects in filed data without changing anything that is already consistent. */
export function repairFiling<T extends EdgarFundamentals>(filing: T): T {
  return withFiledFigures(withOutstandingShares(withShareScale(withoutDuplicateQuarters(filing))));
}
