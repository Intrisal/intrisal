import { adminData } from "@/lib/adminData";
import { businessModelRiskRubricVersion } from "@/lib/museDisruption";
import type { BusinessRiskChange } from "@/lib/signalHistory";

const marketDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/New_York" });

export async function readBusinessRiskHistory(ticker: string): Promise<BusinessRiskChange[]> {
  const rows = await adminData<{ created_at: string; rubric_version: string; risk: string | null }[]>(
    "muse_disruption_snapshots", { query: {
      select: `created_at,rubric_version,risk:snapshot->"${ticker}"->>business_model_risk`,
      order: "created_at.asc,run_id.asc",
    } },
  );
  const byDate = new Map<string, boolean>();
  for (const row of rows) {
    byDate.set(marketDate.format(new Date(row.created_at)),
      row.rubric_version === businessModelRiskRubricVersion && row.risk === "high");
  }
  const changes: BusinessRiskChange[] = [];
  let previous = false;
  for (const [publishedDate, high] of byDate) {
    if (high !== previous) changes.push({ publishedDate, high });
    previous = high;
  }
  return changes;
}
