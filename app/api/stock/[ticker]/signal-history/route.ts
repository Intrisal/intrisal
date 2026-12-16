import { NextResponse } from "next/server";
import { isKnownFund, normalizeTicker } from "@/lib/market";
import { hasStockStore, readStoredStockKind } from "@/lib/stockStore";

import { unstable_cache } from "next/cache";
import { computeSignalHistory } from "@/lib/buildSignalHistory";
import { readBusinessRiskHistory } from "@/lib/businessRiskHistory";
import type { BusinessRiskChange } from "@/lib/signalHistory";

const readGraphSignalHistory = unstable_cache(
  (ticker: string, risk: BusinessRiskChange[]) => computeSignalHistory(ticker, 5, risk),
  ["graph-signal-history-v9"], {
  revalidate: 3600, tags: ["fundamental-ratios", "stock-prices"],
});

export async function GET(_request: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const ticker = normalizeTicker((await params).ticker);
  if (!/^[A-Z][A-Z0-9]{0,7}(?:[.-][A-Z0-9]{1,3})?$/.test(ticker)) {
    return NextResponse.json({ error: "Invalid ticker" }, { status: 400 });
  }
  if (!hasStockStore()) {
    return NextResponse.json({ changes: [] });
  }
  try {
    const isFund = isKnownFund(ticker) || await readStoredStockKind(ticker) === "fund";
    const risk = isFund ? [] : await readBusinessRiskHistory(ticker);
    const changes = await readGraphSignalHistory(ticker, risk);
    return NextResponse.json({ changes }, {
      headers: { "Cache-Control": "private, no-cache" },
    });
  } catch (error) {
    console.error("Could not load signal history for " + ticker, error);
    return NextResponse.json({ error: "Signal history unavailable" }, { status: 503 });
  }
}
