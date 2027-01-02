import { adminData } from "@/lib/adminData";
import { businessModelRiskRubricVersion } from "@/lib/museDisruption";
import type { BusinessRiskChange } from "@/lib/signalHistory";
import backfill from "@/data/business-risk-backfill.json";
import cycleBackfill from "@/data/cycle-history-backfill.json";
import { riskSignalRule } from "@/lib/stockSignal";

/** First publication using today's score ranges. Older ratings are replayed through those ranges. */
const currentScoreRangesDate = "2026-12-30";

type ReviewedRisk = { evidenceDate: string; effectiveDate: string; high: boolean; reason: string; source: string;
  /** The stored score lands in a different band under today's ranges, so this replaces earlier published bands. */
  rescored?: boolean };

const marketDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/New_York" });

export async function readBusinessRiskHistory(ticker: string): Promise<BusinessRiskChange[]> {
  return (await readTickerRisk(ticker)).history;
}

export async function readTickerRisk(ticker: string) {
  const rows = await adminData<{ active: boolean; created_at: string; rubric_version: string; risk: string | null;
    cyclicality: string | null; cycle_position: string | null }[]>(
    "muse_disruption_snapshots", { query: {
      select: `active,created_at,rubric_version,risk:snapshot->"${ticker}"->>business_model_risk,cyclicality:snapshot->"${ticker}"->>cyclicality,cycle_position:snapshot->"${ticker}"->>cycle_position`,
      order: "created_at.asc,run_id.asc",
    } },
  );
  const byDate = new Map<string, BusinessRiskChange>();
  const firstPublished = rows.find(row => row.rubric_version === businessModelRiskRubricVersion && row.risk != null);
  const firstPublishedDate = firstPublished ? marketDate.format(new Date(firstPublished.created_at)) : undefined;
  const reviewed: ReviewedRisk[] = backfill[ticker as keyof typeof backfill] ?? [];
  const rescored = reviewed.filter(assessment => assessment.rescored);
  for (const assessment of reviewed) {
    if (assessment.effectiveDate < assessment.evidenceDate
      || (firstPublishedDate && assessment.effectiveDate >= (assessment.rescored ? currentScoreRangesDate : firstPublishedDate))) continue;
    byDate.set(assessment.effectiveDate, {
      publishedDate: assessment.effectiveDate,
      high: assessment.high,
      historicalReason: assessment.reason,
    });
  }
  for (const row of rows) {
    const publishedDate = marketDate.format(new Date(row.created_at));
    if (!firstPublishedDate || publishedDate < firstPublishedDate) continue;
    const correction = publishedDate < currentScoreRangesDate
      ? rescored.findLast(assessment => assessment.effectiveDate <= publishedDate) : undefined;
    const risk = correction ? (correction.high ? "high" : "med") : row.risk;
    const rule = row.rubric_version === businessModelRiskRubricVersion
      ? riskSignalRule({ business_model_risk: risk, cyclicality: row.cyclicality, cycle_position: row.cycle_position })
      : undefined;
    byDate.set(publishedDate, {
      publishedDate,
      high: rule === "force-sell",
      ...(correction?.high ? { historicalReason: correction.reason } : {}),
      ...(rule === "cap-at-buy" ? { cycleCap: true } : {}),
    });
  }
  const replay = cycleBackfill[ticker as keyof typeof cycleBackfill]?.changes ?? [];
  const cycleByDate = new Map(replay.filter(change => !firstPublishedDate || change.effectiveDate < firstPublishedDate)
    .map(change => [change.effectiveDate, change]));
  const dates = [...new Set([...byDate.keys(), ...cycleByDate.keys()])].sort();
  const changes: BusinessRiskChange[] = [];
  let published: BusinessRiskChange | undefined;
  let replayedCap = false;
  let previous = false;
  let previousCap = false;
  for (const date of dates) {
    published = byDate.get(date) ?? published;
    const replayed = cycleByDate.get(date);
    if (replayed) replayedCap = replayed.position !== "unknown";
    const useReplay = !firstPublishedDate || date < firstPublishedDate;
    const cap = useReplay ? replayedCap : published?.cycleCap;
    const change: BusinessRiskChange = {
      publishedDate: date,
      high: published?.high ?? false,
      ...(published?.historicalReason ? { historicalReason: published.historicalReason } : {}),
      ...(cap ? { cycleCap: true } : {}),
      ...(useReplay && replayed ? { cycleReplay: true } : {}),
    };
    if (change.high !== previous || Boolean(change.cycleCap) !== previousCap) changes.push(change);
    previous = change.high;
    previousCap = Boolean(change.cycleCap);
  }
  const active = rows.find(row => row.active && row.rubric_version === businessModelRiskRubricVersion);
  const rule = active && riskSignalRule({
    business_model_risk: active.risk, cyclicality: active.cyclicality, cycle_position: active.cycle_position,
  });
  // Always return booleans once an active rubric-v3 run exists, including when
  // this ticker is missing from the snapshot (Unavailable) so Signal Guide does
  // not fall through to Unconfirmed.
  const availability = active ? {
    businessRisk: !!active.risk && active.risk !== "insufficient-data",
    cyclicality: !!active.cyclicality && active.cyclicality !== "insufficient-data",
  } : {
    businessRisk: false,
    cyclicality: false,
  };
  return { history: changes, rule, availability };
}
