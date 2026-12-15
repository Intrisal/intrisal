import { NextResponse } from "next/server";
import { readBoundedJson, RequestBodyError } from "@/lib/requestGuards";
import { getSession } from "@/lib/auth";
import { normalizeWatchlist, readWatchlistVersion, writeUserWatchlist } from "@/lib/watchlistStore";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  try {
    return NextResponse.json(await readWatchlistVersion(session.sub));
  } catch {
    console.error("Watchlist read failed");
    return NextResponse.json({ error: "Could not load watchlist" }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  try {
    const body = (await readBoundedJson(request)) as { tickers?: unknown; version?: unknown } | null;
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
    if (error instanceof RequestBodyError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Watchlist save failed");
    return NextResponse.json({ error: "Could not save watchlist" }, { status: 503 });
  }
}
