import type { EdgarFundamentals, QuarterlySeries } from "@/lib/edgar";
import type { FundamentalCharts } from "@/lib/fundamentalProjectionTypes";

type Supplement = {
  cik: number;
  currency: string;
  covers?: Record<string, {url: string; asOf: string; classes: Record<string, number>}>;
  annualEps?: [end: string, value: number, accession: string][];
  release?: { date: string; val: number; url: string };
  charts?: Partial<FundamentalCharts>;
  quarterly?: Partial<FundamentalCharts>;
  pe?: [accession: string, filed: string, quarter: string, reported: number | null,
    end: string, reportedTtm: number | null, adjusted: number | null][];
};

// SEC Company Facts in the issuer's reporting currency, plus standalone
// diluted EPS from the linked 8-K exhibits. Never convert an ADR implicitly.
const data: Record<string, Supplement> = require("../data/sec-supplement.json");

export function supplementalEps(ticker: string, filing: EdgarFundamentals, eps: QuarterlySeries | null) {
  const entry = data[ticker];
  if (!entry || entry.cik !== Number(filing.cik) || entry.currency !== (filing.reportingCurrency ?? "USD")) return eps;
  if (filing.periodFrequency === "annual") {
    if (!entry.annualEps || eps?.ends.length) return eps;
    return { ends: entry.annualEps.map(p => p[0]), values: entry.annualEps.map(p => p[1]) };
  }
  const point = entry.release;
  if (!eps || !point || filing.epsSplitBasisVersion !== 3 || !filing.revenue.ends.includes(point.date)
    || eps.ends.includes(point.date)) return eps;
  const values = new Map(eps.ends.map((end, i) => [end, eps.values[i]]));
  values.set(point.date, point.val);
  const ends = [...values.keys()].sort();
  return { ends, values: ends.map(end => values.get(end)!) };
}

// Precomputed with loadFundamentalRatios for existing empty projections.
const reviewedRoic: Record<string, QuarterlySeries> = require("../data/sec-roic.json");

export function supplementalCharts(ticker: string, charts: FundamentalCharts, quarterly: boolean) {
  // ACN's December 3 cover lists 670,964,297 Class A and 300,673 Class X shares.
  // https://www.sec.gov/Archives/edgar/data/1467373/000146737326000057/acn-20261130.htm
  const counts = charts.sharesOutstanding;
  if (ticker === "ACN" && counts?.ends.at(-1) === "2026-08-31" && counts.values.at(-1) === 0.669023487) {
    charts = { ...charts, sharesOutstanding: {
      ends: [...counts.ends, "2026-11-30"],
      values: [...counts.values, 0.671264970],
    } };
  }
  // Existing projections predate these optional charts. The UI also checks
  // each series against the latest reported period before displaying it.
  if (!quarterly && !charts.capitalMetrics) {
    const initial: Record<string, NonNullable<FundamentalCharts["capitalMetrics"]>> = require("../data/sec-capital-metrics.json");
    if (initial[ticker]) charts = { ...charts, capitalMetrics: initial[ticker] };
  }
  // Older projections can still contain retired capital metrics.
  if (charts.capitalMetrics) {
    const { roe, roa } = charts.capitalMetrics;
    charts = { ...charts, capitalMetrics: { ...(roe && { roe }), ...(roa && { roa }) } };
  }
  const recovered = reviewedRoic[ticker];
  const existing = charts.roic;
  // Prefer fresh filings. Only extend a shorter cached series when the
  // overlapping periods agree, allowing the updated loss tax convention.
  if (!quarterly && recovered && (!existing?.ends.length ||
      (existing.ends.length < recovered.ends.length && existing.ends.every((date, i) => {
        const offset = recovered.ends.indexOf(date);
        return offset >= 0 && (Math.abs(recovered.values[offset] - existing.values[i]) < 1e-7
          || (recovered.values[offset] <= 0 && existing.values[i] <= 0));
      })))) {
    charts = { ...charts, roic: recovered };
  }
  const extra = data[ticker]?.[quarterly ? "quarterly" : "charts"];
  if (!extra) return charts;
  const result = { ...charts };
  for (const key of Object.keys(extra) as (Exclude<keyof FundamentalCharts, "capitalMetrics" | "nikeDisplay">)[]) {
    if (!charts[key]?.ends.length) result[key] = extra[key]!;
  }
  return result;
}

export function supplementalPe(ticker: string) {
  return data[ticker]?.pe?.map(([source_accession, filed_on, source_quarter, reported_quarter_eps,
    ttm_quarter, reported_ttm_eps, adjusted_ttm_eps]) => ({
    source_accession, filed_on, source_quarter, reported_quarter_eps, ttm_quarter, reported_ttm_eps, adjusted_ttm_eps,
  })) ?? [];
}

// Domino's FY2022 ended Jan 1. The old Dec 31 placeholder duplicates
// that quarter. Match the actual fiscal date to its balance and filing.
// 10-K 0000950170-23-003938 less nine-month 10-Q 0000950170-22-019533.
export function recoverOperatingIncome(ticker: string, filing: EdgarFundamentals) {
  if (ticker !== "DPZ" || Number(filing.cik) !== 1286681 || !filing.revenue.ends.includes("2023-01-01")
    || filing.operatingIncome.ends.includes("2023-01-01")) return filing;
  const prior = filing.operatingIncome;
  const amounts = new Map(prior.ends.map((end, i) => [end, prior.values[i]]));
  amounts.delete("2022-12-31");
  amounts.set("2023-01-01", (767.925 - 519.107) / 1000);
  const ends = [...amounts.keys()].sort();
  const balances = { ...filing.balances };
  const balance = balances["2023-01-01"];
  // Total debt and capital leases includes the current portion.
  if (balance?.debt === 0.109626) balances["2023-01-01"] = {
    ...balance, debt: 5.022233, debtSource: "SEC 10-K 0000950170-23-003938",
  };
  return { ...filing, balances, operatingIncome: { ends, values: ends.map(end => amounts.get(end)!) } };
}

function shareData(ticker: string) {
  return data[ticker === "FOXA" ? "FOX" : ticker];
}

export const needsOperatingReview = (ticker: string) => ticker === "DPZ" || !!shareData(ticker)?.covers;

export function recoverValuationInputs(ticker: string, filing: EdgarFundamentals) {
  const entry = shareData(ticker);
  if (!entry?.covers || Number(filing.cik) !== entry.cik) return recoverOperatingIncome(ticker, filing);
  const balances = { ...filing.balances };
  for (const [end, cover] of Object.entries(entry.covers)) {
    const existing = balances[end];
    if (!existing || existing.reportedShares != null || existing.shares != null) continue;
    const shares = Object.values(cover.classes).reduce((a,b) => a+b, 0) / 1e9;
    if (shares > 0) balances[end] = { ...existing, shares, sharesEstimated: cover.asOf !== end };
  }
  return { ...filing, balances };
}
// Use only the unadjusted reported field. A fiscal-year EPS less interim
// EPS can differ from standalone Q4 because weighted share counts change.
export function supplementTrailingEps(series: QuarterlySeries, periods: {
  ttm_quarter: string; reported_ttm_eps: number | null;
}[], latest: string) {
  const points = new Map(series.ends.map((date,i) => [date, series.values[i]]));
  const additions = new Map<string, number>();
  for (const { ttm_quarter: date, reported_ttm_eps: value } of periods) {
    if (value == null || !Number.isFinite(value) || date > latest) continue;
    const existing = points.get(date);
    if (existing === undefined) additions.set(date, value);
  }
  if (!additions.size) return series;
  const all = new Map([...points, ...additions]);
  const ends = [...all.keys()].sort();
  return { ends, values: ends.map(end => all.get(end)!) };
}
