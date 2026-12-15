const levels = ["high", "med", "low", "insufficient-data"] as const;
const disruptionLevels = [...levels, "very-low"] as const;
export const disruptionRiskRubricVersion = "rubric-v2";
const cyclePositions = ["near_peak", "mid", "near_trough", "unknown"] as const;
export const deteriorationLabels = {
  revenue_growth_decelerating: "Revenue growth decelerating",
  operating_margin_compressing: "Operating margin compressing",
  fcf_conversion_low: "Low free cash flow conversion",
  share_count_rising: "Share count rising",
} as const;

type Level = typeof levels[number];
type CyclePosition = typeof cyclePositions[number];
type Check = keyof typeof deteriorationLabels;
type Source = { url: string; date: string; quote: string; product: string; event: "exposure" | "early_pressure" };

export type MuseTag = {
  ticker: string; exposure: typeof disruptionLevels[number]; reason: string; counterpoint: string; disruptor: string; evidence: string;
  escalation_trigger?: string;
  flag: "watch" | "none" | "insufficient-data"; cyclicality: Level; cyclicality_driver: string;
  cyclicality_reason: string; cycle_position: CyclePosition; deterioration_signals: Check[];
  deterioration_count: number | null; financial_period: string | null; tagged_date: string;
  source: Source | null;
};

export type MuseDelivery = {
  run_id: string; as_of: string; rubric_version: string; kind: "full" | "interim"; tags: MuseTag[];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const inList = <T extends string>(value: unknown, list: readonly T[]): value is T =>
  typeof value === "string" && (list as readonly string[]).includes(value);
const text = (value: unknown, limit: number): value is string =>
  typeof value === "string" && value.trim().length > 0 && value.length <= limit;
const isoDate = (value: unknown): value is string => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
};

function parseSource(value: unknown, asOf: string): Source | null {
  if (!isRecord(value) || !text(value.url, 500) || !isoDate(value.date) || value.date > asOf ||
    !text(value.quote, 600) || !text(value.product, 120) || !inList(value.event, ["exposure", "early_pressure"] as const)) return null;
  try {
    const url = new URL(value.url);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return { url: url.href, date: value.date, quote: value.quote, product: value.product, event: value.event };
  } catch {
    return null;
  }
}

function parseTag(row: unknown, asOf: string, rubric: string): MuseTag | null {
  const usesRiskRubric = rubric === disruptionRiskRubricVersion;
  if (!isRecord(row) || !text(row.ticker, 15) || !/^[A-Z0-9][A-Z0-9.-]*$/.test(row.ticker) ||
    !inList(row.exposure, usesRiskRubric ? disruptionLevels : levels) || !inList(row.cyclicality, levels) ||
    !inList(row.cycle_position, cyclePositions) || !inList(row.flag, ["watch", "none", "insufficient-data"] as const) ||
    !isoDate(row.tagged_date) || row.tagged_date > asOf || row.rubric_version !== rubric ||
    !text(row.reason, 800) || !text(row.counterpoint, 800) || !text(row.evidence, 1000) ||
    !text(row.disruptor, 120) || !text(row.cyclicality_driver, 160) || !text(row.cyclicality_reason, 800)) return null;
  if (!Array.isArray(row.deterioration_signals) ||
    !row.deterioration_signals.every(value => inList(value, Object.keys(deteriorationLabels) as Check[])) ||
    new Set(row.deterioration_signals).size !== row.deterioration_signals.length) return null;
  const metrics = isRecord(row.metrics) ? row.metrics : {};
  const financialPeriod = row.financial_period ?? metrics.latest_quarter;
  const broken = row.broken_series === true || (row.deterioration_unknown === true && row.deterioration_count === null);
  if (!broken && row.deterioration_count !== null && row.deterioration_count !== row.deterioration_signals.length) return null;
  const source = parseSource(row.source, asOf);
  if (row.source != null && !source) return null;
  if (usesRiskRubric) {
    if ((row.exposure === "med" || row.exposure === "high") && !source) return null;
    if (row.exposure !== "insufficient-data" && !text(row.escalation_trigger, 600)) return null;
    if (row.escalation_trigger != null && !text(row.escalation_trigger, 600)) return null;
  }
  return {
    ticker: row.ticker, exposure: row.exposure, reason: row.reason, counterpoint: row.counterpoint,
    ...(usesRiskRubric && typeof row.escalation_trigger === "string" ? { escalation_trigger: row.escalation_trigger } : {}),
    disruptor: row.disruptor, evidence: row.evidence, flag: row.flag, cyclicality: row.cyclicality,
    cyclicality_driver: row.cyclicality_driver, cyclicality_reason: row.cyclicality_reason,
    cycle_position: broken ? "unknown" : row.cycle_position,
    deterioration_signals: broken || row.deterioration_count === null ? [] : row.deterioration_signals,
    deterioration_count: broken || row.deterioration_count === null ? null : row.deterioration_signals.length,
    financial_period: !broken && isoDate(financialPeriod) && financialPeriod <= asOf ? financialPeriod : null,
    tagged_date: row.tagged_date, source,
  };
}

export function parseMuseDelivery(value: unknown, today = new Date().toISOString().slice(0, 10)): MuseDelivery | null {
  if (!isRecord(value) || !text(value.run_id, 100) || !/^[\w.-]+$/.test(value.run_id) ||
    !isoDate(value.as_of) || value.as_of > today || !text(value.rubric_version, 40) ||
    !inList(value.kind, ["full", "interim"] as const) || !Array.isArray(value.tags) ||
    value.tags.length < 1 || value.tags.length > 1500) return null;
  const tags: MuseTag[] = [];
  const seen = new Set<string>();
  for (const row of value.tags) {
    const tag = parseTag(row, value.as_of, value.rubric_version);
    if (!tag || seen.has(tag.ticker)) return null;
    seen.add(tag.ticker);
    tags.push(tag);
  }
  tags.sort((a, b) => a.ticker.localeCompare(b.ticker));
  return { run_id: value.run_id, as_of: value.as_of, rubric_version: value.rubric_version, kind: value.kind, tags };
}
