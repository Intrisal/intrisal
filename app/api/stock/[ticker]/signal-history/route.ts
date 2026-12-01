import { NextResponse } from "next/server";
import { normalizeTicker } from "@/lib/market";
import { hasStockStore, readSignalHistory } from "@/lib/stockStore";

export async function GET(_request: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const ticker = normalizeTicker((await params).ticker);
  if (!/^[A-Z][A-Z0-9]{0,7}(?:[.-][A-Z0-9]{1,3})?$/.test(ticker)) {
    return NextResponse.json({ error: "Invalid ticker" }, { status: 400 });
  }
  if (!hasStockStore()) {
    return NextResponse.json({ changes: [] });
  }
  try {
    return NextResponse.json({ changes: await readSignalHistory(ticker) }, {
      headers: { "Cache-Control": "private, max-age=300" },
    });
  } catch (error) {
    console.error("Could not load signal history for " + ticker, error);
    return NextResponse.json({ error: "Signal history unavailable" }, { status: 503 });
  }
}
