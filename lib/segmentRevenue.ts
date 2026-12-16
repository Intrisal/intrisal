import type { SegmentFact } from "./inlineFilingFacts";
import type { QuarterlySeries } from "./edgar";
import { DAY_MS, isFiscalQuarterGap } from "@/lib/fiscalQuarter";

export type SegmentRow = {
  period_end: string; metric_name: string; value: number; currency: string;
  source_locator: string; source_url: string; filed_on: string;
};

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const matches = (values: number[], total: number) => total > 0 && Math.abs(sum(values) - total) < 1e-8;

export function reportedSegments(facts: SegmentFact[], url: string, filed: string, currency: string): SegmentRow[] {
  const groups = new Map<string, Map<string, number>>();
  for (const { concept, member, unit, start, end, val, product } of facts) {
    if (product || unit !== currency || /elimination|corporate|unallocated|reconciliation|allsegments/i.test(member)) continue;
    const key = [concept, start, end].join(" ");
    const values = groups.get(key) ?? new Map<string, number>();
    values.set(member, values.has(member) && values.get(member) !== val ? NaN : val);
    groups.set(key, values);
  }
  const rows: SegmentRow[] = [];
  for (const [key, values] of groups) {
    const [concept, start, end] = key.split(" ");
    const days = (Date.parse(end) - Date.parse(start)) / DAY_MS + 1;
    const annual = days >= 350 && days <= 380;
    if (!annual && !isFiscalQuarterGap(days)) continue;
    const total = values.get("");
    values.delete("");
    const amounts = [...values.values()];
    if (!total || values.size < 2 || amounts.some(v => v < 0) || sum(amounts) !== total) continue;
    for (const [member, val] of values) {
      const label = member.split(":").at(-1)!.replace(/Member$/, "")
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z])([A-Z][a-z])/g, "$1 $2").replace(/ Segment$/, "");
      rows.push({ metric_name: label + " Segment Revenue" + (annual ? " (Annual)" : ""),
        period_end: end, value: val / 1e9, currency, filed_on: filed, source_url: url,
        source_locator: concept + " / " + member + " / " + start + " to " + end });
    }
  }
  return rows;
}

// Product dimensions can overlap. Match only existing series, never add these
// values together or treat a product as a reportable business segment.
export function reportedProducts(facts: SegmentFact[], history: SegmentRow[], url: string, filed: string, currency: string) {
  const rows: SegmentRow[] = [];
  const key = (name: string) => name.toLowerCase().replace(/member$/, "").replace(/revenues?$/, "").replace(/[^a-z0-9]/g, "");
  for (const label of new Set(history.map(row => row.metric_name))) {
    if (!label.endsWith(" Revenue") || label.endsWith(" Segment Revenue")) continue;
    const name = key(label);
    const matches = facts.filter(fact => fact.product && fact.unit === currency && fact.val >= 0
      && key(fact.member.split(":").at(-1)!) === name
      && isFiscalQuarterGap((Date.parse(fact.end) - Date.parse(fact.start)) / DAY_MS + 1));
    if (!matches.length || new Set(matches.map(fact => fact.val)).size !== 1) continue;
    const { concept, member, start, end, val } = matches[0];
    if (!history.some(row => row.currency === currency && row.metric_name === label
      && isFiscalQuarterGap((Date.parse(end) - Date.parse(row.period_end)) / DAY_MS))) continue;
    rows.push({ metric_name: label, value: val / 1e9, period_end: end, currency, filed_on: filed, source_url: url,
      source_locator: concept + " / " + member + " / " + start + " to " + end });
  }
  return rows;
}

// Only derive a fourth quarter from identical XBRL members on the same reporting basis.
// A changed segment definition, missing period or unreconciled total leaves a gap.
export function fourthQuarterSegments(year: SegmentRow[], history: SegmentRow[], revenue: QuarterlySeries) {
  const end = year[0]?.period_end;
  const i = revenue.ends.indexOf(end);
  if (i < 3 || year.length < 2) return [];
  const dates = revenue.ends.slice(i - 3, i + 1);
  const totals = revenue.values.slice(i - 3, i + 1);
  if (dates.slice(1).some((d, j) => !isFiscalQuarterGap((Date.parse(d) - Date.parse(dates[j])) / DAY_MS))
    || !matches(year.map(row => row.value), sum(totals))) return [];
  const periods = dates.slice(0, 3).map(() => [] as number[]);
  const rows: SegmentRow[] = [];
  for (const annual of year) {
    const label = annual.metric_name.replace(/ \(Annual\)$/, "");
    const [concept, member, range] = annual.source_locator.split(" / ");
    if (label === annual.metric_name || !member || !range || annual.period_end !== end
      || annual.currency !== year[0].currency || annual.source_url !== year[0].source_url) return [];
    const values: number[] = [];
    let start = range.slice(0, 10);
    for (const [j, period] of dates.slice(0, 3).entries()) {
      const previous = history.find(row => row.period_end === period && row.metric_name === label);
      if (!previous || previous.currency !== annual.currency || previous.filed_on > annual.filed_on
        || previous.source_locator !== concept + " / " + member + " / " + start + " to " + period) return [];
      periods[j].push(previous.value);
      values.push(previous.value);
      start = new Date(Date.parse(period) + DAY_MS).toISOString().slice(0, 10);
    }
    const value = Math.round((annual.value - sum(values)) * 1e9) / 1e9;
    const existing = history.find(row => row.period_end === end && row.metric_name === label);
    if (value < 0 || (existing && existing.value !== value)) return [];
    rows.push({ ...annual, metric_name: label, value,
      source_locator: annual.source_locator + " less quarters ended " + dates.slice(0, 3).join(", ") });
  }
  return periods.every((values, j) => matches(values, totals[j])) && matches(rows.map(row => row.value), totals[3]) ? rows : [];
}
