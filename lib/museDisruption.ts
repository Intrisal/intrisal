const levels = ["high", "med", "low", "insufficient-data"] as const;
const disruptionLevels = [...levels, "very-low"] as const;
export const disruptionRiskRubricVersion = "rubric-v2";
export const businessModelRiskRubricVersion = "rubric-v3";
export const businessRiskLabels = { high: "High", med: "Medium", low: "Low", "very-low": "Very Low", "insufficient-data": "Unavailable" } as const;
export const isMuseArchiveTicker = (ticker: string) => ticker === "AES";
const cyclePositions = ["near_peak", "entering_downturn", "mid", "near_trough", "unknown"] as const;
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
type PrimarySource = { url: string; date: string; title: string };
type EarlyPressure = {
  affected_product: string; what_changed: string; why_it_matters: string;
  supporting_quote: string; publication_date: string; primary_source_url: string;
};

export const contextOverviewLimits = {
  primary_risk_driver: 95,
  reason: 155,
  counterpoint: 145,
  escalation_trigger: 110,
  de_escalation_trigger: 110,
  cyclicality_reason: 125,
} as const;
export type ContextOverviewField = keyof typeof contextOverviewLimits;
type ContextOverview = Partial<Record<ContextOverviewField, string>>;

export type MuseTag = {
  ticker: string; exposure: typeof disruptionLevels[number]; reason: string; counterpoint: string; disruptor: string; evidence: string;
  escalation_trigger?: string;
  business_model_risk?: typeof disruptionLevels[number];
  business_risk_score?: number;
  primary_risk_driver?: string;
  de_escalation_trigger?: string;
  rating_change_explanation?: string;
  primary_sources?: PrimarySource[];
  cyclicality_evidence?: { segment: string; measure: string; cushion: string; sources: PrimarySource[] };
  early_pressure_evidence?: EarlyPressure;
  overview?: ContextOverview;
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

function httpsUrl(value: unknown): string | null {
  if (!text(value, 500)) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

function parseSource(value: unknown, asOf: string): Source | null {
  if (!isRecord(value) || !isoDate(value.date) || value.date > asOf ||
    !text(value.quote, 600) || !text(value.product, 120) || !inList(value.event, ["exposure", "early_pressure"] as const)) return null;
  const url = httpsUrl(value.url);
  return url ? { url, date: value.date, quote: value.quote, product: value.product, event: value.event } : null;
}

function parsePrimarySources(value: unknown, asOf: string): PrimarySource[] | null {
  if (!Array.isArray(value) || value.length > 24) return null;
  const sources: PrimarySource[] = [];
  for (const entry of value) {
    if (!isRecord(entry) || !text(entry.title, 400) || !isoDate(entry.date) || entry.date > asOf) return null;
    const url = httpsUrl(entry.url);
    if (!url) return null;
    sources.push({ title: entry.title, date: entry.date, url });
  }
  return sources;
}

function parseCyclicalityEvidence(row: Record<string, unknown>, asOf: string): MuseTag["cyclicality_evidence"] | null {
  const { cyclicality_sources, cyclicality_segment, cyclicality_measure, cyclicality_cushion } = row;
  if ([cyclicality_sources, cyclicality_segment, cyclicality_measure, cyclicality_cushion].every(value => value === undefined)) {
    return undefined;
  }
  const sources = parsePrimarySources(cyclicality_sources, asOf);
  if (!sources) return null;
  const hasDetails = [cyclicality_segment, cyclicality_measure, cyclicality_cushion].some(value => value != null);
  if (!hasDetails && !sources.length && row.cyclicality !== "med" && row.cyclicality !== "high") return undefined;
  if (!text(cyclicality_segment, 400) || !text(cyclicality_measure, 800) ||
    !text(cyclicality_cushion, 800) || !sources.length) return null;
  return { segment: cyclicality_segment, measure: cyclicality_measure, cushion: cyclicality_cushion, sources };
}

function parseBusinessModelRisk(row: Record<string, unknown>, asOf: string): Partial<MuseTag> | null {
  const risk = row.business_model_risk;
  const score = row.business_risk_score;
  if (score != null && (typeof score !== "number" || businessRiskBand(score) !== risk)) return null;
  if (!inList(risk, disruptionLevels) || risk !== row.exposure ||
    !text(row.primary_risk_driver, 400) || !text(row.rating_change_explanation, 800)) return null;
  if (risk !== "insufficient-data" && (!text(row.escalation_trigger, 600) || !text(row.de_escalation_trigger, 600))) return null;
  if (row.flag === "watch" && risk !== "high") return null;
  const sources = parsePrimarySources(row.primary_sources, asOf);
  if (!sources || (!sources.length && (risk === "med" || risk === "high"))) return null;
  const cycleEvidence = parseCyclicalityEvidence(row, asOf);
  if (cycleEvidence === null) return null;
  let earlyPressure: EarlyPressure | undefined;
  if (row.early_pressure === true) {
    const event = row.early_pressure_evidence;
    if (!isRecord(event) || !text(event.affected_product, 160) ||
      !text(event.what_changed, 800) || !text(event.why_it_matters, 800) ||
      !text(event.supporting_quote, 600) || !isoDate(event.publication_date) || event.publication_date > asOf) return null;
    const sourceUrl = httpsUrl(event.primary_source_url);
    if (!sourceUrl) return null;
    earlyPressure = {
      affected_product: event.affected_product, what_changed: event.what_changed, why_it_matters: event.why_it_matters,
      supporting_quote: event.supporting_quote, publication_date: event.publication_date, primary_source_url: sourceUrl,
    };
  } else if (row.early_pressure_evidence != null || (row.early_pressure != null && row.early_pressure !== false)) {
    return null;
  }
  const overview: ContextOverview = {};
  if (row.overview != null) {
    if (!isRecord(row.overview)) return null;
    for (const field of Object.keys(contextOverviewLimits) as ContextOverviewField[]) {
      const value = row.overview[field];
      if (value === undefined || (value === null && field === "cyclicality_reason" && row.cyclicality === "insufficient-data")) continue;
      if (!text(value, contextOverviewLimits[field])) return null;
      overview[field] = value.trim();
    }
  }
  return {
    business_model_risk: risk,
    ...(typeof score === "number" && { business_risk_score: score }),
    primary_risk_driver: row.primary_risk_driver,
    rating_change_explanation: row.rating_change_explanation,
    primary_sources: sources,
    ...(cycleEvidence ? { cyclicality_evidence: cycleEvidence } : {}),
    ...(text(row.escalation_trigger, 600) ? { escalation_trigger: row.escalation_trigger } : {}),
    ...(text(row.de_escalation_trigger, 600) ? { de_escalation_trigger: row.de_escalation_trigger } : {}),
    ...(earlyPressure ? { early_pressure_evidence: earlyPressure } : {}),
    ...(Object.keys(overview).length ? { overview } : {}),
  };
}

function parseTag(row: unknown, asOf: string, rubric: string): MuseTag | null {
  const usesRiskRubric = rubric === disruptionRiskRubricVersion;
  const isV3 = rubric === businessModelRiskRubricVersion;
  if (!isRecord(row) || !text(row.ticker, 15) || !/^[A-Z0-9][A-Z0-9.-]*$/.test(row.ticker) ||
    !inList(row.exposure, usesRiskRubric || isV3 ? disruptionLevels : levels) || !inList(row.cyclicality, levels) ||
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
  const businessModelRisk = isV3 ? parseBusinessModelRisk(row, asOf) : {};
  if (!businessModelRisk) return null;
  return {
    ticker: row.ticker, exposure: row.exposure, reason: row.reason, counterpoint: row.counterpoint,
    ...(usesRiskRubric && typeof row.escalation_trigger === "string" ? { escalation_trigger: row.escalation_trigger } : {}),
    disruptor: row.disruptor, evidence: row.evidence, flag: row.flag, cyclicality: row.cyclicality,
    cyclicality_driver: row.cyclicality_driver, cyclicality_reason: row.cyclicality_reason,
    cycle_position: broken || (isV3 && (row.cyclicality === "low" || row.cyclicality === "insufficient-data")) ? "unknown" : row.cycle_position,
    deterioration_signals: broken || row.deterioration_count === null ? [] : row.deterioration_signals,
    deterioration_count: broken || row.deterioration_count === null ? null : row.deterioration_signals.length,
    financial_period: !broken && isoDate(financialPeriod) && financialPeriod <= asOf ? financialPeriod : null,
    tagged_date: row.tagged_date, source,
    ...businessModelRisk,
  };
}

export function parseMuseDelivery(value: unknown, today = new Date().toISOString().slice(0, 10)): MuseDelivery | null {
  if (!isRecord(value) || !text(value.run_id, 100) || !/^[\w.-]+$/.test(value.run_id) ||
    !text(value.rubric_version, 40)) return null;
  const isV3 = value.rubric_version === businessModelRiskRubricVersion;
  const asOf = isV3 ? value.as_of_date : value.as_of;
  let kind = value.kind;
  if (isV3) {
    if (!inList(value.run_type, ["quarterly_snapshot", "interim_update"] as const) ||
      !text(value.model, 120) || !text(value.diff_summary, 2000)) return null;
    kind = value.run_type === "quarterly_snapshot" ? "full" : "interim";
  }
  const rows = isV3 ? value.updates : value.tags;
  if (!isoDate(asOf) || asOf > today || !inList(kind, ["full", "interim"] as const) ||
    !Array.isArray(rows) || rows.length < 1 || rows.length > 1500) return null;
  const tags: MuseTag[] = [];
  const seen = new Set<string>();
  const issuerRatings = new Map<string, MuseTag["exposure"]>();
  for (const row of rows) {
    const tag = parseTag(row, asOf, value.rubric_version);
    if (!tag || seen.has(tag.ticker)) return null;
    seen.add(tag.ticker);
    if (isV3) {
      if (!isRecord(row) || !text(row.name, 400) || !text(row.model, 120)) return null;
      if (isMuseArchiveTicker(tag.ticker)) {
        if (kind === "interim") return null;
        continue;
      }
      const issuer = row.name.trim().toLowerCase();
      const existing = issuerRatings.get(issuer);
      if (existing && existing !== tag.exposure) return null;
      issuerRatings.set(issuer, tag.exposure);
    }
    tags.push(tag);
  }
  if (tags.length === 0) return null;
  tags.sort((a, b) => a.ticker.localeCompare(b.ticker));
  return { run_id: value.run_id, as_of: asOf, rubric_version: value.rubric_version, kind, tags };
}
export function businessRiskBand(score: number): MuseTag["exposure"] | null {
  if (!Number.isInteger(score) || score < 1 || score > 10) return null;
  return score <= 2 ? "very-low" : score <= 4 ? "low" : score <= 7 ? "med" : "high";
}
