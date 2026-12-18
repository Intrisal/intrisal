// Read-only release check. Run from the repo root with Node 24 and the normal
// server environment. Reads only public market inputs, never account records.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { extname, resolve } from "node:path";
import ts from "typescript";

const require = createRequire(import.meta.url);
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
// Next's incremental cache is only present during a server request.
require("next/cache").unstable_cache = fn => fn;
const { investSuggestions } = require("../lib/investSuggestions.ts");
const { peerPortfolios } = require("../lib/thirteenF/catalog.ts");
const { matchPeers, riskLabels } = require("../lib/investPeerMatch.ts");
const managers = peerPortfolios([]);
const screens = await Promise.all(riskLabels.map((_, i) => investSuggestions(i + 1)));
console.log(`Screen: ${screens[0].asOf}; rated stocks: ${Object.keys(screens[0].bands).length}; bundled managers: ${managers.length}`);
for (const [index, { suggestions, bands }] of screens.entries()) {
  const tier = index + 1;
  const picks = new Set(suggestions.map(row => row.ticker));
  assert.equal(picks.size, suggestions.length);
  assert.ok(suggestions.every(row => row.band === tier && bands[row.ticker] === tier && row.signal !== "Sell"));
  const riskOnly = matchPeers(managers, bands, tier, new Map());
  const sample = matchPeers(managers, bands, tier, new Map([["MSFT", 70], ["AAPL", 30]]));
  console.log(`${riskLabels[index]}: ${picks.size} ideas; ${riskOnly.length} risk-only and ${sample.length} sample matches`);
  assert.ok(picks.size >= 10 && picks.size <= 15, "Thin stock coverage; inspect the latest inputs, do not relax the screen");
  assert.equal(riskOnly.length, 4, "Refresh or expand the verified manager bundle");
  assert.equal(sample.length, 4);
  for (const { manager } of [...riskOnly, ...sample]) {
    assert.ok(Math.abs(manager.holdings.reduce((sum, row) => sum + row.weight, 0) - 100) < 1e-6);
  }
}
