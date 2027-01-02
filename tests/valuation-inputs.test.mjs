import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { extname, resolve } from "node:path";

const require = createRequire(import.meta.url);
const ts = require("typescript");
registerHooks({ resolve(specifier, context, next) {
  if (!specifier.startsWith("@/")) return next(specifier, context);
  const local = resolve(specifier.slice(2));
  return next(extname(local) && existsSync(local) ? local : local + ".ts", context);
} });
require.extensions[".ts"] = (module, file) => module._compile(ts.transpileModule(readFileSync(file, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
}).outputText, file);
const { repairFiling } = require("../lib/filingRepairs.ts");
const { sharesOnPriceBasis } = require("../lib/valuationReview.ts");
const { derivedOperatingIncome } = require("../lib/edgar.ts");

const series = (points) => ({ ends: points.map(([end]) => end), values: points.map(([, value]) => value) });
const empty = series([]);
const filing = (ticker, points, balances) => ({ ticker, revenue: series(points), operatingIncome: series(points),
  dilutedEps: empty, freeCashFlow: empty, tax: empty, pretax: empty, balances });

test("a quarter repeated under its calendar month end is kept once, on the balance sheet date", () => {
  const fixed = repairFiling(filing("WAT", [["2024-03-30", 1], ["2024-03-31", 1], ["2024-06-29", 2]], {
    "2024-03-30": { cash: 1, shares: 1 }, "2024-03-31": { cash: null, shares: 1 }, "2024-06-29": { cash: 1, shares: 1 } }));
  assert.deepEqual(fixed.revenue.ends, ["2024-03-30", "2024-06-29"]);
  assert.deepEqual(fixed.operatingIncome.values, [1, 2]);
});

test("the acquired company's quarter is removed from Amcor", () => {
  const fixed = repairFiling(filing("AMCR", [["2024-09-28", -1], ["2024-09-30", 3]], {
    "2024-09-28": { cash: 9, shares: 1 }, "2024-09-30": { cash: 4, shares: 1 } }));
  assert.deepEqual(fixed.operatingIncome, { ends: ["2024-09-30"], values: [3] });
  assert.equal(fixed.balances["2024-09-28"], undefined);
});

test("one share count filed in thousands is rescaled, and real changes are left alone", () => {
  const balances = (middle) => ({ "2023-09-30": { shares: 0.0591 }, "2023-12-31": { shares: middle }, "2024-03-30": { shares: 0.0593 } });
  assert.ok(Math.abs(repairFiling(filing("A", [], balances(0.000059176))).balances["2023-12-31"].shares - 0.059176) < 1e-9);
  const split = filing("A", [], balances(0.1182));
  assert.equal(repairFiling(split), split);
});

test("share counts follow splits that the stored raw prices already include", () => {
  const ends = ["2023-09-30", "2023-12-31", "2024-09-30", "2024-12-31", "2025-09-30", "2025-12-31"];
  const counts = [0.0077, 0.023, 0.023, 0.069, 0.023, 0.069];
  const edgar = { operatingIncome: series(ends.map((end) => [end, 1])), balances: Object.fromEntries(ends.map((end, i) => [end, { shares: counts[i] }])) };
  const history = { ticker: "TPL", dates: ["2024-03-26", "2024-03-27", "2025-12-22", "2025-12-23"],
    closes: [64, 65, 100, 101], rawCloses: [64, 65, 100, 101] };
  for (const value of sharesOnPriceBasis(edgar, history).shares.values()) assert.ok(Math.abs(value - 0.069) < 0.001, String(value));
  assert.equal(sharesOnPriceBasis(edgar, { ...history, ticker: "OTHER" }).shares.get("2023-09-30"), 0.0077);
});

const ENDS = [["2024-01-01", "2024-03-31"], ["2024-04-01", "2024-06-30"], ["2024-07-01", "2024-09-30"]];
const facts = (tags) => ({ facts: { "us-gaap": Object.fromEntries(Object.entries(tags).map(([tag, values]) => [tag, { units: { USD:
  values.map((val, i) => ({ start: ENDS[i][0], end: ENDS[i][1], val: val * 1e9, form: "10-Q", filed: "2024-11-01", accn: "a" + i })) } }])) } });
const PRETAX = "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest";

test("missing operating income is pretax income plus interest when that matches reported quarters", () => {
  const base = { [PRETAX]: [3, 4, 5], InterestExpense: [1, 1, 1] };
  const derived = derivedOperatingIncome(facts({ ...base, OperatingIncomeLoss: [4, 5] }), "CASY", "USD");
  assert.ok(Math.abs(derived.get("2024-09-30") - 6e9) < 1);
  assert.equal(derivedOperatingIncome(facts({ ...base, OperatingIncomeLoss: [8, 9] }), "CASY", "USD").size, 0);
  assert.equal(derivedOperatingIncome(facts({ [PRETAX]: [3, 4, 5] }), "CASY", "USD").size, 0);
});

test("counts restated early for a split hidden by a spin-off go back to the price basis", () => {
  const ends = ["2025-06-30", "2025-09-30", "2025-12-31", "2026-03-31", "2026-06-30"];
  const counts = [0.318, 0.318, 0.635, 0.634, 0.317];
  const edgar = { operatingIncome: series(ends.map((end) => [end, 1])), balances: Object.fromEntries(ends.map((end, i) => [end, { shares: counts[i] }])) };
  const { shares } = sharesOnPriceBasis(edgar, { ticker: "HON", dates: ["2026-06-26"], closes: [232], rawCloses: [232] });
  assert.deepEqual(ends.map((end) => shares.get(end)), [0.636, 0.636, 0.635, 0.634, 0.317]);
});

test("quarters and debt missing from the tagged data use the filed figures, without replacing good ones", () => {
  const ppg = repairFiling({ ...filing("PPG", [["2024-09-30", 0.689], ["2025-03-31", 0.607]], {}),
    revenue: series([["2024-09-30", 4], ["2024-12-31", 4], ["2025-03-31", 4]]) });
  assert.deepEqual(ppg.operatingIncome, series([["2024-09-30", 0.689], ["2024-12-31", 0.562], ["2025-03-31", 0.607]]));
  const vtr = repairFiling(filing("VTR", [["2022-06-30", 0.07], ["2022-12-31", 0.04]], {
    "2022-06-30": { cash: 1, debt: 0.34, shares: 0.4 }, "2022-12-31": { cash: 1, debt: 12.76, shares: 0.4 } }));
  assert.equal(vtr.balances["2022-06-30"].debt, 12.32814);
  assert.equal(vtr.balances["2022-12-31"].debt, 12.76);
});

test("Visa's share count includes every class on an as-converted basis", () => {
  const { recoverValuationInputs } = require("../lib/secSupplement.ts");
  const visa = recoverValuationInputs("V", { ...filing("V", [["2026-09-30", 7]], { "2026-09-30": { cash: 1, debt: 1, shares: null } }), cik: 1403161 });
  assert.equal(visa.balances["2026-09-30"].shares, 1.867);
  assert.equal(visa.balances["2026-09-30"].sharesEstimated, false);
});

test("filed EPS lines are one plausible value per accession", () => {
  const lines = JSON.parse(readFileSync("data/filed-eps-lines.json", "utf8"));
  for (const [ticker, rows] of Object.entries(lines)) {
    assert.equal(new Set(rows.map(([accession]) => accession)).size, rows.length, ticker);
    for (const [accession, start, end, value] of rows) {
      const days = (Date.parse(end) - Date.parse(start)) / 86400000;
      assert.match(accession, /^\d{10}-\d{2}-\d{6}$/);
      assert.ok((days > 80 && days < 100) || (days > 350 && days < 380), ticker + " " + end);
      assert.ok(Math.abs(value) < 100);
    }
  }
});
