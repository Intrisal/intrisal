import test from "node:test";
import assert from "node:assert/strict";
import { require } from "../scripts/market-runtime.mjs";
import { boardSeries, parseBoardHistory } from "../lib/boardExchangeRates.mjs";
const { annualForeignInputs, quarterlyForeignInputs, foreignDailyHistory, FOREIGN_VALUATIONS } = require("../lib/foreignValuation.ts");
const { overallValuationGap, overallValuationSide, valuationDisplayStatus } = require("../lib/valuationSignal.ts");
const { loadUsdSpotRates } = require("../lib/fundamentalsFx.ts");

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);
const profile = { cik: 1, currency: "EUR", frequency: "annual", ratio: [{ from: "", shares: 2 }], source: "" };
const amounts = { ProfitLossFromOperatingActivities: 10e9, IncomeTaxExpenseContinuingOperations: 2e9, ProfitLossBeforeTax: 8e9,
  CashAndCashEquivalents: 3e9, Borrowings: 13e9, WeightedAverageShares: 4e9 };
const instants = /Borrowings|^Cash/;
function report(facts, year, filed, values = amounts, form = "20-F", months = "-12-31") {
  for (const [tag, val] of Object.entries(values)) {
    const unit = tag === "WeightedAverageShares" ? "shares" : "EUR";
    const points = ((facts[tag] ??= { units: {} }).units[unit] ??= []);
    points.push({ end: year + months, val, form, filed, accn: `${filed}-${form}`, ...(instants.test(tag) ? {} : { start: year + "-01-01" }) });
  }
  return facts;
}
const inputs = (facts, custom = profile) => annualForeignInputs({ cik: 1, facts: { "ifrs-full": facts } }, custom);
const history = (dates, closes) => ({ dates, closes, rawCloses: closes, asOf: dates.at(-1), price: closes.at(-1) });
const row = (end, available, extra = {}) => ({ end, available, operatingIncome: 10, tax: 2, pretax: 8, cash: 3, debt: 13, shares: 2, ...extra });

test("the 70/30 blend weights both gaps and never fills in a missing one", () => {
  near(overallValuationGap(20, -10).gap, 11);
  near(overallValuationGap(-20, 10).gap, -11);
  assert.equal(overallValuationGap(20, -10).side, "above");
  assert.equal(overallValuationGap(10, 10).side, "fair");
  assert.equal(overallValuationGap(-10, -10).side, "fair");
  assert.equal(overallValuationSide(20, null), null);
  assert.equal(overallValuationSide(null, 20), null);
  assert.equal(overallValuationSide(NaN, 20), null);
  assert.equal(valuationDisplayStatus(20, null).label, "Limited coverage");
  assert.equal(valuationDisplayStatus(20, -20).label, "Mixed");
});

test("annual inputs keep the originally filed figures and the ADS share basis", () => {
  const facts = report({}, "2023", "2024-03-01");
  // A later report restates 2023 as a comparative.
  facts.ProfitLossFromOperatingActivities.units.EUR.push({ start: "2023-01-01", end: "2023-12-31", val: 99e9, form: "20-F", filed: "2025-03-01", accn: "2025-03-01-20-F" });
  report(facts, "2024", "2025-03-01", { ...amounts, ProfitLossFromOperatingActivities: 12e9 });
  const result = inputs(facts);
  assert.deepEqual(result.map(({ end, available, operatingIncome, shares }) => [end, available, operatingIncome, shares]),
    [["2023-12-31", "2024-03-01", 10, 2], ["2024-12-31", "2025-03-01", 12, 2]]);
});

test("interim reports never enter the annual series and missing amounts stay missing", () => {
  const facts = report({}, "2024", "2024-08-01", amounts, "6-K", "-06-30");
  assert.deepEqual(inputs(facts), []);
  const { CashAndCashEquivalents, ...partial } = amounts;
  assert.equal(inputs(report({}, "2024", "2025-03-01", partial))[0].cash, null);
  const conflicting = report({}, "2024", "2025-03-01");
  conflicting.CashAndCashEquivalents.units.EUR.push({ ...conflicting.CashAndCashEquivalents.units.EUR[0], val: 4e9 });
  assert.equal(inputs(conflicting)[0].cash, null);
});

test("debt needs a complete total, not net debt or one component", () => {
  const debt = values => inputs(report({}, "2024", "2025-03-01", { ...amounts, ...values }))[0].debt;
  assert.equal(debt({}), 13);
  assert.equal(debt({ Borrowings: 13.1e9, LongtermBorrowings: 14.6e9 }), null);
  const { Borrowings, ...none } = amounts;
  assert.equal(inputs(report({}, "2024", "2025-03-01", { ...none, LongtermBorrowings: 9e9 }))[0].debt, null);
  assert.equal(inputs(report({}, "2024", "2025-03-01", { ...none, LongtermBorrowings: 9e9,
    CurrentBorrowingsAndCurrentPortionOfNoncurrentBorrowings: 2e9 }))[0].debt, 11);
});

test("Toyota's ADS ratio change and a reported split keep one listed-share basis", () => {
  const ratio = [{ from: "", shares: 2 }, { from: "2021-10-01", shares: 10 }];
  const facts = report(report({}, "2020", "2021-03-01", { ...amounts, WeightedAverageShares: 2.8e9 }), "2021", "2022-03-01",
    { ...amounts, WeightedAverageShares: 14e9 });
  for (const { shares } of inputs(facts, { ...profile, ratio })) near(shares, 1.4);
  const split = report(report({}, "2022", "2023-02-01", { ...amounts, WeightedAverageShares: 2e9 }), "2023", "2024-02-01");
  assert.deepEqual(inputs(split, { ...profile, ratio: [{ from: "", shares: 1 }], splits: [{ date: "2023-09-20", factor: 2 }] })
    .map(({ shares }) => shares), [4, 4]);
});

test("the multiple uses one currency and starts at the close after filing", () => {
  const daily = foreignDailyHistory([row("2024-12-31", "2025-03-03")], history(["2025-03-03", "2025-03-04", "2025-03-05"], [50, 60, 66]),
    () => 1.2, { annual: true });
  // EV: 60 / 1.2 * 2 + 13 - 3 = 110. NOPAT: 10 * (1 - 2/8) = 7.5.
  assert.deepEqual(daily.map(({ date }) => date), ["2025-03-04", "2025-03-05"]);
  near(daily[0].point.ev, 110);
  near(daily[0].point.nopat, 7.5);
  near(daily[0].point.ev_nopat, 110 / 7.5);
});

test("unusable periods explain themselves instead of returning a value", () => {
  const reason = (extra, rate = () => 1, date = "2025-03-04") => foreignDailyHistory([row("2024-12-31", "2025-03-03", extra)],
    history([date], [60]), rate, { annual: true })[0].reason;
  assert.equal(reason({ debt: null }), "missing debt");
  assert.equal(reason({ cash: null }), "missing cash");
  assert.equal(reason({ shares: null }), "missing usable shares");
  assert.equal(reason({ pretax: null }), "missing tax rate");
  assert.equal(reason({ operatingIncome: -1 }), "nonpositive NOPAT");
  assert.equal(reason({ operatingIncome: 0.01 }), "near-zero NOPAT");
  assert.equal(reason({}, () => null), "missing exchange rate");
  assert.equal(reason({}, () => 1, "2026-06-01"), "outdated financial filing");
  const jump = foreignDailyHistory([row("2023-12-31", "2024-03-01"), row("2024-12-31", "2025-03-03", { shares: 4 })],
    history(["2025-03-04"], [60]), () => 1, { annual: true });
  assert.equal(jump[0].reason, "unverified share count");
});

test("quarterly results need four consecutive quarters and ignore 6-K dates", () => {
  const ends = ["2024-03-31", "2024-06-30", "2024-09-30", "2024-12-31"];
  const series = value => ({ ends, values: ends.map(() => value) });
  const edgar = { operatingIncome: series(2.5), tax: series(0.5), pretax: series(2),
    balances: Object.fromEntries(ends.map(end => [end, { cash: 3, debt: 13, debtStatus: "reported", shares: 2 }])) };
  const quarterly = { ...profile, frequency: "quarterly" };
  const filings = ends.flatMap(date => [{ date, filed: date.slice(0, 8) + "31x", form: "6-K" }, { date, filed: "2025-02-10", form: "10-Q" }]);
  assert.deepEqual(quarterlyForeignInputs(edgar, quarterly, filings).map(({ available }) => available), Array(4).fill("2025-02-10"));
  const delayed = quarterlyForeignInputs(edgar, { ...quarterly, availableAfterDays: 45 }, []);
  assert.equal(delayed.at(-1).available, "2025-02-14");
  const run = rows => foreignDailyHistory(rows, history(["2025-02-18"], [60]), () => 1, { annual: false })[0];
  near(run(delayed).point.ev_nopat, 130 / 7.5);
  assert.equal(run(delayed.filter((_, index) => index !== 1)).reason, "nonconsecutive operating quarters");
});

test("H.10 parsing checks the currency and skips days without a rate", () => {
  const page = title => `<table title="Historical Rates for the ${title} "><tr><th id="r1" headers="a1"> 3-JAN-00 </th>
    <td headers="a2 a1 r1">   1.4465  </td></tr><tr><th> 4-JAN-00 </th><td>  ND </td></tr><tr><th>18-DEC-26</th><td>1.4418</td></tr>`;
  assert.deepEqual(parseBoardHistory(page("Canadian Dollar"), "CAD"), [["2000-01-03", 1.4465], ["2026-12-18", 1.4418]]);
  assert.throws(() => parseBoardHistory(page("Japanese Yen"), "CAD"));
});

test("spot rates use the correct quote direction and the last published day", async () => {
  const cad = await loadUsdSpotRates("CAD", "2026-11-20"), eur = await loadUsdSpotRates("EUR", "2026-11-20");
  near(cad("2026-11-20"), 1 / 1.4323);
  near(eur("2026-11-20"), 1.0981);
  near(cad("2026-11-22"), 1 / 1.4323);
  assert.equal(cad("1999-12-31"), null);
});

test("every covered issuer has a sourced ratio and a supported currency", () => {
  for (const [ticker, { cik, currency, ratio, source }] of Object.entries(FOREIGN_VALUATIONS)) {
    assert.ok(source.startsWith(`https://www.sec.gov/Archives/edgar/data/${cik}/`), ticker);
    assert.ok(ratio.every(({ shares }) => shares > 0) && ratio[0].from === "", ticker);
    assert.ok(currency === "USD" || boardSeries[currency], ticker);
  }
});
