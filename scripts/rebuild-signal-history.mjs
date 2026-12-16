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

const { listSignalHistoryTickers } = require("../lib/stockStore.ts");
const { rebuildSignalHistory } = require("../lib/buildSignalHistory.ts");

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
