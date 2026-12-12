import { NextResponse } from "next/server";
import { authorizedCron } from "@/lib/cronAuth";
import { readPendingStockRatings } from "@/lib/stockStore";
import { loadCurrentStockRatings } from "@/lib/watchlistMetrics";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  if (!authorizedCron(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const deadline = Date.now() + 40_000;
  const pending = await readPendingStockRatings(120);
  let checked = 0;
  for (let i = 0; i < pending.length && Date.now() < deadline; i += 8) {
    const batch = pending.slice(i, i + 8).map(({ ticker }) => ticker);
    await loadCurrentStockRatings(batch);
    checked += batch.length;
  }
  return NextResponse.json({ checked });
}
