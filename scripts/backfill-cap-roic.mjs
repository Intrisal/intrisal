// Fill missing ROIC quarters and stale share counts from SEC filings.
// Plan (read-only): node scripts/backfill-cap-roic.mjs plan.json [--shard=0/3] [TICKER ...]
// Write a reviewed plan: node scripts/backfill-cap-roic.mjs --write plan.json [plan.json ...]
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { require } from "./market-runtime.mjs";
process.env.INTRISAL_SEC_BULK_BACKFILL = "1";
const store = require("../lib/stockStore.ts");
const edgar = require("../lib/edgar.ts");
const { buildFundamentalProjection } = require("../lib/fundamentalProjection.ts");
const { isKnownFund } = require("../lib/market.ts");
const { readListedShares } = require("../lib/coverShares.ts");
const args = process.argv.slice(2), flags = args.filter(a => a.startsWith("--")), rest = args.filter(a => !a.startsWith("--"));

// New values win where both cover a quarter; stored quarters are never dropped.
function union(stored, next) {
  const points = new Map([stored, next].flatMap(s => (s?.ends ?? []).map((end, i) => [end, s.values[i]])));
  const ends = [...points.keys()].sort();
  return { ...(next ?? stored), ends, values: ends.map(end => points.get(end)) };
}

const isSeries = s => Array.isArray(s?.ends) && s.ends.length === s.values?.length;
const unionCharts = (stored, next) => next && { ...stored, ...Object.fromEntries(Object.entries(next).map(([key, value]) =>
  [key, isSeries(value) && isSeries(stored?.[key]) ? union(stored[key], value) : value])) };
// Insert only the quarters the stored snapshot lacks.
function addQuarters(stored, next, added) {
  const merged = { ...stored, balances: { ...stored.balances } };
  for (const key of ["revenue", "operatingIncome", "dilutedEps", "freeCashFlow", "tax", "pretax"]) {
    const have = new Set(stored[key].ends), ends = [], values = [];
    next[key].ends.forEach((end, i) => { if (added.includes(end) && !have.has(end)) { ends.push(end); values.push(next[key].values[i]); } });
    if (ends.length) merged[key] = union({ ends, values }, stored[key]);
  }
  for (const end of added) if (!stored.balances[end] && next.balances[end]) merged.balances[end] = next.balances[end];
  return merged;
}

// Leaves the fetch date alone, since this is not a new filing.
async function patchSnapshot(ticker, edgar_snapshot) {
  const url = new URL("/rest/v1/tickers", process.env.SUPABASE_URL);
  url.searchParams.set("ticker", "eq." + ticker);
  url.searchParams.set("select", "ticker");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const response = await fetch(url, { method: "PATCH", body: JSON.stringify({ edgar_snapshot }), signal: AbortSignal.timeout(30000),
    headers: { apikey: key, ...(key.startsWith("sb_secret_") ? {} : { authorization: "Bearer " + key }), "content-type": "application/json", prefer: "return=representation" } });
  if (!response.ok || (await response.json()).length !== 1) throw new Error("Could not update " + ticker + ": " + response.status);
}

if (flags.includes("--write")) {
  for (const plan of rest.flatMap(file => JSON.parse(readFileSync(file, "utf8")))) {
    if (plan.error) continue;
    if (plan.snapshot || plan.shares) {
      const [row] = await store.readTickers([plan.ticker]);
      await patchSnapshot(plan.ticker, plan.snapshot
        ? addQuarters(row.edgar_snapshot, plan.snapshot, plan.added) : { ...row.edgar_snapshot, ...plan.shares });
    }
    if (plan.roic || plan.snapshot) {
      const previous = await store.readFundamentalProjection(plan.ticker, "*");
      if (plan.projection) {
        await store.saveFundamentalProjection({ ...plan.projection, charts: unionCharts(previous?.charts, plan.projection.charts),
          quarterly_charts: unionCharts(previous?.quarterly_charts, plan.projection.quarterly_charts) });
      } else if (previous?.charts) {
        const row = { ticker: plan.ticker, source_accession: previous.source_accession, latest_period: previous.latest_period,
          charts: { ...previous.charts, roic: union(previous.charts.roic, plan.roic) },
          quarterly_charts: previous.quarterly_charts
            ? { ...previous.quarterly_charts, roic: union(previous.quarterly_charts.roic, plan.quarterlyRoic ?? plan.roic) } : null,
          quarterly_currency: previous.quarterly_currency };
        await store.saveFundamentalProjection(row);
      }
    }
    console.log("saved", plan.ticker);
  }
  process.exit();
}

const [output, ...names] = rest;
const [shard, of] = (flags.find(f => f.startsWith("--shard="))?.slice(8) ?? "0/1").split("/").map(Number);
const wanted = (names.length ? names : (await store.listSignalHistoryTickers()).filter(t => !isKnownFund(t))).filter((_, i) => i % of === shard);
const plans = [];
for (const ticker of wanted) {
  try {
    const [[row], stored] = await Promise.all([store.readTickers([ticker]), store.readFundamentalProjection(ticker, "charts,latest_period")]);
    let filing = row?.edgar_snapshot;
    if (!filing?.revenue?.ends?.length || store.isStoredFund(row)) continue;
    const end = filing.revenue.ends.at(-1), annual = filing.periodFrequency === "annual", cik = filing.cik ?? row.cik;
    const currency = filing.reportingCurrency ?? "USD";
    const ratio = (facts, quarterly = false) => edgar.loadFundamentalRatios(ticker, currency, false, quarterly ? false : annual, null,
      quarterly, false, true, 0, facts, filing.source === "edgar" && !annual ? filing.revenue : undefined, filing.balances);
    const plan = { ticker, end, before: stored?.charts?.roic?.ends?.at(-1) ?? null };
    const gap = !annual && filing.source === "edgar"
      && filing.revenue.ends.slice(-5).some((e, i, a) => i && Date.parse(e) - Date.parse(a[i - 1]) > 120 * 86400000);
    if (plan.before !== end || gap) {
      const cache = ".cache/sec-facts/CIK" + String(cik).padStart(10, "0") + ".json";
      let facts = existsSync(cache) ? JSON.parse(readFileSync(cache, "utf8")).body : null;
      let result = facts && !gap ? await ratio(facts) : null;
      if (result?.roic.ends.at(-1) !== end) {
        const latest = await edgar.latestFinancialFiling(cik);
        const since = new Date(Date.now() - 800 * 86400000).toISOString().slice(0, 10);
        const recent = latest && await edgar.listFinancialFilings(cik, since, false, { recentOnly: true, includeForeignAnnual: true });
        if (latest) {
          facts = await edgar.loadFormalFilingFacts(cik, latest, recent, undefined, ticker);
          if (gap && latest.periodEnd === end) {
            const next = await edgar.fetchEdgarFundamentals(ticker, false, { cik, accession: latest.accession, facts });
            const added = next?.revenue.ends.filter(e => e > filing.revenue.ends[0] && !filing.revenue.ends.includes(e)) ?? [];
            if (added.length && next.revenue.ends.at(-1) === end) {
              plan.added = added;
              filing = plan.snapshot = addQuarters(filing, next, added);
            }
          }
          result = await ratio(facts);
        }
      }
      if (plan.snapshot) plan.projection = await buildFundamentalProjection(ticker, { ...filing }, undefined, facts);
      if (result?.roic.ends.length && result.roic.ends.at(-1) > (plan.before ?? "")
        // A series that stopped years ago would only mislead.
        && Date.parse(end) - Date.parse(result.roic.ends.at(-1)) <= 370 * 86400000) {
        plan.roic = result.roic;
        if (!annual) plan.quarterlyRoic = (await ratio(facts, true)).roic;
      }
    }
    if (plan.roic || plan.snapshot) plans.push(plan);
  } catch (error) { plans.push({ ticker, error: String(error).slice(0, 160) }); }
}
writeFileSync(output, JSON.stringify(plans));
console.log(shard, "planned", plans.length, "errors", plans.filter(p => p.error).length);
