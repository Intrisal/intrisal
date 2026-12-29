/** Blended valuation signal from EV/NOPAT and adjusted P/E gaps vs their medians. */

export const VALUATION_FAIR_BAND = 10;

export function monthsBefore(date: Date, months: number) {
  const target = new Date(date);
  target.setUTCDate(1);
  target.setUTCMonth(target.getUTCMonth() - months);
  const end = new Date(target);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  target.setUTCDate(Math.min(date.getUTCDate(), end.getUTCDate()));
  return target;
}
export const EV_NOPAT_GAP_WEIGHT = 0.7;
export const ADJUSTED_PE_GAP_WEIGHT = 0.3;
export const DEFAULT_SIGNAL_MEDIAN_YEARS = 5;
const QUARTER_MS = 100 * 86_400_000;

export type ValuationOverallSide = "below" | "fair" | "above";
export type ValuationOverallLabel = "Undervalued" | "Fair Value" | "Overvalued";

export const VALUATION_OVERALL_STATUS: Record<ValuationOverallSide, ValuationOverallLabel> = {
  below: "Undervalued",
  fair: "Fair Value",
  above: "Overvalued",
};

export function medianOf(values: number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const midpoint = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[midpoint - 1]! + sorted[midpoint]!) / 2
    : sorted[midpoint]!;
}

/** Percent gap of current multiple vs a median sample (same math as valuation badges). */
export function multipleGapPercent(current: number, median: number) {
  return (current / median - 1) * 100;
}

/**
 * Gap of the latest multiple vs the median of points in the trailing window.
 * `inclusiveStart` matches adjusted P/E (≥ start); EV/NOPAT quarterly uses exclusive start.
 */
export function gapVsMedianWindow(
  current: number | null | undefined,
  series: { date: string; value: number | null | undefined }[],
  years = DEFAULT_SIGNAL_MEDIAN_YEARS,
  inclusiveStart = true,
  asOf = series.at(-1)?.date,
) {
  if (current == null || !Number.isFinite(current) || current <= 0) return null;
  const median = medianOf(valuationBenchmarkSample(series, asOf, years, inclusiveStart));
  return median != null && median > 0 ? multipleGapPercent(current, median) : null;
}

export function valuationBenchmarkSample(
  series: { date: string; value: number | null | undefined }[],
  asOf: string | undefined, years: number, inclusiveStart = true, allowNonpositive = false,
) {
  const end = Date.parse(asOf ?? "");
  if (!Number.isFinite(end)) return [];
  const start = monthsBefore(new Date(end), years * 12).getTime();
  let earliest = Infinity;
  const sample = series.flatMap(({ date, value }) => {
    const time = Date.parse(date);
    if (!Number.isFinite(time) || time >= end || value == null || !Number.isFinite(value) || (!allowNonpositive && value <= 0)) return [];
    if (inclusiveStart ? time < start : time <= start) return [];
    earliest = Math.min(earliest, time);
    return [value];
  });
  return sample.length >= years * 3 && earliest <= start + QUARTER_MS ? sample : [];
}

/**
 * Weighted gap: 70% EV/NOPAT badge gap + 30% adjusted P/E badge gap.
 * Same ±10 inclusive Fair Value band as the per-chart signals.
 */
export function overallValuationGap(evNopatGap: number, adjustedPeGap: number) {
  const gap = EV_NOPAT_GAP_WEIGHT * evNopatGap + ADJUSTED_PE_GAP_WEIGHT * adjustedPeGap;
  const comparisonPercent = Number(gap.toFixed(10));
  const side: ValuationOverallSide = comparisonPercent < -VALUATION_FAIR_BAND ? "below"
    : comparisonPercent > VALUATION_FAIR_BAND ? "above" : "fair";
  return { gap, side, label: VALUATION_OVERALL_STATUS[side] };
}

/** Display assessment for the Valuation tab. */
export function valuationDisplayStatus(evGap: number | null, peGap: number | null) {
  if (evGap != null && !Number.isFinite(evGap)) evGap = null;
  if (peGap != null && !Number.isFinite(peGap)) peGap = null;
  if (evGap === null && peGap === null) return { label: "Unavailable", side: "unavailable" } as const;
  if (evGap === null || peGap === null) return { label: "Limited coverage", side: "limited" } as const;
  const low = Number(Math.min(evGap, peGap).toFixed(10));
  const high = Number(Math.max(evGap, peGap).toFixed(10));
  if (low < -VALUATION_FAIR_BAND && high > VALUATION_FAIR_BAND) {
    return { label: "Mixed", side: "mixed" } as const;
  }
  const { label, side } = overallValuationGap(evGap, peGap);
  return { label, side };
}

/** Combine optional gaps; returns null when either side is missing. */
export function overallValuationSide(evNopatGap: number | null, adjustedPeGap: number | null): ValuationOverallSide | null {
  if (evNopatGap == null || adjustedPeGap == null) return null;
  if (!Number.isFinite(evNopatGap) || !Number.isFinite(adjustedPeGap)) return null;
  return overallValuationGap(evNopatGap, adjustedPeGap).side;
}

export function evNopatBenchmark(
  daily: { date: string; value: number }[],
  quarters: { date: string; value: number }[],
) {
  const eligibleQuarters = quarters.filter(({ date }) =>
    date >= (daily[0]?.date ?? "") && date <= (daily.at(-1)?.date ?? ""));
  return eligibleQuarters.length >= 2
    ? { points: eligibleQuarters, frequency: "quarterly" as const }
    : { points: daily, frequency: "daily" as const };
}

/** Blend valuation using the same qualified daily history and benchmark as the chart. */
export function currentOverallValuation(
  daily: { date: string; point: { ev_nopat: number } | null }[],
  quarters: { quarter: string; ev_nopat: number }[],
  peDays: { date: string; pe: number | null | undefined }[],
) {
  const latest = daily.at(-1)?.point;
  if (!latest) return null;
  const benchmark = evNopatBenchmark(
    daily.flatMap(({ date, point }) => point ? [{ date, value: point.ev_nopat }] : []),
    quarters.map(({ quarter, ev_nopat }) => ({ date: quarter, value: ev_nopat })),
  );
  return overallValuationFromSeries({
    evCurrent: latest.ev_nopat,
    evQuarters: benchmark.points,
    peDays,
    asOf: daily.at(-1)?.date,
  });
}

/**
 * Same blended signal as the Valuation tab overall banner:
 * EV/NOPAT gap vs quarterly median (exclusive window start) + adjusted P/E gap vs daily median.
 */
export function overallValuationFromSeries(opts: {
  evCurrent: number | null | undefined;
  evQuarters: { date: string; value: number | null | undefined }[];
  peDays: { date: string; pe: number | null | undefined }[];
  years?: number;
  asOf?: string;
}) {
  const years = opts.years ?? DEFAULT_SIGNAL_MEDIAN_YEARS;
  const evGap = gapVsMedianWindow(opts.evCurrent, opts.evQuarters, years, false, opts.asOf);
  const peGap = gapVsMedianWindow(
    opts.peDays.at(-1)?.pe,
    opts.peDays.map(({ date, pe }) => ({ date, value: pe })),
    years,
    true,
    opts.asOf,
  );
  if (evGap == null || peGap == null) return null;
  return overallValuationGap(evGap, peGap);
}
