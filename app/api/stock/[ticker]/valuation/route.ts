import { loadDisplayValuation } from "@/lib/loadDisplayValuation";
import { NextResponse } from "next/server";
import { isDisplayQuarantinedTicker, normalizeTicker } from "@/lib/market";
import { loadStockValuation } from "@/lib/stockValuationProjection";
import { loadChartHistory } from "@/lib/dailyValuation";
import { chartPeDays, loadAdjustedPeHistory } from "@/lib/adjustedPe";
import { FOREIGN_VALUATIONS, loadForeignValuationHistory } from "@/lib/foreignValuation";

export async function GET(_request: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const ticker = normalizeTicker((await params).ticker);
  if (isDisplayQuarantinedTicker(ticker) || !/^[A-Z][A-Z0-9]{0,7}(?:[.-][A-Z0-9]{1,3})?$/.test(ticker)) {
    return NextResponse.json({ error: "Invalid ticker" }, { status: 400 });
  }
  if (new URL(_request.url).searchParams.get("display") === "true") {
    try {
      return NextResponse.json(await loadDisplayValuation(ticker), { headers: { "Cache-Control": "private, no-store" } });
    } catch (error) {
      console.error("Could not load display valuation for " + ticker, error);
      return NextResponse.json({ error: "Valuation unavailable" }, { status: 503 });
    }
  }
  try {
    // Loaded separately so the stored projection, and the ratings that read it, stay unchanged.
    const [{ daily: stored, adjustedPe }, foreign] = await Promise.all([
      loadStockValuation(ticker),
      FOREIGN_VALUATIONS[ticker] ? loadForeignValuationHistory(ticker).catch((error) => {
        console.error("Could not load foreign valuation for " + ticker, error);
        return null;
      }) : null,
    ]);
    const original = stored.daily.length ? stored : foreign ?? stored;
    const daily = !original.daily.length && original.unavailable?.availableSince && !foreign
      ? await loadChartHistory(ticker).catch(() => original) : original;
    return NextResponse.json({
      daily: { daily: daily.daily, unavailable: daily.unavailable, basis: daily.basis },
      adjustedPe: { daily: chartPeDays(ticker, adjustedPe.daily), latestUnavailable: adjustedPe.latestUnavailable },
    }, { headers: { "Cache-Control": "private, no-cache" } });
  } catch (error) {
    console.error("Could not load valuation for " + ticker, error);
    const [daily, adjustedPe] = await Promise.all([
      loadChartHistory(ticker).catch(() => null),
      loadAdjustedPeHistory(ticker).catch(() => null),
    ]);
    return daily || adjustedPe
      ? NextResponse.json({ daily, adjustedPe: adjustedPe && { ...adjustedPe, daily: chartPeDays(ticker, adjustedPe.daily) } }, { headers: { "Cache-Control": "private, no-store" } })
      : NextResponse.json({ error: "Valuation unavailable" }, { status: 503 });
  }
}
