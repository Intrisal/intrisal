/**
 * Reconstruct Graph Analysis signals through time and list recent transitions.
 * Uses the same helpers as the live Current signal (stockSignal + overallValuationFromSeries).
 */

import { isAnnualSeries, trailingGrowth } from "@/lib/fiscalQuarter";
import { fundSignalAt, roicAsOf, signalFromAverages, signalWithRiskOutlook, stockSignal, type RiskSignalRule, type SignalInputs, type StockSignal } from "@/lib/stockSignal";
import {
  DEFAULT_SIGNAL_MEDIAN_YEARS,
  monthsBefore,
  evNopatBenchmark,
  medianOf,
  multipleGapPercent,
  overallValuationFromSeries,
  overallValuationGap,
  valuationBenchmarkSample,
  type ValuationOverallSide,
} from "@/lib/valuationSignal";

export type SignalChange = {
  date: string;
  from: StockSignal;
  to: StockSignal;
  reasons?: string[];
};

export type BusinessRiskChange = { publishedDate: string; high: boolean; historicalReason?: string; cycleCap?: true; cycleReplay?: true };

/** A published risk rating takes effect on its market calendar date. */
export function riskRuleAsOf(changes: readonly BusinessRiskChange[] | undefined, date: string): RiskSignalRule | undefined {
  const change = changes?.findLast(change => change.publishedDate <= date);
  if (change?.high) return "force-sell";
  if (change?.cycleCap) return "cap-at-buy";
}

/** Keep newly published transitions ahead of the reconstructed daily history.
 * Trigger rows have raw ratings. Saved rows with reasons came from an earlier replay,
 * so a fresh replay replaces them instead of sitting behind outdated rules.
 */
export function latestSignalHistory(
  replay: SignalChange[], saved: SignalChange[], risk: BusinessRiskChange[], limit = 5,
) {
  const recent: SignalChange[] = [];
  const head = replay[0];
  for (const entry of saved) {
    if (head && (entry.date < head.date || entry.reasons?.length)) break;
    const rule = entry.reasons?.length ? undefined : riskRuleAsOf(risk, entry.date);
    const from = signalWithRiskOutlook(entry.from, rule);
    const to = signalWithRiskOutlook(entry.to, rule);
    if (from === to) continue;
    if (head && entry.date === head.date && from === head.from && to === head.to) break;
    const last = recent.at(-1);
    if (last && (last.from !== to || last.date < entry.date)) break;
    recent.push({ ...entry, from, to });
    if (recent.length === limit) return recent;
  }
  if (!recent.length) return replay.slice(0, limit);
  // Several publications on one date can replace the single net daily move.
  const oldest = recent.at(-1)!;
  if (head && oldest.from !== head.to) {
    if (oldest.date !== head.date || oldest.from !== head.from) return replay.slice(0, limit);
    return [...recent, ...replay.slice(1)].slice(0, limit);
  }
  return [...recent, ...replay].slice(0, limit);
}

export function explainSignalChange(before: SignalInputs, after: SignalInputs, isFund = false) {
  const score = (values: SignalInputs) => isFund
    ? (values[2] ? "Strong Buy" : values[1] ? "Buy" : "Hold")
    : signalFromAverages(...values);
  const previous = score(before);
  const current = score(after);
  const reasons = [
    after[0] == null ? "Revenue growth data became unavailable."
      : before[0] == null ? "Revenue growth data became available."
        : after[0] > before[0] ? "Revenue growth improved." : "Revenue growth slowed.",
    after[1] ? "The stock fell below its 50-day moving average." : "The stock moved above its 50-day moving average.",
    after[2] ? "The stock fell below its 200-day moving average." : "The stock moved above its 200-day moving average.",
    after[3] === "above" ? "The stock became overvalued."
      : after[3] === "below" ? "The stock became undervalued."
        : after[3] === "fair" ? "The stock moved into fair value." : "Valuation data became unavailable.",
    after[4] == null ? "Return on invested capital data became unavailable."
      : before[4] == null ? "Return on invested capital data became available."
        : after[4] > before[4] ? "Return on invested capital improved." : "Return on invested capital weakened.",
  ];
  return reasons.filter((_, index) => {
    if (before[index] === after[index]) return false;
    const forward = [...before] as SignalInputs;
    const reverse = [...after] as SignalInputs;
    forward.splice(index, 1, after[index]);
    reverse.splice(index, 1, before[index]);
    return score(forward) !== previous || score(reverse) !== current;
  });
}

export type SignalHistoryInputs = {
  isFund?: boolean;
  dates: string[];
  closes: number[];
  revenueValues: number[];
  revenueEnds: string[];
  /** Actual filing date by fiscal period. Unknown dates are excluded from replay. */
  revenueAvailable?: Record<string, string>;
  roicHistory?: { end: string; available: string; value: number | null }[];
  businessRiskHistory?: BusinessRiskChange[];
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
 * Once a period is public, every earlier period is too, including interim reports
 * without a dated filing. Like the current rating, annual-only filers have no growth input.
 */
function revenueAsOf(inputs: SignalHistoryInputs, date: string) {
  const latest = inputs.revenueEnds.findLastIndex(end => {
    const available = inputs.revenueAvailable?.[end];
    return available && available >= end && available < date;
  });
  const ends = inputs.revenueEnds.slice(0, latest + 1);
  const growth = isAnnualSeries(inputs.revenueEnds) ? null
    : trailingGrowth(inputs.revenueValues.slice(0, latest + 1), ends);
  return { growth, end: ends.at(-1) };
}

/** Add the ROIC behind the current rating, dated by the filing that reported it. */
export function withRatedRoic(
  history: SignalHistoryInputs["roicHistory"],
  rating: { priceAsOf?: string; signalInputs?: SignalInputs | null } | null | undefined,
  end: string | undefined,
  available: string | undefined,
) {
  const value = rating?.signalInputs?.[4];
  if (!end || !available || available < end || value == null || !Number.isFinite(value)
    || (rating?.priceAsOf ?? "") < available) return history;
  const saved = history?.find(point => point.end === end);
  // A refiling can date the same figure after the prices the rating used.
  if (saved?.value === value && saved.available <= rating!.priceAsOf!) return history;
  return [...(history ?? []).filter(point => point.end < end),
    { end, available: saved && saved.available < available ? saved.available : available, value }];
}

/**
 * Signal as it would have printed on trading date `dates[dayIndex]`,
 * using only information with dates ≤ that session.
 */
export function stockSignalAsOf(inputs: SignalHistoryInputs, dayIndex: number): StockSignal | null {
  const { dates, closes, peDays, dailyEv, evQuarters } = inputs;
  if (dayIndex < 0 || dayIndex >= dates.length || dayIndex >= closes.length) return null;
  if (inputs.isFund) return fundSignalAt(closes, dayIndex);

  const asOf = dates[dayIndex]!;
  const riskRule = riskRuleAsOf(inputs.businessRiskHistory, asOf);
  if (riskRule === "force-sell") return "Sell";
  if (dayIndex < 1) return null;
  const historyAt = {
    price: closes[dayIndex]!,
    closes: closes.slice(Math.max(0, dayIndex - 199), dayIndex + 1),
  };

  const revenue = revenueAsOf(inputs, asOf);

  const peIndex = lastIndexAtOrBefore(peDays.map(({ date }) => date), asOf);
  const peAt = peIndex >= 0 ? peDays.slice(0, peIndex + 1) : [];

  const evIndex = lastIndexAtOrBefore(dailyEv.map(({ date }) => date), asOf);
  const point = dailyEv[evIndex]?.date === asOf ? dailyEv[evIndex]?.point : null;
  const evCurrent = point?.ev_nopat ?? null;
  const evQuarterCap = point?.quarter || asOf;

  const quartersAt = evNopatBenchmark(
    dailyEv.flatMap(({ date, point }) => point && date <= asOf ? [{ date, value: point.ev_nopat }] : []),
    evQuarters.flatMap(({ date, value }) => value != null && date <= evQuarterCap ? [{ date, value }] : []),
  ).points;
  const side = overallValuationFromSeries({
    evCurrent,
    evQuarters: quartersAt,
    peDays: peAt,
    asOf,
  })?.side ?? null;

  const roic = roicAsOf(inputs.roicHistory, asOf, revenue.end);
  return signalWithRiskOutlook(stockSignal(revenue.growth, historyAt, side, roic), riskRule);
}

/** Show only the rating and risk assessment known for the hovered session. */
export function graphHoverSignal(
  inputs: SignalHistoryInputs | null,
  dayIndex: number,
  date: string | undefined,
  riskHistory: BusinessRiskChange[] | undefined,
  current?: { date: string | undefined; signal: StockSignal | null },
): { value: StockSignal; label: string; title?: string } | null {
  if (current && date && date === current.date) {
    return current.signal ? { value: current.signal, label: current.signal, title: "Current signal" } : null;
  }
  if (!inputs?.isFund && date && riskRuleAsOf(riskHistory, date) === "force-sell") {
    const risk = riskHistory?.findLast(change => change.publishedDate <= date);
    return { value: "Sell", label: "Sell", title: risk?.historicalReason
      ? "Historical review: " + risk.historicalReason
      : "Business Model Risk was rated High for this session" };
  }
  const value = inputs ? stockSignalAsOf(inputs, dayIndex) : null;
  return value ? { value, label: value } : null;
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

/**
 * Signal for every session in `inputs.dates` (index-aligned).
 * Same as-of rules as the live Current signal / signal history walk, using
 * incremental sliding windows so 10Y daily series compute in < 1ms.
 */
export function stockSignalSeries(inputs: SignalHistoryInputs, onSession?: (day: number, factors: SignalInputs) => void): Array<StockSignal | null> {
  const { dates, closes, peDays, dailyEv, evQuarters } = inputs;
  if (inputs.isFund) return dates.map((_, day) => fundSignalAt(closes, day));
  const n = Math.min(dates.length, closes.length);
  const series: Array<StockSignal | null> = dates.map(() => null);
  if (n && riskRuleAsOf(inputs.businessRiskHistory, dates[0]!) === "force-sell") series[0] = "Sell";
  if (n < 2) return series;

  const months = DEFAULT_SIGNAL_MEDIAN_YEARS * 12;
  const peTimes = peDays.map(({ date }) => Date.parse(date));

  let peEnd = -1;
  let peLeft = 0;
  const peWindow: number[] = [];

  let evEnd = -1;
  const revenueEvents = [...new Set(Object.values(inputs.revenueAvailable ?? {}))].sort();
  let revenueEvent = 0;
  let revenue: ReturnType<typeof revenueAsOf> = { growth: null, end: undefined };

  let quarterEnd = -1;
  // Without two comparable quarters, the chart benchmarks against daily multiples.
  const firstEvDate = dailyEv.find(({ point }) => point)?.date ?? "";
  const firstQuarter = evQuarters.findIndex(({ date }) => date >= firstEvDate);
  const evDays: { date: string; value: number }[] = [];
  let evSeen = -1;
  let evLeft = 0;
  const evWindow: number[] = [];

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
    while (peEnd + 1 < peDays.length && peDays[peEnd + 1]!.date <= asOf) {
      peEnd += 1;
      const t = peTimes[peEnd]!;
      const v = peDays[peEnd]!.pe;
      if (Number.isFinite(t) && typeof v === "number" && Number.isFinite(v) && v > 0) {
        sortedInsert(peWindow, v);
      }
    }
    const startMs = monthsBefore(new Date(asOf), months).getTime();
    while (peLeft <= peEnd && (!Number.isFinite(peTimes[peLeft]!) || peTimes[peLeft]! < startMs)) {
      const t = peTimes[peLeft]!;
      const v = peDays[peLeft]!.pe;
      if (Number.isFinite(t) && typeof v === "number" && Number.isFinite(v) && v > 0) {
        sortedRemove(peWindow, v);
      }
      peLeft += 1;
    }

    // Advance daily EV/NOPAT pointer.
    while (evEnd + 1 < dailyEv.length && dailyEv[evEnd + 1]!.date <= asOf) evEnd++;
    const evPoint = dailyEv[evEnd]?.date === asOf ? dailyEv[evEnd]?.point : null;
    const lastEvCurrent = evPoint?.ev_nopat ?? null;
    while (evSeen < evEnd) {
      const { date, point } = dailyEv[++evSeen]!;
      if (point) {
        evDays.push({ date, value: point.ev_nopat });
        if (Number.isFinite(point.ev_nopat) && point.ev_nopat > 0) sortedInsert(evWindow, point.ev_nopat);
      }
    }

    // Advance revenue pointer (recompute trailingGrowth only when a new filing arrives).
    const initialRevenueEvent = revenueEvent;
    while (revenueEvents[revenueEvent] && revenueEvents[revenueEvent] < asOf) revenueEvent++;
    if (revenueEvent !== initialRevenueEvent) revenue = revenueAsOf(inputs, asOf);

    // Advance EV/NOPAT quarterly benchmark pointer (recompute median only on new quarter).
    const quarterCap = evPoint?.quarter;
    while (quarterCap && quarterEnd >= 0 && evQuarters[quarterEnd]!.date > quarterCap) {
      quarterEnd--;
    }
    while (quarterCap && quarterEnd + 1 < evQuarters.length && evQuarters[quarterEnd + 1]!.date <= quarterCap) {
      quarterEnd += 1;
    }
    const eligibleQuarters = firstQuarter < 0 ? []
      : evQuarters.slice(firstQuarter, quarterEnd + 1).filter(({ value }) => value != null);
    const evStart = monthsBefore(new Date(asOf), months).getTime();
    while (evLeft < evDays.length && Date.parse(evDays[evLeft]!.date) <= evStart) {
      const { value } = evDays[evLeft++]!;
      if (Number.isFinite(value) && value > 0) sortedRemove(evWindow, value);
    }
    let evMedian: number | null = null;
    if (evPoint && eligibleQuarters.length >= 2) {
      evMedian = medianOf(valuationBenchmarkSample(eligibleQuarters, asOf, DEFAULT_SIGNAL_MEDIAN_YEARS, false));
    } else if (evPoint && evDays[evLeft] && Date.parse(evDays[evLeft]!.date) <= evStart + 100 * 86_400_000) {
      // The benchmark excludes the session being rated.
      sortedRemove(evWindow, evPoint.ev_nopat);
      if (evWindow.length >= DEFAULT_SIGNAL_MEDIAN_YEARS * 3) {
        const mid = evWindow.length >>> 1;
        evMedian = evWindow.length % 2 ? evWindow[mid]! : (evWindow[mid - 1]! + evWindow[mid]!) / 2;
      }
      if (evPoint.ev_nopat > 0) sortedInsert(evWindow, evPoint.ev_nopat);
    }

    // Combine EV/NOPAT + adjusted P/E gaps in O(1).
    let side: ValuationOverallSide | null = null;
    if (
      lastEvCurrent != null &&
      Number.isFinite(lastEvCurrent) &&
      lastEvCurrent > 0 &&
      evMedian != null &&
      evMedian > 0 &&
      peEnd >= 1 &&
      peWindow.length > 0 &&
      Number.isFinite(peTimes[peEnd]!)
    ) {
      const peCurrent = peDays[peEnd]!.pe;
      if (typeof peCurrent === "number" && Number.isFinite(peCurrent) && peCurrent > 0) {
        const excludeCurrent = peDays[peEnd]!.date === asOf;
        if (excludeCurrent) sortedRemove(peWindow, peCurrent);
        const mid = peWindow.length >>> 1;
        const peMedian = peWindow.length % 2 === 0
          ? (peWindow[mid - 1]! + peWindow[mid]!) / 2 : peWindow[mid]!;
        let first = peLeft;
        while (first <= peEnd && (!Number.isFinite(peDays[first].pe) || (peDays[first].pe ?? 0) <= 0)) first++;
        const firstValid = first <= peEnd ? peDays[first] : undefined;
        const enoughHistory = peWindow.length >= DEFAULT_SIGNAL_MEDIAN_YEARS * 3
          && firstValid && Date.parse(firstValid.date) <= startMs + 100 * 86_400_000;
        if (peMedian > 0 && enoughHistory) {
          const evGap = multipleGapPercent(lastEvCurrent, evMedian);
          const peGap = multipleGapPercent(peCurrent, peMedian);
          side = overallValuationGap(evGap, peGap).side;
        }
        if (excludeCurrent) sortedInsert(peWindow, peCurrent);
      }
    }

    const factors: SignalInputs = [
      revenue.growth,
      day >= 49 && close < sum50 / 50,
      day >= 199 && close < sum200 / 200,
      side,
      roicAsOf(inputs.roicHistory, asOf, revenue.end),
    ];
    series[day] = signalWithRiskOutlook(signalFromAverages(...factors), riskRuleAsOf(inputs.businessRiskHistory, asOf));
    onSession?.(day, factors);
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
  let previous: StockSignal | null = series[0] ?? null;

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
 * Price-driven changes use trading days. Risk changes can also occur between sessions.
 */
export function recentSignalChanges(inputs: SignalHistoryInputs, limit = 5): SignalChange[] {
  if (limit <= 0) return [];
  if (inputs.isFund) {
    return recentSignalChangesFromSeries(inputs.dates, stockSignalSeries(inputs), limit).map(change => ({
      ...change,
      reasons: [change.to === "Strong Buy"
        ? "The ETF closed below its longer moving average."
        : change.to === "Hold"
          ? change.from === "Strong Buy"
            ? "The ETF closed at or above both moving averages."
            : "The ETF closed at or above its shorter moving average."
          : change.from === "Strong Buy"
            ? "The ETF closed at or above its longer moving average."
            : "The ETF closed below its shorter moving average."],
    }));
  }
  const factors: SignalInputs[] = [];
  stockSignalSeries(inputs, (day, values) => { factors[day] = values; });
  const tradingDates = inputs.dates.slice(0, inputs.closes.length);
  const riskDates = (inputs.businessRiskHistory ?? [])
    .map(change => change.publishedDate).filter(date => date >= tradingDates[0]);
  const dates = [...new Set([...tradingDates, ...riskDates])].sort();
  let session = -1;
  const sessionByDate = dates.map(date => {
    while (session + 1 < tradingDates.length && tradingDates[session + 1] <= date) session++;
    return session;
  });
  const series = dates.map((date, index) => {
    const values = factors[sessionByDate[index]];
    return signalWithRiskOutlook(values ? signalFromAverages(...values) : null, riskRuleAsOf(inputs.businessRiskHistory, date));
  });
  const dayByDate = new Map(dates.map((date, day) => [date, day]));
  return recentSignalChangesFromSeries(dates, series, limit).map(change => {
    const day = dayByDate.get(change.date)!;
    const previousRule = riskRuleAsOf(inputs.businessRiskHistory, dates[day - 1]!);
    const rule = riskRuleAsOf(inputs.businessRiskHistory, change.date);
    const wasHigh = previousRule === "force-sell";
    const isHigh = rule === "force-sell";
    if (wasHigh !== isHigh) {
      const risk = inputs.businessRiskHistory?.findLast(event => event.publishedDate <= change.date);
      return { ...change, reasons: [risk?.historicalReason ? "Historical review: " + risk.historicalReason
        : isHigh ? "Business Model Risk was rated High."
        : "Business Model Risk was no longer rated High."] };
    }
    const before = factors[sessionByDate[day - 1]];
    const after = factors[sessionByDate[day]];
    if (previousRule !== rule && before && after &&
      (signalFromAverages(...before) === "Strong Buy" || signalFromAverages(...after) === "Strong Buy")) {
      const assessment = inputs.businessRiskHistory?.findLast(event => event.publishedDate <= change.date);
      const reason = rule === "cap-at-buy"
        ? "High cyclicality near a peak or entering a downturn capped the signal at Buy."
        : "The cycle outlook no longer caps the signal at Buy.";
      return { ...change, reasons: [(assessment?.cycleReplay ? "Historical filing replay: " : "") + reason] };
    }
    const reasons = before && after ? explainSignalChange(before, after) : [];
    return { ...change, reasons: reasons.length ? reasons : ["Several signal factors changed together."] };
  });
}
