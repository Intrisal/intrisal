import { NextResponse } from "next/server";
import { isDisplayQuarantinedTicker, normalizeTicker } from "@/lib/market";
import { loadStockValuation } from "@/lib/stockValuationProjection";
import { loadDailyValuationHistory } from "@/lib/dailyValuation";
import { loadAdjustedPeHistory } from "@/lib/adjustedPe";

export async function GET(_request: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const ticker = normalizeTicker((await params).ticker);
  if (isDisplayQuarantinedTicker(ticker) || !/^[A-Z][A-Z0-9]{0,7}(?:[.-][A-Z0-9]{1,3})?$/.test(ticker)) {
    return NextResponse.json({ error: "Invalid ticker" }, { status: 400 });
  }
  try {
    const { daily, adjustedPe } = await loadStockValuation(ticker);
    return NextResponse.json({
      daily: { daily: daily.daily, unavailable: daily.unavailable },
      adjustedPe: { daily: adjustedPe.daily, latestUnavailable: adjustedPe.latestUnavailable },
    }, { headers: { "Cache-Control": "private, no-cache" } });
  } catch (error) {
    console.error("Could not load valuation for " + ticker, error);
    const [daily, adjustedPe] = await Promise.all([
      loadDailyValuationHistory(ticker).catch(() => null),
      loadAdjustedPeHistory(ticker).catch(() => null),
    ]);
    return daily || adjustedPe
      ? NextResponse.json({ daily, adjustedPe }, { headers: { "Cache-Control": "private, no-store" } })
      : NextResponse.json({ error: "Valuation unavailable" }, { status: 503 });
  }
}
