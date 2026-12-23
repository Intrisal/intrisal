import type { CompanyKpiHistory } from "./stockStore";
import { bundledCompanyKpis } from "@/lib/mercadoLibreKpis";
import { isHiddenAdvancedMetric, advancedMetricKey, hasRecentAdvancedMetric, isAnnualAdvancedMetric } from "@/lib/companyKpiMetrics";

type Observation = [end: string, billions: number, accession: string];
type History = [cik: number, series: Record<string, Observation[]>, currency?: CompanyKpiHistory["currency"]];
// SEC Company Facts, point-in-time balances in billions of the reported currency.
const filings: Record<string, History> = require("../data/sec-advanced.json");

export function historicalMetrics(ticker: string): CompanyKpiHistory[] {
  const metrics = [...bundledCompanyKpis(ticker)];
  const entry = filings[ticker];
  if (Array.isArray(entry)) {
    const [cik, series, currency = "USD"] = entry;
    for (const [label, observations] of Object.entries(series)) {
      metrics.push({
        label, unit: "billions", currency,
        dates: observations.map(([end]) => end),
        values: observations.map(([, value]) => value),
        sources: observations.map(([, , accession]) => ({
          url: `https://www.sec.gov/Archives/edgar/data/${cik}/${accession.replaceAll("-", "")}/${accession}-index.htm`,
          release: false,
        })),
        sourceNote: "SEC EDGAR Company Facts",
      });
    }
  }
  return metrics;
}

export function supplementalMetrics(ticker: string) {
  return historicalMetrics(ticker).filter(metric => !isHiddenAdvancedMetric(metric.label) && hasRecentAdvancedMetric(metric));
}

export function withSupplementalMetrics(ticker: string, stored: CompanyKpiHistory[]) {
  const supplemental = historicalMetrics(ticker);
  if (!supplemental.length) return stored;
  const result = [...stored];
  for (const history of supplemental) {
    const key = advancedMetricKey(ticker, history.label);
    const index = result.findIndex(metric => advancedMetricKey(ticker, metric.label) === key
      && (metric.label === history.label || isAnnualAdvancedMetric(metric) === isAnnualAdvancedMetric(history)));
    if (index < 0) {
      if (hasRecentAdvancedMetric(history)) result.push(history);
      continue;
    }
    const current = result[index];
    if (history.currency !== current.currency || history.unit !== current.unit) continue;
    const points = new Map<string, { value: number; source?: NonNullable<CompanyKpiHistory["sources"]>[number] }>();
    for (const series of [history, current]) {
      series.dates.forEach((date, i) => points.set(date, { value: series.values[i], source: series.sources?.[i] }));
    }
    const dates = [...points.keys()].sort();
    const ordered = dates.map(date => points.get(date)!);
    result[index] = { ...current, dates, values: ordered.map(point => point.value),
      sources: ordered.every(point => point.source) ? ordered.map(point => point.source!) : undefined };
  }
  return result;
}

