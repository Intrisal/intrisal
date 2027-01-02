import { isForeignIssuer } from "@/lib/foreignQuarter";
import { annualRange } from "@/lib/annualRange";
import { asmlHistory, asmlRatios } from "@/lib/asmlFundamentals";
import { normalizedRate } from "@/lib/capitalReturns";
import { repairFiling } from "@/lib/filingRepairs";
import { restoreDebt } from "@/lib/secDebt";
import { supplementalCharts, supplementalPe } from "@/lib/secSupplement";
import { cachedMarketData, readMarketBlocks, rememberMarketData } from "@/lib/marketReadCache";
import { recordResponse } from "@/lib/workflowUsage";
import type { SegmentFact } from "@/lib/inlineFilingFacts";
import { fourthQuarterSegments, reportedProducts, reportedSegments, type SegmentRow } from "@/lib/segmentRevenue";
import type { FundamentalProjection } from "@/lib/fundamentalProjectionTypes";
import { unstable_cache } from "next/cache";
import reviewedDescriptions from "@/data/company-description-summaries.json";
import type { DebtStatus, EdgarFundamentals, FinancialFiling, QuarterlySeries, ReportingCurrency } from "@/lib/edgar";
import { formatCompanyDescription } from "@/lib/companyDescription";
import { advancedMetricKey, advancedMetricOptions, companyKpiTicker, isAdvancedValueMetric, normalizeSegmentRevenueLabel } from "@/lib/companyKpiMetrics";
import { displayCompanyName, isCanadianFund, isDisplayQuarantinedTicker, isKnownFund } from "@/lib/market";
import { marketstackSymbol, type StockHistory, type StockQuote } from "@/lib/marketstack";
import { capSignalWithoutValuation } from "@/lib/stockSignal";
import { readFiledObligations, RPO_CONCEPT } from "@/lib/remainingPerformanceObligations";
import { canReviewValuation, prepareValuationReview } from "@/lib/valuationReview";

export type ValuationPoint = {
  quarter: string; close: number; ev: number; nopat: number; ev_nopat: number;
  sharesEstimated?: boolean; earningsRelease?: boolean;
  debtEstimate?: { debt: number; method: "assumed-zero" | "carried-forward"; reportedAsOf?: string };
};
export type CurrentValuation = ValuationPoint & { priceAsOf: string };
type StoredValuation = { points: ValuationPoint[]; current: CurrentValuation | null };
export type AdjustedEpsRecord = {
  ticker: string;
  source_accession: string;
  filed_on: string;
  source_quarter: string;
  ttm_quarter: string;
  reported_quarter_eps: number | null;
  adjusted_quarter_eps: number | null;
  reported_ttm_eps: number | null;
  adjusted_ttm_eps: number | null;
  inputs: {
    periodStart: string; dilutedShares: number | null; equityGains: number | null;
    taxRate: number | null; taxRateMethod: "effective" | "fallback" | null; sharesEstimated: boolean;
    unusualItems?: Record<string, number>; adjustmentSource?: string; annual: boolean; currency?: ReportingCurrency; quarterFx?: Record<string, number>;
  } | null;
};
export type CompanyKpiHistory = {
  label: string;
  unit: "billions" | "peopleBillions" | "units" | "countBillions" | "percent";
  currency: ReportingCurrency | null;
  dates: string[];
  values: number[];
  sourceNote: string;
  sources?: { url: string; release: boolean }[];
};
type TickerIdentity = {
  ticker: string;
  name?: string | null;
  cik: number | null;
};
type StoredTicker = TickerIdentity & {
  edgar_snapshot: EdgarFundamentals | null;
  edgar_fetched_at: string | null;
  prices_fetched_at: string | null;
};

export type CompanyDescription = {
  name: string;
  description: string | null;
  source: string | null;
  form: string | null;
  asOf: string | null;
};

export type StoredStrongBuys = {
  rows: import("@/lib/strongBuys").StrongBuyRow[] | null;
  ticker_count: number;
  computed_at: string | null;
  refresh_at: string;
};

export async function readStrongBuysCache() {
  const [row] = await rest<StoredStrongBuys[]>("strong_buys_cache", {
    id: "eq.true", select: "rows,ticker_count,computed_at,refresh_at",
  });
  return row;
}

export async function claimStrongBuysRefresh() {
  const now = new Date();
  const lease = new Date(now.getTime() + 315_000).toISOString();
  const rows = await rest<{ lease_until: string }[]>("strong_buys_cache", {
    id: "eq.true", refresh_at: "lte." + now.toISOString(),
    or: `(lease_until.is.null,lease_until.lt.${now.toISOString()})`,
    select: "lease_until",
  }, { lease_until: lease, refresh_at: new Date(now.getTime() + 300_000).toISOString() }, "PATCH", "return=representation");
  return rows[0]?.lease_until;
}

export function requestStrongBuysRefresh() {
  return rest("strong_buys_cache", { id: "eq.true" }, { refresh_at: new Date().toISOString() }, "PATCH", "return=minimal");
}

export async function publishStrongBuysCache(lease: string, snapshot: {
  rows: StoredStrongBuys["rows"]; tickerCount: number; computedAt: string;
}) {
  const leaseFilter = { id: "eq.true", lease_until: "eq." + lease };
  const values = {
    lease_until: null, rows: snapshot.rows, ticker_count: snapshot.tickerCount, computed_at: snapshot.computedAt,
  };
  const retryAt = new Date(Date.parse(lease) - 15_000).toISOString();
  const nextRefresh = new Date(Date.now() + 86_400_000).toISOString();
  const published = await rest<{ id: boolean }[]>("strong_buys_cache",
    { ...leaseFilter, refresh_at: "eq." + retryAt, select: "id" },
    { ...values, refresh_at: nextRefresh }, "PATCH", "return=representation");
  // Leave a newer refresh request due if prices or earnings changed during the scan.
  if (!published.length) await rest("strong_buys_cache", leaseFilter, values, "PATCH", "return=minimal");
}

export function releaseStrongBuysLease(lease: string) {
  return rest("strong_buys_cache", { id: "eq.true", lease_until: "eq." + lease },
    { lease_until: null }, "PATCH", "return=minimal");
}

export function hasStockStore() {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export type CurrentStockRating = {
  filingBasis?: "asml-quarters-v1";
  signal: import("@/lib/stockSignal").StockSignal | null;
  caution: boolean;
  overallValuation: ReturnType<typeof import("@/lib/valuationSignal").currentOverallValuation>;
  adjustedTtmPe: number | null;
  priceAsOf?: string;
  signalAveragesAvailable?: boolean;
  signalInputs?: import("@/lib/stockSignal").SignalInputs | null;
  recentSignalChanges?: import("@/lib/signalHistory").SignalChange[];
};

export type StockValuationProjection = {
  daily: import("@/lib/dailyValuation").DailyValuationProjection;
  adjustedPe: import("@/lib/adjustedPe").AdjustedPeProjection;
  inputs?: { asOf: string; priceHash: string };
};

export type StockKpiProjection = { earningsDates: Record<string, string> };

export async function readGraphOverview(ticker: string) {
  const [row] = await rest<{
    revision: number; kpi_revision: number; overview_revision: number | null; dirty_at: string | null;
    overview_projection: import("@/lib/companyData").GraphOverview | null;
    rating?: CurrentStockRating | null;
  }[]>("current_stock_ratings", {
    ticker: "eq." + ticker, select: "revision,kpi_revision,overview_revision,overview_projection,dirty_at,rating", limit: "1",
  });
  return row;
}

export function saveGraphOverview(ticker: string, revision: number, kpiRevision: number,
  projection: import("@/lib/companyData").GraphOverview,
) {
  return rest("current_stock_ratings", {
    ticker: "eq." + ticker, revision: "eq." + revision, kpi_revision: "eq." + kpiRevision, dirty_at: "is.null",
  }, { overview_revision: revision, overview_projection: projection }, "PATCH", "return=minimal");
}

export function readPendingScreenerRatings(limit: number) {
  return rest<{ticker: string; revision: number}[]>("rpc/pending_screener_ratings", {},
    { batch_size: limit }, "POST", "return=representation");
}

export function patchStrongBuysRows(rows: import("@/lib/strongBuys").StrongBuyRow[], versions: Record<string, number>) {
  return rest("rpc/patch_strong_buys_rows", {}, { incoming: rows, versions });
}

export function readPendingAdvancedKpiProjections(limit: number) {
  return rest<{ ticker: string }[]>("rpc/pending_advanced_kpi_projections", {},
    { batch_size: limit }, "POST", "return=representation");
}

type StoredValuationModel = {
  revision: number;
  valuation_revision: number | null;
  valuation_projection: StockValuationProjection | null;
};

async function readValuationModel(ticker: string, select: string) {
  // Keep the legacy projection readable until the separate table has coverage.
  const [row] = await rest<StoredValuationModel[]>("current_stock_ratings", {
    ticker: "eq." + ticker, limit: "1", select,
  });
  return row;
}

async function readSeparateValuation<K extends "daily" | "adjustedPe" | null>(ticker: string, part: K) {
  type Projection = K extends keyof StockValuationProjection ? StockValuationProjection[K] : StockValuationProjection;
  const select = "valuation_revision:revision," + (part ? "valuation_projection:projection->" + part : "valuation_projection:projection");
  const [row] = await rest<{ valuation_revision: number; valuation_projection: Projection | null;
    current: { revision: number } }[]>("stock_valuation_read_models", {
    ticker: "eq." + ticker, select: select + ",current:current_stock_ratings!inner(revision)", limit: "1",
  });
  return row ? { revision: row.current.revision, valuation_revision: row.valuation_revision, valuation_projection: row.valuation_projection } : null;
}

export async function readStockValuationProjection(ticker: string) {
  const separate = await readSeparateValuation(ticker, null);
  return separate ?? readValuationModel(ticker, "revision,valuation_revision,valuation_projection");
}

export async function readStockValuationVersion(ticker: string) {
  const [row] = await rest<{ revision: number; valuation_revision: number | null;
    model: { revision: number } | null }[]>("current_stock_ratings", {
    ticker: "eq." + ticker, select: "revision,valuation_revision,model:stock_valuation_read_models(revision)", limit: "1",
  });
  return row ? { revision: row.revision, valuation_revision: row.model?.revision ?? row.valuation_revision } : undefined;
}

export async function readStockValuationPart<K extends "daily" | "adjustedPe">(ticker: string, part: K) {
  if (ticker === "ASML" && part === "daily") return null;
  const separate = await readSeparateValuation(ticker, part);
  if (separate) return separate.revision === separate.valuation_revision ? separate.valuation_projection : null;
  const [row] = await rest<{
    revision: number; valuation_revision: number | null; result: StockValuationProjection[K] | null;
  }[]>("current_stock_ratings", {
    ticker: "eq." + ticker, select: "revision,valuation_revision,result:valuation_projection->" + part, limit: "1",
  });
  return row && row.revision === row.valuation_revision ? row.result : null;
}

// Serialize large JSONB writes per worker. A retry is safe because the SQL
// function checks the input revision and only updates a distinct projection.
let publication = Promise.resolve();
export function saveStockValuationProjection(ticker: string, revision: number, projection: StockValuationProjection) {
  const work = publication.then(async () => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await rest<boolean>("rpc/audit_publish_stock_valuation", {}, {
          p_ticker: ticker, p_revision: revision, p_projection: projection,
        }, "POST", "return=representation");
      } catch (error) {
        const transient = error instanceof StoreError ? error.status === 429 || error.status >= 500
          : error instanceof TypeError || (error instanceof Error && error.name === "TimeoutError");
        if (!transient || attempt >= 1) throw error;
        await new Promise(resolve => setTimeout(resolve, 400));
      }
    }
  });
  publication = work.then(() => {}, () => {});
  return work;
}

export async function readStockKpiProjection(ticker: string) {
  const [row] = await rest<{kpi_revision: number; kpi_projection: StockKpiProjection | null}[]>("current_stock_ratings", {
    ticker: "eq." + ticker, select: "kpi_revision,kpi_projection", limit: "1",
  });
  return row;
}

export async function saveStockKpiProjection(ticker: string, revision: number, projection: StockKpiProjection) {
  const updated = await rest<{ticker: string}[]>("current_stock_ratings", {
    ticker: "eq." + ticker, kpi_revision: "eq." + revision, select: "ticker",
  }, { kpi_projection: projection }, "PATCH", "return=representation");
  return updated.length > 0;
}

export async function hasCompanyKpis(ticker: string) {
  return (await readCompanyKpiSeries(ticker)).length > 0;
}

export async function readAdvancedComparatives(ticker: string, filed: string) {
  const before = (days: number) => new Date(Date.parse(filed) - days * 86400000).toISOString().slice(0,10);
  const rows = await rest<{metric_name: string; unit: CompanyKpiHistory["unit"]; currency: ReportingCurrency | null;
    period_end: string; value: number}[]>("company_kpi_history", {
    ticker: "eq." + ticker, select: "metric_name,unit,currency,period_end,value",
    and: "(period_end.gte." + before(494) + ",period_end.lte." + before(357) + ")",
    metric_name: "not.like.* Segment Revenue*", unit: "neq.percent",
  });
  return rows.map(row => ({
    label: row.metric_name, unit: row.unit, currency: row.currency,
    dates: [row.period_end], values: [row.value], sourceNote: "Prior-year comparison",
  }));
}

export async function saveAdvancedRows(rows: import("./advancedUpdates").AdvancedRow[]) {
  if (!rows.length) return 0;
  const created = await rest<{ ticker: string }[]>("company_kpi_history",
    { on_conflict: "ticker,metric_name,period_end", select: "ticker" },
    rows, "POST", "resolution=ignore-duplicates,return=representation");
  // Only replace matched preliminary balances. Keep reviewed and formal rows intact.
  const formal = rows.filter(row => row.source_name === "SEC EDGAR Company Facts");
  let updated = 0;
  if (formal.length && created.length < rows.length) {
    const ticker = formal[0].ticker;
    const releases = await rest<{metric_name: string; period_end: string}[]>("company_kpi_history", {
      ticker: "eq." + ticker, source_name: "eq.SEC earnings release", select: "metric_name,period_end",
      period_end: "gte." + formal.map(row => row.period_end).sort()[0],
    });
    for (const release of releases) {
      const row = formal.find(r => r.ticker === ticker && r.period_end === release.period_end && r.metric_name === release.metric_name);
      if (!row || !row.currency) continue;
      const changed = await rest<{ticker: string}[]>("company_kpi_history", {
        ticker: "eq." + ticker, metric_name: "eq." + row.metric_name, period_end: "eq." + row.period_end,
        source_name: "eq.SEC earnings release", currency: "eq." + row.currency, unit: "eq." + row.unit, select: "ticker",
      }, row, "PATCH", "return=representation");
      updated += changed.length;
    }
  }
  return created.length + updated;
}

export async function saveReleaseMetrics(ticker: string, release: import("./preliminaryEarningsTypes").PreliminaryEarnings) {
  if (companyKpiTicker(ticker) !== ticker || !release.metrics || !Object.keys(release.metrics).length) return;
  const rows = await rest<{metric_name: string; period_end: string}[]>("company_kpi_history", {
    ticker: "eq." + ticker, select: "metric_name,period_end", currency: "eq." + release.currency,
    unit: "eq.billions", order: "period_end.desc", period_end: "gte." + new Date(Date.parse(release.periodEnd) - 150 * 86400000).toISOString().slice(0, 10),
  });
  const additions = Object.entries(release.metrics).flatMap(([label, value]) => {
    const last = rows.find(row => row.metric_name.toLowerCase() === label.toLowerCase());
    if (!last || Date.parse(release.periodEnd) - Date.parse(last.period_end) < 65 * 86400000) return [];
    return [{ ticker, metric_name: last.metric_name, period_end: release.periodEnd, filed_on: release.filed,
      value: value / 1e9, unit: "billions", currency: release.currency, source_name: "SEC earnings release",
      source_url: release.source, source_locator: label }];
  });
  if (additions.length) await rest("company_kpi_history", { on_conflict: "ticker,metric_name,period_end" },
    additions, "POST", "resolution=ignore-duplicates,return=minimal");
}

export async function saveReportedSegments(ticker: string, filing: import("./edgar").FormalFiling, facts: SegmentFact[], snapshot: EdgarFundamentals) {
  if (companyKpiTicker(ticker) !== ticker || !filing.filed || !facts.length || !snapshot.cik) return;
  const url = "https://www.sec.gov/Archives/edgar/data/" + snapshot.cik + "/" + filing.accession.replaceAll("-", "") + "/" + filing.document;
  const rows = reportedSegments(facts, url, filing.filed, snapshot.reportingCurrency ?? "USD");
  if (new Set(rows.map(row => row.metric_name)).size !== rows.length) return;
  const year = rows.filter(row => row.metric_name.endsWith(" (Annual)"));
  const derive = year.length > 0 && rows.length === year.length;
  if (snapshot.periodFrequency !== "annual" && (derive || facts.some(fact => fact.product))) {
    const previous = await rest<SegmentRow[]>("company_kpi_history", {
      ticker: "eq." + ticker, metric_name: "like.* Revenue", unit: "eq.billions",
      select: "metric_name,period_end,currency,value,filed_on,source_locator,source_url",
      period_end: "gte." + new Date(Date.parse(facts[0].end) - 365 * 86400000).toISOString().slice(0, 10),
    });
    if (derive) rows.push(...fourthQuarterSegments(year, previous, snapshot.revenue));
    rows.push(...reportedProducts(facts, previous, url, filing.filed, snapshot.reportingCurrency ?? "USD"));
  }
  if (!rows.length) return;
  await rest("company_kpi_history", { on_conflict: "ticker,metric_name,period_end" },
    rows.map(row => ({ ...row, ticker, unit: "billions", source_name: "SEC filings · revenue" })),
    "POST", "resolution=ignore-duplicates,return=minimal");
}

export async function refreshReportedObligations(ticker: string, cik: number, filings: readonly FinancialFiling[]) {
  if (companyKpiTicker(ticker) !== ticker) return;
  const stored = await rest<{ period_end: string; metric_name: string }[]>("company_kpi_history", {
    ticker: "eq." + ticker, currency: "eq.USD", unit: "eq.billions",
    metric_name: "in.(Remaining Performance Obligations,Remaining Performance Obligation,Total Remaining Performance Obligation,Current Remaining Performance Obligation)",
    select: "period_end,metric_name", order: "period_end.desc",
  });
  if (!stored.length) return;
  const names = [...new Set(stored.map(row => row.metric_name))];
  const pending = filings.filter(filing => /^10-[QK]$/.test(filing.form ?? "") && filing.filed &&
    names.some(name => !stored.some(row => row.metric_name === name && row.period_end === filing.date)));
  for (const filing of pending) {
    const reported = await readFiledObligations(cik, filing);
    if (!reported) continue;
    const rows = names.flatMap(name => {
      const value = name.startsWith("Current ") ? reported.current : reported.value;
      return value == null ? [] : [{
        ticker, metric_name: name, period_end: filing.date, filed_on: filing.filed,
        value, unit: "billions", currency: "USD", source_name: "SEC filing", source_url: reported.url,
        source_locator: reported.current != null ? "Remaining performance obligation table (billions)" : RPO_CONCEPT,
      }];
    });
    if (rows.length) await rest("company_kpi_history", { on_conflict: "ticker,metric_name,period_end" },
      rows, "POST", "resolution=ignore-duplicates,return=minimal");
  }
}

type CurrentStockRatingRow = {
  ticker: string;
  revision: number;
  rating: CurrentStockRating | null;
  dirty_at: string | null;
  retry_after: string | null;
};

export async function readCurrentStockRatings(tickers: string[]) {
  const rows = await rest<CurrentStockRatingRow[]>("current_stock_ratings", {
    ticker: tickerInFilter(tickers),
    select: "ticker,revision,rating,dirty_at,retry_after",
  });
  const funds = await fundRatingsWithoutValuation(rows.map(({ ticker, rating }) => ({
    ticker, signal: rating?.signal ?? null, hasValuation: Boolean(rating?.overallValuation),
  })));
  return rows.map(row => {
    if (!row.rating) return row;
    if (funds.has(row.ticker)) return row;
    const signal = capSignalWithoutValuation(row.rating.signal, Boolean(row.rating.overallValuation));
    return signal === row.rating.signal ? row : { ...row, rating: { ...row.rating, signal } };
  });
}

export async function readHoldingsRatingCatalog() {
  type Row = { ticker: string; signal: import("@/lib/stockSignal").StockSignal | null; caution: boolean | null;
    overall_valuation: CurrentStockRating["overallValuation"]; adjusted_pe: number | null };
  const signals: Record<string, { signal: NonNullable<Row["signal"]>; caution: boolean }> = {};
  const adjustedPe: Record<string, number> = {};
  for (let offset = 0; ; offset += 500) {
    const page = await rest<Row[]>("current_stock_ratings", {
      select: "ticker,signal:rating->>signal,caution:rating->caution,overall_valuation:rating->overallValuation,adjusted_pe:rating->adjustedTtmPe",
      order: "ticker.asc", offset: String(offset), limit: "500",
    });
    const funds = await fundRatingsWithoutValuation(page.map(row => ({
      ticker: row.ticker, signal: row.signal, hasValuation: Boolean(row.overall_valuation),
    })));
    for (const row of page) {
      if (isDisplayQuarantinedTicker(row.ticker)) continue;
      if (row.adjusted_pe !== null && Number.isFinite(row.adjusted_pe) && row.adjusted_pe > 0) {
        adjustedPe[row.ticker] = row.adjusted_pe;
      }
      if (row.signal) {
        signals[row.ticker] = {
          signal: funds.has(row.ticker) ? row.signal : capSignalWithoutValuation(row.signal, Boolean(row.overall_valuation)),
          caution: row.caution ?? false,
        };
      }
    }
    if (page.length < 500) return { signals, adjustedPe };
  }
}

async function fundRatingsWithoutValuation(rows: {
  ticker: string; signal: CurrentStockRating["signal"]; hasValuation: boolean;
}[]) {
  const candidates = rows.filter(row => row.signal === "Strong Buy" && !row.hasValuation);
  const funds = new Set(candidates.filter(row => isKnownFund(row.ticker)).map(row => row.ticker));
  const remaining = candidates.filter(row => !funds.has(row.ticker)).map(row => row.ticker);
  if (remaining.length) {
    const identities = await readTickerIdentities(remaining);
    for (const row of identities) if (isStoredFund(row)) funds.add(row.ticker);
  }
  return funds;
}

export function readPublishedRatingTickers(tickers: string[]) {
  return rest<{ticker: string}[]>("current_stock_ratings", {
    ticker: tickerInFilter(tickers), dirty_at: "is.null", select: "ticker",
  });
}

export async function readPendingStockRatings(limit: number) {
  return rest<Pick<CurrentStockRatingRow, "ticker">[]>("current_stock_ratings", {
    dirty_at: "not.is.null",
    or: `(retry_after.is.null,retry_after.lte.${new Date().toISOString()})`,
    order: "retry_after.asc.nullsfirst,dirty_at.asc,ticker.asc",
    select: "ticker",
    limit: String(limit),
  });
}

export async function publishCurrentStockRating(
  row: CurrentStockRatingRow, rating: CurrentStockRating | null,
) {
  // A concurrent refresh or input write wins. A failed calculation keeps the last rating.
  const updated = await rest<Pick<CurrentStockRatingRow, "ticker">[]>("current_stock_ratings", {
    ticker: "eq." + row.ticker,
    revision: "eq." + row.revision,
    dirty_at: "not.is.null",
    select: "ticker",
  }, rating ? { rating, dirty_at: null, retry_after: null } : {
    retry_after: new Date(Date.now() + 5 * 60_000).toISOString(),
  }, "PATCH", "return=representation");
  return updated.length > 0;
}

async function rest<T>(
  table: string, query: Record<string, string>, rows?: object | object[],
  method = rows ? "POST" : "GET", prefer = "resolution=merge-duplicates,return=minimal",
): Promise<T> {
  const base = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw new Error("Supabase credentials are missing");
  const url = new URL("/rest/v1/" + table, base);
  url.search = new URLSearchParams(query).toString();
  const response = await fetch(url, {
    method,
    headers: {
      apikey: key,
      ...(key.startsWith("sb_secret_") ? {} : { Authorization: "Bearer " + key }),
      "User-Agent": "Intrisal-server/1.0",
      ...(rows ? { "Content-Type": "application/json", Prefer: prefer } : {}),
    },
    body: rows ? JSON.stringify(rows) : undefined,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(8_000),
  });
  const body = await response.text();
  recordResponse(table, body);
  if (!response.ok) throw new StoreError(table, response.status);
  return response.status === 204 || (rows && prefer.includes("return=minimal")) ? undefined as T : JSON.parse(body);
}

class StoreError extends Error {
  constructor(table: string, readonly status: number) {
    super(`Supabase ${table} HTTP ${status}`);
  }
}

export async function readRatingSeries(ticker: string, revision: number) {
  try {
    type Series = { ev: [string, number | null][]; pe: [string, number | null][] };
    // The caller has checked the current input and publication revisions.
    const cache = await cachedMarketData<{revision: number; data: Series}>("series", ticker);
    const data = cache?.revision === revision ? cache.data : await rest<Series | null>(
      "rpc/rating_valuation_series", {}, { symbol: ticker, expected_revision: revision }, "POST", "return=representation");
    if (!data) return null;
    if (cache?.revision !== revision) await rememberMarketData("series", ticker, { revision, data });
    return {
      ev: data.ev.map(([date, value]) => ({ date, point: value == null ? null : { ev_nopat: value } })),
      pe: data.pe.map(([date, pe]) => ({ date, pe })),
    };
  } catch (error) {
    if (error instanceof StoreError && error.status === 404) return null;
    throw error;
  }
}

export async function readStoredEtfHoldings(ticker: string) {
  const [row] = await rest<{ holdings: import("@/lib/etfHoldingsTypes").EtfHoldings }[]>(
    "etf_holdings_snapshots", { ticker: "eq." + ticker, select: "holdings", limit: "1" },
  );
  return row?.holdings ?? null;
}

export async function saveStoredEtfHoldings(ticker: string, snapshot: import("@/lib/etfHoldingsTypes").EtfHoldings) {
  await rest("rpc/save_etf_holdings", {}, { symbol: ticker, snapshot });
}

async function upsert(table: string, key: string, rows: object[]) {
  for (let offset = 0; offset < rows.length; offset += 500) {
    await rest(table, { on_conflict: key }, rows.slice(offset, offset + 500));
  }
}

// Current ratings only. Chart values lack the release dates required for backtests.
export async function readCurrentFilingRoic(ticker: string, accession: string, end: string) {
  const [row] = await rest<{ roic: FundamentalProjection["charts"]["roic"] | null }[]>(
    "fundamental_projections", {
      ticker: "eq." + ticker, source_accession: "eq." + accession, latest_period: "eq." + end,
      select: "roic:charts->roic", limit: "1",
    });
  const series = row?.roic;
  if (!series || series.ends.length !== series.values.length || series.ends.at(-1) !== end) return null;
  const value = series.values.at(-1);
  return Number.isFinite(value) ? value : null;
}

export async function readFundamentalProjection(
  ticker: string, select: "charts" | "quarterly_charts,quarterly_currency,latest_period" | "source_accession,latest_period,quarterly_charts,metrics:charts->capitalMetrics"
    | "charts,quarterly_charts,quarterly_currency,latest_period",
) {
  const [row] = await rest<(Partial<FundamentalProjection> & {metrics?: import("./capitalReturns").CapitalMetrics})[]>("fundamental_projections",
    { ticker: "eq." + ticker, select, limit: "1" });
  if (ticker === "ASML") {
    const [stored, prices] = await Promise.all([readTicker(ticker), readCachedPrices(ticker, true)]);
    const company = stored?.edgar_snapshot;
    if (company) {
      const projection: typeof row = {
        ...row, latest_period: company.lastReportEnd, quarterly_currency: "USD",
        charts: asmlRatios(company, prices, false), quarterly_charts: asmlRatios(company, prices, true),
      };
      return projection;
    }
  }
  if (row?.charts) row.charts = supplementalCharts(ticker, row.charts, false);
  if (row?.quarterly_charts) row.quarterly_charts = supplementalCharts(ticker, row.quarterly_charts, true);
  return row ?? null;
}

export async function saveFundamentalProjection(projection: FundamentalProjection) {
  const row = { ...projection, computed_at: new Date().toISOString() };
  const update = () => rest<{ ticker: string }[]>("fundamental_projections",
    { ticker: "eq." + row.ticker, select: "ticker" }, row, "PATCH", "return=representation");
  if ((await update()).length) return;

  // Older schemas still require the retired score columns on inserts.
  const inserted = await rest<{ ticker: string }[]>("fundamental_projections",
    { on_conflict: "ticker", select: "ticker" }, [{ ...row, quality_checks: [], quality_summary: {} }],
    "POST", "resolution=ignore-duplicates,return=representation");
  if (!inserted.length) await update();
}

// Do not download adjustment inputs to repair a reported EPS chart.
export async function readReportedTrailingEps(ticker: string) {
  const rows = await rest<Pick<AdjustedEpsRecord, "ttm_quarter" | "reported_ttm_eps">[]>(
    "adjusted_eps_history", {
      select: "ttm_quarter,reported_ttm_eps", ticker: "eq." + ticker,
      reported_ttm_eps: "not.is.null", order: "filed_on.asc,source_accession.asc",
    });
  return rows.length ? rows : supplementalPe(ticker);
}

export async function readAdjustedEps(ticker: string) {
  const stored = await rest<Pick<AdjustedEpsRecord, "source_accession" | "filed_on" | "source_quarter" | "reported_quarter_eps" | "ttm_quarter" | "reported_ttm_eps" | "adjusted_ttm_eps">[]>(
    "adjusted_eps_history", {
      select: "source_accession,filed_on,source_quarter,reported_quarter_eps,ttm_quarter,reported_ttm_eps,adjusted_ttm_eps",
      ticker: "eq." + ticker, order: "filed_on.asc,source_quarter.asc,source_accession.asc",
    },
  );
  const backfill = supplementalPe(ticker);
  if (!backfill.length) return stored;
  const dates = new Set(stored.map(row => row.source_quarter));
  return [...stored, ...backfill.filter(row => !dates.has(row.source_quarter))]
    .sort((a,b) => a.filed_on.localeCompare(b.filed_on) || a.source_quarter.localeCompare(b.source_quarter));
}

export async function insertAdjustedEps(rows: AdjustedEpsRecord[]) {
  if (!rows.length) return 0;
  const inserted = await rest<{ ticker: string; source_accession: string }[]>("adjusted_eps_history",
    { on_conflict: "ticker,source_accession", select: "ticker,source_accession" }, rows, "POST",
    "resolution=ignore-duplicates,return=representation");
  let repaired = 0;
  const insertedKeys = new Set(inserted.map(row => row.ticker + ":" + row.source_accession));
  const epsFields = ["reported_quarter_eps", "adjusted_quarter_eps", "reported_ttm_eps", "adjusted_ttm_eps"] as const;
  // An earlier import may have indexed the quarterly EPS before enough filings
  // were available to calculate TTM EPS. Preserve already verified values.
  for (const row of rows) {
    if (insertedKeys.has(row.ticker + ":" + row.source_accession)) continue;
    if (row.reported_quarter_eps == null && row.reported_ttm_eps == null) continue;
    const matching = { ticker: "eq." + row.ticker, source_accession: "eq." + row.source_accession };
    const [existing] = await rest<Pick<AdjustedEpsRecord, typeof epsFields[number] | "source_quarter" | "ttm_quarter">[]>("adjusted_eps_history", {
      ...matching, select: [...epsFields, "source_quarter", "ttm_quarter"].join(","),
    });
    if (!existing || existing.source_quarter !== row.source_quarter || existing.ttm_quarter !== row.ttm_quarter ||
        epsFields.some(field => existing[field] != null && row[field] != null &&
          Math.abs(existing[field] - row[field]) > Math.max(0.015, Math.abs(existing[field]) * 0.005))) continue;
    const changes = Object.fromEntries(epsFields.filter(field => existing[field] == null && row[field] != null)
      .map(field => [field, row[field]]));
    if (!Object.keys(changes).length) continue;
    const updated = await rest<{ source_accession: string }[]>("adjusted_eps_history", {
      ...matching, ...Object.fromEntries(epsFields.map(field => [field, existing[field] == null ? "is.null" : "eq." + existing[field]])),
      source_quarter: "eq." + row.source_quarter, ttm_quarter: "eq." + row.ttm_quarter, select: "source_accession",
    }, epsFields.every(field => existing[field] == null) ? { ...changes, inputs: row.inputs } : changes,
    "PATCH", "return=representation");
    repaired += updated.length;
  }
  return inserted.length + repaired;
}

export async function readIncompleteAdjustedEps(since: string) {
  return rest<{ ticker: string; source_accession: string }[]>("adjusted_eps_history", {
    select: "ticker,source_accession", filed_on: "gte." + since,
    adjusted_ttm_eps: "is.null",
    order: "filed_on.desc,ticker.asc", limit: "1000",
  });
}

export async function readAdjustedEpsIssuers() {
  const rows: { ticker: string; cik: number }[] = [];
  for (let offset = 0; ; offset += 500) {
    const page = await rest<typeof rows>("tickers", {
      select: "ticker,cik,adjusted_eps_history!inner()",
      cik: "not.is.null", order: "ticker.asc", offset: String(offset), limit: "500",
    });
    rows.push(...page);
    if (page.length < 500) return rows;
  }
}

export async function readAdjustedEpsAccessionsSince(since: string) {
  const seen = new Set<string>();
  for (let offset = 0; ; offset += 500) {
    const page = await rest<{ ticker: string; source_accession: string }[]>("adjusted_eps_history", {
      select: "ticker,source_accession", filed_on: "gte." + since,
      order: "ticker.asc,source_accession.asc", offset: String(offset), limit: "500",
    });
    for (const row of page) seen.add(row.ticker + ":" + row.source_accession);
    if (page.length < 500) return seen;
  }
}

function withReviewedDebt(row: StoredTicker) {
  if (row.ticker === "PDD" && row.edgar_snapshot?.pddQuarterly) {
    return { ...row, edgar_snapshot: row.edgar_snapshot.pddQuarterly };
  }
  if (row.ticker === "ASML" && row.edgar_snapshot && (!row.edgar_snapshot.periodFrequency || row.edgar_snapshot.asmlQuarters)) {
    return { ...row, edgar_snapshot: asmlHistory(row.edgar_snapshot).asmlSnapshot(row.edgar_snapshot) };
  }
  return row.edgar_snapshot ? { ...row, edgar_snapshot: repairFiling(restoreDebt(row.ticker, row.edgar_snapshot)) } : row;
}

export async function readTicker(ticker: string) {
  const [row] = await rest<StoredTicker[]>("tickers", {
    select: "ticker,name,cik,edgar_snapshot,edgar_fetched_at,prices_fetched_at",
    ticker: "eq." + ticker,
    limit: "1",
  });
  return row && withReviewedDebt(row);
}

const reviewedCompanyDescriptions: Partial<Record<string, Omit<CompanyDescription, "name">>> = reviewedDescriptions;

export async function readCompanyDescription(ticker: string): Promise<CompanyDescription | null> {
  const [row] = await rest<{
    name: string | null;
    company_description: string | null;
    company_description_source: string | null;
    company_description_form: string | null;
    company_description_as_of: string | null;
  }[]>("tickers", {
    select: "name,company_description,company_description_source,company_description_form,company_description_as_of",
    ticker: "eq." + ticker,
    limit: "1",
  });
  if (!row) return null;
  const reviewed = reviewedCompanyDescriptions[ticker];
  if (reviewed) return { name: displayCompanyName(ticker, row.name), ...reviewed };

  const formatted = formatCompanyDescription(ticker, row.name, row.company_description);
  const source = formatted.description && row.company_description_source?.startsWith("https://")
    ? row.company_description_source : null;
  return {
    ...formatted,
    source,
    form: source ? row.company_description_form : null,
    asOf: source ? row.company_description_as_of : null,
  };
}

export function isStoredFund(row: TickerIdentity | undefined) {
  // ETF imports record a listing name and leave CIK empty. Price-only equity/ADR
  // inserts from Yahoo history loads look the same, so require an explicit fund cue
  // (or a known fund ticker) instead of treating every named cik-null row as a fund.
  if (row?.cik !== null || !row?.name?.trim()) return false;
  if (isKnownFund(row.ticker) || isCanadianFund(row.ticker)) return true;
  return /\b(?:ETFS?|EXCHANGE[- ]TRADED FUND|TRUST|FUND|SHARES|MINISHARES|ULTRAPRO|ULTRASHORT)\b/i.test(row.name)
    || /^(?:ProShares|iShares|SPDR|Vanguard|Direxion|Global X|ARK|WisdomTree|Avantis|PIMCO|Invesco|VanEck|Schwab|Fidelity)\b/i.test(row.name);
}

export async function readStoredStockKind(ticker: string): Promise<"company" | "fund" | null> {
  const [row] = await rest<TickerIdentity[]>("tickers", {
    select: "ticker,name,cik", ticker: "eq." + ticker, limit: "1",
  });
  if (row?.cik != null) return "company";
  return isStoredFund(row) ? "fund" : null;
}

const pendingKpis = new Map<string, Promise<CompanyKpiHistory[]>>();

export function readCompanyKpiSeries(ticker: string): Promise<CompanyKpiHistory[]> {
  const pending = pendingKpis.get(ticker);
  if (pending) return pending;
  const request = loadCompanyKpiSeries(ticker).finally(() => pendingKpis.delete(ticker));
  pendingKpis.set(ticker, request);
  return request;
}

async function loadCompanyKpiSeries(ticker: string): Promise<CompanyKpiHistory[]> {
  type KpiRow = {
    period_end: string;
    metric_name: string;
    value: number;
    unit: CompanyKpiHistory["unit"];
    currency: ReportingCurrency | null;
    source_name: string;
    source_url: string;
  };
  const series = new Map<string, CompanyKpiHistory>();
  const limit = 500;
  for (let offset = 0; ; offset += limit) {
    const rows = await rest<KpiRow[]>("company_kpi_history", {
      select: "period_end,metric_name,value,unit,currency,source_name,source_url",
      ticker: "eq." + companyKpiTicker(ticker),
      unit: "neq.percent",
      order: "period_end.asc,filed_on.desc.nullslast,metric_name.asc",
      limit: String(limit),
      offset: String(offset),
    });
    for (const row of rows) {
      if (!Number.isFinite(row.value) || !Number.isFinite(Date.parse(row.period_end))) continue;
      const label = normalizeSegmentRevenueLabel(ticker, row.metric_name);
      if (!isAdvancedValueMetric(label, row.unit)) continue;
      let metric = series.get(label);
      if (metric?.dates.at(-1) === row.period_end) continue;
      if (!metric || metric.unit !== row.unit || metric.currency !== row.currency) {
        metric = { label, unit: row.unit, currency: row.currency, dates: [], values: [], sources: [], sourceNote: row.source_name };
        series.set(label, metric);
      }
      metric.dates.push(row.period_end);
      metric.values.push(row.value);
      metric.sources?.push({
        url: row.source_url,
        release: /\b(?:earnings|results)\s+(?:press\s+)?release\b/i.test(row.source_name),
      });
      metric.sourceNote = row.source_name;
    }
    if (rows.length < limit) break;
  }
  if (ticker === "MSFT") {
    const label = "Azure Revenue";
    const source = {
      url: "https://www.microsoft.com/en-us/investor/earnings/fy-2027-q1/press-release-webcast/",
      release: true,
    };
    const stored = series.get(label);
    const periods = new Map([
      ["2025-09-30", { value: 22.384, source }],
      ["2026-09-30", { value: 33.165, source }],
    ]);
    if (stored?.unit === "billions" && stored.currency === "USD") {
      for (const [index, date] of stored.dates.entries()) {
        const reportedSource = stored.sources?.[index];
        if (reportedSource) periods.set(date, { value: stored.values[index], source: reportedSource });
      }
    }
    const dates = [...periods.keys()].sort();
    series.set(label, {
      label, unit: "billions", currency: "USD", dates,
      values: dates.map(date => periods.get(date)!.value),
      sources: dates.map(date => periods.get(date)!.source),
      sourceNote: stored?.sourceNote ?? "Microsoft FY2027 Q1 earnings release",
    });
  }
  const metrics = [...series.values()];
  const currentKeys = new Set(advancedMetricOptions(ticker, metrics).map(metric => advancedMetricKey(ticker, metric.label)));
  return metrics.filter(metric => currentKeys.has(advancedMetricKey(ticker, metric.label)))
    .sort((a, b) => a.label.localeCompare(b.label));
}

export async function readCompanyKpiHistory(ticker: string): Promise<CompanyKpiHistory | null> {
  const series = await readCompanyKpiSeries(ticker);
  return series.reduce<CompanyKpiHistory | null>((latest, metric) => (
    !latest || metric.dates.at(-1)! > latest.dates.at(-1)! ? metric : latest
  ), null);
}

export async function readStoredTickerDirectory(fundsOnly = false): Promise<[string, string][]> {
  if (!hasStockStore()) return [];
  const directory: [string, string][] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const rows = await rest<{ ticker: string; name: string; cik: number | null }[]>("tickers", {
      select: fundsOnly ? "ticker,name,cik" : "ticker,name", name: "not.is.null", ticker: "not.is.null",
      order: "ticker.asc", limit: String(pageSize), offset: String(offset),
    });
    for (const row of rows) {
      const { ticker, name } = row;
      if (name.trim() && !isDisplayQuarantinedTicker(ticker)
        && (!fundsOnly || isKnownFund(ticker) || isStoredFund(row))) directory.push([ticker, name]);
    }
    if (rows.length < pageSize) break;
  }
  return directory;
}

export async function readQuarterlyFundamentals(ticker: StoredTicker, currency: ReportingCurrency): Promise<EdgarFundamentals | null> {
  if (ticker.cik == null) return null;
  if (ticker.ticker === "PDD" && ticker.edgar_snapshot?.reportingCurrency === currency) return ticker.edgar_snapshot;
  const rows = await rest<{
    quarter: string; reporting_currency: ReportingCurrency;
    revenue: number | null; operating_income: number | null; diluted_eps: number | null;
    free_cash_flow: number | null; tax: number | null; pretax: number | null;
    cash: number | null; debt: number | null; shares: number | null; sti: number | null;
    debt_status: DebtStatus | null; debt_source: string | null;
  }[]>("fundamentals_quarterly", {
    select: "quarter,reporting_currency,revenue,operating_income,diluted_eps,free_cash_flow,tax,pretax,cash,debt,debt_status,debt_source,shares,sti",
    ticker: "eq." + ticker.ticker, reporting_currency: "eq." + currency, order: "quarter.asc",
  });
  const last = rows.at(-1);
  if (!last) return null;
  const series = (field: "revenue" | "operating_income" | "diluted_eps" | "free_cash_flow" | "tax" | "pretax") => {
    const points: QuarterlySeries = { ends: [], values: [] };
    for (const row of rows) {
      const amount = row[field];
      if (amount == null || !Number.isFinite(amount)) continue;
      points.ends.push(row.quarter);
      points.values.push(amount);
    }
    return points;
  };
  return {
    exhibitFilings: ticker.edgar_snapshot?.exhibitFilings,
    filingAccession: ticker.edgar_snapshot?.filingAccession,
    ticker: ticker.ticker, cik: ticker.cik, entityName: ticker.name ?? ticker.ticker,
    asOf: ticker.edgar_fetched_at ?? last.quarter, reportingCurrency: last.reporting_currency,
    // The exhibit backfill verifies its split-adjusted EPS before writing quarterly rows.
    epsSplitBasisVersion: 5,
    revenue: series("revenue"), operatingIncome: series("operating_income"), dilutedEps: series("diluted_eps"),
    freeCashFlow: series("free_cash_flow"), tax: series("tax"), pretax: series("pretax"),
    balances: Object.fromEntries(rows.map(({ quarter, cash, debt, debt_status, debt_source, shares, sti }) => [quarter, {
      cash, debt, debtStatus: debt_status ?? (debt == null ? "unknown" : "reported"), debtSource: debt_source, shares, sti,
    }])),
    sharesOutstandingBillions: null, cashBillions: last.cash, debtBillions: last.debt,
    equityBillions: null, dividendPerShare: null, lastReportEnd: last.quarter, source: "edgar-6k",
  };
}

export async function trackedTickers(limit = 50) {
  const rows = await rest<{ ticker: string }[]>("tickers", {
    select: "ticker",
    ticker: "neq.TEST",
    or: "(cik.not.is.null,name.is.null)",
    order: "edgar_fetched_at.asc.nullsfirst",
    limit: String(limit),
  });
  return rows.map(({ ticker }) => ticker);
}

export function claimEdgarRefreshJobs(priority: string[], rotation: string[], lease: string, limit: number) {
  return rest<{ ticker: string; priority: boolean }[]>("rpc/claim_edgar_refresh_jobs", {}, {
    p_priority: priority, p_rotation: rotation, p_lease: lease, p_limit: limit,
  }, "POST", "return=representation");
}

export function finishEdgarRefreshJobs(lease: string, done: string[], retry: string[]) {
  return rest("rpc/finish_edgar_refresh_jobs", {}, {
    p_lease: lease, p_done: done, p_retry: retry,
  }, "POST", "return=minimal");
}

export async function readIndexedFinancialFilings(ticker: string) {
  const snapshot = isForeignIssuer(ticker) ? (await readTicker(ticker))?.edgar_snapshot : null;
  if (ticker === "ASML") return asmlHistory(snapshot ?? undefined).asmlFilings;
  const issuerTickers = [
    ["GOOG", "GOOGL"], ["BRK.A", "BRK.B"], ["FOX", "FOXA"], ["NWS", "NWSA"], ["PBR", "PBR.A"],
  ].find(group => group.includes(ticker));
  const rows = await rest<{ report_date: string; filing_date: string }[]>("edgar_filings", {
    select: "report_date,filing_date", ticker: issuerTickers ? "in.(" + issuerTickers.join(",") + ")" : "eq." + ticker,
    report_date: "not.is.null", form: "in.(10-Q,10-K,20-F,40-F)", order: "filing_date.desc", limit: "1000",
  });
  const filings = rows.map(row => ({ date: row.report_date, filed: row.filing_date }));
  // A 6-K snapshot is dated by the filing that reported its latest quarter.
  const latest = snapshot?.source === "edgar-6k" && snapshot.asOf && snapshot.lastReportEnd
    && snapshot.asOf >= snapshot.lastReportEnd ? [{ date: snapshot.lastReportEnd, filed: snapshot.asOf }] : [];
  return [...filings, ...(snapshot?.exhibitFilings ?? []), ...latest];
}

export async function saveIndexedFinancialFilings(ticker: string, cik: number, filings: readonly FinancialFiling[]) {
  const rows = filings.flatMap(filing => {
    if (!filing.filed || !filing.date || !filing.form || !["10-Q", "10-K", "20-F", "40-F", "6-K"].includes(filing.form)) return [];
    const issuerCik = filing.cik ?? cik;
    return [{
      ticker, cik: String(issuerCik), accession_number: filing.accession, form: filing.form,
      report_date: filing.date, filing_date: filing.filed, primary_document: filing.document,
      filing_url: `https://www.sec.gov/Archives/edgar/data/${issuerCik}/${filing.accession.replaceAll("-", "")}/${encodeURIComponent(filing.document)}`,
    }];
  });
  const insert = (batch: typeof rows) => rest("edgar_filings", { on_conflict: "accession_number" }, batch, "POST", "resolution=ignore-duplicates,return=minimal");
  if (!rows.length) return;
  try {
    await insert(rows);
  } catch (error) {
    // Legacy schemas reject 40-F, which otherwise rolls back the entire 6-K batch.
    const supported = rows.filter(row => row.form !== "40-F");
    if (!(error instanceof StoreError) || error.status !== 400 || supported.length === rows.length || !supported.length) throw error;
    await insert(supported);
    console.warn("Deferred 40-F indexing for " + ticker + " pending the filing form migration");
  }
}

export async function trackedFilingIssuers() {
  const issuers: {
    ticker: string;
    cik: number;
    accession: string | null;
    period: string | null;
    currency: ReportingCurrency | null;
    source: EdgarFundamentals["source"] | null;
    frequency: EdgarFundamentals["periodFrequency"] | null;
  }[] = [];
  for (let offset = 0; ; offset += 1000) {
    const page = await rest<typeof issuers>("tickers", {
      select: "ticker,cik,accession:edgar_snapshot->>filingAccession,period:edgar_snapshot->revenue->ends->>-1,currency:edgar_snapshot->>reportingCurrency,source:edgar_snapshot->>source,frequency:edgar_snapshot->>periodFrequency",
      cik: "not.is.null",
      order: "ticker.asc",
      limit: "1000",
      offset: String(offset),
    });
    issuers.push(...page);
    if (page.length < 1000) return issuers;
  }
}

export async function trackedPriceTickers() {
  const rows: { ticker: string; prices_fetched_at: string | null }[] = [];
  for (let offset = 0; ; offset += 500) {
    const page = await rest<{ ticker: string; prices_fetched_at: string | null }[]>("tickers", {
      select: "ticker,prices_fetched_at",
      ticker: "neq.TEST",
      order: "prices_fetched_at.asc.nullsfirst",
      limit: "500",
      offset: String(offset),
    });
    rows.push(...page);
    if (page.length < 500) break;
  }
  return rows;
}

export async function saveMissingBatchPrices(
  bars: { ticker: string; date: string; close: number; adjusted_close: number }[],
  touchedTickers: string[],
  fetchedAt: string,
) {
  for (let offset = 0; offset < bars.length; offset += 500) {
    await rest("price_history", { on_conflict: "ticker,date" },
      bars.slice(offset, offset + 500), "POST", "resolution=ignore-duplicates,return=minimal");
  }
  if (touchedTickers.length) {
    await upsert(
      "tickers",
      "ticker",
      touchedTickers.map((ticker) => ({ ticker, prices_fetched_at: fetchedAt })),
    );
  }
}

export async function saveVolumes(bars: { ticker: string; date: string; volume: number; high?: number; low?: number }[]) {
  for (let offset = 0; offset < bars.length; offset += 5000) {
    await rest("rpc/save_volume_history", {}, { bars: bars.slice(offset, offset + 5000) });
  }
}

async function upsertChangedPrices(bars: { ticker: string; date: string; close: number; adjusted_close: number }[]) {
  for (let offset = 0; offset < bars.length; offset += 500) {
    const chunk = bars.slice(offset, offset + 500);
    await rest("rpc/upsert_changed_price_rows", {}, { bars: chunk });
  }
}

type PriceRow = { date: string; close: number; adjusted_close: number | null };

function priceRows(ticker: string, limit: number, before?: string) {
  return rest<PriceRow[]>("price_history", {
    ticker: "eq." + ticker, select: "date,close,adjusted_close", order: "date.desc", limit: String(limit),
    ...(before ? { date: "lt." + before } : {}),
  });
}

export async function readPeriodClose(ticker: string, end: string) {
  const [row] = await rest<Pick<PriceRow, "date" | "close">[]>("complete_price_history", {
    ticker: "eq." + ticker, date: "lte." + end, select: "date,close", order: "date.desc", limit: "1",
  });
  return row && row.close > 0 && Date.parse(end) - Date.parse(row.date) <= 7 * 86400000 ? row.close : undefined;
}

export async function readLatestPriceDate(ticker: string) {
  const [row] = await rest<{ date: string }[]>("price_history", {
    ticker: "eq." + ticker, select: "date", order: "date.desc", limit: "1",
  });
  return row?.date;
}

function tickerInFilter(tickers: string[]) {
  return "in.(" + tickers.map((ticker) => `"${ticker.replace(/"/g, "")}"`).join(",") + ")";
}

export async function readTickerNames(tickers: string[]): Promise<Record<string, string>> {
  if (!tickers.length) return {};
  const rows = await rest<{ ticker: string; name: string | null }[]>("tickers", {
    select: "ticker,name",
    ticker: tickerInFilter(tickers),
  });
  return Object.fromEntries(rows.flatMap(({ ticker, name }) => (name ? [[ticker, displayCompanyName(ticker, name)]] : [])));
}

export function readTickerIdentities(tickers: string[]) {
  return rest<TickerIdentity[]>("tickers", {
    select: "ticker,name,cik",
    ticker: tickerInFilter(tickers),
  });
}

/** Batch identity + stored EDGAR snapshot for watchlist rows. */
export async function readTickers(tickers: string[]) {
  if (!tickers.length) return [] as StoredTicker[];
  return rest<StoredTicker[]>("tickers", {
    select: "ticker,name,cik,edgar_snapshot,edgar_fetched_at,prices_fetched_at",
    ticker: tickerInFilter(tickers),
  }).then(rows => rows.map(withReviewedDebt));
}

export function readWatchlistCompanyFields(tickers: string[]) {
  return rest<(TickerIdentity & { revenue: QuarterlySeries | null })[]>("tickers", {
    select: "ticker,name,cik,revenue:edgar_snapshot->revenue",
    ticker: tickerInFilter(tickers),
  });
}

/** Batch valuation review rows already saved for watchlist EV/NOPAT. */
export async function readValuationReviews(tickers: string[]) {
  if (!tickers.length) return {} as Record<string, StoredValuation>;
  const rows = await rest<{ ticker: string; points: ValuationPoint[]; current_point: CurrentValuation | null }[]>(
    "valuation_history_review",
    { select: "ticker,points,current_point", ticker: tickerInFilter(tickers) },
  );
  return Object.fromEntries(rows.map((row) => [row.ticker, { points: row.points ?? [], current: row.current_point ?? null }]));
}

/** Recent closes for SMA signal — enough for 50/200-day averages. */
export async function readRecentPriceHistory(ticker: string, limit = 252): Promise<StockHistory | null> {
  return readPrices(ticker, limit);
}

/** Batch indexed per-ticker reads without transferring older prices. */
export async function readRecentPriceRows(tickers: string[], limit: number, requireComplete = false) {
  const grouped = new Map<string, PriceRow[]>();
  if (!tickers.length) return grouped;
  try {
    const rows = await rest<(PriceRow & { ticker: string })[]>("rpc/recent_price_rows", {},
      { symbols: tickers, per_symbol: limit }, "POST", "return=representation");
    for (const row of rows) {
      const series = grouped.get(row.ticker) ?? [];
      series.push(row);
      grouped.set(row.ticker, series);
    }
    for (const series of grouped.values()) series.sort((a, b) => b.date.localeCompare(a.date));
  } catch (error) {
    if (requireComplete) throw error;
    // Allow app deploys before the database migration.
    for (const result of await Promise.allSettled(tickers.map(async (ticker) => [ticker, await priceRows(ticker, limit)] as const))) {
      if (result.status === "fulfilled") grouped.set(...result.value);
    }
  }
  return grouped;
}

export async function readRecentPriceHistories(tickers: string[], requireComplete = false) {
  const rows = await readRecentPriceRows(tickers, 252, requireComplete);
  return new Map(tickers.map((ticker) => [ticker, historyFromRows(ticker, rows.get(ticker) ?? [])]));
}

export async function readStoredQuotes(tickers: string[], requireComplete = false, includeNames = true) {
  const [names, rows] = await Promise.all([
    includeNames ? readTickerNames(tickers).catch(() => ({} as Record<string, string>)) : {} as Record<string, string>,
    readRecentPriceRows(tickers, 2, requireComplete),
  ]);
  const entries = tickers.map((ticker) => {
    const [last, previous] = rows.get(ticker) ?? [];
    if (!last) return null;
    return [ticker, {
      ticker,
      ...(names[ticker] ? { name: names[ticker] } : {}),
      price: last.close,
      change: closingPriceChange(last, previous),
      date: last.date,
      source: "marketstack",
    } satisfies StockQuote] as const;
  });
  return { quotes: Object.fromEntries(entries.filter((entry) => entry !== null)), names };
}

export async function claimPriceRefresh(ticker: string, now: Date) {
  await rest("tickers", { on_conflict: "ticker" }, [{ ticker }], "POST", "resolution=ignore-duplicates,return=minimal");
  const today = now.toISOString().slice(0, 10) + "T00:00:00Z";
  const rows = await rest<{ ticker: string }[]>("tickers", {
    ticker: "eq." + ticker, or: `(prices_fetched_at.is.null,prices_fetched_at.lt.${today})`, select: "ticker",
  }, { prices_fetched_at: now.toISOString() }, "PATCH", "return=representation");
  return rows.length > 0;
}

const RECENT_PRICE_LIMIT = 3000;

async function readPriceRows(ticker: string, maxRows: number, before?: string) {
  const rows: PriceRow[] = [];
  while (rows.length < maxRows) {
    const limit = Math.min(1000, maxRows - rows.length);
    const page = await priceRows(ticker, limit, rows.at(-1)?.date ?? before);
    rows.push(...page);
    if (page.length < limit) break;
  }
  return rows;
}

export async function readRiskPrices(ticker: string) {
  const rows = await readMarketBlocks(ticker, known =>
    rest("rpc/market_price_blocks", {}, { symbol: ticker, known }, "POST", "return=representation"));
  return rows.slice(0, 780).map(({date, adjusted_close}) => ({date, adjusted_close}));
}

export async function readPrices(ticker: string, maxRows = RECENT_PRICE_LIMIT): Promise<StockHistory | null> {
  if (maxRows >= RECENT_PRICE_LIMIT) {
    try {
      const rows = await readMarketBlocks(ticker, known =>
        rest("rpc/market_price_blocks", {}, { symbol: ticker, known }, "POST", "return=representation"));
      return historyFromRows(ticker, rows.slice(0, maxRows));
    } catch (error) {
      // Support databases that have not installed the read helpers yet.
      if (!(error instanceof StoreError && error.status === 404)) throw error;
    }
  }
  return historyFromRows(ticker, await readPriceRows(ticker, maxRows));
}

class PriceHistoryMissing extends Error {}

function cacheAvailablePriceHistory(
  key: string,
  load: (ticker: string, fullHistory: boolean) => Promise<StockHistory | null>,
) {
  const cached = unstable_cache(async (ticker: string, fullHistory: boolean, _closeVersion?: string) => {
    const history = await load(ticker, fullHistory);
    // An empty lookup must be retried after the first historical import.
    if (!history) throw new PriceHistoryMissing();
    return history;
  }, [key], { revalidate: 3600, tags: ["stock-prices"] });

  return async (ticker: string, fullHistory = false, closeVersion?: string) => {
    try {
      return await cached(ticker, fullHistory, closeVersion);
    } catch (error) {
      if (error instanceof PriceHistoryMissing) return null;
      throw error;
    }
  };
}

const cachedPrices = cacheAvailablePriceHistory("stock-price-history-v6",
  (ticker, fullHistory) => readPrices(ticker, fullHistory ? Infinity : RECENT_PRICE_LIMIT),
);

const pendingPrices = new Map<string, Promise<StockHistory | null>>();

export function readCachedPrices(ticker: string, fullHistory = false, closeVersion?: string): Promise<StockHistory | null> {
  const key = `${ticker}:${fullHistory}:${closeVersion ?? ""}`;
  const current = pendingPrices.get(key);
  if (current) return current;
  const request = cachedPrices(ticker, fullHistory, closeVersion).finally(() => pendingPrices.delete(key));
  pendingPrices.set(key, request);
  return request;
}

const readCachedAllTimeClosingHigh = unstable_cache(async (ticker: string, _closeVersion: string) => {
  const filter = { ticker: "eq." + ticker, limit: "1" };
  const [adjusted, unadjusted] = await Promise.all([
    rest<Pick<PriceRow, "adjusted_close">[]>("complete_price_history", {
      ...filter, select: "adjusted_close", adjusted_close: "gt.0", order: "adjusted_close.desc",
    }),
    rest<Pick<PriceRow, "close">[]>("complete_price_history", {
      ...filter, select: "close", adjusted_close: "is.null", close: "gt.0", order: "close.desc",
    }),
  ]);
  const high = Math.max(adjusted[0]?.adjusted_close ?? 0, unadjusted[0]?.close ?? 0);
  return Number.isFinite(high) && high > 0 ? high : null;
}, ["stock-all-time-closing-high-v1"], { revalidate: 3600, tags: ["stock-prices"] });

/** Enough sessions for the default one-year graph and the 200-day SMA warm-up. */
const readChartPrices = cacheAvailablePriceHistory("stock-price-chart-v2", async (ticker) => {
  const [rows, [first]] = await Promise.all([
    priceRows(ticker, 512),
    rest<{ date: string }[]>("price_history", {
      ticker: "eq." + ticker, select: "date", order: "date.asc", limit: "1",
    }),
  ]);
  const history = historyFromRows(ticker, rows);
  if (!history) return null;
  return first && first.date < history.dates[0]!
    ? { ...history, earliestDate: first.date, hasOlder: true }
    : history;
});

const readVolumes = unstable_cache(async (ticker: string, fromYear: number, _closeVersion: string) => {
  const rows = await rest<{ dates: string[]; volumes: number[]; highs: (number | null)[] | null; lows: (number | null)[] | null }[]>(
    "volume_history", { ticker: "eq." + ticker, year: "gte." + fromYear, select: "dates,volumes,highs,lows", order: "year.asc" });
  return rows.flatMap(({ dates, volumes, highs, lows }) => dates.map((date, index) =>
    [date, { volume: volumes[index]!, high: highs?.[index] ?? null, low: lows?.[index] ?? null }] as const));
}, ["stock-volume-v2"], { revalidate: 3600, tags: ["stock-prices"] });

export async function readLatestChartHistory(ticker: string, shortChart: boolean) {
  // Match the Watchlist's stored close even when prices were imported outside the Next.js cron.
  const recent = await priceRows(ticker, 2);
  if (!recent.length) return null;
  const closeVersion = JSON.stringify(recent);
  const [history, allTimeClosingHigh] = await Promise.all([
    (shortChart ? readChartPrices : cachedPrices)(ticker, false, closeVersion),
    readCachedAllTimeClosingHigh(ticker, closeVersion).catch(() => null),
  ]);
  if (!history) return null;
  // Prices still load when volume cannot be read.
  const saved = new Map(await readVolumes(ticker, Number(history.dates[0]!.slice(0, 4)), closeVersion).catch((error) => {
    console.error("Could not read trading volume", error);
    return [];
  }));
  return {
    ...history, allTimeClosingHigh,
    ...(saved.size ? {
      volumes: history.dates.map(date => saved.get(date)?.volume ?? null),
      rawHighs: history.dates.map(date => saved.get(date)?.high ?? null),
      rawLows: history.dates.map(date => saved.get(date)?.low ?? null),
    } : {}),
  };
}

const cachedMarketSessions = unstable_cache(async (_closeVersion?: string) => {
  const dates: string[] = [];
  let before: string | undefined;
  for (;;) {
    const page = await rest<{ date: string }[]>("complete_price_history", {
      ticker: "eq.SPY", select: "date", order: "date.desc", limit: "1000",
      ...(before ? { date: "lt." + before } : {}),
    });
    dates.push(...page.map(({ date }) => date));
    if (page.length < 1000) return dates.reverse();
    before = page.at(-1)?.date;
  }
}, ["market-sessions-v1"], { revalidate: 86400, tags: ["stock-prices"] });

let pendingMarketSessions: ReturnType<typeof cachedMarketSessions> | undefined;

export function readMarketSessions(closeVersion?: string) {
  if (closeVersion) return cachedMarketSessions(closeVersion);
  pendingMarketSessions ??= cachedMarketSessions().finally(() => { pendingMarketSessions = undefined; });
  return pendingMarketSessions;
}

export function closingPriceChange(last: PriceRow, previous?: PriceRow) {
  if (!previous) return 0;
  const useAdjusted = (last.adjusted_close ?? 0) > 0 && (previous.adjusted_close ?? 0) > 0;
  return ((useAdjusted ? last.adjusted_close! / previous.adjusted_close! : last.close / previous.close) - 1) * 100;
}

function historyFromRows(ticker: string, rows: PriceRow[]): StockHistory | null {
  if (!rows.length) return null;
  const last = rows[0];
  const previous = rows[1];
  rows.reverse();
  return {
    ticker, symbol: marketstackSymbol(ticker), dates: rows.map(({ date }) => date),
    closes: rows.map(({ close, adjusted_close }) => adjusted_close ?? close),
    rawCloses: rows.map(({ close }) => close),
    price: last.close, change: closingPriceChange(last, previous),
    ...annualRange(rows.map(row => row.date), rows.map(row => row.adjusted_close ?? row.close), last.close), asOf: last.date, source: "marketstack",
  };
}

export async function savePrices(ticker: string, history: StockHistory) {
  const rows = new Map<string, { ticker: string; date: string; close: number; adjusted_close: number }>();
  for (const [index, date] of history.dates.entries()) {
    const close = history.rawCloses?.[index];
    if (close != null) rows.set(date, { ticker, date, close, adjusted_close: history.closes[index] });
  }
  if (!rows.size) return;
  await upsertChangedPrices([...rows.values()]);
}

export function markFilingsChecked(ticker: string) {
  return upsert("tickers", "ticker", [{ ticker, edgar_fetched_at: new Date().toISOString() }]);
}

function valuesByDate(series: QuarterlySeries) {
  return new Map(series.ends.map((date, index) => [date, series.values[index]]));
}

// The database's existing snapshot triggers sync quarterly rows and preserve
// manual overrides. Do not upsert a new issuer or replace a concurrent refresh.
export async function saveForeignSnapshot(row: StoredTicker, next: EdgarFundamentals) {
  const query = {
    ticker: "eq." + row.ticker, cik: "eq." + row.cik,
    edgar_fetched_at: row.edgar_fetched_at ? "eq." + row.edgar_fetched_at : "is.null",
    select: "edgar_snapshot",
  };
  let snapshot = next;
  if (row.ticker === "PDD" || row.ticker === "ASML") {
    const [raw] = await rest<StoredTicker[]>("tickers", query);
    const legacy = raw?.edgar_snapshot;
    if (!legacy || (legacy.reportingCurrency ?? "USD") !== "USD" || legacy.periodFrequency)
      throw new Error(row.ticker + " legacy baseline changed");
    // The original rows are trailing USD, never send a discrete series into
    // the automatic merge trigger for those periods.
    snapshot = row.ticker === "PDD" ? { ...legacy, pddQuarterly: next }
      : { ...legacy, asmlQuarters: next.asmlQuarters };
  }
  const [saved] = await rest<StoredTicker[]>("tickers", query, {
    edgar_snapshot: snapshot, edgar_fetched_at: new Date().toISOString(),
  }, "PATCH", "return=representation");
  const stored = saved && withReviewedDebt({ ...saved, ticker: row.ticker }).edgar_snapshot;
  if (!stored || stored.filingAccession !== next.filingAccession ||
    stored.revenue.ends.at(-1) !== next.lastReportEnd || stored.dilutedEps.ends.at(-1) !== next.lastReportEnd)
    throw new Error("Could not verify quarterly update for " + row.ticker);
}

export async function saveFundamentals(ticker: string, edgar: EdgarFundamentals) {
  // Database triggers merge with the existing snapshot and update quarterly rows together.
  const [stored] = await rest<Pick<StoredTicker, "edgar_snapshot">[]>(
    "tickers", { on_conflict: "ticker", select: "edgar_snapshot" },
    [{ ticker, cik: edgar.cik, name: edgar.entityName, edgar_snapshot: edgar, edgar_fetched_at: new Date().toISOString() }],
    "POST", "resolution=merge-duplicates,return=representation",
  );
  if (!stored?.edgar_snapshot) throw new Error("Supabase did not return the merged financial snapshot");
  return stored.edgar_snapshot;
}

export function calculateValuations(edgar: EdgarFundamentals, history: StockHistory | null): ValuationPoint[] {
  if (!history || (edgar.reportingCurrency ?? "USD") !== "USD") return [];
  const { ends, values } = edgar.operatingIncome;
  const tax = valuesByDate(edgar.tax);
  const pretax = valuesByDate(edgar.pretax);
  const points: ValuationPoint[] = [];
  for (let i = 3; i < ends.length; i++) {
    const quarter = ends[i];
    const window = ends.slice(i - 3, i + 1);
    const days = (Date.parse(quarter) - Date.parse(window[0])) / 86_400_000;
    if (days < 240 || days > 310) continue;
    const index = history.dates.findLastIndex((date) => date <= quarter);
    if (index < 0 || Date.parse(quarter) - Date.parse(history.dates[index]) > 7 * 86_400_000) continue;
    const balance = edgar.balances[quarter];
    const debtStatus = balance?.debtStatus ?? (balance?.debt == null ? "unknown" : "reported");
    const debt = debtStatus === "confirmed_zero" ? 0 : debtStatus === "reported" ? balance?.debt : null;
    if (!balance || balance.cash === null || debt === null || balance.shares === null) continue;
    const close = history.rawCloses?.[index];
    if (close == null) continue;
    const ev = close * balance.shares + debt - balance.cash - (balance.sti ?? 0);
    const rate = normalizedRate(ends, i, tax, pretax) ?? 0.21;
    const nopat = values.slice(i - 3, i + 1).reduce((total, value) => total + value, 0) * (1 - rate);
    if (ev > 0 && nopat > 0) points.push({ quarter, close, ev, nopat, ev_nopat: ev / nopat });
  }
  return points.slice(-40);
}

export function saveValuations(ticker: string, points: ValuationPoint[]) {
  return upsert("valuation_history", "ticker,quarter", points.map((point) => ({ ticker, ...point })));
}

export async function readValuations(ticker: string) {
  const rows = await rest<ValuationPoint[]>("valuation_history", {
    ticker: "eq." + ticker, select: "quarter,close,ev,nopat,ev_nopat", order: "quarter.desc", limit: "40",
  });
  return rows.reverse();
}

export async function valuationReviewTickers() {
  return rest<Pick<StoredTicker, "ticker" | "edgar_snapshot">[]>("tickers", {
    select: "ticker,edgar_snapshot", edgar_snapshot: "not.is.null", order: "ticker",
  });
}

export async function valuationAuditTickers() {
  return rest<Pick<StoredTicker, "ticker" | "cik" | "edgar_snapshot" | "edgar_fetched_at">[]>("tickers", {
    select: "ticker,cik,edgar_snapshot,edgar_fetched_at", order: "ticker",
  });
}

export function readQuarterlyValuationInputs(ticker: string) {
  return rest<{
    quarter: string; reporting_currency: string; operating_income: number | null; revenue: number | null;
    tax: number | null; pretax: number | null; cash: number | null; debt: number | null;
    debt_status: DebtStatus | null; debt_source: string | null; shares: number | null; sti: number | string | null;
  }[]>("fundamentals_quarterly", {
    ticker: "eq." + ticker, select: "quarter,reporting_currency,revenue,operating_income,tax,pretax,cash,debt,debt_status,debt_source,shares,sti",
    order: "quarter",
  });
}

export async function saveValuationReview(ticker: string, edgar: EdgarFundamentals, history: StockHistory | null): Promise<StoredValuation> {
  if (!canReviewValuation(ticker, edgar)) return { points: [], current: null };
  const calculator = prepareValuationReview(ticker, edgar, history);
  const result = { points: calculator.history(), current: calculator.atLatestClose() };
  await upsert("valuation_history_review", "ticker", [{ ticker, points: result.points, current_point: result.current }]);
  return result;
}

export async function readValuationReview(ticker: string): Promise<StoredValuation> {
  const [row] = await rest<{ points: ValuationPoint[]; current_point: CurrentValuation | null }[]>(
    "valuation_history_review", { select: "points,current_point", ticker: "eq." + ticker, limit: "1" },
  );
  return { points: row?.points ?? [], current: row?.current_point ?? null };
}

export type StoredSignalHistory = {
  ticker: string;
  changes: import("@/lib/signalHistory").SignalChange[];
  computed_at?: string;
};

/** Newest-first Graph Analysis signal changes cached per ticker. */
export async function readSignalHistory(ticker: string) {
  const [row] = await rest<StoredSignalHistory[]>(
    "signal_history",
    { select: "ticker,changes,computed_at", ticker: "eq." + ticker, limit: "1" },
  );
  return row?.changes ?? [];
}

export async function readSignalHistories(tickers: string[]) {
  if (!tickers.length) return {} as Record<string, StoredSignalHistory["changes"]>;
  const rows = await readSignalHistoryRows(tickers);
  return Object.fromEntries(rows.map((row) => [row.ticker, row.changes ?? []]));
}

export async function readSignalHistoryRows(tickers: string[]) {
  if (!tickers.length) return [] as StoredSignalHistory[];
  return rest<StoredSignalHistory[]>(
    "signal_history",
    { select: "ticker,changes,computed_at", ticker: tickerInFilter(tickers) },
  );
}

// A rating publication can race a slow replay. Only replace the version we read.
export async function saveSignalHistory(ticker: string, changes: StoredSignalHistory["changes"], previous: StoredSignalHistory | undefined) {
  const row = { ticker, changes: changes.slice(0, 5), computed_at: new Date().toISOString() };
  const written = previous?.computed_at
    ? await rest<StoredSignalHistory[]>("signal_history", {
        ticker: "eq." + ticker, computed_at: "eq." + previous.computed_at,
      }, row, "PATCH", "return=representation")
    : await rest<StoredSignalHistory[]>("signal_history", { on_conflict: "ticker" },
        row, "POST", "resolution=ignore-duplicates,return=representation");
  return written[0]?.changes ?? readSignalHistory(ticker);
}

/** All listed tickers for signal-history backfill (skips TEST). */
export async function listSignalHistoryTickers() {
  const rows: { ticker: string }[] = [];
  for (let offset = 0; ; offset += 500) {
    const page = await rest<{ ticker: string }[]>("tickers", {
      select: "ticker",
      order: "ticker.asc",
      offset: String(offset),
      limit: "500",
    });
    rows.push(...page);
    if (page.length < 500) break;
  }
  return rows.map(({ ticker }) => ticker).filter((ticker) => !isDisplayQuarantinedTicker(ticker));
}

/** Tickers with at least one stored close. Holdings import can price these positions. */
export async function readTickersWithStoredPrices() {
  if (!hasStockStore()) return [];
  const tickers = await listSignalHistoryTickers();
  const priced: string[] = [];
  for (let offset = 0; offset < tickers.length; offset += 300) {
    const batch = tickers.slice(offset, offset + 300);
    const rows = await readRecentPriceRows(batch, 1, true);
    for (const ticker of batch) {
      if (rows.get(ticker)?.length) priced.push(ticker);
    }
  }
  return priced;
}
