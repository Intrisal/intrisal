/**
 * Build the last Graph Analysis signal changes for a ticker from stored Supabase rows.
 * Used by the rebuild script and by the API after the table is warm.
 */

import { asmlSignalRoic } from "@/lib/asmlFundamentals";
import { DAY_MS, filingAvailability, isFiscalQuarterGap } from "@/lib/fiscalQuarter";
import { verifiedAdjustment } from "@/lib/adjustedPe";
import { isKnownFund } from "@/lib/market";
import { latestSignalHistory, recentSignalChanges, type BusinessRiskChange, type SignalChange } from "@/lib/signalHistory";
import { readBusinessRiskHistory } from "@/lib/businessRiskHistory";
import { sanitizeHistory } from "@/lib/stockSignal";
import {
  isStoredFund,
  readAdjustedEps,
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
import { priceSplits } from "@/lib/valuationReview";
import {
  canReviewValuation,
  prepareValuationReview,
  resolveValuationDisplay,
  valuationHistorySpanYears,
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

function day(date: string) {
  return Date.parse(date) / DAY_MS;
}

/** Adjusted P/E series from stored EPS — same math as loadAdjustedPe, without next/cache. */
async function adjustedPeDays(ticker: string, history: Awaited<ReturnType<typeof readPrices>>) {
  const periods = await readAdjustedEps(ticker);
  if (!history || !periods.length) return [] as { date: string; pe: number | null }[];

  const marketSplits = priceSplits(history);
  const cutoff = new Date(history.asOf);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 10);
  const startDate = cutoff.toISOString().slice(0, 10);

  let active: (typeof periods)[number] | undefined;
  let next = 0;
  return history.dates.flatMap((date, index) => {
    if (date < startDate) return [];
    while (periods[next] && periods[next].filed_on < date) active = periods[next++];
    const close = history.rawCloses?.[index];
    if (!active || close == null || !Number.isFinite(close) || close <= 0) return [];
    const fresh = day(date) - day(active.ttm_quarter) <= 225;
    const adjustedEps = fresh ? verifiedAdjustment(active.adjusted_ttm_eps, active.reported_ttm_eps) : null;
    const factor = marketSplits.reduce((product, split) => date < split.date ? product * split.factor : product, 1);
    const normalizedClose = close / factor;
    const pe = adjustedEps != null && adjustedEps > 0 ? normalizedClose / adjustedEps : null;
    return [{ date, pe: pe != null && Number.isFinite(pe) ? pe : null }];
  });
}

function dailyEvSeries(ticker: string, edgar: EdgarFundamentals, history: NonNullable<Awaited<ReturnType<typeof readPrices>>>,
  filings: { date: string; filed?: string }[],
) {
  if ((edgar.reportingCurrency ?? "USD") !== "USD" || !canReviewValuation(ticker, edgar)) return [];
  const calculator = prepareValuationReview(ticker, edgar, history);
  const daily = calculator.dailyHistory(filings);
  const coveredDates = daily.flatMap(({ date, point }) => point ? [{ quarter: date }] : []);
  const enoughHistory = valuationHistorySpanYears(coveredDates) >= 4.75 && coveredDates.length >= 1000;
  return enoughHistory ? daily : [];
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
    const [indexed, roic, review, pe] = await Promise.all([
      readIndexedFinancialFilings(ticker).catch(() => []),
      ticker === "ASML" ? asmlSignalRoic(edgar) : loadSignalRoic(ticker, edgar.reportingCurrency ?? "USD", edgar.periodFrequency === "annual", 0, edgar.cik).catch(() => []),
      asml ? { points: asml.history(), current: asml.atLatestClose() } : readValuationReview(ticker),
      adjustedPeDays(ticker, historyRaw),
    ]);
    const cik = edgar.cik ?? stored?.cik;
    const indexedDates = new Set(indexed.map(row => row.date));
    const needsFilings = [...revenueEnds, ...edgar.operatingIncome.ends].some(end => end >= history.dates[0] && !indexedDates.has(end));
    const filings = cik && needsFilings
      ? [...indexed, ...await listFinancialFilings(cik, history.dates[0], false, { includeForeignAnnual: true }).catch(() => [])]
      : indexed;
    revenueAvailable = filingAvailability(filings);
    roicHistory = roic;
    const displayPoints = displayValuationPoints(ticker, edgar, review.points, review.current, history.price);
    evQuarters = displayPoints.map(({ quarter, ev_nopat }) => ({ date: quarter, value: ev_nopat }));

    peDays = pe;
    dailyEv = dailyEvSeries(ticker, edgar, history, filings).map(({ date, point }) => ({
      date,
      point: point && point.ev_nopat > 0
        ? { quarter: point.quarter, ev_nopat: point.ev_nopat }
        : null,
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
