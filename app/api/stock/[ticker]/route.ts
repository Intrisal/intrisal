import { after, NextResponse } from "next/server";
import { getCompanySnapshot, type GraphOverview } from "@/lib/companyData";
import { getFundamentalSnapshot } from "@/lib/fundamentalSnapshot";
import { lookupStockKind } from "@/lib/edgar";
import { exchangeOf, isKnownFund, normalizeTicker } from "@/lib/market";
import { hasCompanyKpis, hasStockStore, readGraphOverview, readStoredStockKind, saveGraphOverview } from "@/lib/stockStore";
import { loadCurrentStockRatings } from "@/lib/watchlistMetrics";
import { currentRiskSignalRules } from "@/lib/currentBusinessRisk";
import { applyRiskOutlookSignal } from "@/lib/stockSignal";
import { readBusinessRiskHistory } from "@/lib/businessRiskHistory";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const ticker = normalizeTicker((await params).ticker);
  if (!/^[A-Z][A-Z0-9]{0,7}(?:[.-][A-Z0-9]{1,3})?$/.test(ticker)) {
    return NextResponse.json({ error: "Invalid ticker" }, { status: 400 });
  }
  const headers = { "Cache-Control": "private, no-store" };
  const view = new URL(request.url).searchParams.get("view");
  const overview = view === "overview";
  const [savedOverview, riskRules, businessRiskHistory] = await Promise.all([
    overview && hasStockStore() ? readGraphOverview(ticker).catch(() => null) : null,
    currentRiskSignalRules(),
    hasStockStore() ? readBusinessRiskHistory(ticker).catch(() => undefined) : undefined,
  ]);
  const riskRule = riskRules.get(ticker);
  if (savedOverview?.overview_projection?.format === 3 &&
      (savedOverview.dirty_at || savedOverview.revision === savedOverview.overview_revision)) {
    return NextResponse.json(applyRiskOutlookSignal({
      ...savedOverview.overview_projection, businessRiskHistory,
    }, riskRule), { headers });
  }
  let isFund = isKnownFund(ticker);
  if (!isFund && !exchangeOf(ticker)) {
    try {
      const storedKind = hasStockStore() ? await readStoredStockKind(ticker).catch(() => null) : null;
      const kind = storedKind ?? await lookupStockKind(ticker);
      if (!kind) return NextResponse.json({ error: "Ticker not found" }, { status: 404 });
      isFund = kind === "fund";
    } catch {
      return NextResponse.json({ error: "Stock lookup unavailable" }, { status: 503 });
    }
  }
  const [snapshot, hasAdvancedKpis] = await Promise.all([
    view === "fundamental" ? getFundamentalSnapshot(ticker, isFund) : getCompanySnapshot(ticker, isFund),
    !isFund && hasStockStore() ? hasCompanyKpis(ticker).catch(() => undefined) : false,
  ]);
  const ratings = await loadCurrentStockRatings([ticker]).catch((error) => {
    console.error("Could not read current rating for " + ticker, error);
    return null;
  });
  const rating = ratings?.[ticker];
  const signal = rating?.signal ?? null;
  const signalCaution = rating?.caution ?? false;
  if (overview) {
    const { name, isFund, sources, price, priceAsOf, marketCapBillions, dividendYieldPercent,
      revenueHistory, filingDates, signalRoicHistory, signalRevenueAvailable, valuationPoints, reportingCurrency,
      valuationReview, currentValuationUnavailable, evNopat, valuationPriceAsOf, valuationEarningsRelease,
      valuationDebtEstimate, unavailableValuationQuarters } = snapshot;
    const projection = { view: "overview", format: 3, ticker, name, isFund, sources, price, priceAsOf,
      marketCapBillions, dividendYieldPercent, revenueHistory, filingDates, signalRoicHistory, signalRevenueAvailable,
      valuationPoints, signal, signalCaution, hasAdvancedKpis, reportingCurrency,
      valuationReview, currentValuationUnavailable, evNopat, valuationPriceAsOf, valuationEarningsRelease,
      valuationDebtEstimate, unavailableValuationQuarters } satisfies GraphOverview;
    if (savedOverview && ratings && projection.hasAdvancedKpis !== undefined) {
      after(async () => {
        await saveGraphOverview(ticker, savedOverview.revision, savedOverview.kpi_revision, projection).catch((error) => {
          console.error("Could not cache Graph Analysis overview for " + ticker, error);
        });
      });
    }
    return NextResponse.json(applyRiskOutlookSignal({ ...projection, businessRiskHistory }, riskRule), { headers });
  }
  return NextResponse.json(applyRiskOutlookSignal({
    ...snapshot, signal, signalCaution, hasAdvancedKpis, businessRiskHistory,
  }, riskRule), { headers });
}
