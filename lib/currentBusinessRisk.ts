import { unstable_cache } from "next/cache";
import { adminData } from "@/lib/adminData";
import { businessModelRiskRubricVersion, type MuseTag } from "@/lib/museDisruption";
import { riskSignalRule, type RiskSignalRule } from "@/lib/stockSignal";
import { isKnownFund } from "@/lib/market";
import { isStoredFund, readTickerIdentities } from "@/lib/stockStore";

const readRiskRules = unstable_cache(async (runId: string) => {
  const [row] = await adminData<{ snapshot: Record<string, Pick<MuseTag, "business_model_risk" | "cyclicality" | "cycle_position">> }[]>(
    "muse_disruption_snapshots", { query: { select: "snapshot", run_id: "eq." + runId, limit: "1" } },
  );
  return Object.entries(row?.snapshot ?? {}).flatMap(([ticker, tag]): [string, RiskSignalRule][] => {
    const rule = riskSignalRule(tag);
    return rule && !isKnownFund(ticker) ? [[ticker, rule]] : [];
  });
}, ["risk-outlook-signal-rules-v2"], { revalidate: 86_400 });

let lastRiskRules = new Map<string, RiskSignalRule>();

/** Read the active run on each refresh and reuse the compact set for an immutable snapshot. */
export async function currentRiskSignalRules(): Promise<ReadonlyMap<string, RiskSignalRule>> {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return new Map();
  try {
    const [active] = await adminData<{ run_id: string; rubric_version: string }[]>(
      "muse_disruption_snapshots", { query: { select: "run_id,rubric_version", active: "eq.true", limit: "1" } },
    );
    const rules = active?.rubric_version === businessModelRiskRubricVersion ? await readRiskRules(active.run_id) : [];
    const identities = rules.length ? await readTickerIdentities(rules.map(([ticker]) => ticker)) : [];
    const funds = new Set(identities.filter(isStoredFund).map(({ ticker }) => ticker));
    lastRiskRules = new Map(rules.filter(([ticker]) => !funds.has(ticker)));
  } catch (error) {
    console.error("Could not refresh Risk Outlook signal rules", error);
  }
  return lastRiskRules;
}
