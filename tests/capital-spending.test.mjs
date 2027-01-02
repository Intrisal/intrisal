import assert from "node:assert/strict";
import { resolve } from "node:path";
import test from "node:test";
import { require } from "../scripts/market-runtime.mjs";
import { investingLines, operatingTotal, parseCashFlowPage } from "../scripts/backfill-capital-spending.mjs";

const { statementSpending, trailingFacts } = require(resolve("lib/displayValuation.ts"));
const { currentMarketCap } = require(resolve("lib/marketCap.ts"));
const { withOutstandingShares } = require(resolve("lib/filingRepairs.ts"));

const point = (val, accn = "a") => ({ accn, start: "2025-01-01", end: "2025-12-31", filed: "2026-02-01", form: "10-K", val });

test("capital spending adds every line the statement shows", () => {
  const rows = { A: [point(5), point(9, "b")], B: [point(2)], C: [point(4, "c")] };
  const read = (options) => statementSpending((tag) => rows[tag] ?? [], options).map((p) => [p.accn, p.val]);
  assert.deepEqual(read([["A", "B"]]), [["a", 7]]);
  assert.deepEqual(read([["A", "B?"]]), [["a", 7], ["b", 9]]);
  assert.deepEqual(read([["A", "B?"], ["C"]]), [["a", 7], ["b", 9], ["c", 4]]);
});

test("an acquisition tag is not taken for capital spending", () => {
  const usd = (val) => ({ units: { USD: [point(val)] } });
  const facts = { facts: { "us-gaap": { NetCashProvidedByUsedInOperatingActivities: usd(6944e6),
    PaymentsToAcquireProductiveAssets: usd(3453e6), PaymentsForConstructionInProcess: usd(8453e6), PaymentsForNuclearFuel: usd(130e6) } } };
  const fcf = trailingFacts(facts, ["PaymentsToAcquireProductiveAssets"], "AEP")("2025-12-31", "2026-03-01").fcf;
  assert.ok(Math.abs(fcf - (6944 - 8453 - 130) / 1000) < 1e-9);
});

test("cash-flow pages use the longest period and the page's units", () => {
  const page = `<table><tr><th colspan="1">Statements of Cash Flows - USD ($) $ in Millions</th><th colspan="2">3 Months Ended</th><th colspan="2">9 Months Ended</th></tr>
    <tr><th>Sep. 30, 2026</th></tr>
    <tr><td><a onclick="top.Show.showAR( this, 'defref_us-gaap_X', window )">Capital expenditures</a></td><td>(1)</td><td>(2)</td><td>(1,234.5)</td><td>(4)</td></tr></table>`;
  assert.deepEqual(parseCashFlowPage(page).lines.at(-1), { label: "Capital expenditures", tag: "X", value: -1234.5e6 });
  assert.equal(parseCashFlowPage(page.replace("Cash Flows", "Cash Flows (Parenthetical)")), null);
});

test("issued shares are replaced only when the covers around the quarter agree", () => {
  const filing = { ticker: "IP", balances: { "2026-06-30": { shares: 0.627, cash: 1, debt: 1 } } };
  const shares = (covers, ticker = "IP") => withOutstandingShares({ ...filing, ticker }, covers).balances["2026-06-30"].shares;
  assert.equal(shares([["2026-04-30", 529e6], ["2026-07-31", 530e6]]), 0.53);
  assert.equal(shares([["2026-04-30", 400e6], ["2026-07-31", 530e6]]), 0.627);
  assert.equal(shares([["2026-04-30", 529e6], ["2026-07-31", 530e6]], "OTHER"), 0.627);
});

test("a combined report is read only for the parent", () => {
  const line = (label, value) => ({ label, value });
  const lines = [line("Net cash provided by operating activities", 10), line("Cash flows from investing activities", null), line("Capital expenditures", -4),
    line("Net cash used in investing activities", -5), line("Net cash provided by operating activities", 7), line("Capital expenditures", -3), line("Net cash used in investing activities", -3)];
  assert.deepEqual(investingLines(lines, 10).filter((item) => item.value != null).map((item) => item.value), [-4]);
  assert.equal(investingLines(lines, 99), null);
});

test("the operating total includes discontinued operations", () => {
  const total = (rows) => operatingTotal(rows.map(([label, value]) => ({ label, value })));
  const continuing = ["Net cash provided by operating activities from continuing operations", 10];
  const discontinued = ["Net cash used in operating activities from discontinued operations", -2];
  assert.equal(total([continuing, discontinued]), 8);
  assert.equal(total([continuing, discontinued, ["Net cash provided by operating activities", 8]]), 8);
  assert.equal(total([continuing, ["Net cash used in operating activities", -2]]), 8);
  assert.equal(total([["Net cash provided by operations", 5]]), 5);
});

test("separately filed software costs count as capital spending", () => {
  const usd = (val) => ({ units: { USD: [point(val)] } });
  const facts = { facts: { "us-gaap": { NetCashProvidedByUsedInOperatingActivities: usd(2608e6),
    PaymentsToAcquirePropertyPlantAndEquipment: usd(154e6), PaymentsForSoftware: usd(835e6) } } };
  const fcf = trailingFacts(facts, ["PaymentsToAcquirePropertyPlantAndEquipment"], "FIS")("2025-12-31", "2026-03-01").fcf;
  assert.ok(Math.abs(fcf - 1.619) < 1e-9);
});

test("market cap applies a split made after the filed share count", () => {
  const filing = { revenue: { ends: ["2026-10-02"], values: [1] }, balances: {}, sharesOutstandingBillions: 0.1423, sharesOutstandingAsOf: "2026-11-02" };
  const cap = (day) => currentMarketCap("SNDK", filing, 100, Date.parse(day));
  assert.ok(Math.abs(cap("2026-11-19") - 14.23) < 1e-9);
  assert.ok(Math.abs(cap("2026-11-21") - 113.84) < 1e-9);
  assert.ok(Math.abs(currentMarketCap("SNDK", { ...filing, sharesOutstandingAsOf: "2026-12-01" }, 100, Date.parse("2026-12-02")) - 14.23) < 1e-9);
});
