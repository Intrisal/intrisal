import { after, NextResponse } from "next/server";
import { rebuildSignalHistory } from "@/lib/buildSignalHistory";
import { normalizeTicker } from "@/lib/market";
import type { StockSignal } from "@/lib/stockSignal";
import { syncStrongBuyTicker } from "@/lib/strongBuys";

export const dynamic = "force-dynamic";

const LIVE_SIGNALS = new Set<StockSignal>(["Strong Buy", "Buy", "Hold", "Sell"]);

/** PATCH one ticker into Signal Screener after Graph Analysis settles its Current signal. */
export async function POST(request: Request) {
  let body: { ticker?: string; signal?: StockSignal | null } = {};
  try {
    body = await request.json() as { ticker?: string; signal?: StockSignal | null };
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const ticker = normalizeTicker(body.ticker ?? "");
  if (!/^[A-Z][A-Z0-9]{0,7}(?:[.-][A-Z0-9]{1,3})?$/.test(ticker)) {
    return NextResponse.json({ error: "Invalid ticker" }, { status: 400 });
  }
  const liveSignal = body.signal && LIVE_SIGNALS.has(body.signal) ? body.signal : null;

  try {
    const result = await syncStrongBuyTicker(ticker, liveSignal);
    after(async () => {
      try {
        await rebuildSignalHistory(ticker);
      } catch (error) {
        console.error("Signal history rebuild failed after screener sync for " + ticker, error);
      }
    });
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Strong Buys ticker sync failed for " + ticker, error);
    return NextResponse.json({ error: "Could not sync Signal Screener" }, { status: 502 });
  }
}
