import { workflowUsage } from "@/lib/workflowUsage";
import { NextResponse } from "next/server";
import { adminData } from "@/lib/adminData";
import { authorizedCron } from "@/lib/cronAuth";

export function monitoredCron(job: string, run: (request: Request) => Promise<Response>) {
  return async (request: Request) => {
    if (!authorizedCron(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    // Await the start row so a platform kill cannot leave the job unrecorded.
    const id = crypto.randomUUID();
    const startedAt = Date.now();
    await adminData("workflow_runs", { body: { id, job }, prefer: "return=minimal" })
      .catch(() => console.error("cron_ledger_start_unavailable", { job }));
    const usage = { dbRequests: 0, dbResponseBytes: 0, priceBytes: 0, valuationBytes: 0 };
    let response: Response;
    try {
      response = await workflowUsage.run(usage, run, request);
    } catch {
      console.error("cron_unhandled_failure", { job });
      response = NextResponse.json({ error: "Scheduled job failed" }, { status: 500 });
    }

    const result = await response.clone().json().catch(() => null) as Record<string, unknown> | null;
    const metricKeys = ["attempted", "updated", "completed", "checked", "errors", "failed", "unattempted",
      "queued", "deferred", "barsImported", "sent", "skipped", "considered", "tickerCount", "quotaReached",
      "expectedClose", "tsxClose", "suppressed", "paused"] as const;
    const metrics = Object.fromEntries(metricKeys.flatMap(key => {
      const value = result?.[key];
      return typeof value === "number" || typeof value === "boolean"
        || ((key === "expectedClose" || key === "tsxClose") && typeof value === "string")
        ? [[key, value]] : [];
    }));
    const missing = Array.isArray(result?.missingLatestClose) ? result.missingLatestClose.length : 0;
    const partial = missing > 0 || Boolean(result?.quotaReached) ||
      ["errors", "failed", "unattempted", "deferred"].some(key => Number(metrics[key]) > 0);
    const status = !response.ok || result?.error ? "failed" : partial ? "partial" : "ok";
    const summary = { ...metrics, ...usage, missingCloses: missing,
      ...(missing && job === "prices" ? { missingLatestClose: result?.missingLatestClose } : {}),
      httpStatus: response.status, durationMs: Date.now() - startedAt };
    await adminData("workflow_runs", {
      method: "PATCH", query: { id: "eq." + id },
      body: { status, finished_at: new Date().toISOString(), metrics: summary }, prefer: "return=minimal",
    }).catch(() => console.error("cron_ledger_finish_unavailable", { job }));
    const log = status === "ok" ? console.info : console.warn;
    log("cron_result", { job, status, ...summary });
    return response;
  };
}

export async function pruneWorkflowLedger() {
  const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
  await Promise.all([
    adminData("workflow_runs", { method: "DELETE", query: { started_at: "lt." + since }, prefer: "return=minimal" }),
    adminData("workflow_deliveries", { method: "DELETE", query: { lease_until: "lt." + since }, prefer: "return=minimal" }),
  ]);
}
