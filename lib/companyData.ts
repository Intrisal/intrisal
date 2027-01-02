import { asmlSignalRoic } from "@/lib/asmlFundamentals";
import { recoverValuationInputs, supplementalEps, supplementTrailingEps } from "@/lib/secSupplement";
import type { PreliminaryEarnings } from "@/lib/preliminaryEarningsTypes";
import { readNewEarnings } from "@/lib/preliminaryEarnings";
import type { FundamentalProjection } from "@/lib/fundamentalProjectionTypes";
import { refreshFundamentalProjection } from "@/lib/fundamentalProjection";
import type { SegmentFact } from "@/lib/inlineFilingFacts";
import { refreshReportedObligations, saveReportedSegments } from "@/lib/stockStore";
/**
 * Merge Marketstack EOD prices with EDGAR fundamentals into one snapshot
 * for Graph Analysis / Fundamental / Valuation.
 */

import { readFile } from "node:fs/promises";
import { unstable_cache } from "next/cache";
import { normalizedRate } from "@/lib/capitalReturns";
import { EPS_SPLIT_BASIS_VERSION, extendAnnualFundamentals, fetchEdgarFundamentals, hasTrailingFilingSeries, listFinancialFilings, loadSignalRoic, latestFinancialFiling, loadFormalFilingFacts, resolveCik, splitAdjustedEps, type EdgarFundamentals, type FinancialFiling, type QuarterlySeries, type ReportingCurrency, type RoicSignalPoint } from "@/lib/edgar";
import { marketstackSymbol } from "@/lib/marketstack";
import { readListedShares } from "@/lib/coverShares";
import { currentMarketCap } from "@/lib/marketCap";
import { displayCompanyName, isDisplayQuarantinedTicker, isKnownFund, normalizeTicker } from "@/lib/market";
import { calculateValuations, hasStockStore, isStoredFund, markFilingsChecked, readAdjustedEps, readReportedTrailingEps, readIndexedFinancialFilings, readPrices, readQuarterlyFundamentals, readStoredQuotes, readTicker, readValuationReview, readValuations, saveFundamentals, saveIndexedFinancialFilings, saveValuationReview, saveValuations, type CurrentValuation, type ValuationPoint } from "@/lib/stockStore";
import { canReviewValuation, prepareValuationReview, resolveValuationDisplay } from "@/lib/valuationReview";
import { DAY_MS, filingAvailability, isFiscalQuarterGap } from "@/lib/fiscalQuarter";
import { translateFundamentalsToUsd } from "@/lib/fundamentalsFx";
import type { StockSignal } from "@/lib/stockSignal";
import type { ValuationOverallLabel, ValuationOverallSide } from "@/lib/valuationSignal";

const EPS_SPLIT_CHECK_EXEMPT_TICKERS = new Set(["ASML", "CCEP", "FER", "NBIS", "PDD"]);
// Stored backfills can use a newer adjustment than the EDGAR importer writes.
const SUPPORTED_EPS_SPLIT_BASIS_VERSIONS = new Set([EPS_SPLIT_BASIS_VERSION, 4, 5]);
export const QUARTERLY_FILING_BACKFILLS = new Map<string, ReportingCurrency>([
  ["TSM", "TWD"], ["CP", "CAD"], ["ENB", "CAD"], ["PDD", "CNY"],
  ["RY", "CAD"], ["TD", "CAD"], ["BMO", "CAD"], ["BNS", "CAD"], ["CM", "CAD"],
]);

type ValuationUnavailable = { kind: "nonpositive-nopat" | "missing-data"; detail: string };
const missingValuationInputs: Record<string, string> = {
  "missing cash": "Cash balance unavailable.",
  "missing debt": "Debt data unavailable.",
  "missing usable shares": "Share count unavailable.",
  "missing short-term investments": "Short-term investment data unavailable.",
  "fewer than four operating quarters": "Four operating quarters are needed.",
  "nonconsecutive operating quarters": "Operating results are missing for a quarter in this 12-month period.",
};

function valuationUnavailable(reason: string | undefined, fallback: string): ValuationUnavailable {
  return reason === "nonpositive NOPAT"
    ? { kind: "nonpositive-nopat", detail: "Trailing 12-month NOPAT is zero or negative." }
    : { kind: "missing-data", detail: (reason && missingValuationInputs[reason]) || fallback };
}

type FundamentalSeries = {
  revenue: QuarterlySeries;
  operatingIncome: QuarterlySeries;
  eps: QuarterlySeries;
  fcf: QuarterlySeries;
};

export type ValuationSnapshot = Pick<CompanySnapshot, "ticker" | "reportingCurrency" | "valuationPoints" |
  "valuationReview" | "currentValuationUnavailable" | "evNopat" | "valuationPriceAsOf" |
  "valuationEarningsRelease" | "valuationDebtEstimate" | "unavailableValuationQuarters">;

export type GraphOverview = ValuationSnapshot & Pick<CompanySnapshot, "name" | "isFund" | "sources" | "price" |
  "priceAsOf" | "signal" | "signalCaution" | "signalRiskOverride" | "signalCycleCap" | "signalFactors" | "businessRiskHistory" | "marketCapBillions" | "dividendYieldPercent" |
  "revenueHistory" | "filingDates" | "signalRoicHistory" | "signalRevenueAvailable" | "hasAdvancedKpis"> & { view: "overview"; format: 3 };

export type CompanySnapshot = {
  hasAdvancedKpis?: boolean;
  ticker: string;
  /** Display name for the identity header (company name, not ticker). */
  name: string;
  price: number | null;
  change: number | null;
  priceAsOf?: string;
  reportingCurrency?: ReportingCurrency;
  fundamentalFrequency?: "annual" | "quarterly";
  fundamentalEpsShareBasis?: string;
  fullFilingPublished?: boolean;
  preliminaryEarnings?: PreliminaryEarnings | null;
  projectedFundamentals?: Pick<FundamentalProjection, "charts" | "quarterly_charts" | "quarterly_currency">;
  quarterlyFundamentals?: FundamentalSeries;
  usdQuarterlyFundamentals?: FundamentalSeries & { epsPerAdr: boolean; estimatedEpsEnds: string[] };
  usdFundamentals?: {
    revenue: QuarterlySeries; operatingIncome: QuarterlySeries; eps: QuarterlySeries; fcf: QuarterlySeries;
    epsPerAdr: boolean; estimatedEpsEnds: string[];
  };
  isFund?: boolean;
  /** Trailing P/E when from filings; may stand in for UI "Fwd P/E" with a footnote */
  peTtm: number | null;
  /** Latest adjusted TTM P/E calculated from adjusted EPS and the latest eligible close. */
  adjustedTtmPe?: number | null;
  evNopat: number | null;
  latestDailyValuation?: { date: string; multiple: number } | null;
  signal?: StockSignal | null;
  signalCaution?: boolean;
  signalRiskOverride?: true;
  signalCycleCap?: true;
  signalFactors?: import("@/lib/stockSignal").SignalFactorAvailability;
  businessRiskHistory?: import("@/lib/signalHistory").BusinessRiskChange[];
  signalRoic?: number | null;
  signalRoicHistory?: RoicSignalPoint[];
  signalRevenueAvailable?: Record<string, string>;
  /** Watchlist / overall valuation: 70% EV/NOPAT gap + 30% adjusted P/E gap. */
  overallValuation?: {
    side: ValuationOverallSide;
    gap: number;
    label: ValuationOverallLabel;
  } | null;
  /** Average of available quarterly multiples in the 5Y or 10Y window ending at the latest valuation quarter. */
  evNopatAvg: number | null;
  evNopatAverageQuarters?: number;
  /** 5 when history is 5–10 years; 10 when history is ≥10 years. */
  valuationAverageYears?: 5 | 10;
  /** True when the Valuation tab should stay empty (short history, bank EV≤0, or missing balance-sheet tags). */
  valuationHidden?: boolean;
  valuationReview?: boolean;
  valuationHasNegativeOperatingIncome?: boolean;
  valuationPriceAsOf?: string;
  valuationEarningsRelease?: boolean;
  valuationDebtEstimate?: ValuationPoint["debtEstimate"];
  currentValuationUnavailable?: ValuationUnavailable;
  unavailableValuationQuarters?: (ValuationUnavailable & { quarter: string })[];
  revBillions: number | null;
  growthYoY: number | null;
  epsTtm: number | null;
  fundamentalEpsTtm?: number | null;
  fundamentalEpsBasis?: "diluted" | "basic";
  fcfBillions: number | null;
  opincBillions: number | null;
  de: string | null;
  marketCapBillions: number | null;
  dividendYieldPercent: number | null;
  revenueHistory: number[];
  operatingIncomeHistory: number[];
  epsHistory: number[];
  fundamentalEpsHistory?: number[];
  recoveredEpsEnds?: string[];
  fcfHistory: number[];
  filingDates?: { revenue: string[]; operatingIncome: string[]; eps: string[]; fcf: string[] };
  fundamentalEpsDates?: string[];
  /** Quarterly EV/NOPAT series for valuation chart */
  evNopatHistory: number[];
  valuationPoints?: ValuationPoint[];
  sources: {
    prices: "marketstack" | "unavailable";
    fundamentals: "edgar" | "unavailable";
  };
};

/** Sum quarters whose period end falls within ~1 year of the latest end. */
function ttm(series: QuarterlySeries): number | null {
  if (!series.values.length) return null;
  const n = Math.min(series.values.length, series.ends.length);
  if (n < 4) return null;
  const latestEnd = series.ends[n - 1];
  const latestMs = Date.parse(latestEnd + "T00:00:00Z");
  if (!Number.isFinite(latestMs)) {
    return series.values.slice(-4).reduce((a, b) => a + b, 0);
  }
  const windowMs = 400 * 86400000; // ~4 quarters with slack for fiscal calendars
  let sum = 0;
  let count = 0;
  for (let i = n - 1; i >= 0 && count < 4; i--) {
    const endMs = Date.parse(series.ends[i] + "T00:00:00Z");
    if (!Number.isFinite(endMs) || latestMs - endMs > windowMs) break;
    sum += series.values[i];
    count += 1;
  }
  if (count < 4) {
    // Fall back to last four reported quarters if fiscal gaps skipped frames.
    return series.values.slice(-4).reduce((a, b) => a + b, 0);
  }
  return sum;
}

function yoyGrowth(series: QuarterlySeries): number | null {
  const now = ttm(series);
  if (now == null || series.values.length < 8 || series.ends.length < 8) return null;
  const n = Math.min(series.values.length, series.ends.length);
  const latestMs = Date.parse(series.ends[n - 1] + "T00:00:00Z");
  if (!Number.isFinite(latestMs)) return null;
  // Prior TTM: quarters ending ~1y earlier (365–765 days before latest).
  let prior = 0;
  let count = 0;
  for (let i = n - 1; i >= 0 && count < 4; i--) {
    const endMs = Date.parse(series.ends[i] + "T00:00:00Z");
    if (!Number.isFinite(endMs)) continue;
    const age = latestMs - endMs;
    if (age < 350 * 86400000) continue;
    if (age > 780 * 86400000) break;
    prior += series.values[i];
    count += 1;
  }
  if (count < 4 || !prior) {
    prior = series.values.slice(-8, -4).reduce((a, b) => a + b, 0);
  }
  if (!prior) return null;
  return ((now / prior) - 1) * 100;
}

/**
 * Build trailing-twelve-month points at each quarter end.
 * Prefer four consecutive fiscal quarters; if a filing is missing (common for
 * older EPS series), fall back to the latest four quarters that still span ~1Y.
 */
export function rollingTtm(series: QuarterlySeries, requireConsecutive = false): QuarterlySeries {
  const ends: string[] = [];
  const values: number[] = [];
  for (let i = 0; i < series.values.length; i++) {
    const end = series.ends[i];
    const endMs = Date.parse(end);
    if (!Number.isFinite(endMs)) continue;

    if (i >= 3) {
      const consecutive = series.ends.slice(i - 3, i + 1);
      const consecutiveOk = consecutive.slice(1).every((date, index) => {
        const gap = (Date.parse(date) - Date.parse(consecutive[index])) / DAY_MS;
        return isFiscalQuarterGap(gap);
      });
      if (consecutiveOk) {
        ends.push(end);
        values.push(series.values.slice(i - 3, i + 1).reduce((total, value) => total + value, 0));
        continue;
      }
    }

    if (requireConsecutive) continue;
    // Sparse filings: take up to four quarters ending within ~420 days.
    const picked: number[] = [];
    let oldestMs = endMs;
    for (let j = i; j >= 0 && picked.length < 4; j--) {
      const pointMs = Date.parse(series.ends[j]);
      if (!Number.isFinite(pointMs)) continue;
      const age = endMs - pointMs;
      if (age > 420 * DAY_MS) break;
      picked.push(series.values[j]);
      oldestMs = pointMs;
    }
    const span = endMs - oldestMs;
    if (picked.length === 4 && span >= 250 * DAY_MS && span <= 420 * DAY_MS) {
      ends.push(end);
      values.push(picked.reduce((total, value) => total + value, 0));
    }
  }
  // Full TTM history, uncapped, so MAX shows every stored quarter.
  return { ends, values };
}

function nopatFromOpinc(opincBillions: number, taxRate = 0.21) {
  return opincBillions * (1 - taxRate);
}

function withoutFilings(
  ticker: string,
  price: number | null,
  change: number | null,
  priceSource: CompanySnapshot["sources"]["prices"],
  rawName?: string | null,
): CompanySnapshot {
  return {
    ticker: ticker.toUpperCase(),
    name: displayCompanyName(ticker, rawName),
    price,
    change,
    peTtm: null,
    evNopat: null,
    evNopatAvg: null,
    currentValuationUnavailable: valuationUnavailable(undefined, "Reported financials unavailable."),
    revBillions: null,
    growthYoY: null,
    epsTtm: null,
    fundamentalEpsTtm: null,
    fcfBillions: null,
    opincBillions: null,
    de: null,
    marketCapBillions: null,
    dividendYieldPercent: null,
    revenueHistory: [],
    operatingIncomeHistory: [],
    epsHistory: [],
    fundamentalEpsHistory: [],
    fcfHistory: [],
    evNopatHistory: [],
    sources: { prices: priceSource, fundamentals: "unavailable" },
  };
}

// Use the immutable filing identity to avoid reparsing Company Facts on every tab switch.
const snapshotRoic = unstable_cache(
  (ticker: string, currency: ReportingCurrency, annual: boolean, _accession: string, cik: number) =>
    loadSignalRoic(ticker, currency, annual, 0, cik),
  ["snapshot-roic-v5"], { revalidate: 3600, tags: ["fundamental-ratios"] },
);

async function buildFromEdgar(
  ticker: string,
  edgar: EdgarFundamentals,
  price: number | null,
  change: number | null,
  priceSource: CompanySnapshot["sources"]["prices"],
  valuationPoints: ValuationPoint[],
  valuationReview: boolean,
  currentValuation: CurrentValuation | null,
  reportedQuarterEps?: QuarterlySeries,
  storedName?: string | null,
  reportedPeriodsEps?: Awaited<ReturnType<typeof readReportedTrailingEps>>,
): Promise<CompanySnapshot> {
  const annual = edgar.periodFrequency === "annual";
  const reportedPeriods = annual ? "annual" : ticker === "SKHY" && edgar.periodFrequency === "quarterly" ? "quarterly" : undefined;
  const requireConsecutive = Boolean(reportedPeriods) || QUARTERLY_FILING_BACKFILLS.has(ticker)
    || ticker === "NOK" || ticker === "SOFI" || ticker === "T.TO" || ticker === "IREN";
  const eps = canUseDilutedEps(ticker, edgar) ? edgar.dilutedEps : null;
  const asmlEpsIsTtm = hasTrailingFilingSeries(ticker, edgar);
  const alreadyTrailing = annual || asmlEpsIsTtm;
  const revenueHistory = alreadyTrailing ? edgar.revenue : rollingTtm(edgar.revenue, true);
  const operatingHistory = alreadyTrailing ? edgar.operatingIncome : rollingTtm(edgar.operatingIncome, requireConsecutive);
  let epsHistory: QuarterlySeries = { ends: [], values: [] };
  if (eps) {
    // The existing ASML 6-K backfill stores a trailing 12-month figure at each quarter end.
    epsHistory = annual || asmlEpsIsTtm
      ? { ends: eps.ends.slice(), values: eps.values.slice() }
      : rollingTtm(eps, requireConsecutive);
  }
  let fundamentalEpsRaw = supplementalEps(ticker, edgar, eps);
  let fundamentalEpsHistory = reportedPeriods && eps ? eps : epsHistory;
  if (eps && !alreadyTrailing && !requireConsecutive) fundamentalEpsHistory = rollingTtm(eps, true);
  let fundamentalEpsBasis: CompanySnapshot["fundamentalEpsBasis"] = eps?.values.length ? "diluted" : undefined;
  if (fundamentalEpsRaw && fundamentalEpsRaw !== eps) {
    fundamentalEpsHistory = annual ? fundamentalEpsRaw : rollingTtm(fundamentalEpsRaw, true);
    fundamentalEpsBasis = "diluted";
  }
  if (ticker === "UBER" && eps && !alreadyTrailing && edgar.epsSplitBasisVersion === 3) {
    // Three-month GAAP diluted EPS from Uber's SEC 8-K exhibits. Stored quarters take priority.
    const quarters = new Map<string, number>([
      // 0001543151-21-000008 and 0001543151-22-000004
      ["2019-12-31", -0.64], ["2020-12-31", -0.54], ["2021-12-31", 0.44],
      // 0001543151-24-000008 and 0001543151-26-000011
      ["2022-12-31", 0.29], ["2023-12-31", 0.66], ["2025-12-31", 0.14],
    ]);
    eps.ends.forEach((end, index) => quarters.set(end, eps.values[index]));
    const ends = [...quarters.keys()].sort();
    fundamentalEpsRaw = { ends, values: ends.map(end => quarters.get(end)!) };
    fundamentalEpsHistory = rollingTtm(fundamentalEpsRaw, true);
  }
  let recoveredEpsEnds: string[] | undefined;
  if (!reportedPeriods && !alreadyTrailing && reportedPeriodsEps && edgar.reportingCurrency === "USD" && eps
    && !edgar.epsSplitBasis?.startsWith("Listed ADS")) {
    const original = new Set(fundamentalEpsHistory.ends);
    fundamentalEpsHistory = supplementTrailingEps(fundamentalEpsHistory, reportedPeriodsEps, edgar.revenue.ends.at(-1) ?? "");
    recoveredEpsEnds = fundamentalEpsHistory.ends.filter(end => !original.has(end));
    if (fundamentalEpsHistory.values.length) fundamentalEpsBasis = "diluted";
  }
  if (!reportedPeriods && !fundamentalEpsHistory.values.length && reportedQuarterEps?.values.length) {
    const reportedTtm = rollingTtm(reportedQuarterEps, true);
    if (reportedTtm.values.length) {
      fundamentalEpsRaw = reportedQuarterEps;
      fundamentalEpsHistory = reportedTtm;
      fundamentalEpsBasis = "diluted";
    }
  }
  if (!reportedPeriods && !fundamentalEpsRaw?.values.length && edgar.basicEps?.values.length) {
    const basicTtm = rollingTtm(edgar.basicEps, true);
    if (basicTtm.values.length) {
      fundamentalEpsRaw = edgar.basicEps;
      fundamentalEpsHistory = basicTtm;
      fundamentalEpsBasis = "basic";
    }
  }
  const cashFlowHistory = alreadyTrailing ? edgar.freeCashFlow : rollingTtm(edgar.freeCashFlow, requireConsecutive);
  const revTtm = alreadyTrailing || requireConsecutive ? revenueHistory.values.at(-1) ?? null : ttm(edgar.revenue);
  const opTtm = alreadyTrailing || requireConsecutive ? operatingHistory.values.at(-1) ?? null : ttm(edgar.operatingIncome);
  const epsTtm = epsHistory.values.at(-1) ?? null;
  const reportingCurrency = edgar.reportingCurrency ?? "USD";
  const priceCurrency = marketstackSymbol(ticker).endsWith(".TO") ? "CAD" : "USD";
  const compatiblePriceCurrency = priceSource === "marketstack" && reportingCurrency === priceCurrency && !asmlEpsIsTtm;
  const fcfTtm = alreadyTrailing || requireConsecutive ? cashFlowHistory.values.at(-1) ?? null : ttm(edgar.freeCashFlow);
  const growthYoY = reportedPeriods || asmlEpsIsTtm ? null : yoyGrowth(edgar.revenue);

  const marketCapBillions = currentMarketCap(ticker, edgar, price);

  const amounts = (series: QuarterlySeries) => new Map(series.ends.map((d,i)=>[d,series.values[i]]));
  const rate = normalizedRate(edgar.operatingIncome.ends, edgar.operatingIncome.ends.length-1,
    amounts(edgar.tax), amounts(edgar.pretax), edgar.periodFrequency === "annual");
  const nopat = opTtm != null ? nopatFromOpinc(opTtm, rate ?? .21) : null;
  const financialQuarters = valuationReview ? prepareValuationReview(ticker, edgar, null).financialQuarters() : [];
  const latestFinancialReason = financialQuarters.at(-1)?.reason;
  const enterpriseValue =
    compatiblePriceCurrency && marketCapBillions != null && edgar.debtBillions != null && edgar.cashBillions != null
      ? marketCapBillions + edgar.debtBillions - edgar.cashBillions
      : null;
  const evNopat = valuationReview
    ? latestFinancialReason === "nonpositive NOPAT" ? null : currentValuation?.ev_nopat ?? null
    : process.env.INTRISAL_VALUATION_VERSION === "legacy" && enterpriseValue != null && nopat && nopat > 0
      ? enterpriseValue / nopat : null;

  if (reportingCurrency !== "USD") valuationPoints = [];
  const hasNegativeOperatingIncome = financialQuarters.at(-1)?.negativeOperatingIncome === true;
  const isFinancial = Boolean(edgar.isFinancial) || inferIsFinancial(edgar);
  const latestBalance = edgar.balances[edgar.operatingIncome.ends.at(-1) ?? ""] ?? null;
  const latestDebtStatus = latestBalance?.debtStatus ?? (latestBalance?.debt == null ? "unknown" : "reported");
  const latestDebt = latestDebtStatus === "confirmed_zero" ? 0
    : latestDebtStatus === "reported" ? latestBalance?.debt ?? null : null;
  const latestEnterpriseValue =
    compatiblePriceCurrency && price != null && latestBalance?.shares != null && latestBalance.cash != null && latestDebt != null
      ? price * latestBalance.shares
        + latestDebt
        - latestBalance.cash
        - (latestBalance.sti ?? 0)
      : null;
  const display = resolveValuationDisplay({
    points: valuationPoints,
    financialQuarters,
    isFinancial,
    latestEnterpriseValue,
    hasNegativeOperatingIncome,
  });
  const displayPoints = display.show ? display.points : [];
  const evNopatHistory = displayPoints.map((point) => point.ev_nopat);
  const plottedQuarters = new Set(displayPoints.map(({ quarter }) => quarter));
  const unavailableValuationQuarters = display.show
    ? financialQuarters.filter(({ quarter }) => !plottedQuarters.has(quarter))
      .map(({ quarter, reason }) => ({ quarter, ...valuationUnavailable(reason, "Valuation data unavailable for this quarter.") }))
    : [];
  const hideValuation = !display.show && !hasNegativeOperatingIncome;
  const shownEvNopat = hideValuation ? null : evNopat;
  const currentValuationUnavailable = hideValuation
    ? undefined
    : shownEvNopat == null ? valuationUnavailable(latestFinancialReason,
      price == null ? "Closing price unavailable." : "Valuation data unavailable.") : undefined;

  // Shell's U.S. depositary share represents two ordinary shares. The filings report EPS per ordinary share.
  const epsPerTradingShare = ticker === "SHEL" && edgar.source === "edgar-6k" && epsTtm != null ? epsTtm * 2 : epsTtm;
  const peTtm = compatiblePriceCurrency && price != null && (!asmlEpsIsTtm || edgar.reportingCurrency === "USD") && epsPerTradingShare
    ? price / epsPerTradingShare
    : null;
  const dividendPerShare = edgar.dividendPerShare;
  const dividendYieldPercent = dividendPerShare === 0
    ? 0
    : compatiblePriceCurrency && price != null && price > 0 && dividendPerShare != null ? (dividendPerShare / price) * 100 : null;
  const [converted, signalRoicHistory, indexedFilings] = await Promise.all([
    reportedPeriods || asmlEpsIsTtm ? null : translateFundamentalsToUsd(edgar, fundamentalEpsRaw, false),
    ticker === "ASML" ? asmlSignalRoic(edgar) : (edgar.filingAccession ? snapshotRoic(ticker, reportingCurrency, annual, edgar.filingAccession, edgar.cik)
      : loadSignalRoic(ticker, reportingCurrency, annual, 0, edgar.cik)).catch(() => []),
    readIndexedFinancialFilings(ticker).catch(() => []),
  ]);
  const signalRoic = signalRoicHistory.findLast(({ end }) => end === edgar.revenue.ends.at(-1))?.value ?? null;
  let usdFundamentals: CompanySnapshot["usdFundamentals"];
  if (converted) {
    const usdEps = asmlEpsIsTtm ? converted.eps : rollingTtm(converted.eps, true);
    const estimatedEpsEnds = usdEps.ends.filter((end) => {
      if (asmlEpsIsTtm) return converted.estimatedEps.has(end);
      const index = converted.eps.ends.indexOf(end);
      return converted.eps.ends.slice(index - 3, index + 1).some((quarter) => converted.estimatedEps.has(quarter));
    });
    usdFundamentals = {
      revenue: rollingTtm(converted.revenue, true), operatingIncome: rollingTtm(converted.operatingIncome, true),
      fcf: rollingTtm(converted.fcf, true), eps: usdEps, epsPerAdr: converted.epsPerAdr, estimatedEpsEnds,
    };
  }

  return {
    ticker: ticker.toUpperCase(),
    name: displayCompanyName(ticker, storedName || edgar.entityName),
    reportingCurrency,
    fundamentalFrequency: reportedPeriods,
    signalRoic,
    signalRoicHistory,
    signalRevenueAvailable: filingAvailability(indexedFilings),
    fundamentalEpsShareBasis: annual && fundamentalEpsRaw !== eps ? "per ordinary share" : edgar.epsSplitBasis?.startsWith("Listed ADS") || (ticker === "BABA" && annual) ? "per ADS" : undefined,
    usdFundamentals,
    quarterlyFundamentals: alreadyTrailing ? undefined : {
      revenue: edgar.revenue, operatingIncome: edgar.operatingIncome, fcf: edgar.freeCashFlow,
      eps: (asmlEpsIsTtm ? reportedQuarterEps : fundamentalEpsRaw) ?? { ends: [], values: [] },
    },
    usdQuarterlyFundamentals: converted ? {
      revenue: converted.revenue, operatingIncome: converted.operatingIncome, fcf: converted.fcf,
      eps: asmlEpsIsTtm ? { ends: [], values: [] } : converted.eps,
      epsPerAdr: converted.epsPerAdr,
      estimatedEpsEnds: [...converted.estimatedEps],
    } : undefined,
    price,
    change,
    peTtm,
    evNopat: shownEvNopat,
    evNopatAvg: displayPoints.length > 0
      ? displayPoints.reduce((total, { ev_nopat }) => total + ev_nopat, 0) / displayPoints.length
      : null,
    evNopatAverageQuarters: displayPoints.length,
    valuationAverageYears: display.averageYears ?? undefined,
    valuationHidden: hideValuation,
    valuationReview,
    valuationHasNegativeOperatingIncome: hasNegativeOperatingIncome,
    valuationPriceAsOf: shownEvNopat == null ? undefined : currentValuation?.priceAsOf,
    valuationEarningsRelease: shownEvNopat == null ? undefined : currentValuation?.earningsRelease,
    valuationDebtEstimate: shownEvNopat == null ? undefined : currentValuation?.debtEstimate,
    currentValuationUnavailable,
    unavailableValuationQuarters,
    revBillions: revTtm,
    growthYoY,
    epsTtm,
    fundamentalEpsTtm: fundamentalEpsHistory.values.at(-1) ?? null,
    fundamentalEpsBasis,
    fcfBillions: fcfTtm,
    opincBillions: opTtm,
    de:
      edgar.debtBillions != null && edgar.equityBillions && edgar.equityBillions > 0
        ? (edgar.debtBillions / edgar.equityBillions).toFixed(2)
        : null,
    marketCapBillions,
    dividendYieldPercent,
    revenueHistory: (reportedPeriods ? edgar.revenue : revenueHistory).values,
    operatingIncomeHistory: (reportedPeriods ? edgar.operatingIncome : operatingHistory).values,
    epsHistory: epsHistory.values,
    fundamentalEpsHistory: fundamentalEpsHistory.values,
    recoveredEpsEnds,
    fcfHistory: (reportedPeriods ? edgar.freeCashFlow : cashFlowHistory).values,
    filingDates: {
      revenue: (reportedPeriods ? edgar.revenue : revenueHistory).ends,
      operatingIncome: (reportedPeriods ? edgar.operatingIncome : operatingHistory).ends,
      eps: epsHistory.ends,
      fcf: (reportedPeriods ? edgar.freeCashFlow : cashFlowHistory).ends,
    },
    fundamentalEpsDates: fundamentalEpsHistory.ends,
    evNopatHistory,
    valuationPoints: displayPoints,
    sources: { prices: priceSource, fundamentals: "edgar" },
  };
}

/** Infer bank/broker when older snapshots lack isFinancial but carry a securities portfolio as STI. */
function inferIsFinancial(edgar: EdgarFundamentals) {
  const recent = Object.values(edgar.balances).slice(-8);
  let stiHeavy = 0;
  for (const balance of recent) {
    if (balance.sti != null && balance.cash != null && balance.sti > Math.max(balance.cash, 1) * 5) stiHeavy += 1;
  }
  return stiHeavy >= 4;
}

const pending = new Map<string, Promise<CompanySnapshot>>();

async function loadSnapshot(id: string, knownFund: boolean): Promise<CompanySnapshot> {
  const configured = hasStockStore();
  const [stored, quote] = configured ? await Promise.all([
    readTicker(id).catch((error) => {
      console.error("Could not read stock cache", error);
      return undefined;
    }),
    readStoredQuotes([id], false, false).then(({ quotes }) => quotes[id] ?? null).catch(() => null),
  ]) : [undefined, null];
  const isFund = knownFund || isStoredFund(stored);

  const useStage = process.env.NODE_ENV === "development" && process.env.INTRISAL_VALUATION_STAGE === "1";
  const stage = useStage ? (JSON.parse(await readFile(".cache/valuation-stage.json", "utf8")) as Record<string, {
    snapshot?: EdgarFundamentals; points?: ValuationPoint[]; current?: CurrentValuation | null;
  }>)[id] : undefined;
  let edgar = isFund ? null : stage?.snapshot ?? stored?.edgar_snapshot ?? null;
  const backfillCurrency = QUARTERLY_FILING_BACKFILLS.get(id);
  if (!stage?.snapshot && !isFund && stored && backfillCurrency) {
    edgar = await readQuarterlyFundamentals(stored, backfillCurrency).catch(() => null) ?? edgar;
  }
  let refreshedValuation: Awaited<ReturnType<typeof saveValuationReview>> | undefined;
  if (!useStage && !isFund && !edgar && !EPS_SPLIT_CHECK_EXEMPT_TICKERS.has(id)) {
    try {
      const fetched = await fetchEdgarFundamentals(id);
      if (fetched && fetched.revenue.values.length >= 4) {
        edgar = configured ? await saveFundamentals(id, fetched) : fetched;
        if (configured && quote) refreshedValuation = await refreshStoredValuations(id, edgar);
      }
    } catch (error) {
      console.error("EDGAR backfill failed for " + id, error);
    }
  }

  let reportedQuarterEps: QuarterlySeries | undefined;
  let reportedPeriodsEps: Awaited<ReturnType<typeof readReportedTrailingEps>> | undefined;
  const latest = edgar?.revenue.ends.at(-1);
  const missingTrailing = edgar && latest && edgar.reportingCurrency === "USD" && !edgar.periodFrequency
    && !hasTrailingFilingSeries(id, edgar) && canUseDilutedEps(id, edgar)
    && rollingTtm(edgar.dilutedEps, true).ends.slice(-2).join() !== edgar.revenue.ends.slice(-2).join();
  if (!useStage && !isFund && edgar && missingTrailing && dilutedEpsTtm(id, edgar).values.length) {
    reportedPeriodsEps = await readReportedTrailingEps(id).catch(() => undefined);
  }
  if (!useStage && !isFund && edgar && edgar.periodFrequency !== "annual" && !dilutedEpsTtm(id, edgar).values.length) {
    try {
      const records = await readAdjustedEps(id);
      reportedPeriodsEps = records;
      const reported = records.flatMap(({ source_quarter, reported_quarter_eps }) =>
        source_quarter && reported_quarter_eps != null && Number.isFinite(reported_quarter_eps)
          ? [{ date: source_quarter, value: reported_quarter_eps }] : [])
        .sort((a, b) => a.date.localeCompare(b.date));
      reportedQuarterEps = { ends: reported.map(({ date }) => date), values: reported.map(({ value }) => value) };
    } catch (error) {
      console.error("Could not read reported EPS history for " + id, error);
    }

    const storedReportedTtm = rollingTtm(reportedQuarterEps ?? { ends: [], values: [] }, true);
    const storedBasicTtm = rollingTtm(edgar.basicEps ?? { ends: [], values: [] });
    if (!storedReportedTtm.values.length && !storedBasicTtm.values.length
      && !EPS_SPLIT_CHECK_EXEMPT_TICKERS.has(id)) {
      try {
        // Old cached snapshots predate basic-EPS extraction. Refresh only the
        // selected ticker, and only when neither EPS basis can make a chart.
        const fetched = await fetchEdgarFundamentals(id, false, { cik: edgar.cik });
        if ((fetched?.basicEps?.values.length || fetched?.dilutedEps?.values.length) && fetched.revenue.values.length >= 4) {
          edgar = configured ? await saveFundamentals(id, fetched) : fetched;
          if (configured && quote) refreshedValuation = await refreshStoredValuations(id, edgar);
        }
      } catch (error) {
        console.error("Basic EPS backfill failed for " + id, error);
      }
    }
  }

  const valuationReview = edgar?.periodFrequency !== "annual" && process.env.INTRISAL_VALUATION_VERSION !== "legacy" && canReviewValuation(id, edgar);
  const asmlReview = id === "ASML" && valuationReview && edgar && !useStage
    ? prepareValuationReview(id, edgar, await readPrices(id, Infinity)) : null;
  const revised = asmlReview ? { points: asmlReview.history(), current: asmlReview.atLatestClose() } : valuationReview
    ? useStage ? { points: stage?.points ?? [], current: stage?.current ?? null }
      : refreshedValuation ?? await readValuationReview(id).catch(() => null)
    : null;
  const valuations = valuationReview ? revised?.points ?? []
    : edgar && process.env.INTRISAL_VALUATION_VERSION === "legacy" ? await readValuations(id).catch(() => []) : [];
  const priceSource = quote ? "marketstack" : "unavailable";
  const price = quote?.price ?? null;
  const change = quote?.change ?? null;
  const storedName = stored?.name ?? edgar?.entityName ?? null;
  const snapshot = edgar
    ? await buildFromEdgar(id, recoverValuationInputs(id, edgar), price, change, priceSource, valuations, valuationReview, revised?.current ?? null, reportedQuarterEps, storedName, reportedPeriodsEps)
    : withoutFilings(id, price, change, priceSource, storedName);
  return { ...snapshot, isFund, priceAsOf: quote?.date };
}

export function getCompanySnapshot(ticker: string, isFund = isKnownFund(ticker)) {
  const id = normalizeTicker(ticker);
  const key = isFund ? "fund:" + id : id;
  const existing = pending.get(key);
  if (existing) return existing;
  const request = loadSnapshot(id, isFund).finally(() => pending.delete(key));
  pending.set(key, request);
  return request;
}

function canUseDilutedEps(ticker: string, edgar: EdgarFundamentals | null | undefined) {
  const version = edgar?.epsSplitBasisVersion;
  return (version !== undefined && SUPPORTED_EPS_SPLIT_BASIS_VERSIONS.has(version))
    || (EPS_SPLIT_CHECK_EXEMPT_TICKERS.has(ticker) && Boolean(edgar?.dilutedEps.values.length));
}

function dilutedEpsTtm(ticker: string, edgar: EdgarFundamentals): QuarterlySeries {
  if (!canUseDilutedEps(ticker, edgar)) return { ends: [], values: [] };
  if (hasTrailingFilingSeries(ticker, edgar)) return edgar.dilutedEps;
  return rollingTtm(edgar.dilutedEps, QUARTERLY_FILING_BACKFILLS.has(ticker));
}

export async function refreshStoredValuations(ticker: string, edgar: EdgarFundamentals) {
  const history = await readPrices(ticker);
  if (process.env.INTRISAL_VALUATION_VERSION === "legacy") {
    await saveValuations(ticker, calculateValuations(edgar, history));
  }
  return saveValuationReview(ticker, edgar, history);
}

export function canRefreshCompanyFilings(
  ticker: string,
  source?: EdgarFundamentals["source"] | null,
  frequency?: EdgarFundamentals["periodFrequency"] | null,
) {
  const exhibitBackfill = QUARTERLY_FILING_BACKFILLS.has(ticker) && ticker !== "CP" && ticker !== "ENB";
  return ticker !== "TEST" && !isDisplayQuarantinedTicker(ticker) && !isKnownFund(ticker) && !exhibitBackfill
    && !EPS_SPLIT_CHECK_EXEMPT_TICKERS.has(ticker) && source !== "edgar-6k";
}

export async function refreshCompanyFilings(ticker: string, repairRecent = false) {
  const stored = await readTicker(ticker);
  if (ticker === "TEST" || isDisplayQuarantinedTicker(ticker) || isKnownFund(ticker) || isStoredFund(stored)) {
    return "excluded";
  }
  const previous = stored?.edgar_snapshot;
  // The current listed registrant can differ from the one in an older snapshot.
  const resolved = await resolveCik(ticker);
  const cik = resolved ?? previous?.cik ?? stored?.cik;
  const refreshable = canRefreshCompanyFilings(ticker, previous?.source, previous?.periodFrequency);
  const latest = cik && refreshable ? latestFinancialFiling(cik) : null;
  let indexed: FinancialFiling[] = [];
  const indexReports = async () => {
    if (!cik || !stored) return;
    const since = new Date(Date.now() - 240 * DAY_MS).toISOString().slice(0, 10);
    try {
      indexed = await listFinancialFilings(cik, since, false, { recentOnly: true, includeForeignAnnual: true, includeSixK: true });
      await saveIndexedFinancialFilings(ticker, cik, indexed);
      await refreshReportedObligations(ticker, cik, indexed).catch(error => {
        console.warn("Could not refresh remaining performance obligations for " + ticker, error);
      });
    } catch (error) {
      console.warn("Could not index recent filings for " + ticker, error);
    }
  };
  const [latestFiling] = await Promise.all([latest, indexReports()]);
  if (!refreshable) {
    if (stored) await markFilingsChecked(ticker);
    return "excluded";
  }
  const segments: SegmentFact[] = [];
  const publishCharts = async (merged: EdgarFundamentals, facts: import("./edgar").CompanyFacts | undefined) => {
    await Promise.all([
      refreshFundamentalProjection(ticker, merged, true, facts),
      latestFiling && saveReportedSegments(ticker, latestFiling, segments, merged)
        .catch(error => console.warn("Could not update segments for " + ticker, error)),
    ]);
  };
  if (cik && latestFiling && previous?.periodFrequency === "annual") {
    if (latestFiling.accession === previous.filingAccession) {
      const projected = await refreshFundamentalProjection(ticker, previous);
      await markFilingsChecked(ticker);
      return projected ? "projected" : "unchanged";
    }
    const facts = await loadFormalFilingFacts(cik, latestFiling, [], segments, ticker);
    const next = extendAnnualFundamentals(previous, facts, latestFiling);
    if (!next) return "unavailable";
    const merged = await saveFundamentals(ticker, next);
    await publishCharts(merged, facts);
    return "updated";
  }
  const accession = latestFiling?.accession;
  const expectedEnd = latestFiling?.periodEnd;
  const storedEnd = previous?.revenue.ends.at(-1) ?? "";
  if (!cik || !accession || (
    !repairRecent && accession === previous?.filingAccession && cik === previous.cik && canUseDilutedEps(ticker, previous)
      && (!expectedEnd || storedEnd >= expectedEnd)
  )) {
    if (previous && accession && canReviewValuation(ticker, previous)) {
      const revised = await readValuationReview(ticker);
      const quarter = previous.operatingIncome.ends.at(-1);
      if (quarter && revised.current?.quarter !== quarter) await refreshStoredValuations(ticker, previous);
    }
    const projected = previous && await refreshFundamentalProjection(ticker, previous);
    await markFilingsChecked(ticker);
    return projected ? "projected" : previous ? "unchanged" : "unavailable";
  }
  const facts = latestFiling ? await loadFormalFilingFacts(cik, latestFiling, indexed, segments, ticker) : undefined;
  const filing = await fetchEdgarFundamentals(ticker, true, { cik, accession, facts });
  if (!filing || filing.revenue.values.length < 4) {
    await markFilingsChecked(ticker);
    return "unavailable";
  }
  const filingEnd = filing.revenue.ends.at(-1) ?? "";
  if (expectedEnd && expectedEnd > storedEnd && filingEnd < expectedEnd) {
    throw new Error("The new reporting period is not yet available in SEC Company Facts");
  }
  const priorEnd = filing.revenue.ends.at(-2);
  if (facts && priorEnd && latestFiling?.form === "10-K" && filingEnd === expectedEnd
    && !filing.dilutedEps.ends.includes(filingEnd)) {
    const release = await readNewEarnings(ticker, filing.reportingCurrency ?? "USD", priorEnd).catch(() => null);
    if (release?.periodEnd === filingEnd && release.dilutedEps != null && Number.isFinite(release.dilutedEps)) {
      filing.dilutedEps.ends.push(filingEnd);
      filing.dilutedEps.values.push(release.dilutedEps / splitAdjustedEps(facts, []).factorAtFiling(release.filed));
    }
  }
  if (latestFiling) Object.assign(filing, await readListedShares(ticker, cik, latestFiling).catch(error => {
    console.warn("Could not read the cover share count for " + ticker, error);
    return null;
  }));
  const merged = await saveFundamentals(ticker, filing);
  await publishCharts(merged, facts);
  await refreshStoredValuations(ticker, merged).catch(error => {
    console.error("Could not update valuation after publishing fundamentals for " + ticker, error);
  });
  return "updated";
}
