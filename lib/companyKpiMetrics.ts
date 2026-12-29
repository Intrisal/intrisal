import type { CompanyKpiHistory } from "./stockStore";
import { DAY_MS, isAnnualSeries } from "@/lib/fiscalQuarter";

const segmentRevenueSuffix = / Segment Revenue(?: \(Annual\))?$/;

export function companyKpiTicker(ticker: string): string {
  return ticker === "GOOGL" ? "GOOG" : ticker;
}

export function segmentRevenueName(label: string): string | null {
  return segmentRevenueSuffix.test(label) ? label.replace(segmentRevenueSuffix, "") : null;
}

export function normalizeSegmentRevenueLabel(ticker: string, label: string): string {
  if (ticker === "SPCX" && segmentRevenueName(label) === "AI") {
    // The September 2026 10-Q identifies SI as the renamed AI segment.
    return label.replace(/^AI /, "SI ");
  }
  if (ticker === "PWR" && label === "Electric Power Segment Revenue (Annual)") {
    // The 2025 10-K identifies Electric as the reportable segment behind this tag.
    return "Electric Segment Revenue (Annual)";
  }
  return label;
}

function extendMetric(preferred: CompanyKpiHistory, alternate: CompanyKpiHistory): CompanyKpiHistory {
  if (preferred.unit !== alternate.unit || preferred.currency !== alternate.currency) return preferred;
  const points = new Map(preferred.dates.map((date, index) => [
    date, { value: preferred.values[index], source: preferred.sources?.[index] },
  ]));
  let matchingPeriods = 0;
  for (const [index, date] of alternate.dates.entries()) {
    const existing = points.get(date);
    if (!existing) continue;
    const value = alternate.values[index];
    if (Math.abs(existing.value - value) > Math.max(0.001, Math.abs(value) * 0.001)) return preferred;
    matchingPeriods++;
  }
  // Require a shared observation before joining series from different labels.
  if (!matchingPeriods) return preferred;
  for (const [index, date] of alternate.dates.entries()) {
    if (!points.has(date)) points.set(date, { value: alternate.values[index], source: alternate.sources?.[index] });
  }
  if (points.size === preferred.dates.length) return preferred;
  const dates = [...points.keys()].sort();
  const history = dates.map(date => points.get(date)!);
  return {
    ...preferred,
    dates,
    values: history.map(point => point.value),
    sources: history.every(point => point.source) ? history.map(point => point.source!) : undefined,
  };
}

export function advancedMetricName(ticker: string, label: string) {
  let name = normalizeSegmentRevenueLabel(ticker, label.trim())
    .replace(/ \(Annual\)$/i, "")
    .replace(/ Segment Revenue$/i, " Revenue");
  if (ticker === "AMZN") {
    name = name.replace(/^Amazon Web Services\b/i, "AWS")
      .replace(/^(International|North America) Net Sales$/i, "$1 Revenue");
  }
  if (ticker === "WMT") {
    name = name.replace(/^Sam'?s Club(?: U\.?S\.?)? Revenue$/i, "Sam's Club US Revenue")
      .replace(/^Walmart U\.?S\.? Revenue$/i, "Walmart US Revenue");
  }
  if (ticker === "NFLX") {
    name = name.replace(/\bUCAN\b/i, "US & Canada")
      .replace(/\bEMEA\b/i, "Europe, Middle East & Africa")
      .replace(/\bLATAM\b/i, "Latin America")
      .replace(/\bAPAC\b/i, "Asia Pacific");
  }
  if (ticker === "AMD") name = name.replace(/^Datacenter Revenue$/i, "Data Center Revenue");
  if (ticker === "INTU") name = name.replace(/^Credit Karma Inc Revenue$/i, "Credit Karma Revenue");
  return name.replace(/\s+/g, " ");
}

export function advancedMetricKey(ticker: string, label: string) {
  return advancedMetricName(ticker, label).toLowerCase().replace(/ & /g, " and ");
}

export function isAnnualAdvancedMetric(metric: CompanyKpiHistory) {
  // Microsoft first disclosed two comparable September quarters one year apart.
  if (metric.label === "Azure Revenue") return false;
  return / \(Annual\)\s*$/i.test(metric.label) || (!segmentRevenueName(metric.label) && isAnnualSeries(metric.dates));
}

export function isHiddenAdvancedMetric(label: string) {
  const name = label.trim().replace(/\s*\((annual|quarterly)\)$/i, "");
  return /^(total assets|accounts receivable(?:,? net)?|trade and other current receivables|inventor(?:y|ies)|goodwill)$/i.test(name);
}

export function isAdvancedValueMetric(label: string, unit: CompanyKpiHistory["unit"]) {
  return unit !== "percent" && !/\b(?:growth|yoy|cagr|percentage|percent)\b|%/i.test(label);
}

export function hasRecentAdvancedMetric(metric: CompanyKpiHistory, now = Date.now()) {
  const latest = Date.parse(metric.dates.at(-1) ?? "");
  const maximumAge = isAnnualAdvancedMetric(metric) ? 460 : 200;
  return latest >= now - maximumAge * DAY_MS;
}

function latestReportedAmount(metric: CompanyKpiHistory) {
  const scale = metric.unit === "units" ? 1 : 1_000_000_000;
  return (metric.values.at(-1) ?? -Infinity) * scale;
}

// Keep fiscal years and quarters in separate series.
export function advancedMetricOptions(ticker: string, metrics: CompanyKpiHistory[], now = Date.now()) {
  const unique = new Map<string, CompanyKpiHistory>();
  for (const metric of metrics) {
    if (!metric.dates.length || isHiddenAdvancedMetric(metric.label) || !isAdvancedValueMetric(metric.label, metric.unit)) continue;
    const key = advancedMetricKey(ticker, metric.label);
    const current = unique.get(key);
    if (current) {
      const annual = isAnnualAdvancedMetric(metric);
      const previousAnnual = isAnnualAdvancedMetric(current);
      if (annual !== previousAnnual) {
        if (annual) continue;
      } else {
        const freshness = metric.dates.at(-1)!.localeCompare(current.dates.at(-1)!);
        const preferCurrent = freshness < 0 || (freshness === 0 && segmentRevenueName(metric.label));
        unique.set(key, preferCurrent ? extendMetric(current, metric) : extendMetric(metric, current));
        continue;
      }
    }
    unique.set(key, metric);
  }
  return [...unique.values()].filter(metric => hasRecentAdvancedMetric(metric, now)).sort((a, b) =>
    latestReportedAmount(b) - latestReportedAmount(a) || a.label.localeCompare(b.label));
}
