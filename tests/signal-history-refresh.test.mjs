import test from "node:test";
import assert from "node:assert/strict";
import { require } from "../scripts/market-runtime.mjs";

const { latestSignalHistory } = require("../lib/signalHistory.ts");
const change = (day, from, to) => ({ date: "2026-12-0" + day, from, to });
const replay = [5,4,3,2,1].map(day => ({
  ...change(day, day % 2 ? "Hold" : "Buy", day % 2 ? "Buy" : "Hold"), reasons: ["Price moved"],
}));

test("new publications roll off the oldest entry and preserve replay explanations", () => {
  const next = change(6, "Buy", "Hold");
  assert.deepEqual(latestSignalHistory(replay, [next, change(5,"Hold","Buy")], []), [next, ...replay.slice(0,4)]);
  assert.deepEqual(latestSignalHistory(replay, [change(4,"Buy","Sell")], []), replay);
  assert.deepEqual(latestSignalHistory(replay, [change(6,"Buy","Strong Buy")],
    [{ publishedDate: "2026-12-06", high: false, cycleCap: true }]), replay);
});

test("a same-day round trip is visible even when the current signal is unchanged", () => {
  const published = [change(6,"Hold","Buy"), change(6,"Buy","Hold")];
  assert.deepEqual(latestSignalHistory(replay, published, []), [...published, ...replay.slice(0,3)]);
  assert.deepEqual(latestSignalHistory(replay, [change(5,"Buy","Sell"), change(5,"Hold","Buy")], []),
    [change(5,"Buy","Sell"), ...replay.slice(0,4)]);
});

test("older risk ratings replay through the current score ranges from their evidence date", async t => {
  const backfill = require("../data/business-risk-backfill.json");
  const adminData = require("../lib/adminData.ts");
  const { readTickerRisk } = require("../lib/businessRiskHistory.ts");
  const { riskRuleAsOf } = require("../lib/signalHistory.ts");
  const row = (created_at, risk, active = false) => ({ active, created_at, rubric_version: "rubric-v3", risk,
    cyclicality: "low", cycle_position: "unknown" });
  let rows;
  t.mock.method(adminData, "adminData", async () => rows);
  const ruleOn = async (ticker, date) => riskRuleAsOf((await readTickerRisk(ticker)).history, date);

  rows = [row("2026-12-15T23:32:27Z", "med"), row("2026-12-31T03:22:54Z", "high", true)];
  assert.equal(await ruleOn("FICO", "2026-10-08"), undefined, "nothing applies before the evidence was public");
  for (const date of ["2026-10-09", "2026-10-22", "2026-12-15", "2026-12-29", "2026-12-30"]) {
    assert.equal(await ruleOn("FICO", date), "force-sell", date);
  }
  assert.equal(await ruleOn("PFE", "2026-12-15"), undefined);
  assert.equal(await ruleOn("PFE", "2026-12-16"), "force-sell");
  assert.equal(await ruleOn("KO", "2026-12-29"), undefined, "unlisted stocks keep their published rating");

  // A later publication still decides the rating from its own date.
  rows = [...rows.map(item => ({ ...item, active: false })), row("2027-01-20T15:00:00Z", "med", true)];
  assert.equal(await ruleOn("FICO", "2027-01-20"), undefined);

  rows = [row("2026-12-15T23:32:27Z", "high"), row("2026-12-31T03:22:54Z", "med", true)];
  assert.deepEqual((await readTickerRisk("ADBE")).history, []);

  for (const [ticker, entries] of Object.entries(backfill)) for (const entry of entries) {
    assert.ok(entry.effectiveDate >= entry.evidenceDate, ticker);
    assert.ok(![0, 6].includes(new Date(entry.effectiveDate).getUTCDay()), ticker + " starts on a weekday");
    assert.ok(entry.reason && entry.source.startsWith("https://"), ticker);
  }
});

test("a saved replay cannot override a fresh one computed with newer rules", () => {
  const sold = [{ ...change(1, "Buy", "Sell"), reasons: ["Historical review"] }];
  const stale = [5,4,3].map(day => ({ ...change(day, day % 2 ? "Hold" : "Buy", day % 2 ? "Buy" : "Hold"), reasons: ["Price moved"] }));
  assert.deepEqual(latestSignalHistory(sold, stale, [{ publishedDate: "2026-12-01", high: true }]), sold);
  const published = change(6, "Sell", "Hold");
  assert.deepEqual(latestSignalHistory(sold, [published, ...stale], []), [published, ...sold]);
});

test("replayed sessions end on the same inputs as the current rating", () => {
  const { stockSignalAsOf, stockSignalSeries, withRatedRoic } = require("../lib/signalHistory.ts");
  const { currentOverallValuation } = require("../lib/valuationSignal.ts");
  const { signalFromAverages } = require("../lib/stockSignal.ts");
  const dates = Array.from({ length: 2330 }, (_, i) => new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10));
  const last = dates.length - 1;
  const closes = dates.map((_, i) => i === last ? 80 : 100);
  const capture = inputs => {
    let seen;
    const series = stockSignalSeries(inputs, (_, factors) => { seen = factors; });
    assert.equal(series.at(-1), stockSignalAsOf(inputs, last));
    return { signal: series.at(-1), factors: seen };
  };
  const base = { dates, closes, peDays: dates.map((date, i) => ({ date, pe: i === last ? 10 : 20 })),
    evQuarters: [], dailyEv: [], revenueEnds: [], revenueValues: [] };

  // No quarterly multiples: both sides benchmark against daily ones.
  const dailyEv = dates.map((date, i) => ({ date, point: { quarter: "2026-03-31", ev_nopat: i === last ? 10 : 20 + i % 7 } }));
  const valued = capture({ ...base, dailyEv });
  assert.equal(valued.factors[3], currentOverallValuation(dailyEv, [], base.peDays).side);
  assert.equal(valued.factors[3], "below");
  assert.equal(valued.signal, signalFromAverages(...valued.factors.slice(0, 5)));

  // Interim quarters without a dated filing become public with the next dated one.
  const revenueEnds = ["2025-03-31", "2025-06-30", "2025-09-30", "2025-12-31", "2026-03-31"];
  const quarterly = { ...base, revenueEnds, revenueValues: [100, 101, 102, 103, 104], revenueAvailable: { "2026-03-31": "2026-04-20" } };
  assert.ok(Math.abs(capture(quarterly).factors[0] - 4) < 1e-9);
  const filed = dates.indexOf("2026-04-20");
  let onFilingDay;
  stockSignalSeries(quarterly, (day, factors) => { if (day === filed) onFilingDay = factors[0]; });
  assert.equal(onFilingDay, null);

  // Annual-only filers have no growth input.
  assert.equal(capture({ ...base, revenueEnds: ["2023-12-31", "2024-12-31", "2025-12-31"], revenueValues: [100, 110, 120],
    revenueAvailable: { "2025-12-31": "2026-02-20" } }).factors[0], null);

  const rating = { priceAsOf: dates[last], signalInputs: [4, true, true, null, 6] };
  assert.deepEqual(withRatedRoic([{ end: "2025-12-31", available: "2026-02-01", value: 5 }], rating, "2026-03-31", "2026-04-20"),
    [{ end: "2025-12-31", available: "2026-02-01", value: 5 }, { end: "2026-03-31", available: "2026-04-20", value: 6 }]);
  // A refiling dated after the rated price must not hide a figure the rating used.
  const refiled = { end: "2026-03-31", available: "2099-01-01", value: 6 };
  assert.deepEqual(withRatedRoic([refiled], rating, "2026-03-31", "2026-04-20"), [{ ...refiled, available: "2026-04-20" }]);
  assert.deepEqual(withRatedRoic([], rating, "2026-03-31", undefined), []);
  assert.deepEqual(withRatedRoic([], { ...rating, priceAsOf: "2026-04-01" }, "2026-03-31", "2026-04-20"), []);
});
