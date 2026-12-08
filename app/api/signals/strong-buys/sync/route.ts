import { after, NextResponse } from "next/server";
import { rebuildSignalHistory } from "@/lib/buildSignalHistory";
import { normalizeTicker } from "@/lib/market";
import type { SignalChange } from "@/lib/signalHistory";
import type { StockSignal } from "@/lib/stockSignal";
import { syncStrongBuyTicker } from "@/lib/strongBuys";
import { prependSignalHistoryChange } from "@/lib/stockStore";

export const dynamic = "force-dynamic";

const LIVE_SIGNALS = new Set<StockSignal>(["Strong Buy", "Buy", "Hold", "Sell"]);

function parseChange(raw: unknown): SignalChange | null {
  if (!raw || typeof raw !== "object") return null;
  const change = raw as Partial<SignalChange>;
  if (typeof change.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(change.date)) return null;
  if (!change.from || !LIVE_SIGNALS.has(change.from)) return null;
  if (!change.to || !LIVE_SIGNALS.has(change.to)) return null;
  if (change.from === change.to) return null;
  return { date: change.date, from: change.from, to: change.to };
}

/** PATCH one ticker into Signal Screener after Graph Analysis settles its Current signal. */
export async function POST(request: Request) {
  let body: { ticker?: string; signal?: StockSignal | null; change?: SignalChange | null } = {};
  try {
    body = await request.json() as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const ticker = normalizeTicker(body.ticker ?? "");
  if (!/^[A-Z][A-Z0-9]{0,7}(?:[.-][A-Z0-9]{1,3})?$/.test(ticker)) {
    return NextResponse.json({ error: "Invalid ticker" }, { status: 400 });
  }
  const liveSignal = body.signal && LIVE_SIGNALS.has(body.signal) ? body.signal : null;
  const liveChange = parseChange(body.change);

  try {
    // Persist the flip first so Weekly Digest can see it before the full history rebuild.
    if (liveChange) {
      await prependSignalHistoryChange(ticker, liveChange);
    }
    const result = await syncStrongBuyTicker(ticker, liveSignal);
    after(async () => {
      try {
        await rebuildSignalHistory(ticker);
      } catch (error) {
        console.error("Signal history rebuild failed after screener sync for " + ticker, error);
      }
    });
    return NextResponse.json(
      { ...result, change: liveChange },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    console.error("Strong Buys ticker sync failed for " + ticker, error);
    return NextResponse.json({ error: "Could not sync Signal Screener" }, { status: 502 });
  }
}
