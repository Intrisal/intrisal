import type { QualitySummary } from "@/lib/fundamentalProjectionTypes";

const labels = {
  Growth: ["Revenue growth", "Three years without a revenue decline", "EPS kept pace with revenue"],
  Quality: ["Return on invested capital", "Gross margin stability", "Operating margin stability"],
  Cash: ["Positive free cash flow", "Free cash flow conversion"],
  Discipline: ["Stock-based compensation", "Three-year share count change"],
} as const;

export type BusinessQualityCheck = {
  group: keyof typeof labels | "Capital";
  notApplicable?: boolean;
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
  priorEnd?: string;
  investedCapital?: number;
  bank?: { roa: number; netInterestMargin: number; priorNetInterestMargin: number; cet1: number; equityAssets: number };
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
  check(1, annualChanges.length === 3 && annualChanges.every(Number.isFinite) ? annualChanges.every((value) => value >= 0) : null,
    annualChanges.length === 3 && annualChanges.every(Number.isFinite)
      ? annualChanges.filter((value) => value < 0).length + " declining fiscal years out of 3."
      : "Requires four consecutive annual revenue figures to check three year-over-year changes.");
  const comparableGrowth = Number.isFinite(revenueGrowth) && Number.isFinite(epsGrowth);
  const profitabilityRecovery = Number.isFinite(input.priorEps) && input.priorEps <= 0 && Number.isFinite(input.eps);
  if (profitabilityRecovery) {
    check(2, input.eps > 0, input.eps > 0
      ? "Diluted EPS turned positive after a nonpositive year."
      : "Diluted EPS must turn positive after a nonpositive year.");
  } else {
    check(2, comparableGrowth ? epsGrowth >= revenueGrowth : null, comparableGrowth
      ? pct(epsGrowth) + " diluted EPS growth vs. " + pct(revenueGrowth) + " revenue growth."
      : "Requires comparable diluted EPS and revenue.");
  }
  const validRoic = input.roic != null && Number.isFinite(input.roic);
  check(3, validRoic ? input.roic! >= 0.15 : null, validRoic ? pct(input.roic! * 100) + ". Target 15%."
    : "Requires operating income, tax data and positive invested capital.");
  const currentGross = input.grossMargins.find(({ date }) => date === input.end);
  if (!validRoic && input.investedCapital !== undefined && input.investedCapital <= 0) {
    rows[3] = { ...rows[3], notApplicable: true, detail: "Invested capital is nonpositive, so ROIC is not interpretable." };
  }
  const priorGross = input.grossMargins.find(({ date }) => date === input.priorEnd);
  check(4, currentGross && priorGross ? currentGross.value >= priorGross.value - 1 : null,
    currentGross && priorGross ? pct(currentGross.value) + " vs. " + pct(priorGross.value)
      + " a year ago. Within 1 percentage point or higher passes."
      : "Requires comparable gross margins for the latest period and a year earlier.");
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
    ? pct(dilution) + " over three years, adjusted for splits. Flat or lower passes."
      + (input.shareDates ? " Reported " + input.shareDates[1] + " and " + input.shareDates[0] + "." : "")
    : "Requires comparable split-adjusted shares outstanding near the latest fiscal period end and three years earlier.");
  if (!input.bank) return rows;

  const bank = input.bank;
  const bankCheck = (group: BusinessQualityCheck["group"], label: string, value: number,
    floor: number, explanation: string): BusinessQualityCheck => ({
    group, label, passed: Number.isFinite(value) ? value >= floor : null,
    detail: Number.isFinite(value) ? pct(value) + ". " + explanation : "Requires comparable reported bank financials.",
  });
  return [
    rows[0], rows[2],
    bankCheck("Quality", "Return on average assets", bank.roa, 1, "Target 1%."),
    {
      group: "Quality", label: "Net interest margin stability",
      passed: Number.isFinite(bank.netInterestMargin) && Number.isFinite(bank.priorNetInterestMargin)
        ? bank.netInterestMargin >= bank.priorNetInterestMargin - 0.25 : null,
      detail: Number.isFinite(bank.netInterestMargin) && Number.isFinite(bank.priorNetInterestMargin)
        ? pct(bank.netInterestMargin) + " vs. " + pct(bank.priorNetInterestMargin)
          + " a year ago. Within 0.25 percentage points or higher passes."
        : "Requires reported net interest margins for both periods.",
    },
    { ...rows[6], group: "Quality", label: "Positive net income",
      passed: hasIncome ? input.income > 0 : null,
      detail: hasIncome ? "Reported net income must be positive." : "Requires reported net income." },
    bankCheck("Capital", "Common Equity Tier 1 ratio", bank.cet1, 10, "Scorecard target 10%."),
    bankCheck("Capital", "Equity as a share of assets", bank.equityAssets, 6, "Scorecard target 6%."),
    rows[9],
  ];
}

export const BUSINESS_QUALITY_VERSION = 2;

export function summarizeBusinessQuality(checks: BusinessQualityCheck[], bank: boolean): QualitySummary {
  const evaluated = checks.filter(check => check.passed !== null);
  const applicable = checks.filter(check => !check.notApplicable).length;
  const groups = new Set(checks.filter(check => !check.notApplicable).map(check => check.group));
  return {
    version: BUSINESS_QUALITY_VERSION,
    kind: bank ? "bank" : "business",
    total: checks.length,
    applicable,
    evaluated: evaluated.length,
    passed: evaluated.filter(check => check.passed).length,
    missing: applicable - evaluated.length,
    scored: evaluated.length >= (bank ? 6 : 7) && [...groups].every(group => evaluated.some(check => check.group === group)),
  };
}
