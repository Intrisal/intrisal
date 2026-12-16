import { readFileSync, writeFileSync } from "node:fs";
import { createRequire, Module } from "node:module";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);
const ts = require("typescript");
process.loadEnvFile(".env.local");
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (id, ...args) {
  return originalResolve.call(this, id.startsWith("@/") ? resolve(id.slice(2)) : id, ...args);
};
require.extensions[".ts"] = (module, file) => module._compile(ts.transpileModule(readFileSync(file, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
}).outputText, file);

const { adminData } = require("../lib/adminData.ts");
const { loadCompanyFacts, resolveCik } = require("../lib/edgar.ts");
const { asFiledCycleObservations, replayCyclePositions } = require("../lib/cycleReplay.ts");
const snapshots = await adminData("muse_disruption_snapshots", {
  query: { select: "created_at,active,rubric_version,snapshot", rubric_version: "eq.rubric-v3", order: "created_at.asc" },
});
const active = snapshots.find(row => row.active);
if (!active) throw new Error("No active rubric-v3 Risk Outlook.");
const marketDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/New_York" });
const tickers = Object.keys(active.snapshot).filter(ticker => active.snapshot[ticker].cyclicality === "high").sort();
const coverage = {};
let cursor = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (cursor < tickers.length) {
    const ticker = tickers[cursor++];
    try {
      const first = snapshots.find(row => row.snapshot[ticker]?.business_model_risk != null);
      const cutoff = marketDate.format(new Date(first.created_at));
      const cik = await resolveCik(ticker);
      const observations = cik ? asFiledCycleObservations(await loadCompanyFacts(cik), cutoff) : [];
      const changes = replayCyclePositions(observations).filter(change => change.effectiveDate < cutoff);
      coverage[ticker] = { cik, cutoff, observations: observations.length, changes };
    } catch (error) {
      coverage[ticker] = { observations: 0, changes: [], error: error instanceof Error ? error.message : String(error) };
    }
  }
}));
const ordered = Object.fromEntries(tickers.map(ticker => [ticker, coverage[ticker]]));
writeFileSync("data/cycle-history-backfill.json", JSON.stringify(ordered, null, 2) + "\n");
const results = Object.values(ordered);
console.log(JSON.stringify({
  stocks: results.length,
  withObservations: results.filter(row => row.observations).length,
  withCycleChanges: results.filter(row => row.changes.length).length,
  changes: results.reduce((sum, row) => sum + row.changes.length, 0),
  errors: Object.entries(ordered).filter(([, row]) => row.error).map(([ticker, row]) => [ticker, row.error]),
}));
