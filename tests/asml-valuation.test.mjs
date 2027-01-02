import test from "node:test";
import assert from "node:assert/strict";
import { require } from "../scripts/market-runtime.mjs";

const { asmlSnapshot, asmlTrailing, asmlFilings, asmlRatios } = require("../lib/asmlFundamentals.ts");
const { prepareValuationReview, canReviewValuation } = require("../lib/valuationReview.ts");
const { displayValues } = require("../lib/displayValuation.ts");
const rows = require("../data/asml-6k.json");
const balance = { shares: 0.3835, debt: 2.238409, cash: 9.157635, sti: 5.36419926 };
const legacy = { balances: { "2026-09-27": balance }, operatingIncome: { ends: ["2026-09-27"], values: [17.3529] } };
const company = asmlSnapshot(legacy);

test("ASML uses four individual 6-K quarters and keeps the legacy trailing series excluded", () => {
  assert.equal(canReviewValuation("ASML", legacy), false);
  assert.equal(canReviewValuation("ASML", company), true);
  assert.equal(asmlTrailing(rows[2].end).fcf, null);
  const { fcf, grossProfit } = asmlTrailing("2026-09-27");
  assert.equal(fcf.toFixed(4), "24.4715");
  assert.equal(grossProfit.toFixed(4), "24.9107");
  const values = displayValues(balance, 1367.67 * balance.shares, fcf, grossProfit);
  assert.equal(values.fcfYield.toFixed(2), "4.67");
  assert.equal(values.evGrossProfit.toFixed(1), "20.6");
  const ratios = asmlRatios(company, null, false);
  const i = ratios.grossMargin.ends.indexOf("2026-09-27");
  assert.equal(ratios.grossMargin.values[i].toFixed(2), "54.33");
  assert.equal(ratios.fcfYield.values.length, 0);
});

test("ASML switches to each new quarter only after the filing date", () => {
  const balances = Object.fromEntries(rows.map(row => [row.end, balance]));
  for (const { date, filed } of asmlFilings.slice(3)) {
    const next = new Date(Date.parse(filed) + 86400000).toISOString().slice(0, 10);
    const prices = { dates: [filed, next], closes: [1367.67, 1367.67], rawCloses: [1367.67, 1367.67], asOf: next };
    const days = prepareValuationReview("ASML", { ...company, balances }, prices).dailyHistory(asmlFilings, true);
    assert.notEqual(days.find(day => day.date === filed)?.point?.quarter, date);
    const point = days.at(-1)?.point;
    assert.equal(point?.quarter, date);
    if (date === "2026-09-27") assert.equal(point.ev_nopat.toFixed(1), "34.9");
  }
});

test("ASML overview uses the backfilled share count and dates ROIC to the filing", () => {
  const { currentMarketCap } = require("../lib/marketCap.ts");
  const { asmlSignalRoic } = require("../lib/asmlFundamentals.ts");
  assert.equal(currentMarketCap("ASML", company, 1367.67).toFixed(2), "524.50");
  assert.equal(currentMarketCap("ASML", asmlSnapshot({balances:{}}), 1367.67), null);
  const balances = Object.fromEntries(rows.map(row => [row.end, balance]));
  const latest = asmlSignalRoic(asmlSnapshot({balances})).at(-1);
  assert.equal(latest.available, rows.at(-1).filed);
  assert.ok(Number.isFinite(latest.value));
});

test("ASML replaces the legacy caution only when the valuation is usable", async t => {
  const store = require("../lib/stockStore.ts");
  const valuation = require("../lib/stockValuationProjection.ts");
  const { loadCurrentStockRatings } = require("../lib/watchlistMetrics.ts");
  const balances = Object.fromEntries(rows.map(row => [row.end, balance]));
  const dates = Array.from({length:2600}, (_,i)=>new Date(Date.UTC(2019,10,18+i)).toISOString().slice(0,10));
  const closes = dates.map(()=>1367.67);
  const prices = {dates, closes, rawCloses:closes, price:1367.67, asOf:dates.at(-1)};
  t.mock.method(store,"hasStockStore",()=>true);
  t.mock.method(store,"readCurrentStockRatings",async()=>[{ticker:"ASML",revision:14,dirty_at:null,rating:{caution:true}}]);
  t.mock.method(store,"readTickers",async()=>[{ticker:"ASML",cik:937966,edgar_snapshot:asmlSnapshot({balances})}]);
  t.mock.method(store,"readPrices",async()=>prices);
  t.mock.method(store,"readRecentPriceHistories",async()=>new Map([["ASML",prices]]));
  t.mock.method(store,"readValuationReviews",async()=>({}));
  const publish = t.mock.method(store,"publishCurrentStockRating",async()=>false);
  const projection = {ev:dates.map(date=>({date,point:{ev_nopat:34.9}})),pe:dates.map(date=>({date,pe:34.8}))};
  t.mock.method(valuation,"loadRatingValuation",async()=>projection);
  const rating = (await loadCurrentStockRatings(["ASML"])).ASML;
  assert.ok(rating.overallValuation);
  assert.ok(Number.isFinite(rating.signalInputs[4]));
  assert.equal(rating.caution,false);
  projection.pe=[];
  const missing = (await loadCurrentStockRatings(["ASML"])).ASML;
  assert.equal(missing.overallValuation,null);
  assert.equal(missing.caution,true);
  assert.equal(publish.mock.callCount(),0);
});

test("ASML timeline uses the discrete quarters and follows recent price changes without the legacy review", async t => {
  const store = require("../lib/stockStore.ts");
  const { computeSignalHistory } = require("../lib/buildSignalHistory.ts");
  const balances = Object.fromEntries(rows.map(row => [row.end, balance]));
  const dates = Array.from({ length: 2900 }, (_, i) => new Date(Date.UTC(2019, 0, i + 1)).toISOString().slice(0, 10));
  const closes = dates.map((_, i) => i >= dates.length - 6 && i % 2 ? 1600 : 900);
  const history = { dates, closes, rawCloses:closes, price:closes.at(-1), asOf:dates.at(-1) };
  t.mock.method(store, "readTicker", async () => ({ ticker:"ASML", cik:937966, edgar_snapshot:asmlSnapshot({balances}) }));
  t.mock.method(store, "readPrices", async () => history);
  t.mock.method(store, "readIndexedFinancialFilings", async () => asmlFilings);
  t.mock.method(store, "readMarketSessions", async () => dates);
  t.mock.method(store, "readCurrentStockRatings", async () => []);
  t.mock.method(store, "readAdjustedEps", async () => rows.map(row => ({
    filed_on:row.filed, ttm_quarter:row.end, adjusted_ttm_eps:39, reported_ttm_eps:39,
  })));
  const legacyRead = t.mock.method(store, "readValuationReview", async () => ({points:[],current:null}));
  const changes = await computeSignalHistory("ASML", 5, []);
  assert.equal(legacyRead.mock.callCount(),0);
  assert.deepEqual(changes.map(c=>c.date), dates.slice(-5).reverse());
  assert.ok(changes.every((c,i) => !i || c.to === changes[i-1].from));
});
