import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { buildWatchlistDigest } from "@/lib/watchlistDigest";
import { readUserWatchlist } from "@/lib/watchlistStore";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }
  try {
    const tickers = await readUserWatchlist(session.sub);
    // Preview is cached rows only — rebuilds stay on the Sunday cron.
    const digest = await buildWatchlistDigest(tickers, undefined, { refreshStale: false });
    return NextResponse.json(digest);
  } catch (error) {
    console.error("Watchlist digest preview failed:", error);
    return NextResponse.json({ error: "Could not load watchlist digest" }, { status: 500 });
  }
}
