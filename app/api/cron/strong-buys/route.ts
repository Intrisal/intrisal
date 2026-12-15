import { NextResponse } from "next/server";
import { monitoredCron } from "@/lib/monitoredCron";
import { loadStrongBuys } from "@/lib/strongBuys";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function run(request: Request) {
  try {
    const snapshot = await loadStrongBuys();
    return NextResponse.json(snapshot
      ? { tickerCount: snapshot.tickerCount, computedAt: snapshot.computedAt }
      : { status: "already fresh or refreshing" });
  } catch (error) {
    console.error("Strong Buys cron refresh failed", error);
    return NextResponse.json({ error: "Strong Buys refresh failed" }, { status: 502 });
  }
}

export const GET = monitoredCron("strong-buys", run);
