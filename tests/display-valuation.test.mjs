import test from "node:test";
import assert from "node:assert/strict";
import { require } from "../scripts/market-runtime.mjs";
const { displayValues, displayComparison, valuationColors, trailingFacts } = require("../lib/displayValuation.ts");
const { valuationBenchmarkSample, overallValuationGap, valuationDisplayStatus } = require("../lib/valuationSignal.ts");

test("yield reverses the badge and both fills while keeping the gap signed", () => {
  // The existing chart palette maps below to green and above to red.
  const high = displayComparison(6.9, 5, true);
  assert.equal(high.difference.toFixed(1), "38.0");
  assert.equal(high.side, "below");
  assert.equal(valuationColors(true).above, high.side);
  assert.equal(displayComparison(4, 5, true).side, "above");
  assert.equal(valuationColors(true).below, "above");
  assert.equal(displayComparison(6.9, 5, false).side, "above");
  assert.equal(displayComparison(4, 5, false).side, "below");
  assert.deepEqual(displayComparison(-1, -3, true), { difference: 2, unit: " pp", side: "below" });
  assert.equal(displayComparison(-1, 0, true).side, "above");
});

test("yield history accepts losses and zero, withholds a short median", () => {
  const samples = Array.from({ length: 20 }, (_, i) => ({
    date: new Date(Date.UTC(2020, i * 3, 1)).toISOString().slice(0, 10), value: i - 2,
  }));
  assert.deepEqual(valuationBenchmarkSample(samples, "2025-01-01", 5, true, true), samples.map(p => p.value));
  assert.deepEqual(valuationBenchmarkSample(samples.slice(8), "2025-01-01", 5, true, true), []);
  assert.ok(valuationBenchmarkSample(samples, "2025-01-01", 5).every(v => v > 0));
});

test("filings require matching reported inputs and only affect subsequent closes", () => {
  const annual = { start: "2024-01-01", end: "2024-12-31", filed: "2025-02-01", form: "10-K" };
  const prior = { start: "2024-01-01", end: "2024-03-31", filed: "2025-04-30", form: "10-Q" };
  const current = { ...prior, start: "2025-01-01", end: "2025-03-31" };
  const series = (...values) => ({ units: { USD: values.map((v, i) => ({ ...[annual, prior, current][i], val: v * 1e9 })) } });
  const gaap = {
    NetCashProvidedByUsedInOperatingActivities: series(8, 2, 1),
    PaymentsToAcquirePropertyPlantAndEquipment: series(9, 2, 3),
    Revenues: series(20, 6, 7), CostOfRevenue: series(10, 3, 4),
  };
  const run = () => trailingFacts({ facts: { "us-gaap": gaap } }, ["PaymentsToAcquirePropertyPlantAndEquipment"]);
  assert.deepEqual(run()(current.end, current.filed), { fcf: null, grossProfit: null });
  assert.deepEqual(run()(current.end, "2025-05-01"), { fcf: -3, grossProfit: 10 });
  delete gaap.PaymentsToAcquirePropertyPlantAndEquipment;
  gaap.CostOfRevenue = series(30, 3, 4);
  assert.deepEqual(run()(current.end, "2025-05-01"), { fcf: null, grossProfit: null });
});

test("original valuation weights, boundaries and missing-input behavior", () => {
  assert.equal(overallValuationGap(30, 10).gap, 24);
  for (const gap of [-10, 10]) assert.equal(valuationDisplayStatus(gap, gap).side, "fair");
  assert.equal(valuationDisplayStatus(null, 5).side, "limited");
  assert.equal(valuationDisplayStatus(null, null).side, "unavailable");
});

test("reported market cap and EV inputs fail independently without estimates", () => {
  const balance = { debt: 25, cash: 12, sti: 3, shares: 4 };
  assert.deepEqual(displayValues(balance, 100, 6.9, 10), { fcfYield: 6.9, evGrossProfit: 11 });
  assert.deepEqual(displayValues({ ...balance, debt: null }, 100, -2, 10), { fcfYield: -2, evGrossProfit: null });
  assert.deepEqual(displayValues(balance, 100, null, 10), { fcfYield: null, evGrossProfit: 11 });
  assert.deepEqual(displayValues({ ...balance, sharesEstimated: true }, 100, 5, 10), { fcfYield: null, evGrossProfit: null });
  assert.deepEqual(displayValues(balance, 0, 0, 10), { fcfYield: null, evGrossProfit: null });
  assert.deepEqual(displayValues(balance, 100, 0, -10), { fcfYield: 0, evGrossProfit: null });
});

test("original YTD filings fill omitted comparatives without lookahead", () => {
  const rows = [
    { start: "2023-01-01", end: "2023-06-30", filed: "2023-07-20", form: "10-Q", val: 3e9 },
    { start: "2023-01-01", end: "2023-12-31", filed: "2024-02-10", form: "10-K", val: 9e9 },
    { start: "2024-01-01", end: "2024-06-30", filed: "2024-07-22", form: "10-Q", val: 5e9 },
    { start: "2023-01-01", end: "2023-06-30", filed: "2025-07-22", form: "10-Q", val: 2e9 },
  ];
  const read = trailingFacts({ facts: { "us-gaap": { GrossProfit: { units: { USD: rows } } } } }, []);
  assert.equal(read("2024-06-30", "2024-07-22").grossProfit, null);
  assert.equal(read("2024-06-30", "2024-07-23").grossProfit, 11);
});

test("a five-year median tolerates short gaps but rejects a missing year", () => {
  const { hasMedianCoverage } = require("../lib/displayValuation.ts");
  const days = Array.from({ length: 1827 }, (_, i) => new Date(Date.UTC(2020, 0, 1 + i)))
    .filter(d => d.getUTCDay() % 6 && d.getUTCMonth() !== 3)
    .map(d => ({ date: d.toISOString().slice(0, 10) }));
  assert.ok(hasMedianCoverage(days, 5));
  assert.equal(hasMedianCoverage(days.filter(p => !p.date.startsWith("2022")), 5), false);
  assert.equal(hasMedianCoverage(days, 10), false);
});

test("SEC cover shares must fall within the original reporting window", () => {
  const { filingShares } = require("../lib/displayValuation.ts");
  const points = [["2024-12-15", 123], ["2025-01-15", 596742197]];
  assert.equal(filingShares(points, "2024-12-31", "2025-01-14"), null);
  assert.deepEqual(filingShares(points, "2024-12-31", "2025-02-10"),
    { asOf: "2025-01-15", billions: 0.596742197 });
  assert.equal(filingShares(points, "2025-03-31", "2025-04-30"), null);
});

test("filing dates exclude comparative periods and preserve the existing index", () => {
  const { supplementFilingDates } = require("../lib/displayValuation.ts");
  const rows = ["2023-09-30", "2024-09-30"].map(end => ({
    start: end.slice(0, 4) + "-01-01", end, filed: "2024-11-01", accn: "quarter", form: "10-Q", val: 20,
  }));
  const facts = { facts: { "us-gaap": { NetCashProvidedByUsedInOperatingActivities: { units: { USD: rows } } } } };
  assert.deepEqual(supplementFilingDates([], facts), [{ date: "2024-09-30", filed: "2024-11-01" }]);
  const known = [{ date: "2024-09-30", filed: "2024-10-31" }];
  assert.deepEqual(supplementFilingDates(known, facts), known);
});

test("source tables reproduce reported capex and combined product and service costs after filing", () => {
  const rows = require("../data/valuation-filing-lines.json");
  const airbnb = rows.find(row => row.symbol === "ABNB" && row.end === "2025-12-31");
  const operating = { ...airbnb, val: 4646000000 };
  const facts = { facts: { "us-gaap": { NetCashProvidedByUsedInOperatingActivities: { units: { USD: [operating] } } } } };
  const cash = trailingFacts(facts, [], "ABNB");
  assert.equal(cash(airbnb.end, airbnb.filed).fcf, null);
  assert.equal(cash(airbnb.end, "2026-04-01").fcf, 4.613);
  const gross = trailingFacts({}, [], "TMO");
  assert.equal(gross("2026-09-26", "2026-12-28").grossProfit, 18.238 + 14.442 - 13.227);
  assert.equal(trailingFacts({}, [], "OTHER")("2026-09-26", "2026-12-28").grossProfit, null);
});
