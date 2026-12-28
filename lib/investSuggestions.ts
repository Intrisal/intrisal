import { unstable_cache } from "next/cache";
import { adminData } from "@/lib/adminData";
import { DAY_MS } from "@/lib/fiscalQuarter";
import {
  assessRisk, quarterlyRisk, recentDate, selectSuggestions, type Assessment, type Outlook, type Quarter,
} from "@/lib/investRisk";
import { displayCompanyName, isDisplayQuarantinedTicker, isKnownFund } from "@/lib/market";
import { businessModelRiskRubricVersion, isMuseArchiveTicker, type MuseTag } from "@/lib/museDisruption";
import { stockClassification } from "@/lib/sectorCatalog";
import { marketBand } from "@/lib/investMarketRisk";
import { listingExchange } from "@/lib/market";
import { readRiskPrices, isStoredFund, readStrongBuysCache } from "@/lib/stockStore";

export type InvestSuggestion = {
  ticker: string;
  signal: string;
  reason: string;
  businessRisk: string;
  cyclicality: string;
  band: number;
};

// Cache only account-independent data, never a user's tier or holdings. Bucket
// keys bound age even if Next serves stale entries while revalidating.
const readOutlook = unstable_cache(async (runId: string) => {
  const [run] = await adminData<{ snapshot: Record<string, MuseTag> }[]>("muse_disruption_snapshots", {
    query: { select: "snapshot", run_id: "eq." + runId, limit: "1" },
  });
  if (!run?.snapshot) throw new Error("Risk Outlook snapshot unavailable");
  // Immutable full/merged snapshot; don't put source text into the data cache.
  const tags: Record<string, Outlook> = {};
  for (const [ticker, tag] of Object.entries(run.snapshot)) {
    if (tag?.ticker !== ticker || isMuseArchiveTicker(ticker)) continue;
    const { business_model_risk, cyclicality, cycle_position, tagged_date } = tag;
    tags[ticker] = { business_model_risk, cyclicality, cycle_position, tagged_date };
  }
  return tags;
}, ["invest-outlook-v1"], { revalidate: 86_400 });

type Company = {
  ticker: string; cik: number | null; name: string | null;
  frequency: string | null; source: string | null; latest: string | null; quarters: Quarter[];
};

async function pages<T>(table: string, query: Record<string, string>) {
  const result: T[] = [];
  for (let offset = 0; ; offset += 500) {
    const page = await adminData<T[]>(table, {
      query: { ...query, order: "ticker.asc", offset: String(offset), limit: "500" },
    });
    result.push(...page);
    if (page.length < 500) return result;
  }
}

const readFinancials = unstable_cache(async (_hour: number) => {
  // PostgREST applies the embedded order/limit per ticker, using the existing
  // (ticker, quarter) key. No per-company calls, EDGAR requests or full histories.
  const companies = await pages<Company>("tickers", {
    select: "ticker,cik,name,frequency:edgar_snapshot->>periodFrequency,source:edgar_snapshot->>source," +
      "latest:edgar_snapshot->>lastReportEnd,quarters:fundamentals_quarterly(quarter,reporting_currency,revenue,operating_income)",
    edgar_snapshot: "not.is.null", "quarters.order": "quarter.desc", "quarters.limit": "8",
  });
  return companies.flatMap(company => {
    const { ticker, cik, name, frequency, source, latest, quarters } = company;
    if (isKnownFund(ticker) || isStoredFund(company) || isDisplayQuarantinedTicker(ticker) ||
        frequency === "annual" || !latest || latest !== quarters[0]?.quarter ||
        // As in hasTrailingFilingSeries: legacy ASML points are already TTM.
        (ticker === "ASML" && (!source || source === "edgar-6k"))) return [];
    const financials = quarterlyRisk(quarters);
    const issuer = cik ? String(cik) : displayCompanyName(ticker, name).toLowerCase();
    return financials ? [{ ticker, issuer, financials }] : [];
  });
}, ["invest-quarterly-v1"], { revalidate: 3600 });

const readScreen = unstable_cache(async (_window: number) => {
  // refresh_at is a market-wide work request, even for one changed filing.
  // Rows also get patched between full scans. Require each suggested stock to
  // match its clean published rating instead of trusting a global fresh flag.
  const [screen, ratings] = await Promise.all([
    readStrongBuysCache(),
    pages<{ ticker: string; signal: string; price_date: string }>("current_stock_ratings", {
      select: "ticker,signal:rating->>signal,price_date:rating->>priceAsOf",
      dirty_at: "is.null", "rating->>caution": "eq.false",
    }),
  ]);
  if (!screen?.rows?.length || !screen.computed_at) throw new Error("Screener unavailable");
  const current = new Map(ratings.map(row => [row.ticker, row]));
  const rows = screen.rows.filter(row => {
    const rating = current.get(row.ticker);
    return rating && rating.signal === row.signal && rating.price_date === row.priceAsOf;
  }).map(row => ({ ...row, ...stockClassification(row.ticker) }));
  return { rows, computedAt: screen.computed_at };
}, ["invest-screen-v1"], { revalidate: 300 });

const initialBands: { date: string; bands: Record<string, number | null> } = require("../data/invest-price-bands.json");
let latestBands = initialBands;
let refreshing: Promise<void> | undefined;
let retryAt = 0;

const readMarketBands = unstable_cache(async (date: string, symbols: string[]) => {
  const result: Record<string, number | null> = {};
  const [spy, xic] = await Promise.all(["SPY","XIC"].map(t => readRiskPrices(t).catch(() => [])));
  for (let i=0; i<symbols.length; i+=6) {
    await Promise.all(symbols.slice(i,i+6).map(async ticker => {
      const exchange = listingExchange(ticker);
      const index = ["TSX","TSXV","CSE","Cboe Canada"].includes(exchange ?? "") ? xic : spy;
      result[ticker] = marketBand(await readRiskPrices(ticker), index, date);
    }));
  }
  return result;
}, ["invest-price-risk-v1"], { revalidate: 86400 });

async function loadMarket() {
  // Check the active id each time so an interim force-Sell takes effect without
  // waiting for a screener refresh. Never fall back to a prior run on failure.
  const [run] = await adminData<{ run_id: string; as_of: string; rubric_version: string }[]>(
    "muse_disruption_snapshots", { query: { select: "run_id,as_of,rubric_version", active: "eq.true", limit: "1" } },
  );
  const now = Date.now();
  if (!run?.run_id || run.rubric_version !== businessModelRiskRubricVersion || !recentDate(run.as_of, now, 135)) {
    throw new Error("Current Risk Outlook unavailable");
  }
  const [tags, companies, screen] = await Promise.all([
    readOutlook(run.run_id), readFinancials(Math.floor(now / 3_600_000)), readScreen(Math.floor(now / 300_000)),
  ]);
  const computed = Date.parse(screen.computedAt);
  if (!Number.isFinite(computed) || computed > Date.now() || now - computed > 2 * DAY_MS) {
    throw new Error("Stale screener");
  }
  const assessments: Record<string, Assessment> = {};
  const bands: Record<string, number> = {};
  for (const { ticker, issuer, financials } of companies) {
    const tag = tags[ticker];
    if (!tag || tag.tagged_date > run.as_of) continue;
    const risk = assessRisk(tag, financials, now);
    if (!risk) continue;
    assessments[ticker] = { ...risk, issuer };
    bands[ticker] = risk.band;
  }
  if (process.env.INVEST_MARKET_RISK !== "0") {
    const date = screen.computedAt.slice(0,10);
    const symbols = Object.keys(bands).sort();
    const age = Date.parse(date) - Date.parse(latestBands.date);
    if (age >= 86400000 && !refreshing && now >= retryAt) {
      const { after } = await import("next/server");
      refreshing = readMarketBands(date, symbols).then(result => {
        latestBands = { date, bands: result };
      }).catch(() => {
        retryAt = Date.now() + 300000;
      }).finally(() => { refreshing = undefined; });
      after(refreshing);
    }
    const market = age >= 0 && age <= 7 * 86400000 ? latestBands.bands : {};
    for (const [ticker, assessment] of Object.entries(assessments)) {
      const band = Math.max(assessment.band, market[ticker] ?? 2);
      if (band > assessment.band) {
        assessment.reason = market[ticker] == null ? "Limited price history." : "Historical price swings increased the risk band.";
        assessment.band = bands[ticker] = band;
      }
    }
  }
  if (!Object.keys(bands).length) throw new Error("No current risk coverage");
  // asOf is the last full screener publication, not the time of this request.
  return { rows: screen.rows, assessments, bands, asOf: new Date(computed).toISOString() };
}

let pending: ReturnType<typeof loadMarket> | undefined;

export async function investSuggestions(tier: number) {
  pending ??= loadMarket().finally(() => { pending = undefined; });
  const { rows, assessments, bands, asOf } = await pending;
  return { marketRisk: process.env.INVEST_MARKET_RISK !== "0", suggestions: selectSuggestions(rows, assessments, tier, Date.now()), bands, asOf };
}
