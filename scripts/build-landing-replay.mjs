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
// Run manually from the repository root. No price or signal requests on page load.
const { readPrices } = require("../lib/stockStore.ts");
const { computeSignalHistory } = require("../lib/buildSignalHistory.ts");
const { writeFileSync } = require("node:fs");
const tickers = ["NVDA", "MSFT", "COST", "LLY", "AMZN", "GOOG"];
const initial = 10000;
const end = "2025-12-31";

async function load(ticker) {
  const prices = await readPrices(ticker);
  const changes = ticker === "SPY" ? [] : await computeSignalHistory(ticker, prices.dates.length);
  const closes = new Map(prices.dates.map((date, i) => [date, prices.closes[i]]));
  return { ticker, closes, changes: changes.reverse() };
}

const benchmark = await load("SPY");
const stocks = await Promise.all(tickers.map(load));

function replay(years) {
  const start = String(2025 - years) + "-12-31";
  const dates = [...benchmark.closes.keys()].filter(date => date <= end);
  const sessions = dates.slice(dates.findLastIndex(date => date <= start));
  const first = sessions[0];
  if (!first || first.slice(0, 7) !== start.slice(0, 7) || sessions.at(-1) !== end) throw Error("Incomplete window");
  const prices = [benchmark, ...stocks].map(({ ticker, closes }) => sessions.map(date => {
    const close = closes.get(date);
    if (!Number.isFinite(close) || close <= 0) throw Error("Missing close " + ticker + " " + date);
    return close;
  }));
  const positions = stocks.map(() => ({ cash: initial / stocks.length, units: 0 }));
  const signal = [], spy = [], hold = [];
  let trades = 0;

  sessions.forEach((date, day) => {
    let strategy = 0, passive = 0;
    stocks.forEach(({ ticker, changes }, i) => {
      const price = prices[i + 1][day];
      const rating = changes.findLast(change => change.date < date)?.to;
      if (!rating) throw Error("Missing prior signal " + ticker + " " + date);
      const position = positions[i];
      if (position.cash && (rating === "Buy" || rating === "Strong Buy")) {
        position.units = position.cash / price;
        position.cash = 0;
        trades++;
      } else if (position.units && rating === "Sell") {
        position.cash = position.units * price;
        position.units = 0;
        trades++;
      }
      strategy += position.cash + position.units * price;
      passive += initial / stocks.length * price / prices[i + 1][0];
    });
    if (date.slice(0, 7) !== sessions[day + 1]?.slice(0, 7)) {
      signal.push(Math.round(strategy));
      hold.push(Math.round(passive));
      spy.push(Math.round(initial * prices[0][day] / prices[0][0]));
    }
  });
  if (signal.length !== years * 12 + 1 || [signal, spy, hold].some(series => series[0] !== initial)) {
    throw Error("Unaligned comparison");
  }
  return { years, first, trades, signal, hold, spy };
}

const periods = [1, 3, 5].map(replay);
writeFileSync("components/landing/signalReplay.json", JSON.stringify({ tickers, initial, end, periods }) + "\n");
