import test from "node:test";
import assert from "node:assert/strict";
import { require } from "../scripts/market-runtime.mjs";

const { matchAdvancedEarningsDates } = require("../lib/advancedEarningsDates.ts");
const period = "2026-09-30";
const report = { date: period, filed: "2026-11-05", form: "10-Q" };
const release = { date: "2026-10-14", filed: "2026-10-14", earningsRelease: true, accession: "0000895421-26-000288" };
const match = filings => matchAdvancedEarningsDates("MS", [{ dates: [period] }], filings).dates[period];

test("matches an earnings announcement weeks before the exact quarterly report", () => {
  assert.equal(match([report, release]), release.date);
  assert.equal(match([release]), undefined);
  assert.equal(match([report, release, { ...release, date: "2026-10-12" }]), undefined);
  assert.equal(match([{ ...report, filed: "2027-02-01" }, release]), undefined);
  assert.equal(match([report, { ...release, date: "2026-11-10", filed: "2026-11-10" }]), undefined);
});

test("partial projections retain existing dates and fill supplemental periods in one request", async t => {
  const store = require("../lib/stockStore.ts");
  const edgar = require("../lib/edgar.ts");
  t.mock.method(require("next/cache"), "unstable_cache", fn => fn);
  const { loadAdvancedKpiDates } = require("../lib/advancedKpiProjection.ts");
  const previous = { "2026-06-30": "2026-07-15" };
  t.mock.method(store, "readStockKpiProjection", async () => ({ kpi_revision: 2, kpi_projection: { earningsDates: previous } }));
  const save = t.mock.method(store, "saveStockKpiProjection", async () => true);
  t.mock.method(edgar, "resolveCik", async () => 895421);
  const request = t.mock.method(edgar, "listFinancialFilings", async () => [report, release]);
  const metrics = [{ label: "Total Liabilities", dates: ["2026-06-30", period] }];
  const expected = { ...previous, [period]: release.date };
  assert.deepEqual(await loadAdvancedKpiDates("MS", metrics), expected);
  assert.deepEqual(save.mock.calls[0].arguments, ["MS", 2, { earningsDates: expected }]);
  assert.equal(request.mock.callCount(), 1);
});

test("FactSet uses the announcement date rather than the earlier cover event", () => {
  const dates = matchAdvancedEarningsDates("FDS", [{dates:["2026-11-30"]}], []);
  assert.equal(dates.dates["2026-11-30"],"2026-12-17");
});
