/**
 * Reconstruct Graph Analysis signals through time and list recent transitions.
 * Uses the same helpers as the live Current signal (stockSignal + overallValuationFromSeries).
 */

import { trailingGrowth } from "@/lib/fiscalQuarter";
import { stockSignal, type StockSignal } from "@/lib/stockSignal";
import { DEFAULT_SIGNAL_MEDIAN_YEARS, gapVsMedianWindow, monthsBefore, multipleGapPercent, overallValuationFromSeries, overallValuationSide } from "@/lib/valuationSignal";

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

function sortedIndex(values: number[], target: number) {
  let low = 0;
  let high = values.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (values[mid]! < target) low = mid + 1;
    else high = mid;
  }
  return low;
}

function rollingPeGap(days: SignalHistoryInputs["peDays"]) {
  const values: number[] = [];
  const times = days.map(({ date }) => Date.parse(date));
  const usable = days.map(({ pe }, index) =>
    typeof pe === "number" && Number.isFinite(pe) && pe > 0 && Number.isFinite(times[index]) ? pe : null);
  let start = 0;
  let end = -1;
  let gap: number | null = null;

  return (nextEnd: number) => {
    if (nextEnd === end) return gap;
    while (end < nextEnd) {
      const value = usable[++end];
      if (value != null) values.splice(sortedIndex(values, value), 0, value);
    }
    const current = usable[end];
    if (end < 1 || current == null) return gap = null;
    const cutoff = monthsBefore(new Date(times[end]!), DEFAULT_SIGNAL_MEDIAN_YEARS * 12).getTime();
    while (start < end && !(times[start]! >= cutoff)) {
      const value = usable[start++];
      if (value != null) values.splice(sortedIndex(values, value), 1);
    }
    const mid = Math.floor(values.length / 2);
    const median = values.length % 2 ? values[mid]! : (values[mid - 1]! + values[mid]!) / 2;
    return gap = multipleGapPercent(current, median);
  };
}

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

/**
 * Signal for every session in `inputs.dates` (index-aligned). Day 0 is null.
 * Same as-of rules as the live Current signal / signal history walk.
 */
export function stockSignalSeries(inputs: SignalHistoryInputs): Array<StockSignal | null> {
  const { dates, closes } = inputs;
  const series: Array<StockSignal | null> = dates.map(() => null);
  if (dates.length < 2 || closes.length < 2) return series;

  // Advance PE / EV / revenue pointers without searching from the start each day.
  const peDates = inputs.peDays.map(({ date }) => date);
  const evDates = inputs.dailyEv.map(({ date }) => date);
  const quarterDates = inputs.evQuarters.map(({ date }) => date);
  let peEnd = -1;
  let evEnd = -1;
  let revenueEnd = -1;
  let quarterEnd = -1;
  let lastEvCurrent: number | null = null;
  let lastEvQuarterCap = "";
  let growthAt: number | null = null;
  const peGapAt = rollingPeGap(inputs.peDays);

  for (let day = 1; day < dates.length && day < closes.length; day++) {
    const asOf = dates[day]!;

    while (peEnd + 1 < peDates.length && peDates[peEnd + 1]! <= asOf) peEnd += 1;
    while (evEnd + 1 < evDates.length && evDates[evEnd + 1]! <= asOf) {
      evEnd += 1;
      const point = inputs.dailyEv[evEnd]?.point;
      if (point && point.ev_nopat > 0) {
        lastEvCurrent = point.ev_nopat;
        lastEvQuarterCap = point.quarter || asOf;
      }
    }
    const nextRevenueEnd = lastIndexAtOrBefore(inputs.revenueEnds, asOf, Math.max(0, revenueEnd));
    if (nextRevenueEnd !== revenueEnd) {
      revenueEnd = nextRevenueEnd;
      growthAt = trailingGrowth(
        inputs.revenueValues.slice(0, revenueEnd + 1),
        inputs.revenueEnds.slice(0, revenueEnd + 1),
      );
    }
    const quarterCap = lastEvQuarterCap || asOf;
    while (quarterEnd + 1 < quarterDates.length && quarterDates[quarterEnd + 1]! <= quarterCap) {
      quarterEnd += 1;
    }

    const peGap = peGapAt(peEnd);
    const evGap = peGap == null ? null : gapVsMedianWindow(lastEvCurrent,
      inputs.evQuarters.slice(0, quarterEnd + 1), DEFAULT_SIGNAL_MEDIAN_YEARS, false);
    const side = overallValuationSide(evGap, peGap);

    series[day] = stockSignal(
      growthAt,
      { price: closes[day]!, closes: closes.slice(Math.max(0, day - 199), day + 1) },
      side,
    );
  }

  return series;
}

/**
 * Walk the full price history once and return the most recent `limit` signal changes.
 * Dates are the first trading day the new signal would have printed.
 */
export function recentSignalChanges(inputs: SignalHistoryInputs, limit = 5): SignalChange[] {
  if (limit <= 0) return [];

  const series = stockSignalSeries(inputs);
  const { dates } = inputs;
  const changes: SignalChange[] = [];
  let previous: StockSignal | null = null;

  for (let day = 1; day < series.length; day++) {
    const signal = series[day];
    if (!signal) continue;
    if (previous && signal !== previous) {
      changes.push({ date: dates[day]!, from: previous, to: signal });
    }
    previous = signal;
  }

  return changes.slice(-limit).reverse();
}
