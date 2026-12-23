import { NextResponse } from "next/server";
import { loadAdjustedPeHistory } from "@/lib/adjustedPe";
import { isDisplayQuarantinedTicker, normalizeTicker } from "@/lib/market";
import { readStockValuationPart } from "@/lib/stockStore";

export async function GET(_request: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const ticker = normalizeTicker((await params).ticker);
  if (isDisplayQuarantinedTicker(ticker) || !/^[A-Z][A-Z0-9]{0,7}(?:[.-][A-Z0-9]{1,3})?$/.test(ticker)) {
    return NextResponse.json({ error: "Invalid ticker" }, { status: 400 });
  }
  try {
    const history = await readStockValuationPart(ticker, "adjustedPe").catch(() => null) ?? await loadAdjustedPeHistory(ticker);
    return NextResponse.json({ daily: history.daily, latestUnavailable: history.latestUnavailable }, {
      headers: { "Cache-Control": "private, max-age=300" },
    });
  } catch (error) {
    console.error("Could not load adjusted P/E for " + ticker, error);
    return NextResponse.json({ error: "Adjusted P/E unavailable" }, { status: 503 });
  }
}
