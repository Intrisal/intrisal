import { after, NextResponse } from "next/server";
import { unstable_cache } from "next/cache";
import { getCompanySnapshot, type CompanySnapshot, type GraphOverview } from "@/lib/companyData";
import { getFundamentalSnapshot } from "@/lib/fundamentalSnapshot";
import { listFinancialFilings, lookupStockKind } from "@/lib/edgar";
import { filingAvailability } from "@/lib/fiscalQuarter";
import { exchangeOf, isKnownFund, isDisplayQuarantinedTicker, normalizeTicker } from "@/lib/market";
import { hasCompanyKpis, hasStockStore, readGraphOverview, readIndexedFinancialFilings, readRecentPriceHistory, readStoredStockKind, readTicker, saveGraphOverview, type CurrentStockRating } from "@/lib/stockStore";
import { isHoldingSymbol } from "@/lib/thirteenF/catalog";
import { supplementalMetrics } from "@/lib/secAdvanced";
import { loadCurrentStockRatings } from "@/lib/watchlistMetrics";
import { currentRiskSignalRules } from "@/lib/currentBusinessRisk";
import { applyRiskOutlookSignal, capSignalWithoutValuation, fundSignalAt, sanitizeHistory, type SignalFactorAvailability } from "@/lib/stockSignal";
import { readTickerRisk } from "@/lib/businessRiskHistory";
import { withRatedRoic } from "@/lib/signalHistory";

function signalFactors(rating: CurrentStockRating | null | undefined, risk: SignalFactorAvailability | undefined): SignalFactorAvailability {
  const inputs = rating?.signalInputs;
  return {
    valuation: inputs ? inputs[3] != null : rating?.signal ? Boolean(rating.overallValuation) : undefined,
    averages: rating?.signalAveragesAvailable ?? (inputs?.[1] || inputs?.[2] ? true : undefined),
    revenue: inputs ? Number.isFinite(inputs[0]) : undefined,
    roic: inputs ? Number.isFinite(inputs[4]) : undefined,
    // Explicit booleans so Signal Guide shows Included/Unavailable, not Unconfirmed.
    ...(typeof risk?.businessRisk === "boolean" ? { businessRisk: risk.businessRisk } : {}),
    ...(typeof risk?.cyclicality === "boolean" ? { cyclicality: risk.cyclicality } : {}),
  };
}

const listedAvailability = unstable_cache(async (ticker: string, _latestEnd: string, since: string) => {
  const stored = await readTicker(ticker);
  const cik = stored?.edgar_snapshot?.cik ?? stored?.cik;
  return cik ? filingAvailability(await listFinancialFilings(cik, since, false, { includeForeignAnnual: true })) : {};
}, ["signal-filing-availability-v1"], { revalidate: 3600, tags: ["fundamental-ratios"] });

/** Dates the chart's signal inputs so its history ends on the current rating. */
async function signalEvidence(
  ticker: string,
  { signalRoicHistory, signalRevenueAvailable, filingDates }: Partial<Pick<CompanySnapshot, "signalRoicHistory" | "signalRevenueAvailable" | "filingDates">>,
  rating: CurrentStockRating | null | undefined,
) {
  const end = filingDates?.revenue?.at(-1);
  if (!end) return { signalRoicHistory, signalRevenueAvailable };
  let available = signalRevenueAvailable ?? {};
  // The stored index can miss a foreign or newly added issuer's latest report.
  if (!available[end]) {
    const since = `${Number(end.slice(0, 4)) - 11}${end.slice(4)}`;
    const [indexed, listed] = await Promise.all([
      readIndexedFinancialFilings(ticker).then(filingAvailability).catch(() => ({})),
      listedAvailability(ticker, end, since).catch(() => ({})),
    ]);
    available = { ...listed, ...indexed, ...available };
  }
  return { signalRevenueAvailable: available, signalRoicHistory: withRatedRoic(signalRoicHistory, rating, end, available[end]) };
}

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const ticker = normalizeTicker((await params).ticker);
  if (isDisplayQuarantinedTicker(ticker) || !/^[A-Z][A-Z0-9]{0,7}(?:[.-][A-Z0-9]{1,3})?$/.test(ticker)) {
    return NextResponse.json({ error: "Invalid ticker" }, { status: 400 });
  }
  const headers = { "Cache-Control": "private, no-store" };
  const view = new URL(request.url).searchParams.get("view");
  const overview = view === "overview";
  const risk = (isFund?: boolean) => !isFund && hasStockStore() ? readTickerRisk(ticker).catch(async () => {
    // Keep Signal Guide honest even when the history query fails: still report
    // whether an active Risk Outlook rule exists for this ticker.
    const rule = (await currentRiskSignalRules()).get(ticker);
    return {
      history: undefined,
      availability: { businessRisk: false, cyclicality: false },
      rule,
    };
  }) : Promise.resolve({ history: undefined, availability: undefined, rule: undefined });
  const fundSignal = async () => {
    const history = hasStockStore() ? await readRecentPriceHistory(ticker) : null;
    const closes = history ? sanitizeHistory(history).closes : [];
    return { signal: fundSignalAt(closes), signalFactors: { averages: closes.length >= 50 } };
  };
  // Legacy ASML projections lack the 6-K share count and filing-dated ROIC.
  const savedOverview = overview && ticker !== "ASML" && hasStockStore() ? await readGraphOverview(ticker).catch(() => null) : null;
  if (savedOverview?.overview_projection?.format === 3 &&
      (savedOverview.dirty_at || savedOverview.revision === savedOverview.overview_revision)) {
    const projection = savedOverview.overview_projection;
    if (projection.isFund || isKnownFund(ticker)) {
      return NextResponse.json({ ...projection, isFund: true, ...await fundSignal(), signalCaution: false,
        businessRiskHistory: undefined, signalRiskOverride: undefined, signalCycleCap: undefined }, { headers });
    }
    const { history: businessRiskHistory, rule: riskRule, availability } = await risk();
    const rating = savedOverview.rating;
    return NextResponse.json(applyRiskOutlookSignal({
      ...projection, ...await signalEvidence(ticker, projection, rating),
      hasAdvancedKpis: projection.hasAdvancedKpis || supplementalMetrics(ticker).length > 0 ||
        await hasCompanyKpis(ticker).catch(() => false),
      ...(rating && { signal: capSignalWithoutValuation(rating.signal, Boolean(rating.overallValuation)), signalCaution: rating.caution }),
      signalFactors: signalFactors(rating, availability), businessRiskHistory,
    }, riskRule), { headers });
  }
  let isFund = isKnownFund(ticker);
  if (!isFund && !exchangeOf(ticker)) {
    try {
      const storedKind = hasStockStore() ? await readStoredStockKind(ticker).catch(() => null) : null;
      const kind = storedKind ?? await lookupStockKind(ticker) ?? (isHoldingSymbol(ticker) ? "company" : null);
      if (!kind) return NextResponse.json({ error: "Ticker not found" }, { status: 404 });
      isFund = kind === "fund";
    } catch {
      return NextResponse.json({ error: "Stock lookup unavailable" }, { status: 503 });
    }
  }
  const [snapshot, hasAdvancedKpis, ratings, { history: businessRiskHistory, rule: riskRule, availability }] = await Promise.all([
    view === "fundamental" ? getFundamentalSnapshot(ticker, isFund) : getCompanySnapshot(ticker, isFund),
    supplementalMetrics(ticker).length > 0 ? true
      : !isFund && hasStockStore() ? hasCompanyKpis(ticker).catch(() => undefined) : false,
    loadCurrentStockRatings([ticker]).catch((error) => {
      console.error("Could not read current rating for " + ticker, error);
      return null;
    }),
    risk(isFund),
  ]);
  const rating = ratings?.[ticker];
  const current = snapshot.isFund ? await fundSignal()
    : { signal: rating?.signal ?? null, signalFactors: signalFactors(rating, availability) };
  const { signal } = current;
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
    return NextResponse.json(applyRiskOutlookSignal({ ...projection, ...current,
      ...await signalEvidence(ticker, projection, rating),
      businessRiskHistory: snapshot.isFund ? undefined : businessRiskHistory }, riskRule), { headers });
  }
  return NextResponse.json(applyRiskOutlookSignal({
    ...snapshot, ...current, ...(snapshot.isFund ? {} : await signalEvidence(ticker, snapshot, rating)), signalCaution, hasAdvancedKpis, businessRiskHistory: snapshot.isFund ? undefined : businessRiskHistory,
  }, riskRule), { headers });
}
