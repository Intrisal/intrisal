// Fill blank trailing EPS periods in adjusted_eps_history from the original SEC filings.
// Plan (read-only): node scripts/backfill-adjusted-eps.mjs plan.json TICKER ...
// Write a reviewed plan: node scripts/backfill-adjusted-eps.mjs --write plan.json
import { readFileSync, writeFileSync } from "node:fs";
import { require } from "./market-runtime.mjs";
const store = require("../lib/stockStore.ts");
const edgar = require("../lib/edgar.ts");
const pe = require("../lib/adjustedPe.ts");
const [first, ...rest] = process.argv.slice(2);

if (first === "--write") {
  const plan = JSON.parse(readFileSync(rest[0], "utf8"));
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const headers = { apikey: key, ...(key.startsWith("sb_secret_") ? {} : { authorization: "Bearer " + key }),
    "content-type": "application/json", prefer: "return=representation" };
  const fields = ["reported_quarter_eps", "adjusted_quarter_eps", "reported_ttm_eps", "adjusted_ttm_eps"];
  const request = async (ticker, accession, extra, options) => {
    const url = new URL("/rest/v1/adjusted_eps_history", process.env.SUPABASE_URL);
    for (const [name, value] of Object.entries({ ticker: "eq." + ticker, source_accession: "eq." + accession, ...extra })) url.searchParams.set(name, value);
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(30000), ...options });
    if (!response.ok) throw new Error(ticker + " " + accession + ": " + response.status);
    return response.json();
  };
  for (const [ticker, rows] of Object.entries(plan)) {
    const saved = await store.insertAdjustedEps(rows);
    let repaired = 0;
    // The normal writer skips long decimals it cannot match exactly and quarters stored at
    // a million times their value. Finish those, only while the trailing figure is blank.
    for (const row of rows) {
      const [old] = await request(ticker, row.source_accession, { select: [...fields, "ttm_quarter"].join() });
      if (!old || old.adjusted_ttm_eps != null || old.ttm_quarter !== row.ttm_quarter) continue;
      const agrees = (field) => old[field] == null || row[field] == null || Math.abs(old[field] - row[field]) <= 0.015;
      const misscaled = (field) => old[field] != null && row[field] != null && Math.abs(old[field] / 1e6 - row[field]) < 0.005 && Math.abs(old[field]) >= 1000;
      if (!fields.every((field) => agrees(field) || misscaled(field))) { console.log("left alone", ticker, row.ttm_quarter); continue; }
      const changes = Object.fromEntries(fields.filter((field) => row[field] != null && (old[field] == null || misscaled(field))).map((field) => [field, row[field]]));
      repaired += (await request(ticker, row.source_accession, { adjusted_ttm_eps: "is.null", select: "ticker" },
        { method: "PATCH", body: JSON.stringify(changes) })).length;
    }
    console.log(ticker, saved + repaired, "of", rows.length);
  }
  process.exit();
}

// Older filings report EPS for the listed class, or only as income from continuing operations.
Object.assign(edgar.EPS_SHARE_CLASSES, {
  GDDY: "us-gaap:CommonClassAMember", KKR: "us-gaap:CommonStockMember", V: "us-gaap:CommonClassAMember",
});
for (const ticker of ["ADI", "HAL", "HWM"]) edgar.CONTINUING_EPS_TICKERS.add(ticker);

// Diluted EPS printed on the income statement where the filing leaves it untagged, tags it
// with a custom concept, or gives it the wrong scale. Accession, period start, period end, value.
const FILED = JSON.parse(readFileSync(new URL("../data/filed-eps-lines.json", import.meta.url), "utf8"));

const plan = {};
for (const ticker of rest) {
  const { edgar_snapshot: { cik } } = await store.readTicker(ticker);
  const filings = await edgar.listFinancialFilings(cik, "2019-06-01", true, { includeForeignAnnual: true });
  const stored = new Map((await store.readAdjustedEps(ticker)).map((row) => [row.source_accession, row]));
  const blank = new Set(filings.filter(({ filed, form, date, accession }) => filed && /^10-[KQ]/.test(form)
    && date >= "2020-09-01" && stored.get(accession)?.adjusted_ttm_eps == null).map(({ accession }) => accession));
  const facts = await pe.loadAdjustedEpsFilingFacts(cik, filings, blank, ticker);
  const points = ((((facts.facts ??= {})["us-gaap"] ??= {}).EarningsPerShareDiluted ??= {}).units ??= {})["USD/shares"] ??= [];
  for (const [accn, start, end, val] of FILED[ticker] ?? []) {
    for (const concept of Object.values(facts.facts["us-gaap"])) {
      const list = concept.units?.["USD/shares"];
      if (list && list !== points) concept.units["USD/shares"] = list.filter((p) => !(p.accn === accn && p.end === end && p.start === start));
    }
    const at = points.findIndex((p) => p.accn === accn && p.start === start && p.end === end);
    if (at >= 0) points.splice(at, 1);
    points.push({ accn, start, end, val });
  }
  const rows = pe.buildAdjustedEps(ticker, filings, facts).filter((row) => blank.has(row.source_accession) && row.adjusted_ttm_eps != null);
  // Every rebuilt value must be a plausible per-share amount.
  const bad = rows.filter((row) => Math.abs(row.adjusted_ttm_eps) > 1000);
  if (bad.length) throw new Error(ticker + " has misscaled EPS: " + bad.map((row) => row.ttm_quarter).join(" "));
  plan[ticker] = rows;
  const missing = filings.filter((f) => blank.has(f.accession) && !f.amendment && !rows.some((row) => row.source_accession === f.accession));
  console.log(ticker, rows.map((row) => row.ttm_quarter.slice(2, 7) + ":" + row.adjusted_ttm_eps.toFixed(2)).join(" "),
    missing.length ? "| still blank " + missing.map((f) => f.date).join(" ") : "");
}
writeFileSync(first, JSON.stringify(plan));
