import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { registerHooks } from "node:module";
import { extname, resolve } from "node:path";

const require = createRequire(import.meta.url);
const ts = require("typescript");
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
registerHooks({
  resolve(specifier, context, next) {
    if (!specifier.startsWith("@/")) return next(specifier, context);
    const local = specifier.slice(2);
    return next(resolve(extname(local) ? local : local + ".ts"), context);
  },
});
require.extensions[".ts"] = (module, file) => module._compile(ts.transpileModule(readFileSync(file, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
}).outputText, file);

const { listFinancialFilings, resolveCik } = require("../lib/edgar.ts");
const { readCompanyKpiSeries } = require("../lib/stockStore.ts");
const { withSupplementalMetrics } = require("../lib/secAdvanced.ts");
const { matchAdvancedEarningsDates } = require("../lib/advancedEarningsDates.ts");
const tickers = [...new Set(readFileSync("DB_TICKERS.csv", "utf8").split(/\r?\n/)
  .filter(line => line.includes(",Stock,")).map(line => line.split(",")[0]))];
const results = [];
const errors = [];
const details = process.argv.includes("--details");
const filter = process.argv.slice(2).filter(value => value !== "--details");
const selected = filter.length ? tickers.filter(ticker => filter.includes(ticker)) : tickers;
for (let i = 0; i < selected.length; i += 8) {
  await Promise.all(selected.slice(i, i + 8).map(async ticker => {
    try {
      const metrics = withSupplementalMetrics(ticker, await readCompanyKpiSeries(ticker));
      const periods = [...new Set(metrics.flatMap(metric => metric.dates))].sort();
      if (!periods.length) return;
      const cik = await resolveCik(ticker);
      const filings = cik ? await listFinancialFilings(cik, periods[0], false,
        { includeForeignAnnual: true, includeEarningsReleases: true, includeDividendNotices: false }) : [];
      const { direct, inferred, dates } = matchAdvancedEarningsDates(ticker, metrics, filings);
      results.push({ ticker, periods: periods.length, direct: Object.keys(direct).length,
        paired: Object.keys(inferred).length, missing: periods.filter(period => !dates[period]),
        ...(["META", "MSFT"].includes(ticker) ? { latest: periods.slice(-4).map(period => [period, dates[period]]) } : {}) });
    } catch (error) {
      errors.push({ ticker, error: error.message });
    }
  }));
}
console.log(JSON.stringify({ tracked: selected.length, advanced: results.length,
  periods: results.reduce((sum, row) => sum + row.periods, 0),
  direct: results.reduce((sum, row) => sum + row.direct, 0),
  paired: results.reduce((sum, row) => sum + row.paired, 0),
  missing: results.reduce((sum, row) => sum + row.missing.length, 0),
  examples: results.filter(row => row.latest),
  ...(details ? { results: results.sort((a, b) => a.ticker.localeCompare(b.ticker)) } : {}), errors }));
