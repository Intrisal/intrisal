import test from "node:test";
import assert from "node:assert/strict";
import { require } from "../scripts/market-runtime.mjs";

const { supplementalEps, supplementalCharts, supplementalPe, recoverValuationInputs, supplementTrailingEps } =
  require("../lib/secSupplement.ts");
const data = require("../data/sec-supplement.json");

test("annual EPS stays on the issuer's reporting basis and cannot leak into quarterly series", () => {
  const filing = { cik: 353278, reportingCurrency: "DKK", periodFrequency: "annual" };
  assert.equal(supplementalEps("NVO", filing, null).values.at(-1), 23.03);
  assert.equal(supplementalEps("NVO", { ...filing, reportingCurrency: "USD" }, null), null);
  assert.equal(supplementalEps("NVO", { ...filing, periodFrequency: "quarterly" }, null), null);
});

test("reported standalone EPS takes priority and negative EPS survives", () => {
  const filing = { cik: data.INTC.cik, epsSplitBasisVersion: 3, revenue: { ends: ["2025-12-27"] } };
  const empty = { ends: [], values: [] };
  const result = supplementalEps("INTC", filing, empty);
  assert.equal(result.values[0], -0.12);
  const stored = { ends: result.ends, values: [-0.13] };
  assert.equal(supplementalEps("INTC", filing, stored), stored);
  assert.equal(supplementalEps("INTC", { ...filing, cik: 1 }, empty), empty);
  assert.equal(supplementalEps("INTC", { ...filing, epsSplitBasisVersion: 4 }, empty), empty);
});

test("only reported trailing values fill missing periods, and never past the latest filing", () => {
  const source = { ends: ["2025-12-31"], values: [1] };
  const rows = ["2025-12-31","2026-03-31","2026-06-30"].map(ttm_quarter =>
    ({ ttm_quarter, reported_ttm_eps: -2, adjusted_ttm_eps: 8 }));
  assert.deepEqual(supplementTrailingEps(source, rows, "2026-03-31"),
    { ends: ["2025-12-31","2026-03-31"], values: [1,-2] });
});

test("cover share counts use consolidated issuer, sum reviewed classes and preserve stored shares", () => {
  const balance = { cash: 1, debt: 1, shares: null };
  const aep = { cik: data.AEP.cik, balances: { "2026-06-30": balance } };
  assert.equal(recoverValuationInputs("AEP", aep).balances["2026-06-30"].shares, 0.544397352);
  assert.equal(balance.shares, null);
  const fox = { cik: data.FOX.cik, balances: { "2020-06-30": balance, "2021-06-30": { ...balance, shares: 5 } } };
  const result = recoverValuationInputs("FOXA", fox);
  assert.equal(result.balances["2020-06-30"].shares, (343678951 + 261078355) / 1e9);
  assert.equal(result.balances["2021-06-30"].shares, 5);
});

test("Domino's has one fiscal Q4 and total debt includes the current portion once", () => {
  const end = "2023-01-01";
  const filing = { cik: 1286681, revenue: { ends: [end] }, operatingIncome: { ends: ["2022-12-31"], values: [0.248818] },
    balances: { [end]: { debt: 0.109626 } } };
  const result = recoverValuationInputs("DPZ", filing);
  assert.deepEqual(result.operatingIncome.ends, [end]);
  assert.ok(Math.abs(result.operatingIncome.values[0] - 0.248818) < 1e-10);
  assert.equal(result.balances[end].debt, 5.022233);
});

test("bundled data has valid sources, ordered dates and finite values", () => {
  for (const [ticker, entry] of Object.entries(data)) {
    for (const cover of Object.values(entry.covers ?? {})) {
      assert.ok(cover.url.startsWith("https://www.sec.gov/Archives/edgar/data/" + entry.cik + "/"));
      assert.ok(Object.values(cover.classes).every(v => Number.isSafeInteger(v) && v >= 0));
    }
    if (entry.release) assert.ok(entry.release.url.startsWith("https://www.sec.gov/Archives/edgar/data/" + entry.cik + "/"));
    for (const period of supplementalPe(ticker)) {
      assert.match(period.source_accession, /^\d{10}-\d{2}-\d{6}$/);
      assert.ok(period.filed_on >= period.ttm_quarter);
    }
    for (const quarterly of [false, true]) {
      for (const series of Object.values(supplementalCharts(ticker, {}, quarterly))) {
        assert.deepEqual(series.ends, [...new Set(series.ends)].sort());
        assert.equal(series.ends.length, series.values.length);
        assert.ok(series.values.every(Number.isFinite));
      }
    }
  }
});

test("Class A earnings are present for JOUT and NextEra debt aliases stay out of stock search", () => {
  const { EPS_SHARE_CLASSES } = require("../lib/edgar.ts");
  const { isSearchableTicker } = require("../lib/market.ts");
  assert.equal(EPS_SHARE_CLASSES.JOUT, "us-gaap:CommonClassAMember");
  assert.equal(supplementalPe("JOUT").find(row => row.ttm_quarter === "2026-10-02").reported_ttm_eps, 0.79);
  for (const symbol of ["NEE.PN", "NEE-PN", "NEE.PRN"]) assert.equal(isSearchableTicker(symbol), false);
  assert.equal(isSearchableTicker("NEE"), true);
});

test("reverse splits normalize only raw closes and never create P/E for losses", async t => {
  const store = require("../lib/stockStore.ts");
  const { buildAdjustedPeHistory } = require("../lib/adjustedPe.ts");
  t.mock.method(store, "readAdjustedEps", async () => [
    { filed_on: "2026-11-01", ttm_quarter: "2026-10-31", reported_ttm_eps: 1, adjusted_ttm_eps: 1 },
    { filed_on: "2026-11-13", ttm_quarter: "2026-10-31", reported_ttm_eps: -1, adjusted_ttm_eps: -1 },
  ]);
  const prices = { dates: ["2026-11-11", "2026-11-13", "2026-11-16"], asOf: "2026-11-16",
    closes: [19, 18, 17], rawCloses: [1, 18, 17] };
  for (const rawCloses of [prices.rawCloses, prices.closes]) {
    const history = await buildAdjustedPeHistory("PMCB", Promise.resolve({ ...prices, rawCloses }));
    assert.deepEqual(history.daily.map(day => day.pe), [19, 18, null]);
  }
});
