import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";

// Load the real Holdings valuation and market helpers, including the ticker catalog.
const modules = new Map();
function load(name) {
  if (modules.has(name)) return modules.get(name);
  const file = new URL(`../${name.slice(2)}.ts`, import.meta.url);
  const require = createRequire(file);
  const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const exports = {};
  modules.set(name, exports);
  new Function("exports", "require", outputText)(exports, id => id.startsWith("@/") ? load(id) : require(id));
  return exports;
}

const {
  depositSnapshot,
  computeDepositPlan,
  equalDepositWeights,
  computeHoldingsActionPlan,
  dollarsToReachTarget,
  depositWeightsForTargets,
} = load("@/lib/holdingsActionPlan");
const quote = price => ({ price, source: "marketstack" });
const quotes = { GOOG: quote(100), VFV: quote(50), MSFT: quote(20), "ZSP.U": quote(25) };
const draft = { currency: "CAD", amount: null, tickers: [" goog ", "VFV.TO", "VFV", "MSFT"] };

test("empty portfolio: normalize picks, initialize editable equal weights and distribute all cents", () => {
  const snapshot = depositSnapshot(draft, [], quotes, {}, 1.25);
  assert.deepEqual(snapshot.picks.map(p => p.ticker), ["GOOG", "VFV", "MSFT"]);
  assert.equal(snapshot.picks[0].name, "Google");
  const weights = equalDepositWeights(3);
  assert.deepEqual(weights, ["33.34", "33.33", "33.33"]);
  for (const [amount, expected] of [["0.01", [0.01, 0, 0]], ["0.02", [0.01, 0.01, 0]], ["100.01", [33.35, 33.33, 33.33]]]) {
    const plan = computeDepositPlan(snapshot, amount, weights);
    assert.deepEqual(plan.buys.map(b => b.buyDollars), expected);
    assert.equal(plan.projectedTotal, Number(amount));
    assert.equal(plan.buys[0].beforePct, 0);
  }
  const edited = computeDepositPlan(snapshot, ".03", ["0", "20", "80"]);
  assert.deepEqual(edited.buys.map(b => b.buyDollars), [0, 0.01, 0.02]);
});

test("deposit allocations conserve cents for uneven splits and large deposits", () => {
  const snapshot = depositSnapshot({ ...draft, tickers: ["CM", "MSFT", "VFV"] }, [], quotes, {}, 1.25);
  assert.equal(snapshot.picks[0].name, "Canadian Imperial Bank Of Commerce");
  for (const cents of [1, 29, 99, 131, 9999, 10001, 1526893, 123456789012345]) {
    const amount = (cents / 100).toFixed(2);
    const plan = computeDepositPlan(snapshot, amount, ["5.12", "94.87", "0.01"]);
    assert.equal(plan.buys.reduce((sum, buy) => sum + Math.round(buy.buyDollars * 100), 0), cents);
  }
});

test("CAD preview combines accounts, includes unpicked holdings and cash without spending them or using targets", () => {
  const holdings = Object.freeze([
    { ticker: "GOOG", shares: 1.25, target: 90, account: "A" },
    { ticker: "GOOG", shares: 0.75, target: 10, account: "B" },
    { ticker: "MSFT", shares: 2, target: 0 },
    { ticker: "cash:USD", shares: 80, target: 0 },
    { ticker: "cash:CAD", shares: 100, target: 0 },
  ].map(Object.freeze));
  const snapshot = depositSnapshot({ ...draft, tickers: ["GOOG", "VFV"] }, holdings, quotes, {}, 1.25);
  assert.equal(snapshot.total, 500);
  assert.deepEqual(snapshot.picks.map(p => [p.beforeShares, p.beforeValue]), [[2, 250], [0, 0]]);
  const plan = computeDepositPlan(snapshot, "250", ["50", "50"]);
  assert.equal(plan.projectedTotal, 750);
  assert.deepEqual(plan.buys.map(b => [b.estimatedShares, b.afterShares, b.afterValue]), [[1, 3, 375], [2.5, 2.5, 125]]);
  assert.equal(plan.buys[0].beforePct, 50);
  assert.equal(plan.buys[0].afterPct, 50);
});

test("USD deposit converts CAD quotes and cash, not USD-denominated Canadian funds", () => {
  const snapshot = depositSnapshot({ currency: "USD", amount: 100, tickers: ["VFV", "ZSP-U.TO"] },
    [{ ticker: "VFV", shares: 1, target: 0 }, { ticker: "cash:CAD", shares: 75, target: 0 }], quotes, {}, 1.25);
  assert.equal(snapshot.total, 100);
  const plan = computeDepositPlan(snapshot, "100", ["40", "60"]);
  assert.equal(plan.projectedTotal, 200);
  assert.deepEqual(plan.buys.map(b => [b.estimatedShares, b.afterValue]), [[1, 80], [2.4, 60]]);
});

test("missing prices or FX never substitute a 1:1 rate, a zero holding or a partial portfolio total", () => {
  const snapshot = depositSnapshot(draft, [{ ticker: "GOOG", shares: 1, target: 0 }], { VFV: quotes.VFV, GOOG: quotes.GOOG }, {});
  assert.equal(snapshot.total, null);
  assert.equal(snapshot.picks[0].beforeValue, null);
  assert.equal(snapshot.picks[0].missingFx, true);
  const plan = computeDepositPlan(snapshot, "100", ["50", "25", "25"]);
  assert.equal(plan.projectedTotal, null);
  assert.deepEqual(plan.buys.map(b => b.estimatedShares), [null, 0.5, null]);
  assert.equal(plan.buys[0].afterValue, null);
  assert.equal(plan.buys[1].afterPct, null);
  const unpriced = depositSnapshot(draft, [], {}, {}, 1.25);
  assert.equal(computeDepositPlan(unpriced, "1", ["100", "0", "0"]).buys[0].estimatedShares, null);
});

test("invalid amounts and incomplete or overallocated percentages do not produce a misleading preview", () => {
  const snapshot = depositSnapshot(draft, [], quotes, {}, 1.25);
  for (const amount of ["", "-10", "0", "0.009", "1e3", "Infinity", "999999999999999999"]) {
    assert.ok(computeDepositPlan(snapshot, amount, equalDepositWeights(3)).error);
  }
  for (const weights of [["100"], ["", "50", "50"], ["-1", "51", "50"], ["0", "49.99", "50"], ["1", "50", "50"], ["0.001", "99.999", "0"]]) {
    assert.ok(computeDepositPlan(snapshot, "100", weights).error);
  }
});

test("regular Action Plan still uses targets and existing cash", () => {
  const plan = computeHoldingsActionPlan({
    positions: [{ ticker: "GOOG", name: "Google", currentValue: 100, priceInDisplayCurrency: 100, targetPct: 100 }],
    currentTotal: 150, cashBalance: 50, deployAmount: 50, source: "cash", skipSells: false,
  });
  assert.equal(plan.projectedTotal, 150);
  assert.equal(plan.buys[0].estimatedShares, 0.5);
});

test("owned picks expose saved targets and dollars needed to reach them", () => {
  const holdings = [
    { ticker: "GOOG", shares: 2, target: 40 },
    { ticker: "cash:CAD", shares: 100, target: 0 },
  ];
  const snapshot = depositSnapshot(
    { currency: "CAD", amount: 250, tickers: ["GOOG", "MSFT"] },
    holdings,
    quotes,
    {},
    1.25,
  );
  assert.equal(snapshot.total, 350);
  assert.equal(snapshot.picks[0].owned, true);
  assert.equal(snapshot.picks[0].targetPct, 40);
  assert.equal(snapshot.picks[1].owned, false);
  assert.equal(snapshot.picks[1].targetPct, 0);
  // After a $250 deposit, 40% of $600 is $240; GOOG is already $250 → $0 more needed.
  assert.equal(dollarsToReachTarget(250, 350, 250, 40), 0);
  // 50% of $600 is $300 → need $50 more into GOOG.
  assert.equal(dollarsToReachTarget(250, 350, 250, 50), 50);
  // New name with a 20% target needs the full gap from zero.
  assert.equal(dollarsToReachTarget(0, 350, 250, 20), 120);
  assert.equal(dollarsToReachTarget(null, 350, 250, 40), null);
  assert.equal(dollarsToReachTarget(250, 350, 250, 0), null);
});

test("depositWeightsForTargets splits new money toward portfolio targets", () => {
  const snapshot = depositSnapshot(
    { currency: "CAD", amount: 250, tickers: ["GOOG", "MSFT"] },
    [{ ticker: "GOOG", shares: 2, target: 40 }, { ticker: "cash:CAD", shares: 100, target: 0 }],
    quotes,
    {},
    1.25,
  );
  // GOOG already above 40% after deposit → $0; MSFT needs $120 of $250 → 48%.
  assert.deepEqual(depositWeightsForTargets(snapshot, 250, [40, 20]), ["0", "100"]);
  const mid = depositWeightsForTargets(snapshot, 250, [50, 20]);
  assert.deepEqual(mid, ["29.41", "70.59"]);
  const plan = computeDepositPlan(snapshot, "250", mid);
  assert.deepEqual(plan.buys.map(buy => buy.buyDollars), [73.53, 176.47]);
  assert.equal(depositWeightsForTargets(snapshot, 0, [50, 20]), null);
});
