import { DAY_MS } from "@/lib/fiscalQuarter";

export const RANGE_MONTHS = { "1M": 1, "3M": 3, "6M": 6, "1Y": 12, "5Y": 60, "10Y": 120 };
export type Range = keyof typeof RANGE_MONTHS | "YTD";
export type ChartRange = Range | "MAX";
export const RANGE_OPTIONS = ["3M", "6M", "1Y", "5Y", "10Y"] as const;
export const STOCK_RANGE_OPTIONS = ["1M", "3M", "6M", "YTD", "1Y", "5Y", "10Y"] as const;

export function monthsBefore(date: Date, months: number) {
  const target = new Date(date);
  target.setUTCDate(1);
  target.setUTCMonth(target.getUTCMonth() - months);
  const end = new Date(target);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  target.setUTCDate(Math.min(date.getUTCDate(), end.getUTCDate()));
  return target;
}

export function availableChartRanges<T extends string | number>(
  dates: readonly string[], presets: readonly T[], months: (preset: T) => number,
  toleranceDays = 4, earlyDays = 0,
) {
  const ranges: { range: T | "MAX"; start: number }[] = [];
  if (dates.length < 2) return ranges;

  const first = Date.parse(dates[0]);
  const last = new Date(dates.at(-1)! + "T00:00:00Z");
  for (const preset of presets) {
    const cutoff = (preset === "YTD" ? new Date(Date.UTC(last.getUTCFullYear(), 0, 1)) : monthsBefore(last, months(preset))).getTime();
    if (first > cutoff + toleranceDays * DAY_MS) continue;
    const start = dates.findIndex((date) => Date.parse(date) >= cutoff - earlyDays * DAY_MS);
    if (start >= 0 && dates.length - start >= 2) ranges.push({ range: preset, start });
  }

  // MAX is useful only when it adds points beyond the longest preset.
  if (ranges.at(-1)?.start !== 0) ranges.push({ range: "MAX", start: 0 });
  return ranges;
}

// Keep valuation chart bounds independent of the full benchmark inputs.
export function valuationRanges(dates: readonly string[], daily: boolean, interrupted: boolean) {
  if (dates.length < 2) return [];
  const cutoff = monthsBefore(new Date(dates.at(-1)!), 120).getTime();
  const fullDecade = Date.parse(dates[0]) <= cutoff;
  const ranges = availableChartRanges(dates, RANGE_OPTIONS, p => RANGE_MONTHS[p],
    daily ? (interrupted ? 0 : 4) : 7, daily ? 0 : 7)
    .filter(({ range }) => range !== "MAX" && range !== "10Y");
  if (!fullDecade) ranges.push({ range: "MAX", start: 0 });
  else {
    // Quarterly reports may fall just before the cutoff. Never plot that extra week.
    const start = dates.findIndex(date => Date.parse(date) >= cutoff);
    if (start >= 0 && start < dates.length - 1) ranges.push({ range: "10Y", start });
  }
  return ranges;
}

/** Only advertise 10Y after a full decade. Preview responses carry the
 * first stored date separately so the controls stay stable during loading. */
export function graphRanges<T extends Range>(dates: readonly string[], presets: readonly T[],
  capStocks: boolean, earliest?: string) {
  const months = (range: Range) => range === "YTD" ? 0 : RANGE_MONTHS[range];
  const last = new Date(dates.at(-1)!);
  const decade = monthsBefore(last, 120).getTime();
  const first = Date.parse(earliest ?? dates[0]);
  const ranges = availableChartRanges(dates, presets, months)
    .filter(({range}) => !capStocks || (range !== "MAX" && (range !== "10Y" || first <= decade)));
  if (capStocks && dates.length > 1 && first > decade) ranges.push({ range: "MAX", start: 0 });
  const options = ranges.map(r => r.range);
  if (earliest && dates.length > 1) {
    const max = options.indexOf("MAX");
    if (max >= 0) options.splice(max, 1);
    for (const p of presets) {
      if (p !== "5Y" && p !== "10Y") continue;
      const tolerance = capStocks && p === "10Y" ? 0 : 4 * DAY_MS;
      if (first <= monthsBefore(last, months(p)).getTime() + tolerance && !options.includes(p)) options.push(p);
    }
    if (!capStocks || first > decade) options.push("MAX");
  }
  return { ranges, options };
}
