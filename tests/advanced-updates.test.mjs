import test from "node:test";
import assert from "node:assert/strict";
import { require } from "../scripts/market-runtime.mjs";

const { advancedFactRows, comparativeRows, mercadoReleaseRows, reportedFlowRows } = require("../lib/advancedUpdates.ts");
const { historicalMetrics, withSupplementalMetrics } = require("../lib/secAdvanced.ts");

const accn = "0000000001-30-000001";
const point = { accn, val: 2500000000, filed: "2030-05-05", end: "2030-03-31", form: "10-Q" };
const facts = (tag, points) => ({ cik: 1, facts: { "us-gaap": { [tag]: { units: { USD: points } } } } });

test("SEC balances deduplicate, exclude durations and stale comparisons, preserve history", () => {
  const rows = advancedFactRows("UBER", facts("Assets", [point, point, { ...point, start: "2030-01-01" },
    { ...point, end: "2029-03-31" }]));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].value, 2.5);
  const history = historicalMetrics("UBER").find(m => m.label === "Total Assets");
  const stored = { ...history, dates: [history.dates.at(-1), point.end], values: [42, 2.5],
    sources: [history.sources.at(-1), { url: rows[0].source_url, release: false }] };
  const merged = withSupplementalMetrics("UBER", [stored])[0];
  assert.deepEqual(merged.dates, [...history.dates, point.end]);
  assert.deepEqual(merged.values.slice(-2), [42, 2.5]);
  assert.equal(merged.sources.length, merged.dates.length);
  assert.deepEqual(advancedFactRows("MKC", facts("OperatingLeaseLiabilityNoncurrent", [point])), []);
});

test("MELI reads the standalone quarter and rejects ambiguous year columns", () => {
  const html = "Nine Months Ended September 30, Three Months Ended September 30, (IN MILLIONS, except %) (1) 2026 2025 2026 2025 Fintech monthly active users 93 72 93 72 Unique active buyers 128 107 94 77 Gross merchandise volume 63,694 45,131 22,818 16,543 Number of items sold 2,384 1,677 867 635 Total payment volume 296,939 194,129 108,801 71,224 Acquiring total payment volume 188,351 132,394 68,279 47,712 Total payment transactions 15,477 10,964 5,656 4,013 NIMAL";
  const rows = mercadoReleaseRows(html, "2026-11-03", "source");
  assert.equal(rows.length, 7);
  for (const row of rows) {
    const metric = historicalMetrics("MELI").find(m => m.label === row.metric_name);
    assert.equal(row.value, metric.values[metric.dates.indexOf(row.period_end)]);
  }
  assert.deepEqual(mercadoReleaseRows(html.replace("2026", "2024"), "2026-11-03", "source"), []);
});

test("comparative matches require the correct prior period, value and quarter", () => {
  const html = "<table><tr><th>Three Months Ended March 31, 2030 March 31, 2029</th></tr><tr><td>MAPCs</td><td>200</td><td>150</td></tr></table>";
  const history = [{ label: "Monthly Active Platform Consumers", dates: ["2029-03-31"], values: [0.15], unit: "peopleBillions", currency: null }];
  const parse = body => comparativeRows("UBER", body, point.filed, "source", history);
  assert.equal(parse(html)[0].value, 0.2);
  assert.deepEqual(parse(html.replace("150","151")), []);
  assert.deepEqual(parse(html.replace("Three","Six")), []);
  assert.deepEqual(parse(html + html.replace("200","201")), []);
});

test("net interest income excludes year-to-date totals", () => {
  const history = [{ label: "Net Interest Income", dates: ["2029-03-31"], values: [2], unit: "billions", currency: "USD" }];
  const rows = reportedFlowRows("BAC", facts("InterestIncomeExpenseNet", [
    { ...point, start: "2029-01-01", end: "2029-03-31", val: 2e9 },
    { ...point, start: "2029-07-01", val: 9e9 }, { ...point, start: "2030-01-01" },
  ]), { date: point.end, accession: accn }, history);
  assert.equal(rows[0].value, 2.5);
});

test("the scheduled catch-up visits the whole universe even with an empty live feed", () => {
  const { advancedRotation } = require("../lib/advancedUpdates.ts");
  const stocks = Array.from({ length: 599 }, (_, index) => index);
  const seen = new Set();
  for (let hour = 0; hour < 24; hour++) {
    if (hour >= 4 && hour < 10) continue;
    for (let minute = 2; minute < 60; minute += 5) {
      for (const ticker of advancedRotation(stocks, Date.UTC(2030, 0, 1, hour, minute))) seen.add(ticker);
    }
  }
  assert.equal(seen.size, stocks.length);
});

test("balance releases match prior reported amounts, dates and units before updating", () => {
  const html = '<table><tr><th>Consolidated Balance Sheets (in millions) 11&#47;30&#47;2026 11&#47;30&#47;2025 Change</th></tr>' +
    '<tr><td>Cash and equivalents</td><td>5,623</td><td>6,974</td><td>-19</td><td>%</td></tr>' +
    '<tr><td>Total assets</td></tr><tr><td>Total liabilities and equity</td></tr></table>';
  const parse = body => comparativeRows("NKE", body, "2026-12-17", "source", historicalMetrics("NKE"));
  assert.equal(parse(html)[0].value, 5.623);
  assert.deepEqual(parse(html.replace("6,974","6,975")), []);
  assert.deepEqual(parse(html.replace("millions","thousands")), []);
  assert.deepEqual(parse(html.replace("2026","2027")), []);
});

test("reported-only financials have aligned histories and comparable EPS", () => {
  const reports = require("../data/sec-reported-charts.json");
  assert.equal(Object.keys(reports).length, 15);
  for (const report of Object.values(reports)) {
    assert.ok(report.series.length);
    for (const metric of report.series) {
      assert.equal(metric.dates.at(-1),report.end);
      assert.equal(metric.dates.length,metric.values.length);
      assert.ok(metric.values.length >= 2 && metric.values.every(Number.isFinite));
      assert.equal(metric.accessions.length,metric.values.length);
      if (metric.perShare) assert.equal(new Set(metric.accessions).size,1);
    }
  }
});

test("Advanced hides selected balances for both annual and quarterly reports", () => {
  const { advancedMetricOptions } = require("../lib/companyKpiMetrics.ts");
  const labels = ["Total Assets", "Accounts Receivable", "Inventory", "Goodwill", "Trade and Other Current Receivables"];
  const sample = historicalMetrics("NKE")[0];
  const metrics = [...labels, ...labels.map(label => label + " (Annual)"), "Cash and Cash Equivalents"];
  assert.deepEqual(advancedMetricOptions("NKE", metrics.map(label => ({...sample,label}))).map(m => m.label), ["Cash and Cash Equivalents"]);
});
