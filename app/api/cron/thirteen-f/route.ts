import { NextResponse } from "next/server";
import { adminData } from "@/lib/adminData";
import { monitoredCron } from "@/lib/monitoredCron";
import { loadSnapshot, type Snapshot } from "@/lib/thirteenF/filing";
import { secReader, SecUnavailable } from "@/lib/thirteenF/sec";
import managers from "@/lib/thirteenF/managers.json";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

type Checkpoint = { cik: string; checked_at: string; accessions: string[] | null };

async function run() {
  const deadline = Date.now() + 85_000;
  const read = secReader(deadline);
  // Let the ten-minute lease expire even on success, preventing bursts from manual retries.
  const lease = await adminData<string>("rpc/audit_claim_delivery", {
    body: { p_workflow: "thirteen-f", p_key: "refresh", p_lease: crypto.randomUUID() },
  });
  if (lease !== "claimed") return NextResponse.json({ skipped: 1 });
  const rows = await adminData<Checkpoint[]>("thirteen_f_portfolios", {
    query: { select: "cik,checked_at,accessions:snapshot->accessions" },
  });
  const last = new Map(rows.map(row => [row.cik, row]));
  const checked = (cik: string) => Date.parse(last.get(cik)?.checked_at ?? "") || 0;
  const batch = Object.keys(managers).sort((a, b) => checked(a) - checked(b)).slice(0, 8);
  let attempted = 0, updated = 0, errors = 0, paused = false;
  for (const cik of batch) {
    if (Date.now() >= deadline) break;
    attempted++;
    let snapshot: Snapshot | null = null;
    let failed = false;
    try {
      snapshot = await loadSnapshot(read, cik, last.get(cik)?.accessions ?? []);
    } catch (error) {
      failed = true;
      errors++;
      paused = error instanceof SecUnavailable;
      console.warn("thirteen_f_refresh_failed", { cik, paused });
    }
    await adminData("rpc/save_thirteen_f_portfolio", {
      body: { p_cik: cik, p_snapshot: snapshot, p_failed: failed }, prefer: "return=minimal",
    });
    if (snapshot) updated++;
    if (paused) break;
  }
  return NextResponse.json({ attempted, updated, errors, paused, deferred: batch.length - attempted },
    { status: paused || errors === attempted ? 502 : 200 });
}

export const GET = monitoredCron("thirteen-f", run);
