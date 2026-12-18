import { unstable_cache } from "next/cache";
import { adminData } from "@/lib/adminData";
import { businessModelRiskRubricVersion, isMuseArchiveTicker, type MuseTag } from "@/lib/museDisruption";
import { riskSignalRule, type RiskSignalRule } from "@/lib/stockSignal";
import { isKnownFund } from "@/lib/market";
import { isStoredFund, readTickerIdentities } from "@/lib/stockStore";

type RiskAssessment = { level: MuseTag["exposure"] | null; rule: RiskSignalRule | undefined };

const readRiskAssessments = unstable_cache(async (runId: string) => {
  const [row] = await adminData<{ snapshot: Record<string, Pick<MuseTag, "business_model_risk" | "exposure" | "cyclicality" | "cycle_position">> }[]>(
    "muse_disruption_snapshots", { query: { select: "snapshot", run_id: "eq." + runId, limit: "1" } },
  );
  return Object.entries(row?.snapshot ?? {}).filter(([ticker]) => !isKnownFund(ticker))
    .map(([ticker, tag]): [string, RiskAssessment] => [
      ticker,
      {
        level: isMuseArchiveTicker(ticker) ? null : tag.business_model_risk ?? tag.exposure ?? null,
        rule: riskSignalRule(tag),
      },
    ]);
}, ["risk-outlook-assessments-v1"], { revalidate: 86_400 });

let lastAssessments = new Map<string, RiskAssessment>();

/** Resolve the active run and reuse the compact ratings for its immutable snapshot. */
export async function currentRiskAssessments(): Promise<ReadonlyMap<string, RiskAssessment>> {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return new Map();
  try {
    const [active] = await adminData<{ run_id: string; rubric_version: string }[]>(
      "muse_disruption_snapshots", { query: { select: "run_id,rubric_version", active: "eq.true", limit: "1" } },
    );
    const assessments = active?.rubric_version === businessModelRiskRubricVersion ? await readRiskAssessments(active.run_id) : [];
    const ruleTickers = assessments.filter(([, assessment]) => assessment.rule).map(([ticker]) => ticker);
    const identities = ruleTickers.length ? await readTickerIdentities(ruleTickers) : [];
    const funds = new Set(identities.filter(isStoredFund).map(({ ticker }) => ticker));
    lastAssessments = new Map(assessments.filter(([ticker]) => !funds.has(ticker)));
  } catch (error) {
    console.error("Could not refresh Risk Outlook assessments", error);
  }
  return lastAssessments;
}

export async function currentRiskSignalRules(): Promise<ReadonlyMap<string, RiskSignalRule>> {
  const assessments = await currentRiskAssessments();
  const rules = new Map<string, RiskSignalRule>();
  for (const [ticker, { rule }] of assessments) {
    if (rule) rules.set(ticker, rule);
  }
  return rules;
}
