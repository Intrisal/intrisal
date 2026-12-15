import { NextResponse } from "next/server";
import { normalizeTicker } from "@/lib/market";
import { hasStockStore, readSignalHistoryRows } from "@/lib/stockStore";

export const dynamic = "force-dynamic";

const TICKER_RE = /^[A-Z][A-Z0-9]{0,7}(?:[.-][A-Z0-9]{1,3})?$/;

/** Batch-read cached signal histories for Simulation entry pickers. */
export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("tickers") ?? "";
  const tickers = [...new Set(
    raw.split(",")
      .map((part) => normalizeTicker(part))
      .filter((ticker) => TICKER_RE.test(ticker)),
  )].slice(0, 40);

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
    const rows = await readSignalHistoryRows(tickers);
    const byTicker = new Map(rows.map((row) => [row.ticker, row]));
    const histories = Object.fromEntries(tickers.map((ticker) => {
      const row = byTicker.get(ticker);
      return [ticker, {
        changes: row?.changes ?? [],
        computedAt: row?.computed_at ?? null,
      }];
    }));
    return NextResponse.json({ histories }, { headers: { "Cache-Control": "private, max-age=60" } });
  } catch (error) {
    console.error("Batch signal history read failed", error);
    return NextResponse.json({ error: "Signal history unavailable" }, { status: 503 });
  }
}
