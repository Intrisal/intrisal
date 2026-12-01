import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Run from the repository root with Node 24+.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
registerHooks({
  resolve(specifier, context, next) {
    const target = specifier.startsWith("@/")
      ? pathToFileURL(resolve(specifier.slice(2) + ".ts")).href
      : specifier;
    return next(target, context);
  },
});

const { listSignalHistoryTickers } = await import("../lib/stockStore.ts");
const { rebuildSignalHistory } = await import("../lib/buildSignalHistory.ts");

const requested = new Set(process.argv.slice(2).map((ticker) => ticker.toUpperCase()));
const all = await listSignalHistoryTickers();
const tickers = requested.size ? all.filter((ticker) => requested.has(ticker)) : all;

let written = 0;
let withChanges = 0;
const failed = [];

for (let offset = 0; offset < tickers.length; offset += 6) {
  await Promise.all(tickers.slice(offset, offset + 6).map(async (ticker) => {
    try {
      const changes = await rebuildSignalHistory(ticker, 5);
      written += 1;
      if (changes.length) withChanges += 1;
    } catch (error) {
      failed.push(ticker);
      console.error(ticker, error instanceof Error ? error.message : error);
    }
  }));
  if ((offset + 6) % 60 === 0 || offset + 6 >= tickers.length) {
    console.error(`progress ${Math.min(offset + 6, tickers.length)}/${tickers.length}`);
  }
}

console.log(JSON.stringify({ tickers: tickers.length, written, withChanges, failed }));
if (failed.length) process.exitCode = 1;
