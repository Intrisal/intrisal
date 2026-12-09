/**
 * Reconstruct Graph Analysis signals through time and list recent transitions.
 * Uses the same helpers as the live Current signal (stockSignal + overallValuationFromSeries).
 */

import { trailingGrowth } from "@/lib/fiscalQuarter";
import { stockSignal, type StockSignal } from "@/lib/stockSignal";
import {
  DEFAULT_SIGNAL_MEDIAN_YEARS,
  medianOf,
  multipleGapPercent,
  overallValuationFromSeries,
  overallValuationGap,
  type ValuationOverallSide,
} from "@/lib/valuationSignal";

export type SignalChange = {
  date: string;
  from: StockSignal;
  to: StockSignal;
};

export type SignalHistoryInputs = {
  dates: string[];
  closes: number[];
  revenueValues: number[];
  revenueEnds: string[];
  peDays: { date: string; pe: number | null | undefined }[];
  /** Ascending session dates with optional EV/NOPAT points. */
  dailyEv: { date: string; point: { quarter: string; ev_nopat: number } | null }[];
  evQuarters: { date: string; value: number | null | undefined }[];
};

function lastIndexAtOrBefore(dates: string[], target: string, from = 0) {
  let index = from;
  while (index + 1 < dates.length && dates[index + 1]! <= target) index += 1;
  return dates[index]! <= target ? index : -1;
}

/**
 * Signal as it would have printed on trading date `dates[dayIndex]`,
 * using only information with dates ≤ that session.
 */
export function stockSignalAsOf(inputs: SignalHistoryInputs, dayIndex: number): StockSignal | null {
  const { dates, closes, revenueValues, revenueEnds, peDays, dailyEv, evQuarters } = inputs;
  if (dayIndex < 1 || dayIndex >= dates.length || dayIndex >= closes.length) return null;

  const asOf = dates[dayIndex]!;
  const historyAt = {
    price: closes[dayIndex]!,
    closes: closes.slice(Math.max(0, dayIndex - 199), dayIndex + 1),
  };

  const revenueIndex = lastIndexAtOrBefore(revenueEnds, asOf);
  const revenueGrowth = revenueIndex >= 0
    ? trailingGrowth(revenueValues.slice(0, revenueIndex + 1), revenueEnds.slice(0, revenueIndex + 1))
    : null;

  const peIndex = lastIndexAtOrBefore(peDays.map(({ date }) => date), asOf);
  const peAt = peIndex >= 0 ? peDays.slice(0, peIndex + 1) : [];

  const evIndex = lastIndexAtOrBefore(dailyEv.map(({ date }) => date), asOf);
  let evCurrent: number | null = null;
  let evQuarterCap = asOf;
  if (evIndex >= 0) {
    for (let index = evIndex; index >= 0; index--) {
      const point = dailyEv[index]?.point;
      if (point && point.ev_nopat > 0) {
        evCurrent = point.ev_nopat;
        evQuarterCap = point.quarter || asOf;
        break;
      }
    }
  }

  const quartersAt = evQuarters.filter(({ date }) => date <= evQuarterCap);
  const side = overallValuationFromSeries({
    evCurrent,
    evQuarters: quartersAt,
    peDays: peAt,
  })?.side ?? null;

  return stockSignal(revenueGrowth, historyAt, side);
}

function monthsBeforeMs(endMs: number, months: number) {
  const date = new Date(endMs);
  const target = new Date(endMs);
  target.setUTCDate(1);
  target.setUTCMonth(target.getUTCMonth() - months);
  const end = new Date(target);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  target.setUTCDate(Math.min(date.getUTCDate(), end.getUTCDate()));
  return target.getTime();
}

function sortedInsert(arr: number[], val: number) {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid]! < val) lo = mid + 1;
    else hi = mid;
  }
  arr.splice(lo, 0, val);
}

function sortedRemove(arr: number[], val: number) {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid]! < val) lo = mid + 1;
    else hi = mid;
  }
  if (lo < arr.length && arr[lo] === val) arr.splice(lo, 1);
}

function stockSignalFromSma(
  revenueGrowth: number | null,
  price: number,
  sma50: number,
  sma200: number,
  valuation: ValuationOverallSide | null,
): StockSignal {
  if (revenueGrowth !== null && Number(revenueGrowth.toFixed(10)) < 5) return "Sell";
  const below50 = price < sma50;
  const below200 = price < sma200;
  if (valuation == null) {
    if (below50 && below200) return "Strong Buy";
    if (below50 && !below200) return "Buy";
    return "Hold";
  }
  const growing = revenueGrowth !== null && Number(revenueGrowth.toFixed(10)) >= 5;
  if (!below50 && !below200) return valuation === "below" && growing ? "Buy" : "Hold";
  if (below50 && !below200) return valuation === "above" ? "Hold" : "Buy";
  if (below50 && below200) {
    if (valuation === "above") return "Hold";
    if (valuation === "below" && growing) return "Strong Buy";
    return "Buy";
  }
  return valuation === "below" && growing ? "Buy" : "Hold";
}

/**
 * Signal for every session in `inputs.dates` (index-aligned). Day 0 is null.
 * Same as-of rules as the live Current signal / signal history walk, using
 * incremental sliding windows so 10Y daily series compute in < 1ms.
 */
export function stockSignalSeries(inputs: SignalHistoryInputs): Array<StockSignal | null> {
  const { dates, closes, peDays, dailyEv, evQuarters, revenueEnds, revenueValues } = inputs;
  const n = Math.min(dates.length, closes.length);
  const series: Array<StockSignal | null> = dates.map(() => null);
  if (n < 2) return series;

  const months = DEFAULT_SIGNAL_MEDIAN_YEARS * 12;
  const peTimes = peDays.map(({ date }) => Date.parse(date));
  const qTimes = evQuarters.map(({ date }) => Date.parse(date));

  let peEnd = -1;
  let peLeft = 0;
  const peWindow: number[] = [];

  let evEnd = -1;
  let lastEvCurrent: number | null = null;
  let lastEvQuarterCap = "";

  let revenueEnd = -1;
  let cachedRevenueGrowth: number | null = null;

  let quarterEnd = -1;
  let cachedEvMedian: number | null = null;

  // Running SMA-50 and SMA-200 sums (day 0 seeded).
  let sum50 = closes[0]!;
  let sum200 = closes[0]!;

  for (let day = 1; day < n; day++) {
    const asOf = dates[day]!;
    const close = closes[day]!;
    sum50 += close;
    if (day >= 50) sum50 -= closes[day - 50]!;
    sum200 += close;
    if (day >= 200) sum200 -= closes[day - 200]!;

    // Advance PE sliding window.
    let peAdvanced = false;
    while (peEnd + 1 < peDays.length && peDays[peEnd + 1]!.date <= asOf) {
      peEnd += 1;
      peAdvanced = true;
      const t = peTimes[peEnd]!;
      const v = peDays[peEnd]!.pe;
      if (Number.isFinite(t) && typeof v === "number" && Number.isFinite(v) && v > 0) {
        sortedInsert(peWindow, v);
      }
    }
    if (peAdvanced && peEnd >= 1) {
      const endMs = peTimes[peEnd]!;
      if (Number.isFinite(endMs)) {
        const startMs = monthsBeforeMs(endMs, months);
        while (peLeft <= peEnd && (!Number.isFinite(peTimes[peLeft]!) || peTimes[peLeft]! < startMs)) {
          const t = peTimes[peLeft]!;
          const v = peDays[peLeft]!.pe;
          if (Number.isFinite(t) && typeof v === "number" && Number.isFinite(v) && v > 0) {
            sortedRemove(peWindow, v);
          }
          peLeft += 1;
        }
      }
    }

    // Advance daily EV/NOPAT pointer.
    while (evEnd + 1 < dailyEv.length && dailyEv[evEnd + 1]!.date <= asOf) {
      evEnd += 1;
      const point = dailyEv[evEnd]?.point;
      if (point && point.ev_nopat > 0) {
        lastEvCurrent = point.ev_nopat;
        lastEvQuarterCap = point.quarter || asOf;
      }
    }

    // Advance revenue pointer (recompute trailingGrowth only when a new filing arrives).
    let revAdvanced = false;
    while (revenueEnd + 1 < revenueEnds.length && revenueEnds[revenueEnd + 1]! <= asOf) {
      revenueEnd += 1;
      revAdvanced = true;
    }
    if (revAdvanced) {
      cachedRevenueGrowth = trailingGrowth(
        revenueValues.slice(0, revenueEnd + 1),
        revenueEnds.slice(0, revenueEnd + 1),
      );
    }

    // Advance EV/NOPAT quarterly benchmark pointer (recompute median only on new quarter).
    const quarterCap = lastEvQuarterCap || asOf;
    let qAdvanced = false;
    while (quarterEnd + 1 < evQuarters.length && evQuarters[quarterEnd + 1]!.date <= quarterCap) {
      quarterEnd += 1;
      qAdvanced = true;
    }
    if (qAdvanced) {
      if (quarterEnd >= 1 && Number.isFinite(qTimes[quarterEnd]!)) {
        const startMs = monthsBeforeMs(qTimes[quarterEnd]!, months);
        const sample: number[] = [];
        for (let i = 0; i <= quarterEnd; i++) {
          const t = qTimes[i]!;
          const v = evQuarters[i]!.value;
          if (Number.isFinite(t) && t > startMs && typeof v === "number" && Number.isFinite(v) && v > 0) {
            sample.push(v);
          }
        }
        cachedEvMedian = medianOf(sample);
      } else {
        cachedEvMedian = null;
      }
    }

    // Combine EV/NOPAT + adjusted P/E gaps in O(1).
    let side: ValuationOverallSide | null = null;
    if (
      lastEvCurrent != null &&
      Number.isFinite(lastEvCurrent) &&
      lastEvCurrent > 0 &&
      cachedEvMedian != null &&
      cachedEvMedian > 0 &&
      peEnd >= 1 &&
      peWindow.length > 0 &&
      Number.isFinite(peTimes[peEnd]!)
    ) {
      const peCurrent = peDays[peEnd]!.pe;
      if (typeof peCurrent === "number" && Number.isFinite(peCurrent) && peCurrent > 0) {
        const mid = peWindow.length >>> 1;
        const peMedian = peWindow.length % 2 === 0
          ? (peWindow[mid - 1]! + peWindow[mid]!) / 2
          : peWindow[mid]!;
        if (peMedian > 0) {
          const evGap = multipleGapPercent(lastEvCurrent, cachedEvMedian);
          const peGap = multipleGapPercent(peCurrent, peMedian);
          side = overallValuationGap(evGap, peGap).side;
        }
      }
    }

    const count50 = day < 50 ? day + 1 : 50;
    const count200 = day < 200 ? day + 1 : 200;
    series[day] = stockSignalFromSma(
      cachedRevenueGrowth,
      close,
      sum50 / count50,
      sum200 / count200,
      side,
    );
  }

  return series;
}

/** Extract the most recent `limit` signal transitions from an already-computed series. */
export function recentSignalChangesFromSeries(
  dates: string[],
  series: Array<StockSignal | null>,
  limit = 5,
): SignalChange[] {
  if (limit <= 0) return [];
  const changes: SignalChange[] = [];
  let previous: StockSignal | null = null;

  for (let day = 1; day < series.length && day < dates.length; day++) {
    const signal = series[day];
    if (!signal) continue;
    if (previous && signal !== previous) {
      changes.push({ date: dates[day]!, from: previous, to: signal });
    }
    previous = signal;
  }

  return changes.slice(-limit).reverse();
}

/**
 * Walk the full price history once and return the most recent `limit` signal changes.
 * Dates are the first trading day the new signal would have printed.
 */
export function recentSignalChanges(inputs: SignalHistoryInputs, limit = 5): SignalChange[] {
  if (limit <= 0) return [];
  return recentSignalChangesFromSeries(inputs.dates, stockSignalSeries(inputs), limit);
}
