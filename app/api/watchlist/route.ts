import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { normalizeWatchlist, readWatchlistVersion, writeUserWatchlist } from "@/lib/watchlistStore";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  try {
    return NextResponse.json(await readWatchlistVersion(session.sub));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load watchlist";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  try {
    const body = (await request.json().catch(() => null)) as { tickers?: unknown; version?: unknown } | null;
    if (!Array.isArray(body?.tickers) || !body.tickers.every(ticker => typeof ticker === "string")) {
      return NextResponse.json({ error: "A valid watchlist is required" }, { status: 400 });
    }
    const version = body.version;
    if (version !== null && (typeof version !== "string" || !Number.isFinite(Date.parse(version)))) {
      return NextResponse.json({ error: "Reload your watchlist before saving." }, { status: 409 });
    }
    const saved = await writeUserWatchlist(session.sub, normalizeWatchlist(body.tickers), version);
    return saved ? NextResponse.json(saved)
      : NextResponse.json({ error: "Watchlist changed elsewhere. Reload and try again." }, { status: 409 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save watchlist";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
