import { after, NextResponse } from "next/server";
import { getCompanySnapshot, type GraphOverview } from "@/lib/companyData";
import { getFundamentalSnapshot } from "@/lib/fundamentalSnapshot";
import { lookupStockKind } from "@/lib/edgar";
import { exchangeOf, isKnownFund, normalizeTicker } from "@/lib/market";
import { hasCompanyKpis, hasStockStore, readGraphOverview, readRecentPriceHistory, readStoredStockKind, saveGraphOverview } from "@/lib/stockStore";
import { loadCurrentStockRatings } from "@/lib/watchlistMetrics";
import { currentRiskSignalRules } from "@/lib/currentBusinessRisk";
import { applyRiskOutlookSignal, fundSignalAt, sanitizeHistory } from "@/lib/stockSignal";
import { readTickerRisk } from "@/lib/businessRiskHistory";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const ticker = normalizeTicker((await params).ticker);
  if (!/^[A-Z][A-Z0-9]{0,7}(?:[.-][A-Z0-9]{1,3})?$/.test(ticker)) {
    return NextResponse.json({ error: "Invalid ticker" }, { status: 400 });
  }
  const headers = { "Cache-Control": "private, no-store" };
  const view = new URL(request.url).searchParams.get("view");
  const overview = view === "overview";
  const risk = (isFund?: boolean) => !isFund && hasStockStore() ? readTickerRisk(ticker).catch(async () => ({
    history: undefined, rule: (await currentRiskSignalRules()).get(ticker),
  })) : Promise.resolve({ history: undefined, rule: undefined });
  const fundSignal = async () => {
    if (!hasStockStore()) return null;
    const history = await readRecentPriceHistory(ticker);
    return fundSignalAt(history ? sanitizeHistory(history).closes : []);
  };
  const savedOverview = overview && hasStockStore() ? await readGraphOverview(ticker).catch(() => null) : null;
  if (savedOverview?.overview_projection?.format === 3 &&
      (savedOverview.dirty_at || savedOverview.revision === savedOverview.overview_revision)) {
    const projection = savedOverview.overview_projection;
    if (projection.isFund || isKnownFund(ticker)) {
      return NextResponse.json({ ...projection, isFund: true, signal: await fundSignal(), signalCaution: false,
        businessRiskHistory: undefined, signalRiskOverride: undefined, signalCycleCap: undefined }, { headers });
    }
    const { history: businessRiskHistory, rule: riskRule } = await risk();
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
  const [snapshot, hasAdvancedKpis, ratings, { history: businessRiskHistory, rule: riskRule }] = await Promise.all([
    view === "fundamental" ? getFundamentalSnapshot(ticker, isFund) : getCompanySnapshot(ticker, isFund),
    !isFund && hasStockStore() ? hasCompanyKpis(ticker).catch(() => undefined) : false,
    loadCurrentStockRatings([ticker]).catch((error) => {
      console.error("Could not read current rating for " + ticker, error);
      return null;
    }),
    risk(isFund),
  ]);
  const rating = ratings?.[ticker];
  const signal = snapshot.isFund ? await fundSignal() : rating?.signal ?? null;
  const signalCaution = !snapshot.isFund && (rating?.caution ?? false);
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
    return NextResponse.json(applyRiskOutlookSignal({ ...projection,
      businessRiskHistory: snapshot.isFund ? undefined : businessRiskHistory }, riskRule), { headers });
  }
  return NextResponse.json(applyRiskOutlookSignal({
    ...snapshot, signal, signalCaution, hasAdvancedKpis, businessRiskHistory: snapshot.isFund ? undefined : businessRiskHistory,
  }, riskRule), { headers });
}
