export const DAY_MS = 86_400_000;

export function filingAvailability(filings: readonly { date: string; filed?: string }[]) {
  const dates: Record<string, string> = {};
  for (const { date, filed } of filings) {
    if (!filed || filed < date || !Number.isFinite(Date.parse(date)) || !Number.isFinite(Date.parse(filed))) continue;
    if (!dates[date] || filed < dates[date]) dates[date] = filed;
  }
  return dates;
}

export function isAnnualSeries(dates: readonly string[]) {
  if (dates.length < 2) return false;
  const gaps = dates.slice(1).map((date, index) => Date.parse(date) - Date.parse(dates[index]));
  return gaps.filter(gap => gap >= 300 * DAY_MS).length / gaps.length >= 0.7;
}

/** Compare the latest trailing 12 months with the same reporting period a year earlier. */
export function trailingGrowth(values: number[], dates: string[] = []) {
  if (!dates.length || dates.length !== values.length) return null;
  const end = Date.parse(dates[dates.length - 1]);
  const prior = dates.findIndex(date => Math.abs((end - Date.parse(date)) / DAY_MS - 365.25) <= 16);
  if (prior < 0 || values[prior] <= 0) return null;
  const growth = (values[values.length - 1] / values[prior] - 1) * 100;
  return Number.isFinite(growth) ? growth : null;
}

/** Lowest year-over-year TTM growth across consecutive fiscal years. */
export function minimumTrailingGrowthByYear(values: number[], dates: string[]) {
  const minimums: (number | null)[] = Array(9).fill(null);
  if (values.length !== dates.length) return minimums;

  let current = dates.length - 1;
  let minimum = Infinity;
  for (let year = 1; year <= 10; year++) {
    const end = Date.parse(dates[current] ?? "");
    const prior = dates.findIndex(date => Math.abs((end - Date.parse(date)) / DAY_MS - 365.25) <= 16);
    if (prior < 0 || values[prior] <= 0) break;
    const growth = (values[current] / values[prior] - 1) * 100;
    if (!Number.isFinite(growth)) break;
    minimum = Math.min(minimum, growth);
    if (year >= 2) minimums[year - 2] = minimum;
    current = prior;
  }
  return minimums;
}

// Covers 16- and 17-week fiscal fourth quarters, including 53-week years.
export function isFiscalQuarterGap(days: number) {
  return Number.isFinite(days) && days >= 70 && days <= 120;
}

export function reportedPeriodChange(
  current: { time: number; value: number },
  previous: { time: number; value: number } | undefined,
  annual: boolean,
) {
  if (!previous || previous.value === 0) return null;
  const days = (current.time - previous.time) / DAY_MS;
  const fraction = (current.value - previous.value) / Math.abs(previous.value);
  if (!(days > 0) || !Number.isFinite(fraction)) return null;
  const basis = annual && days >= 345 && days <= 385 ? "YoY"
    : !annual && isFiscalQuarterGap(days) ? "QoQ" : "vs. prior report";
  return { fraction, basis };
}

export function priorYearReport<T extends { time: number }>(current: T, reports: readonly T[]) {
  let match: T | undefined;
  let closest = 16 * DAY_MS;
  for (const report of reports) {
    const distance = Math.abs(current.time - report.time - 365.25 * DAY_MS);
    if (distance <= closest) {
      closest = distance;
      match = report;
    }
  }
  return match;
}

/** Keep only a continuous series ending at the issuer's latest report. */
export function currentFundamentalHistory(dates: string[], values: number[], latest: string, annual = false) {
  const empty = { dates: [], values: [] };
  if (!latest || !Number.isFinite(Date.parse(latest)) || dates.length !== values.length) return empty;
  const end = dates.lastIndexOf(latest);
  if (end < 1 || !Number.isFinite(values[end])) return empty;
  let start = end;
  while (start > 0 && Number.isFinite(values[start - 1])) {
    const days = (Date.parse(dates[start]) - Date.parse(dates[start - 1])) / DAY_MS;
    if (annual ? !(days >= 345 && days <= 385) : !isFiscalQuarterGap(days)) break;
    start--;
  }
  if (start === end) return empty;
  return { dates: dates.slice(start, end + 1), values: values.slice(start, end + 1) };
}

// Share counts can be reported less often than revenue. Keep the actual filing
// dates and stop at gaps instead of carrying a count into a later quarter.
export function reportedShareHistory(dates: string[], values: number[], latest: string, annual: boolean) {
  const current = currentFundamentalHistory(dates, values, latest, annual);
  if (current.dates.length || !latest || dates.length !== values.length) return current;
  for (let end = dates.findLastIndex(date => date <= latest); end >= 1; end--) {
    const yearly = annual || isAnnualSeries(dates.slice(end - 1, end + 1));
    const series = currentFundamentalHistory(dates, values, dates[end], yearly);
    if (series.dates.length) return series;
  }
  return current;
}
