import { NextResponse } from "next/server";
import { getCompanySnapshot } from "@/lib/companyData";
import { loadCompactWatchlist, loadWatchlistSnapshots } from "@/lib/watchlistMetrics";
import { normalizeWatchlist } from "@/lib/watchlistStore";
import { currentHighBusinessRiskTickers } from "@/lib/currentBusinessRisk";
import { applyHighBusinessRiskSignal } from "@/lib/stockSignal";

export const dynamic = "force-dynamic";
/** Strong Buys watchlist batches need headroom beyond the default serverless limit. */
export const maxDuration = 60;

/**
 * GET /api/fundamentals?symbol=NVDA
 * GET /api/fundamentals?symbols=NVDA,MSFT,AAPL&view=watchlist — stored watchlist metrics only.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const many = url.searchParams.get("symbols")?.split(/[, ]+/).map((s) => s.trim()).filter(Boolean) ?? [];
  const one = url.searchParams.get("symbol")?.trim();
  const symbols = many.length ? many : one ? [one] : [];
  const includeWatchlistMetrics = many.length > 0 && url.searchParams.get("view") === "watchlist";

  if (!symbols.length) {
    return NextResponse.json({ error: "symbol or symbols is required" }, { status: 400 });
  }

  try {
    if (includeWatchlistMetrics) {
      const tickers = normalizeWatchlist(symbols);
      const [snapshots, highRiskTickers] = await Promise.all([
        url.searchParams.has("compact") ? loadCompactWatchlist(tickers) : loadWatchlistSnapshots(tickers),
        currentHighBusinessRiskTickers(),
      ]);
      const withCurrentSignals = Object.fromEntries(Object.entries(snapshots).map(([ticker, snapshot]) =>
        [ticker, applyHighBusinessRiskSignal(snapshot, highRiskTickers.has(ticker))]));
      return NextResponse.json(
        { snapshots: withCurrentSignals },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }

    // Sequential to respect SEC fair-access spacing inside the EDGAR client.
    const snapshots = [];
    for (const symbol of symbols.slice(0, 12)) {
      snapshots.push(await getCompanySnapshot(symbol));
    }

    if (many.length) {
      const bySymbol: Record<string, (typeof snapshots)[number]> = {};
      for (const snap of snapshots) bySymbol[snap.ticker] = snap;
      return NextResponse.json(
        { snapshots: bySymbol },
        { headers: { "Cache-Control": "private, max-age=120, must-revalidate" } },
      );
    }

    return NextResponse.json(snapshots[0], {
      headers: { "Cache-Control": "private, max-age=120, must-revalidate" },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load fundamentals";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
