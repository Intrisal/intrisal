/**
 * Reconstruct Graph Analysis signals through time and list recent transitions.
 * Uses the same helpers as the live Current signal (stockSignal + overallValuationFromSeries).
 */

import { trailingGrowth } from "@/lib/fiscalQuarter";
import { stockSignal, type StockSignal } from "@/lib/stockSignal";
import { overallValuationFromSeries } from "@/lib/valuationSignal";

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
    closes: closes.slice(0, dayIndex + 1),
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

  // Advance PE / EV / revenue pointers with the walk so each day is O(1) truncations.
  const peDates = inputs.peDays.map(({ date }) => date);
  const evDates = inputs.dailyEv.map(({ date }) => date);
  const quarterDates = inputs.evQuarters.map(({ date }) => date);
  let peEnd = -1;
  let evEnd = -1;
  let revenueEnd = -1;
  let quarterEnd = -1;
  let lastEvCurrent: number | null = null;
  let lastEvQuarterCap = "";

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
    while (revenueEnd + 1 < inputs.revenueEnds.length && inputs.revenueEnds[revenueEnd + 1]! <= asOf) {
      revenueEnd += 1;
    }
    const quarterCap = lastEvQuarterCap || asOf;
    while (quarterEnd + 1 < quarterDates.length && quarterDates[quarterEnd + 1]! <= quarterCap) {
      quarterEnd += 1;
    }

    const revenueGrowth = revenueEnd >= 0
      ? trailingGrowth(
        inputs.revenueValues.slice(0, revenueEnd + 1),
        inputs.revenueEnds.slice(0, revenueEnd + 1),
      )
      : null;

    const side = overallValuationFromSeries({
      evCurrent: lastEvCurrent,
      evQuarters: quarterEnd >= 0 ? inputs.evQuarters.slice(0, quarterEnd + 1) : [],
      peDays: peEnd >= 0 ? inputs.peDays.slice(0, peEnd + 1) : [],
    })?.side ?? null;

    series[day] = stockSignal(
      revenueGrowth,
      { price: closes[day]!, closes: closes.slice(0, day + 1) },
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
