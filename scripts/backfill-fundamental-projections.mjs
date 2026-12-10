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

const { readTicker, isStoredFund, readQuarterlyFundamentals } = require("../lib/stockStore.ts");
const { refreshFundamentalProjection } = require("../lib/fundamentalProjection.ts");
const { QUARTERLY_FILING_BACKFILLS } = require("../lib/companyData.ts");
const force = process.argv.includes("--force");
const filter = new Set(process.argv.slice(2).filter((arg) => !arg.startsWith("--")).map((ticker) => ticker.toUpperCase()));
const catalog = readFileSync("DB_TICKERS.csv", "utf8").split(/\r?\n/).slice(1);
const tickers = [...new Set(catalog.filter((line) => line.includes(",Stock,")).map((line) => line.split(",")[0]))]
  .filter((ticker) => !filter.size || filter.has(ticker));
let written = 0;
let current = 0;
const missing = [];
const errors = [];
for (let start = 0; start < tickers.length; start += 5) {
  await Promise.all(tickers.slice(start, start + 5).map(async (ticker) => {
    try {
      const stored = await readTicker(ticker);
      const currency = QUARTERLY_FILING_BACKFILLS.get(ticker);
      const filing = stored && !isStoredFund(stored)
        ? (currency ? await readQuarterlyFundamentals(stored, currency) : null) ?? stored.edgar_snapshot
        : null;
      if (!filing) {
        missing.push(ticker);
        return;
      }
      if (await refreshFundamentalProjection(ticker, filing, force)) written++;
      else current++;
    } catch (error) {
      errors.push(ticker);
      console.error(ticker, error instanceof Error ? error.message : error);
    }
  }));
  if ((start + 5) % 50 === 0) console.log("Processed", start + 5, "of", tickers.length);
}
console.log(JSON.stringify({ audited: tickers.length, written, current, missing, errors }));
if (errors.length) process.exitCode = 1;
