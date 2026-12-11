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

const { disruptionExposure, disruptionHistory, isDisruptionTicker } = require("../lib/disruptionWatch.ts");
const { loadDisruptionQuarters } = require("../lib/edgar.ts");

const tracked = new Set(readFileSync("DB_TICKERS.csv", "utf8").split(/\r?\n/)
  .filter(line => line.includes(",Stock,")).map(line => line.split(",")[0]));
const reviewed = Object.keys(disruptionExposure);
for (const ticker of reviewed) {
  const { source, reason, counterpoint, reviewed: date } = disruptionExposure[ticker];
  if (!tracked.has(ticker) || !source.startsWith("https://www.sec.gov/Archives/")
    || !reason || !counterpoint || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error("Invalid disruption review for " + ticker);
  }
}
const tickers = [...reviewed, "INTU", "MSFT", "COST", "JNJ"];
for (const ticker of tickers) {
  try {
    const history = disruptionHistory(await loadDisruptionQuarters(ticker));
    const recent = history.filter(period => period.end >= "2021-01-01");
    console.log(JSON.stringify({
      ticker,
      exposureTagged: isDisruptionTicker(ticker),
      quarters: recent.length,
      fullyEvaluable: recent.filter(row => row.checks.every(check => check.deteriorating !== null)).length,
      financialTriggers: recent.filter(row => row.warning).map(row => row.end),
      latest: recent.at(-1),
    }));
    if (!recent.length) process.exitCode = 1;
  } catch (error) {
    console.error(ticker, error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
