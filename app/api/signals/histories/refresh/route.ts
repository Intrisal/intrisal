import { NextResponse } from "next/server";
import { readBoundedJson } from "@/lib/requestGuards";
import { rebuildSignalHistory } from "@/lib/buildSignalHistory";
import { normalizeTicker } from "@/lib/market";
import { hasStockStore, readSignalHistoryRows } from "@/lib/stockStore";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const TICKER_RE = /^[A-Z][A-Z0-9]{0,7}(?:[.-][A-Z0-9]{1,3})?$/;
const STALE_MS = 18 * 60 * 60 * 1000;

/** Rebuild missing/stale signal_history rows for Simulation entry pickers. */
export async function POST(request: Request) {
  let body: { tickers?: string[] } = {};
  try {
    body = await readBoundedJson(request, 4096) as { tickers?: string[] };
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const tickers = [...new Set(
    (Array.isArray(body.tickers) ? body.tickers : [])
      .map((part) => normalizeTicker(String(part ?? "")))
      .filter((ticker) => TICKER_RE.test(ticker)),
  )].slice(0, 12);

  if (!tickers.length) {
    return NextResponse.json({ histories: {} }, { headers: { "Cache-Control": "private, no-store" } });
  }
  if (!hasStockStore()) {
    return NextResponse.json(
      { histories: Object.fromEntries(tickers.map((ticker) => [ticker, { changes: [], computedAt: null }])) },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }

  try {
    const existing = await readSignalHistoryRows(tickers);
    const computedAt = new Map(existing.map((row) => [row.ticker, row.computed_at ?? null]));
    const stale = tickers.filter((ticker) => {
      const stamp = computedAt.get(ticker);
      if (!stamp) return true;
      const age = Date.now() - Date.parse(stamp);
      return !Number.isFinite(age) || age > STALE_MS;
    });

    let cursor = 0;
    await Promise.all(Array.from({ length: Math.min(3, stale.length) }, async () => {
      while (cursor < stale.length) {
        const ticker = stale[cursor++]!;
        try {
          await rebuildSignalHistory(ticker, 5);
        } catch (error) {
          console.error("Signal history refresh failed for " + ticker, error);
        }
      }
    }));

    const rows = await readSignalHistoryRows(tickers);
    const byTicker = new Map(rows.map((row) => [row.ticker, row]));
    const histories = Object.fromEntries(tickers.map((ticker) => {
      const row = byTicker.get(ticker);
      return [ticker, {
        changes: row?.changes ?? [],
        computedAt: row?.computed_at ?? null,
      }];
    }));
    return NextResponse.json(
      { histories, refreshed: stale },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    console.error("Batch signal history refresh failed", error);
    return NextResponse.json({ error: "Could not refresh signal history" }, { status: 502 });
  }
}
