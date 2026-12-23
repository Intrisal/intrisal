import { isFiscalQuarterGap } from "@/lib/fiscalQuarter";

type Amounts = Map<string, number>;
type Series = { ends: string[]; values: number[] };
export type CapitalMetrics = Partial<Record<"roe" | "roa", Series>>;

// Use the company's own history for tax outliers, never future periods.
// Only non-overlapping fiscal years contribute. Retain normal current rates.
export function normalizedRate(ends: string[], index: number, tax: Amounts, pretax: Amounts, annual = false) {
  const step = annual ? 1 : 4;
  const rates: number[] = [];
  let current: number | null = null;
  for (let i = index; i >= step - 1 && i > index - 3 * step; i -= step) {
    const dates = ends.slice(i - step + 1, i + 1);
    if (i !== index && !yearGap(ends[i], ends[i + step])) break;
    if (!annual && dates.slice(1).some((d,j) => !quarterGap(dates[j],d))) continue;
    const income = total(dates, pretax);
    const rate = income > 0 ? total(dates, tax) / income : NaN;
    if (!Number.isFinite(rate)) continue;
    if (i === index) current = rate;
    if (rate >= 0 && rate <= .5) rates.push(rate);
  }
  if (current == null) return null;
  rates.sort((a,b) => a-b);
  const median = rates.length === 3 ? rates[1] : rates.length === 2 ? (rates[0]+rates[1])/2 : null;
  if (median != null && (current < 0 || current > .5 || (rates.length === 3 && Math.abs(current-median) > .15))) return median;
  return Math.min(.5, Math.max(0, current));
}
function total(dates: string[], amounts: Amounts) {
  return dates.reduce((s,d) => s + (amounts.get(d) ?? NaN), 0);
}
const days = (a:string,b:string) => (Date.parse(b)-Date.parse(a))/86400000;
const quarterGap = (a:string,b:string) => isFiscalQuarterGap(days(a,b));
const yearGap = (a:string,b:string) => days(a,b)>=345 && days(a,b)<=385;

export function operatingCash(cash: number, sales: number) {
  return sales > 0 && Number.isFinite(sales) ? Math.min(Math.max(0,cash), sales * .02) : 0;
}

export function capitalMetrics(ends: string[], annual: boolean, financial: boolean,
  income: Amounts, equity: Amounts, assets: Amounts) {
  if (!financial) return {};
  const step = annual ? 1 : 4;
  const result: CapitalMetrics = {};
  const put = (key: keyof CapitalMetrics, end:string, value:number) => {
    if (!Number.isFinite(value)) return;
    const series = result[key] ??= { ends: [], values: [] };
    const last = series.ends.at(-1);
    if (last && !(annual ? yearGap : quarterGap)(last,end)) {
      series.ends.length = series.values.length = 0;
    }
    series.ends.push(end);
    series.values.push(value * 100);
  };
  for (let i=step; i<ends.length; i++) {
    const end = ends[i], start = ends[i-step];
    const period = ends.slice(i-step+1,i+1);
    if (!yearGap(start,end) || (!annual && period.some((d,j)=>!quarterGap(ends[i-step+j],d)))) continue;
    for (const [key,balances] of [["roe",equity],["roa",assets]] as const) {
      const a = balances.get(start), b = balances.get(end);
      if (a && b && a>0 && b>0) put(key,end,total(period,income)/((a+b)/2));
    }
  }
  return result;
}

// Recover the parent portion only when both consolidated and minority values
// are reported for the same period. Never overwrite a direct disclosure.
export function parentAmounts(direct: Amounts, consolidated: Amounts, minority: Amounts) {
  const result = new Map(direct);
  for (const [end, total] of consolidated) {
    const other = minority.get(end);
    if (!result.has(end) && other != null && Number.isFinite(total - other)) result.set(end, total - other);
  }
  return result;
}
