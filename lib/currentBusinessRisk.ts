import { unstable_cache } from "next/cache";
import { adminData } from "@/lib/adminData";
import { businessModelRiskRubricVersion, type MuseTag } from "@/lib/museDisruption";

const readHighRiskTickers = unstable_cache(async (runId: string) => {
  const [row] = await adminData<{ snapshot: Record<string, Pick<MuseTag, "business_model_risk">> }[]>(
    "muse_disruption_snapshots", { query: { select: "snapshot", run_id: "eq." + runId, limit: "1" } },
  );
  return Object.entries(row?.snapshot ?? {}).flatMap(([ticker, tag]) =>
    tag.business_model_risk === "high" ? [ticker] : []);
}, ["high-business-model-risk-tickers-v1"], { revalidate: 86_400 });

let lastHighRiskTickers = new Set<string>();

/** Read the active run on each refresh and reuse the compact set for an immutable snapshot. */
export async function currentHighBusinessRiskTickers(): Promise<ReadonlySet<string>> {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return new Set();
  try {
    const [active] = await adminData<{ run_id: string; rubric_version: string }[]>(
      "muse_disruption_snapshots", { query: { select: "run_id,rubric_version", active: "eq.true", limit: "1" } },
    );
    lastHighRiskTickers = new Set(active?.rubric_version === businessModelRiskRubricVersion
      ? await readHighRiskTickers(active.run_id) : []);
  } catch (error) {
    console.error("Could not refresh high Business Model Risk signals", error);
  }
  return lastHighRiskTickers;
}
