/**
 * Build the last Graph Analysis signal changes for a ticker from stored Supabase rows.
 * Used by the rebuild script and by the API after the table is warm.
 */

import { asmlSignalRoic } from "@/lib/asmlFundamentals";
import { DAY_MS, filingAvailability, isFiscalQuarterGap } from "@/lib/fiscalQuarter";
import { isKnownFund } from "@/lib/market";
import { latestSignalHistory, recentSignalChanges, withRatedRoic, type BusinessRiskChange, type SignalChange } from "@/lib/signalHistory";
import { readBusinessRiskHistory } from "@/lib/businessRiskHistory";
import { sanitizeHistory } from "@/lib/stockSignal";
import {
  isStoredFund,
  readIndexedFinancialFilings,
  readPrices,
  readCurrentStockRatings,
  readSignalHistoryRows,
  readStoredStockKind,
  readTicker,
  readValuationReview,
  saveSignalHistory,
  type CurrentValuation,
  type ValuationPoint,
} from "@/lib/stockStore";
import { loadStockValuation } from "@/lib/stockValuationProjection";
import { buildAdjustedPeHistory } from "@/lib/adjustedPe";
import { buildDailyValuationHistory } from "@/lib/dailyValuation";
import {
  canReviewValuation,
  prepareValuationReview,
  resolveValuationDisplay,
} from "@/lib/valuationReview";
import { hasTrailingFilingSeries, listFinancialFilings, loadSignalRoic, type EdgarFundamentals, type QuarterlySeries, type RoicSignalPoint } from "@/lib/edgar";

const QUARTERLY_FILING_BACKFILLS = new Set(["TSM", "CP", "ENB", "PDD", "RY", "TD", "BMO", "BNS", "CM"]);

function rollingTtm(series: QuarterlySeries, requireConsecutive = false): QuarterlySeries {
  const ends: string[] = [];
  const values: number[] = [];
  for (let i = 0; i < series.values.length; i++) {
    const end = series.ends[i];
    const endMs = Date.parse(end);
    if (!Number.isFinite(endMs)) continue;

    if (i >= 3) {
      const consecutive = series.ends.slice(i - 3, i + 1);
      const consecutiveOk = consecutive.slice(1).every((date, index) => {
        const gap = (Date.parse(date) - Date.parse(consecutive[index]!)) / DAY_MS;
        return isFiscalQuarterGap(gap);
      });
      if (consecutiveOk) {
        ends.push(end);
        values.push(series.values.slice(i - 3, i + 1).reduce((total, value) => total + value, 0));
        continue;
      }
    }

    if (requireConsecutive) continue;
    const picked: number[] = [];
    let oldestMs = endMs;
    for (let j = i; j >= 0 && picked.length < 4; j--) {
      const pointMs = Date.parse(series.ends[j]!);
      if (!Number.isFinite(pointMs)) continue;
      const age = endMs - pointMs;
      if (age > 420 * DAY_MS) break;
      picked.push(series.values[j]!);
      oldestMs = pointMs;
    }
    const span = endMs - oldestMs;
    if (picked.length === 4 && span >= 250 * DAY_MS && span <= 420 * DAY_MS) {
      ends.push(end);
      values.push(picked.reduce((total, value) => total + value, 0));
    }
  }
  return { ends: ends.slice(-68), values: values.slice(-68) };
}

function inferIsFinancial(edgar: EdgarFundamentals) {
  const recent = Object.values(edgar.balances).slice(-8);
  let stiHeavy = 0;
  for (const balance of recent) {
    if (balance.sti != null && balance.cash != null && balance.sti > Math.max(balance.cash, 1) * 5) stiHeavy += 1;
  }
  return stiHeavy >= 4;
}

function displayValuationPoints(
  ticker: string,
  edgar: EdgarFundamentals,
  points: ValuationPoint[],
  current: CurrentValuation | null,
  price: number | null,
) {
  if (!canReviewValuation(ticker, edgar) || (edgar.reportingCurrency ?? "USD") !== "USD") {
    return [] as ValuationPoint[];
  }
  const financialQuarters = prepareValuationReview(ticker, edgar, null).financialQuarters();
  const hasNegativeOperatingIncome = financialQuarters.at(-1)?.negativeOperatingIncome === true;
  const isFinancial = Boolean(edgar.isFinancial) || inferIsFinancial(edgar);
  const latestBalance = edgar.balances[edgar.operatingIncome.ends.at(-1) ?? ""] ?? null;
  const latestDebtStatus = latestBalance?.debtStatus ?? (latestBalance?.debt == null ? "unknown" : "reported");
  const latestDebt = latestDebtStatus === "confirmed_zero" ? 0
    : latestDebtStatus === "reported" ? latestBalance?.debt ?? null : null;
  const latestEnterpriseValue =
    price != null && latestBalance?.shares != null && latestBalance.cash != null && latestDebt != null
      ? price * latestBalance.shares + latestDebt - latestBalance.cash - (latestBalance.sti ?? 0)
      : null;
  const display = resolveValuationDisplay({
    points,
    financialQuarters,
    isFinancial,
    latestEnterpriseValue,
    hasNegativeOperatingIncome,
  });
  if (!display.show && !hasNegativeOperatingIncome) return [] as ValuationPoint[];
  return display.points;
}

/** Compute the newest 5 signal changes for one ticker. */
export async function computeSignalHistory(ticker: string, limit = 5, businessRiskHistory?: BusinessRiskChange[]): Promise<SignalChange[]> {
  const stored = await readTicker(ticker);
  const historyRaw = await readPrices(ticker);
  if (!historyRaw || historyRaw.closes.length < 2) return [];
  const history = sanitizeHistory(historyRaw);
  const isFund = isKnownFund(ticker) || isStoredFund(stored);
  const edgar = !isFund ? stored?.edgar_snapshot ?? null : null;

  let roicHistory: RoicSignalPoint[] = [];
  let revenueValues: number[] = [];
  let revenueEnds: string[] = [];
  let revenueAvailable: Record<string, string> = {};
  let peDays: { date: string; pe: number | null }[] = [];
  let dailyEv: { date: string; point: { quarter: string; ev_nopat: number } | null }[] = [];
  let evQuarters: { date: string; value: number | null | undefined }[] = [];

  if (edgar) {
    const requireConsecutive = QUARTERLY_FILING_BACKFILLS.has(ticker);
    const revenue = hasTrailingFilingSeries(ticker, edgar) || edgar.periodFrequency === "annual"
      ? edgar.revenue : rollingTtm(edgar.revenue, requireConsecutive);
    revenueValues = revenue.values;
    revenueEnds = revenue.ends;
    const asml = ticker === "ASML" ? prepareValuationReview(ticker, edgar, historyRaw) : null;
    // The rating and chart use this valuation series, so the replay does too.
    const [indexed, roic, review, valuation, [current]] = await Promise.all([
      readIndexedFinancialFilings(ticker).catch(() => []),
      ticker === "ASML" ? asmlSignalRoic(edgar) : loadSignalRoic(ticker, edgar.reportingCurrency ?? "USD", edgar.periodFrequency === "annual", 0, edgar.cik).catch(() => []),
      asml ? { points: asml.history(), current: asml.atLatestClose() } : readValuationReview(ticker),
      asml ? Promise.all([
        buildDailyValuationHistory(ticker, Promise.resolve(historyRaw)),
        buildAdjustedPeHistory(ticker, Promise.resolve(historyRaw)),
      ]).then(([daily, adjustedPe]) => ({ daily, adjustedPe })) : loadStockValuation(ticker, true),
      readCurrentStockRatings([ticker]),
    ]);
    const cik = edgar.cik ?? stored?.cik;
    const indexedDates = new Set(indexed.map(row => row.date));
    const needsFilings = [...revenueEnds, ...edgar.operatingIncome.ends].some(end => end >= history.dates[0] && !indexedDates.has(end));
    const filings = cik && needsFilings
      ? [...indexed, ...await listFinancialFilings(cik, history.dates[0], false, { includeForeignAnnual: true }).catch(() => [])]
      : indexed;
    revenueAvailable = filingAvailability(filings);
    const latestEnd = revenueEnds.at(-1);
    roicHistory = withRatedRoic(roic, current?.rating, latestEnd, latestEnd && revenueAvailable[latestEnd]) ?? [];
    const displayPoints = displayValuationPoints(ticker, edgar, review.points, review.current, history.price);
    evQuarters = displayPoints.map(({ quarter, ev_nopat }) => ({ date: quarter, value: ev_nopat }));

    peDays = valuation.adjustedPe.daily.map(({ date, pe }) => ({ date, pe }));
    // Foreign-filer multiples are display-only and never enter signals.
    const usesEv = canReviewValuation(ticker, edgar) && (edgar.reportingCurrency ?? "USD") === "USD" && !valuation.daily.basis;
    dailyEv = (usesEv ? valuation.daily.daily : []).map(({ date, point }) => ({
      date,
      point: point && point.ev_nopat > 0 ? { quarter: point.quarter, ev_nopat: point.ev_nopat } : null,
    }));
  }

  return recentSignalChanges({
    isFund,
    dates: history.dates,
    closes: history.closes,
    revenueValues,
    revenueEnds,
    revenueAvailable,
    roicHistory,
    businessRiskHistory: isFund ? undefined : businessRiskHistory ?? await readBusinessRiskHistory(ticker),
    peDays,
    dailyEv,
    evQuarters,
  }, limit);
}

export async function loadLatestSignalHistory(ticker: string, limit: number,
  cachedReplay?: (ticker: string, risk: BusinessRiskChange[], revision: number, publication: string) => Promise<SignalChange[]>,
) {
  const [isFund, [previous], [current]] = await Promise.all([
    isKnownFund(ticker) || readStoredStockKind(ticker).then(kind => kind === "fund"),
    readSignalHistoryRows([ticker]),
    readCurrentStockRatings([ticker]),
  ]);
  const risk = isFund ? [] : await readBusinessRiskHistory(ticker);
  const rating = current?.rating;
  const replay = cachedReplay && current
    ? await cachedReplay(ticker, risk, current.revision, JSON.stringify([current.dirty_at, rating?.priceAsOf, rating?.signal]))
    : await computeSignalHistory(ticker, limit, risk);
  const saved = ticker === "ASML" && rating?.filingBasis !== "asml-quarters-v1" ? [] : previous?.changes ?? [];
  return { previous, changes: latestSignalHistory(replay, saved, risk, limit) };
}

export async function rebuildSignalHistory(ticker: string, limit = 5) {
  const { changes, previous } = await loadLatestSignalHistory(ticker, limit);
  return saveSignalHistory(ticker, changes, previous);
}
