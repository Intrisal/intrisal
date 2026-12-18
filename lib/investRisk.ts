import { DAY_MS, isFiscalQuarterGap } from "@/lib/fiscalQuarter";
import type { InvestSuggestion } from "@/lib/investSuggestions";
import type { MuseTag } from "@/lib/museDisruption";
import { riskSignalRule, signalWithRiskOutlook, stockSignalRank } from "@/lib/stockSignal";
import type { StrongBuyRow } from "@/lib/strongBuys";

export type Outlook = Pick<MuseTag, "business_model_risk" | "cyclicality" | "cycle_position" | "tagged_date">;
export type Quarter = {
  quarter: string;
  reporting_currency: string;
  revenue: number | null;
  operating_income: number | null;
};

function dayTime(date: string | undefined) {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN;
  const time = Date.parse(date);
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(date) ? time : NaN;
}

export function recentDate(date: string | undefined, now: number, days: number) {
  const time = dayTime(date);
  return time <= now && now - time < (days + 1) * DAY_MS;
}

/**
 * Newest first. Compare each of the last four fiscal quarters to its year-ago
 * counterpart, so holidays and other predictable seasonal peaks aren't shocks.
 * Margin changes use points of sales, never percentage changes off zero earnings.
 * Missing inputs are not zeroes and a gap cannot be bridged with an older report.
 */
export function quarterlyRisk(quarters: Quarter[]) {
  if (quarters.length !== 8 || !quarters[0].reporting_currency) return null;
  const periods: { time: number; revenue: number; margin: number }[] = [];
  let income = 0;
  for (const { quarter, reporting_currency, revenue, operating_income } of quarters) {
    const time = dayTime(quarter);
    if (!Number.isFinite(time) || reporting_currency !== quarters[0].reporting_currency ||
        revenue == null || !Number.isFinite(revenue) || revenue <= 0 ||
        operating_income == null || !Number.isFinite(operating_income)) return null;
    const newer = periods.at(-1);
    if (newer && !isFiscalQuarterGap((newer.time - time) / DAY_MS)) return null;
    if (periods.length < 4) income += operating_income;
    periods.push({ time, revenue, margin: 100 * operating_income / revenue });
  }
  const growth: number[] = [];
  let marginMove = 0;
  for (let i = 0; i < 4; i++) {
    const current = periods[i];
    const prior = periods[i + 4];
    if (Math.abs((current.time - prior.time) / DAY_MS - 365.25) > 16) return null;
    growth.push(100 * (current.revenue / prior.revenue - 1));
    marginMove = Math.max(marginMove, Math.abs(current.margin - prior.margin));
  }
  const low = Math.min(...growth);
  const high = Math.max(...growth);
  if (![marginMove, low, high, income].every(Number.isFinite)) return null;

  // Policy thresholds, not return forecasts. Steady allows a 10-point spread
  // in YoY revenue growth, a 3-point YoY margin move and a 5% revenue decline.
  // Balanced allows 2x, Growth 4x, Aggressive anything larger. Round only to
  // remove floating-point noise at the boundaries. Losses rule out bands 1–2.
  const revenueStress = Math.max((high - low) / 10, -low / 5);
  const marginStress = marginMove / 3;
  const stress = Number(Math.max(revenueStress, marginStress).toFixed(8));
  const band = Math.max(stress <= 1 ? 1 : stress <= 2 ? 2 : stress <= 4 ? 3 : 4, income <= 0 ? 3 : 1);
  let reason = `Quarterly revenue growth ranged from ${low.toFixed(1)}% to ${high.toFixed(1)}% year over year.`;
  if (income <= 0) reason = "No operating profit over the last four quarters.";
  else if (marginStress > revenueStress) {
    reason = `Quarterly operating margin moved by up to ${marginMove.toFixed(1)} points year over year.`;
  } else if (low.toFixed(1) === high.toFixed(1)) {
    reason = `Quarterly revenue growth held near ${low.toFixed(1)}% year over year.`;
  }
  return { end: quarters[0].quarter, band, reason };
}

type Financials = NonNullable<ReturnType<typeof quarterlyRisk>>;

// Floors are independent: a benign assessment cannot offset volatile results,
// and stable past results cannot cancel business-model or economic cycle risk.
const business = {
  "very-low": ["Very Low", 1], low: ["Low", 1], med: ["Medium", 3], high: ["High", 4],
} as const;
const cycles = { low: ["Low", 1], med: ["Moderate", 2], high: ["High", 4] } as const;

export function assessRisk(tag: Outlook, financials: Financials, now: number) {
  const risk = tag.business_model_risk;
  const cycle = tag.cyclicality;
  if (!risk || risk === "insufficient-data" || !Object.hasOwn(business, risk) ||
      cycle === "insufficient-data" || !Object.hasOwn(cycles, cycle) ||
      !recentDate(tag.tagged_date, now, 135) || !recentDate(financials.end, now, 180)) return null;
  const [businessRisk, riskFloor] = business[risk];
  const [cyclicality, cycleFloor] = cycles[cycle];
  const band = Math.max(financials.band, riskFloor, cycleFloor);
  const rule = riskSignalRule(tag);
  let reason = financials.reason;
  if (rule === "cap-at-buy") {
    reason = tag.cycle_position === "entering_downturn"
      ? "High cyclicality, with signs of a downturn."
      : "High cyclicality, with operating income near its historical peak.";
  }
  return { band, businessRisk, cyclicality, reason, rule };
}

export type Assessment = NonNullable<ReturnType<typeof assessRisk>> & { issuer: string };

/** Exact bands only. The market-wide assessments also include Sells for peer comparisons. */
export function selectSuggestions(
  rows: StrongBuyRow[], assessments: Record<string, Assessment>, tier: number, now: number,
) {
  const candidates = rows.flatMap(row => {
    const { ticker, price, revenueGrowth, gap, marketCapBillions } = row;
    const risk = assessments[ticker];
    if (!risk || risk.band !== tier || row.signalRuleVersion !== 2 || row.caution !== false ||
        gap == null || !Number.isFinite(gap) || revenueGrowth == null || !Number.isFinite(revenueGrowth) ||
        marketCapBillions == null || !Number.isFinite(marketCapBillions) || marketCapBillions < 1 ||
        !recentDate(row.priceAsOf, now, 7) || price == null || !Number.isFinite(price) || price <= 0) return [];
    const signal = signalWithRiskOutlook(row.signal, risk.rule);
    const rank = stockSignalRank(signal);
    if (rank === null || signal === "Sell") return [];
    const { issuer, businessRisk, cyclicality, reason, band } = risk;
    const suggestion: InvestSuggestion = { ticker, signal, reason, businessRisk, cyclicality, band };
    return [{ suggestion, issuer, rank, sector: row.sector, industry: row.industry, gap, growth: revenueGrowth }];
  }).sort((a, b) => a.rank - b.rank || a.gap - b.gap || b.growth - a.growth ||
    a.suggestion.ticker.localeCompare(b.suggestion.ticker));

  // Prefer different sectors within each signal, then take at most three per
  // sector, two per industry and one share class per issuer. Never pad the list.
  const suggestions: InvestSuggestion[] = [];
  const issuers = new Set<string>();
  const sectors = new Map<string | null, number>();
  const industries = new Map<string, number>();
  for (const rank of [0, 1, 2]) {
    for (let cap = 1; cap <= 3; cap++) {
      for (const candidate of candidates) {
        const { suggestion, issuer, sector, industry } = candidate;
        if (candidate.rank !== rank || issuers.has(issuer) || (sectors.get(sector) ?? 0) >= cap ||
            (industry && (industries.get(industry) ?? 0) >= 2)) continue;
        suggestions.push(suggestion);
        issuers.add(issuer);
        sectors.set(sector, (sectors.get(sector) ?? 0) + 1);
        if (industry) industries.set(industry, (industries.get(industry) ?? 0) + 1);
        if (suggestions.length === 12) return suggestions;
      }
    }
  }
  return suggestions;
}
