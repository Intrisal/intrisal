import { NextResponse } from "next/server";
import { authorizedCron } from "@/lib/cronAuth";
import { loadStrongBuys } from "@/lib/strongBuys";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!authorizedCron(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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
