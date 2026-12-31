/**
 * Watchlist table metrics from already-stored Supabase rows.
 * Avoids full company snapshots / daily valuation rebuilds on each open.
 */

import { asmlSignalRoic } from "@/lib/asmlFundamentals";
import { EPS_SPLIT_BASIS_VERSION, hasTrailingFilingSeries, loadSignalRoic, SecRequestError, type EdgarFundamentals, type QuarterlySeries } from "@/lib/edgar";
import { DAY_MS, isFiscalQuarterGap, trailingGrowth } from "@/lib/fiscalQuarter";
import { displayCompanyName, isKnownFund, normalizeTicker } from "@/lib/market";
import { currentMarketCap } from "@/lib/marketCap";
import type { CompanySnapshot } from "@/lib/companyData";
import {
  hasStockStore,
  closingPriceChange,
  isStoredFund,
  publishCurrentStockRating,
  readAdjustedEps,
  readPrices,
  readCurrentStockRatings,
  readCurrentFilingRoic,
  readRecentPriceRows,
  readWatchlistCompanyFields,
  readRecentPriceHistories,
  readStoredQuotes,
  readTickers,
  readValuationReviews,
  type CurrentStockRating,
  type CurrentValuation,
  type ValuationPoint,
} from "@/lib/stockStore";
import { canReviewValuation, prepareValuationReview, resolveValuationDisplay } from "@/lib/valuationReview";
import { loadRatingValuation } from "@/lib/stockValuationProjection";
import { fundSignalAt, sanitizeHistory, stockSignal, stockSignalInputs, signalFromAverages, type SignalInputs } from "@/lib/stockSignal";
import { explainSignalChange } from "@/lib/signalHistory";
import { currentOverallValuation } from "@/lib/valuationSignal";

const EPS_SPLIT_CHECK_EXEMPT_TICKERS = new Set(["ASML", "CCEP", "FER", "NBIS", "PDD"]);
const SUPPORTED_EPS_SPLIT_BASIS_VERSIONS = new Set([EPS_SPLIT_BASIS_VERSION, 4, 5]);
const QUARTERLY_FILING_BACKFILLS = new Set(["TSM", "CP", "ENB", "PDD", "RY", "TD", "BMO", "BNS", "CM"]);

function canUseDilutedEps(ticker: string, edgar: EdgarFundamentals | null | undefined) {
  const version = edgar?.epsSplitBasisVersion;
  return (version !== undefined && SUPPORTED_EPS_SPLIT_BASIS_VERSIONS.has(version))
    || (EPS_SPLIT_CHECK_EXEMPT_TICKERS.has(ticker) && Boolean(edgar?.dilutedEps.values.length));
}

function rollingTtm(series: QuarterlySeries, requireConsecutive = false): QuarterlySeries {
  const ends: string[] = [];
  const values: number[] = [];
  for (let i = 0; i < series.values.length; i++) {
    const end = series.ends[i];
    const endMs = Date.parse(end);
    if (!Number.isFinite(endMs)) continue;

    if (i >= 3) {
      const consecutive = series.ends.slice(i - 3, i + 1);
      const consecutiveOk = consecutive.slice(1).every((date, index) => {
        const gap = (Date.parse(date) - Date.parse(consecutive[index]!)) / DAY_MS;
        return isFiscalQuarterGap(gap);
      });
      if (consecutiveOk) {
        ends.push(end);
        values.push(series.values.slice(i - 3, i + 1).reduce((total, value) => total + value, 0));
        continue;
      }
    }

    if (requireConsecutive) continue;
    const picked: number[] = [];
    let oldestMs = endMs;
    for (let j = i; j >= 0 && picked.length < 4; j--) {
      const pointMs = Date.parse(series.ends[j]!);
      if (!Number.isFinite(pointMs)) continue;
      const age = endMs - pointMs;
      if (age > 420 * DAY_MS) break;
      picked.push(series.values[j]!);
      oldestMs = pointMs;
    }
    const span = endMs - oldestMs;
    if (picked.length === 4 && span >= 250 * DAY_MS && span <= 420 * DAY_MS) {
      ends.push(end);
      values.push(picked.reduce((total, value) => total + value, 0));
    }
  }
  return { ends: ends.slice(-68), values: values.slice(-68) };
}

function inferIsFinancial(edgar: EdgarFundamentals) {
  const recent = Object.values(edgar.balances).slice(-8);
  let stiHeavy = 0;
  for (const balance of recent) {
    if (balance.sti != null && balance.cash != null && balance.sti > Math.max(balance.cash, 1) * 5) stiHeavy += 1;
  }
  return stiHeavy >= 4;
}

function emptyWatchSnapshot(
  ticker: string,
  name: string,
  isFund: boolean,
  price: number | null,
  change: number | null,
  priceAsOf?: string,
): CompanySnapshot {
  return {
    ticker,
    name,
    isFund,
    price,
    change,
    priceAsOf,
    peTtm: null,
    adjustedTtmPe: null,
    evNopat: null,
    evNopatAvg: null,
    latestDailyValuation: null,
    signal: null,
    revenueHistory: [],
    operatingIncomeHistory: [],
    epsHistory: [],
    fcfHistory: [],
    filingDates: { revenue: [], operatingIncome: [], eps: [], fcf: [] },
    evNopatHistory: [],
    revBillions: null,
    growthYoY: null,
    epsTtm: null,
    fcfBillions: null,
    opincBillions: null,
    de: null,
    marketCapBillions: null,
    dividendYieldPercent: null,
    sources: { prices: price == null ? "unavailable" : "marketstack", fundamentals: "unavailable" },
  };
}

function valuationFields(
  ticker: string,
  edgar: EdgarFundamentals,
  points: ValuationPoint[],
  current: CurrentValuation | null,
  price: number | null,
) {
  const valuationReview = edgar.periodFrequency !== "annual"
    && process.env.INTRISAL_VALUATION_VERSION !== "legacy"
    && canReviewValuation(ticker, edgar);
  if (!valuationReview || (edgar.reportingCurrency ?? "USD") !== "USD") {
    return {
      valuationReview: false,
      valuationHidden: true,
      valuationHasNegativeOperatingIncome: false,
      valuationAverageYears: undefined as 5 | 10 | undefined,
      valuationPoints: [] as ValuationPoint[],
      evNopatAvg: null as number | null,
      latestDailyValuation: null as { date: string; multiple: number } | null,
      evNopat: null as number | null,
    };
  }

  const financialQuarters = prepareValuationReview(ticker, edgar, null).financialQuarters();
  const hasNegativeOperatingIncome = financialQuarters.at(-1)?.negativeOperatingIncome === true;
  const isFinancial = Boolean(edgar.isFinancial) || inferIsFinancial(edgar);
  const latestBalance = edgar.balances[edgar.operatingIncome.ends.at(-1) ?? ""] ?? null;
  const latestDebtStatus = latestBalance?.debtStatus ?? (latestBalance?.debt == null ? "unknown" : "reported");
  const latestDebt = latestDebtStatus === "confirmed_zero" ? 0
    : latestDebtStatus === "reported" ? latestBalance?.debt ?? null : null;
  const latestEnterpriseValue =
    price != null && latestBalance?.shares != null && latestBalance.cash != null && latestDebt != null
      ? price * latestBalance.shares
        + latestDebt
        - latestBalance.cash
        - (latestBalance.sti ?? 0)
      : null;
  const display = resolveValuationDisplay({
    points,
    financialQuarters,
    isFinancial,
    latestEnterpriseValue,
    hasNegativeOperatingIncome,
  });
  const displayPoints = display.show ? display.points : [];
  const hideValuation = !display.show && !hasNegativeOperatingIncome;
  const latestDailyValuation = !hideValuation && current && current.ev_nopat > 0 && current.priceAsOf
    ? { date: current.priceAsOf, multiple: current.ev_nopat }
    : null;

  return {
    valuationReview: true,
    valuationHidden: hideValuation,
    valuationHasNegativeOperatingIncome: hasNegativeOperatingIncome,
    valuationAverageYears: display.averageYears ?? undefined,
    valuationPoints: displayPoints,
    evNopatAvg: displayPoints.length > 0
      ? displayPoints.reduce((total, { ev_nopat }) => total + ev_nopat, 0) / displayPoints.length
      : null,
    latestDailyValuation,
    evNopat: latestDailyValuation?.multiple ?? null,
  };
}

/** Keep each request inside serverless / Supabase timeouts. */
const WATCHLIST_SNAPSHOT_BATCH = 20;

export type WatchlistRow = {
  isFund: boolean;
  name: string;
  price: number | null;
  change: number | null;
  priceAsOf?: string;
  signal: CurrentStockRating["signal"];
  signalCaution: boolean;
  overallValuation: CurrentStockRating["overallValuation"];
  adjustedTtmPe: number | null;
  revenueGrowth: number | null;
};

export async function loadCompactWatchlist(tickers: string[]): Promise<Record<string, WatchlistRow>> {
  if (!tickers.length) return {};
  const [companies, prices, ratings] = await Promise.all([
    readWatchlistCompanyFields(tickers),
    readRecentPriceRows(tickers, 2, true),
    loadCurrentStockRatings(tickers),
  ]);
  const identities = new Map(companies.map(company => [company.ticker, company]));
  return Object.fromEntries(tickers.map(ticker => {
    const company = identities.get(ticker);
    const [last, previous] = prices.get(ticker) ?? [];
    const rating = ratings[ticker];
    const isFund = isKnownFund(ticker) || isStoredFund(company);
    const revenue = company?.revenue && !isFund
      ? rollingTtm(company.revenue, QUARTERLY_FILING_BACKFILLS.has(ticker)) : null;
    return [ticker, {
      isFund,
      name: displayCompanyName(ticker, company?.name),
      price: last?.close ?? null,
      change: last ? closingPriceChange(last, previous) : null,
      priceAsOf: last?.date,
      signal: rating?.signal ?? null,
      signalCaution: !isFund && (rating?.caution ?? false),
      overallValuation: rating?.overallValuation ?? null,
      adjustedTtmPe: rating?.adjustedTtmPe ?? null,
      revenueGrowth: revenue ? trailingGrowth(revenue.values, revenue.ends) : null,
    } satisfies WatchlistRow];
  }));
}

const pendingRatings = new Map<string, Promise<CurrentStockRating | null>>();

function missingSecHistory(error: unknown): [] {
  if (error instanceof SecRequestError && error.status === 404) return [];
  throw error;
}

export async function loadCurrentStockRatings(symbols: string[], refresh = false) {
  const tickers = [...new Set(symbols.map(normalizeTicker).filter(Boolean))];
  if (!tickers.length || !hasStockStore()) return {};
  const rows = await readCurrentStockRatings(tickers);
  return Object.fromEntries(await Promise.all(rows.map(async (row) => {
    const publish = refresh && row.dirty_at && !(row.retry_after && Date.parse(row.retry_after) > Date.now());
    // A clean legacy rating can predate the discrete quarters. Rebuild it for
    // this read without writing through the background worker's lease.
    const needsBackfill = row.ticker === "ASML" && row.rating?.filingBasis !== "asml-quarters-v1";
    if (!publish && !needsBackfill) {
      return [row.ticker, row.rating] as const;
    }
    const { ticker, revision } = row;
    const key = `${ticker}:${revision}:${publish ? "publish" : "read"}`;
    let pending = pendingRatings.get(key);
    if (!pending) {
      pending = (async () => {
        try {
          const snapshot = (await buildWatchlistSnapshots([ticker]))[ticker];
          if (!snapshot) throw new Error("Missing inputs for stock rating");
          const rating: CurrentStockRating = {
            ...(ticker === "ASML" && { filingBasis: "asml-quarters-v1" as const }),
            signal: snapshot.signal ?? null,
            caution: snapshot.signalCaution ?? false,
            overallValuation: snapshot.overallValuation ?? null,
            adjustedTtmPe: snapshot.adjustedTtmPe ?? null,
            priceAsOf: snapshot.priceAsOf,
            signalInputs: snapshot.signalInputs,
            signalAveragesAvailable: snapshot.signalAveragesAvailable,
            recentSignalChanges: row.rating?.recentSignalChanges,
          };
          if (!publish) return rating;
          const previous = row.rating;
          if (previous?.signal && rating.signal && previous.signal !== rating.signal &&
              rating.priceAsOf && previous.signalInputs && rating.signalInputs) {
            const reasons = explainSignalChange(previous.signalInputs, rating.signalInputs, snapshot.isFund);
            if (reasons.length) {
              const change = { date: rating.priceAsOf, from: previous.signal, to: rating.signal, reasons };
              rating.recentSignalChanges = [change, ...(rating.recentSignalChanges ?? [])
                .filter(item => item.date !== change.date || item.from !== change.from || item.to !== change.to)].slice(0, 20);
            }
          }
          if (await publishCurrentStockRating(row, rating)) return rating;
          return (await readCurrentStockRatings([ticker]))[0]?.rating ?? null;
        } catch (error) {
          console.error("Current stock rating refresh failed for " + ticker, error);
          if (!publish) return row.rating;
          await publishCurrentStockRating(row, null).catch((error) => {
            console.error("Could not record rating retry for " + ticker, error);
          });
          return (await readCurrentStockRatings([ticker]))[0]?.rating ?? null;
        }
      })().finally(() => pendingRatings.delete(key));
      pendingRatings.set(key, pending);
    }
    return [ticker, await pending] as const;
  })));
}

/** The screener consumes published ratings. It never needs to recalculate
 * moving averages, fetch EPS or read the complete valuation review. */
export async function loadScreenerSnapshots(symbols: string[]): Promise<Record<string, CompanySnapshot>> {
  const tickers = [...new Set(symbols.map(normalizeTicker).filter(Boolean))];
  const output: Record<string, CompanySnapshot> = {};
  for (let i = 0; i < tickers.length; i += WATCHLIST_SNAPSHOT_BATCH) {
    const batch = tickers.slice(i, i + WATCHLIST_SNAPSHOT_BATCH);
    const [ratings, companies, { quotes }] = await Promise.all([
      loadCurrentStockRatings(batch), readTickers(batch), readStoredQuotes(batch, true, false),
    ]);
    const byTicker = new Map(companies.map(row => [row.ticker, row]));
    for (const ticker of batch) {
      const company = byTicker.get(ticker);
      if (isKnownFund(ticker) || isStoredFund(company)) continue;
      const rating = ratings[ticker];
      const quote = quotes[ticker];
      const price = quote?.price ?? null;
      const snapshot = emptyWatchSnapshot(ticker, displayCompanyName(ticker, company?.name), false,
        price, quote?.change ?? null, quote?.date);
      snapshot.signal = rating?.signal ?? null;
      snapshot.signalCaution = rating?.caution ?? false;
      snapshot.adjustedTtmPe = rating?.adjustedTtmPe ?? null;
      const edgar = company?.edgar_snapshot;
      if (edgar) {
        const revenue = hasTrailingFilingSeries(ticker, edgar) ? edgar.revenue
          : rollingTtm(edgar.revenue, QUARTERLY_FILING_BACKFILLS.has(ticker));
        snapshot.revenueHistory = revenue.values;
        snapshot.filingDates!.revenue = revenue.ends;
        snapshot.overallValuation = rating?.overallValuation ?? null;
        snapshot.marketCapBillions = currentMarketCap(ticker, edgar, price);
      }
      output[ticker] = snapshot;
    }
  }
  return output;
}

/** Load Watchlist metrics with the same published rating the stock page reads. */
export async function loadWatchlistSnapshots(symbols: string[]): Promise<Record<string, CompanySnapshot>> {
  const tickers = [...new Set(symbols.map(normalizeTicker).filter(Boolean))];
  if (!tickers.length || !hasStockStore()) return {};

  // Large Strong Buys batches: finish sub-batches sequentially so one cold
  // 80-ticker Promise.all does not blow the route timeout.
  if (tickers.length > WATCHLIST_SNAPSHOT_BATCH) {
    const out: Record<string, CompanySnapshot> = {};
    for (let i = 0; i < tickers.length; i += WATCHLIST_SNAPSHOT_BATCH) {
      Object.assign(out, await loadWatchlistSnapshots(tickers.slice(i, i + WATCHLIST_SNAPSHOT_BATCH)));
    }
    return out;
  }

  return buildWatchlistSnapshots(tickers, await loadCurrentStockRatings(tickers));
}

async function buildWatchlistSnapshots(
  requested: string[], ratings?: Record<string, CurrentStockRating | null>,
): Promise<Record<string, CompanySnapshot & { signalInputs?: SignalInputs | null; signalAveragesAvailable?: boolean }>> {
  const [storedRows, reviews, histories] = await Promise.all([
    readTickers(requested),
    ratings ? readValuationReviews(requested).catch(() => ({} as Awaited<ReturnType<typeof readValuationReviews>>))
      : readValuationReviews(requested),
    readRecentPriceHistories(requested, !ratings),
  ]);
  const byTicker = new Map(storedRows.map((row) => [row.ticker, row]));
  const withoutHistory = requested.filter((ticker) => !histories.get(ticker));
  const fallback = withoutHistory.length
    ? await readStoredQuotes(withoutHistory).catch(() => null)
    : null;

  const snapshots = await Promise.all(requested.map(async (ticker) => {
    const stored = byTicker.get(ticker);
    const history = histories.get(ticker);
    const quote = fallback?.quotes[ticker];
    const price = history?.price ?? quote?.price ?? null;
    const change = history?.change ?? quote?.change ?? null;
    const priceAsOf = history?.asOf ?? quote?.date;
    const isFund = isKnownFund(ticker) || isStoredFund(stored);
    const name = displayCompanyName(ticker, stored?.name ?? quote?.name);
    const edgar = !isFund ? stored?.edgar_snapshot ?? null : null;
    const signalHistory = history ? sanitizeHistory(history) : null;
    const saved = ratings?.[ticker];

    if (!edgar) {
      const base = emptyWatchSnapshot(ticker, name, isFund, price, change, priceAsOf);
      const signal = isFund ? fundSignalAt(signalHistory?.closes ?? [])
        : ratings ? saved?.signal ?? null : stockSignal(null, signalHistory, null);
      const signalCaution = !isFund && (ratings ? saved?.caution ?? false : signal !== null);
      const adjustedTtmPe = isFund ? null : ratings ? saved?.adjustedTtmPe ?? null
        : (await readAdjustedEps(ticker)).length ? (await loadRatingValuation(ticker)).pe.at(-1)?.pe ?? null : null;
      return [ticker, { ...base, signal, signalCaution, adjustedTtmPe,
        signalAveragesAvailable: ratings ? undefined : (signalHistory?.closes.length ?? 0) >= 50,
        signalInputs: ratings ? undefined : stockSignalInputs(null, isFund && signalHistory
          ? { ...signalHistory, price: signalHistory.closes.at(-1) ?? signalHistory.price } : signalHistory) }] as const;
    }

    const requireConsecutive = QUARTERLY_FILING_BACKFILLS.has(ticker);
    const asmlEpsIsTtm = hasTrailingFilingSeries(ticker, edgar);
    const revenue = asmlEpsIsTtm ? edgar.revenue : rollingTtm(edgar.revenue, requireConsecutive);
    const revenueGrowth = trailingGrowth(revenue.values, revenue.ends);
    const epsSeries = canUseDilutedEps(ticker, edgar) ? edgar.dilutedEps : null;
    const eps = epsSeries
      ? (asmlEpsIsTtm
        ? { ends: epsSeries.ends.slice(-68), values: epsSeries.values.slice(-68) }
        : rollingTtm(epsSeries, requireConsecutive))
      : { ends: [] as string[], values: [] as number[] };

    const asml = ticker === "ASML" ? prepareValuationReview(ticker, edgar, await readPrices(ticker, Infinity)) : null;
    const review = asml ? { points: asml.history(), current: asml.atLatestClose() } : reviews[ticker] ?? { points: [] as ValuationPoint[], current: null as CurrentValuation | null };
    const valuation = valuationFields(ticker, edgar, review.points, review.current, price);
    let rating = saved;
    if (!ratings) {
      // A filing job can update the database from a different server instance.
      // Accept Company Facts fetched in the minute leading up to that write.
      const factsNotBefore = stored?.edgar_fetched_at ? Date.parse(stored.edgar_fetched_at) - 60_000 : 0;
      const [projection, roicHistory] = await Promise.all([
        loadRatingValuation(ticker),
        ticker === "ASML" ? asmlSignalRoic(edgar) : loadSignalRoic(ticker, edgar.reportingCurrency ?? "USD", edgar.periodFrequency === "annual", factsNotBefore, edgar.cik)
          .catch(missingSecHistory),
      ]);
      const peDays = projection.pe;
      const dailyEv = valuation.valuationReview ? projection.ev : [];
      const overallValuation = currentOverallValuation(dailyEv, valuation.valuationPoints, peDays);
      const end = edgar.revenue.ends.at(-1);
      // The matching projection uses reviewed sales and balances. Historical
      // signals still require independently dated filing evidence.
      const roic = (ticker !== "ASML" && end && edgar.filingAccession ? await readCurrentFilingRoic(ticker, edgar.filingAccession, end) : null)
        ?? roicHistory.findLast(point => point.end === end)?.value;
      const signalInputs = stockSignalInputs(
        revenueGrowth,
        signalHistory,
        overallValuation?.side ?? null,
        roic,
      );
      const signal = signalInputs ? signalFromAverages(...signalInputs) : null;
      rating = {
        signal, overallValuation, adjustedTtmPe: peDays.at(-1)?.pe ?? null,
        caution: signal !== null && (revenueGrowth === null || overallValuation === null),
        signalInputs,
      };
    }
    const marketCapBillions = currentMarketCap(ticker, edgar, price);

    const snapshot: CompanySnapshot & { signalInputs?: SignalInputs | null; signalAveragesAvailable?: boolean } = {
      ...emptyWatchSnapshot(ticker, name, false, price, change, priceAsOf),
      sources: { prices: price == null ? "unavailable" : "marketstack", fundamentals: "edgar" },
      revenueHistory: revenue.values,
      epsHistory: eps.values,
      filingDates: {
        revenue: revenue.ends,
        operatingIncome: [],
        eps: eps.ends,
        fcf: [],
      },
      signal: rating?.signal ?? null,
      signalCaution: rating?.caution ?? false,
      overallValuation: rating?.overallValuation ?? null,
      adjustedTtmPe: rating?.adjustedTtmPe ?? null,
      signalInputs: ratings ? undefined : rating?.signalInputs,
      signalAveragesAvailable: ratings ? undefined : (signalHistory?.closes.length ?? 0) >= 50,
      marketCapBillions,
      ...valuation,
    };
    return [ticker, snapshot] as const;
  }));

  return Object.fromEntries(snapshots);
}
