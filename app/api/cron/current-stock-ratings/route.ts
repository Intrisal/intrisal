import { NextResponse } from "next/server";
import { authorizedCron } from "@/lib/cronAuth";
import { readPendingAdvancedKpiProjections, readPendingStockRatings } from "@/lib/stockStore";
import { loadAdvancedKpiDates } from "@/lib/advancedKpiProjection";
import { loadCurrentStockRatings } from "@/lib/watchlistMetrics";
import { syncChangedScreenerRows } from "@/lib/strongBuys";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!authorizedCron(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const deadline = Date.now() + 250_000;
  const pending = await readPendingStockRatings(420);
  let checked = 0;
  for (let i = 0; i < pending.length && Date.now() < deadline; i += 8) {
    const batch = pending.slice(i, i + 8).map(({ ticker }) => ticker);
    await loadCurrentStockRatings(batch);
    checked += batch.length;
  }
  for (let i = 0; i < 4 && Date.now() < deadline; i++) {
    if (!await syncChangedScreenerRows(120)) break;
  }
  if (Date.now() < deadline) {
    const kpiQueue = await readPendingAdvancedKpiProjections(16);
    for (let i = 0; i < kpiQueue.length && Date.now() < deadline; i += 4) {
      await Promise.allSettled(kpiQueue.slice(i, i + 4).map(({ ticker }) => loadAdvancedKpiDates(ticker)));
    }
  }
  return NextResponse.json({ checked });
}
