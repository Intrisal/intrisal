import { DAY_MS, isFiscalQuarterGap } from "@/lib/fiscalQuarter";

const labels = {
  Growth: ["Revenue growth", "Five years without a revenue decline", "EPS kept pace with revenue"],
  Quality: ["Return on invested capital", "Gross margin stability", "Operating margin stability"],
  Cash: ["Positive free cash flow", "Free cash flow conversion"],
  Discipline: ["Stock-based compensation", "Five-year share count change"],
} as const;

export type BusinessQualityCheck = {
  group: keyof typeof labels;
  label: string;
  passed: boolean | null;
  detail: string;
};

export function unavailableBusinessQuality(detail: string): BusinessQualityCheck[] {
  return (Object.keys(labels) as (keyof typeof labels)[]).flatMap((group) =>
    labels[group].map((label) => ({ group, label, passed: null, detail })));
}

type QualityInputs = {
  end: string;
  annual: boolean;
  currency: string;
  annualRevenue: number[];
  latestSales: number;
  priorSales: number;
  eps: number;
  priorEps: number;
  roic: number | null;
  grossMargins: { date: string; value: number }[];
  operating: number;
  priorOperating: number;
  income: number;
  cashFlow: number;
  stockComp: number;
  shares: number;
  priorShares: number;
  shareDates?: string[];
};

export function assessBusinessQuality(input: QualityInputs): BusinessQualityCheck[] {
  const rows = unavailableBusinessQuality("Required filing data unavailable.");
  function check(index: number, passed: boolean | null, detail: string) {
    rows[index] = { ...rows[index], passed, detail };
  }
  const pct = (value: number) => value.toFixed(1) + "%";
  const growth = (current: number, previous: number) => previous > 0 ? (current / previous - 1) * 100 : NaN;
  const revenueGrowth = growth(input.latestSales, input.priorSales);
  const epsGrowth = growth(input.eps, input.priorEps);
  const annualChanges = input.annualRevenue.slice(1).map((value, i) => growth(value, input.annualRevenue[i]));
  check(0, Number.isFinite(revenueGrowth) ? revenueGrowth >= 10 : null,
    Number.isFinite(revenueGrowth) ? pct(revenueGrowth) + " year over year. Target " + pct(10) + "." : "Requires comparable 12-month revenue for both years.");
  check(1, annualChanges.length === 5 && annualChanges.every(Number.isFinite) ? annualChanges.every((value) => value >= 0) : null,
    annualChanges.length === 5 && annualChanges.every(Number.isFinite)
      ? annualChanges.filter((value) => value < 0).length + " declining fiscal years out of 5."
      : "Requires six consecutive annual revenue figures to check five year-over-year changes.");
  const comparableGrowth = Number.isFinite(revenueGrowth) && Number.isFinite(epsGrowth);
  check(2, comparableGrowth ? epsGrowth >= revenueGrowth : null, comparableGrowth
    ? pct(epsGrowth) + " diluted EPS growth vs. " + pct(revenueGrowth) + " revenue growth."
    : "Requires comparable diluted EPS and revenue, with positive year-ago EPS.");
  const validRoic = input.roic != null && Number.isFinite(input.roic);
  check(3, validRoic ? input.roic! >= 0.15 : null, validRoic ? pct(input.roic! * 100) + ". Target 15%."
    : "Requires operating income, tax data and positive invested capital.");
  const currentGross = input.grossMargins.find(({ date }) => date === input.end);
  const relativeEnd = Date.parse(input.end);
  const history = input.grossMargins.filter(({ date }) => {
    const days = (relativeEnd - Date.parse(date)) / DAY_MS;
    return days > 0 && days <= 5 * 365.25 + 31;
  });
  const fullHistory = currentGross && history.length >= (input.annual ? 5 : 20)
    && [...history, currentGross].slice(1).every(({ date }, i) => {
      const gap = (Date.parse(date) - Date.parse(history[i].date)) / DAY_MS;
      return input.annual ? gap >= 345 && gap <= 385 : isFiscalQuarterGap(gap);
    });
  if (fullHistory && currentGross) {
    const values = history.map(({ value }) => value).sort((a, b) => a - b);
    const mid = Math.floor(values.length / 2);
    const median = values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
    check(4, currentGross.value >= median - 1, pct(currentGross.value) + " vs. " + pct(median)
      + " five-year median. Within 1 percentage point or higher passes.");
  } else {
    check(4, null, currentGross ? "Requires five years of continuous gross margin history."
      : "Gross profit or cost of revenue is unavailable for the latest period.");
  }
  const margin = input.latestSales > 0 ? input.operating / input.latestSales * 100 : NaN;
  const priorMargin = input.priorSales > 0 ? input.priorOperating / input.priorSales * 100 : NaN;
  const comparableMargins = Number.isFinite(margin) && Number.isFinite(priorMargin);
  check(5, comparableMargins ? margin >= priorMargin - 1 : null, comparableMargins
    ? pct(margin) + " vs. " + pct(priorMargin) + " a year ago. Within 1 percentage point or higher passes."
    : "Requires comparable operating income and revenue for both years.");
  const hasCash = Number.isFinite(input.cashFlow);
  const hasIncome = Number.isFinite(input.income);
  check(6, hasCash ? input.cashFlow > 0 : null, hasCash
    ? new Intl.NumberFormat("en-US", {
      style: "currency", currency: input.currency, notation: "compact", maximumFractionDigits: 2,
    }).format(input.cashFlow) + " over the latest 12 months. Must be positive."
    : "Requires operating cash flow and capital expenditures.");
  const conversion = hasCash && input.income > 0 ? input.cashFlow / input.income * 100 : NaN;
  check(7, hasCash && hasIncome ? Number.isFinite(conversion) && conversion >= 80 : null,
    Number.isFinite(conversion) ? pct(conversion) + " of net income. Target 80%."
      : hasCash && hasIncome ? "Net income must be positive to pass." : "Requires free cash flow and net income.");
  const sbc = input.latestSales > 0 && input.stockComp >= 0 ? input.stockComp / input.latestSales * 100 : NaN;
  check(8, Number.isFinite(sbc) ? sbc <= 5 : null, Number.isFinite(sbc)
    ? pct(sbc) + " of revenue. Target 5% or less." : "Requires reported stock-based compensation and revenue.");
  const dilution = input.shares > 0 ? growth(input.shares, input.priorShares) : NaN;
  check(9, Number.isFinite(dilution) ? dilution <= 0 : null, Number.isFinite(dilution)
    ? pct(dilution) + " over five years, adjusted for splits. Flat or lower passes."
      + (input.shareDates ? " Reported " + input.shareDates[1] + " and " + input.shareDates[0] + "." : "")
    : "Requires comparable split-adjusted shares outstanding near the latest fiscal period end and five years earlier.");
  return rows;
}
