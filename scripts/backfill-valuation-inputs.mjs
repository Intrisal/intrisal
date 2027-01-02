// Fill quarters that block EV/NOPAT history with figures from SEC filings.
// Plan (read-only): node scripts/backfill-valuation-inputs.mjs plan.json TICKER ...
// Write a reviewed plan: node scripts/backfill-valuation-inputs.mjs --write plan.json
import { readFileSync, writeFileSync } from "node:fs";
import { require } from "./market-runtime.mjs";
process.env.INTRISAL_SEC_BULK_BACKFILL = "1";
const store = require("../lib/stockStore.ts");
const edgar = require("../lib/edgar.ts");
const { recoverValuationInputs } = require("../lib/secSupplement.ts");
const [first, ...rest] = process.argv.slice(2);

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

if (first === "--write") {
  for (const plan of JSON.parse(readFileSync(rest[0], "utf8"))) {
    if (plan.error || !Object.keys(plan.changes ?? {}).length) continue;
    const row = await store.readTicker(plan.ticker);
    if (row.edgar_snapshot.revenue.ends.at(-1) !== plan.storedEnd) { console.log("skipped, a newer filing arrived:", plan.ticker); continue; }
    await patchSnapshot(plan.ticker, plan.snapshot);
    console.log("saved", plan.ticker);
  }
  process.exit();
}

// These issuers' stored figures use a different basis from the corrected series.
const REPLACE = new Set(["ACGL", "BNY", "BXP", "INVH", "O", "PSA", "WELL"]);
const plans = [];
for (const ticker of rest) {
  try {
    const { edgar_snapshot: stored, cik: rowCik } = await store.readTicker(ticker);
    const cik = stored.cik ?? rowCik, latest = await edgar.latestFinancialFiling(cik);
    const since = new Date(Date.now() - 800 * 86400000).toISOString().slice(0, 10);
    const recent = await edgar.listFinancialFilings(cik, since, false, { recentOnly: true });
    const facts = await edgar.loadFormalFilingFacts(cik, latest, recent, undefined, ticker);
    const next = await edgar.fetchEdgarFundamentals(ticker, false, { cik, accession: latest.accession, facts });
    const plan = { ticker, storedEnd: stored.revenue.ends.at(-1), changes: {} };
    const reviewed = recoverValuationInputs(ticker, stored);
    const snapshot = { ...reviewed, balances: { ...reviewed.balances } };
    for (const [end, balance] of Object.entries(reviewed.balances)) {
      const old = stored.balances[end]?.shares;
      if (balance.shares && !old) (plan.changes.shares ??= []).push([end, old ?? null, balance.shares]);
    }
    for (const key of ["revenue", "operatingIncome", "tax", "pretax"]) {
      const points = new Map(stored[key].ends.map((end, i) => [end, stored[key].values[i]])), note = [];
      next[key].ends.forEach((end, i) => {
        // Quarters before the price history starts do not affect anything.
        if (end < "2019-01-01" || end > (plan.storedEnd ?? latest.periodEnd)) return;
        const old = points.get(end), value = next[key].values[i];
        if (old != null && !(key === "operatingIncome" && REPLACE.has(ticker) && Math.abs(old - value) > 1e-6)) return;
        points.set(end, value);
        note.push([end, old ?? null, value]);
      });
      if (!note.length) continue;
      const ends = [...points.keys()].sort();
      snapshot[key] = { ends, values: ends.map((end) => points.get(end)) };
      plan.changes[key] = note;
    }
    for (const [end, balance] of Object.entries(next.balances)) {
      if (end < "2019-01-01" || end > (plan.storedEnd ?? latest.periodEnd)) continue;
      const old = snapshot.balances[end] ?? { shares: null, debt: null, cash: null, debtStatus: "unknown" }, filled = { ...old };
      for (const key of ["cash", "debt", "shares"]) {
        if (old[key] != null || balance[key] == null) continue;
        filled[key] = balance[key];
        if (key === "debt") { filled.debtStatus = balance.debtStatus; filled.debtSource = balance.debtSource; }
        if (key === "shares") filled.sharesEstimated = balance.sharesEstimated;
        (plan.changes[key] ??= []).push([end, null, balance[key]]);
      }
      if (filled.cash != null || filled.debt != null || filled.shares != null) snapshot.balances[end] = filled;
    }
    plans.push({ ...plan, snapshot });
  } catch (error) { plans.push({ ticker, error: String(error).slice(0, 200) }); }
}
writeFileSync(first, JSON.stringify(plans));
console.log("planned", plans.length, "errors", plans.filter((plan) => plan.error).map((plan) => plan.ticker + " " + plan.error));
