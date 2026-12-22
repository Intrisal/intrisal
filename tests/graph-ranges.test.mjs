import test from "node:test";
import assert from "node:assert/strict";
import { require } from "../scripts/market-runtime.mjs";
const { graphRanges, valuationRanges, STOCK_RANGE_OPTIONS } = require("../lib/chartRanges.ts");

test("stock graph uses one of MAX and 10Y for previews and expanded history", () => {
  const recent = ["2025-01-02","2026-10-01","2026-12-22"];
  for (const [first, longest] of [
    ["2016-11-28","10Y"], // META
    ["2016-12-22","10Y"],
    ["2016-12-23","MAX"],
    ["2020-12-09","MAX"], // DASH
  ]) {
    const full = graphRanges([first,...recent], STOCK_RANGE_OPTIONS, true);
    const preview = graphRanges(recent, STOCK_RANGE_OPTIONS, true, first);
    for (const { options } of [full, preview]) {
      assert.deepEqual(options.filter(p => p === "MAX" || p === "10Y"), [longest]);
    }
    assert.equal(full.ranges.at(-1).range,longest);
    if (first==="2016-11-28") assert.equal(full.ranges.at(-1).start,1);
  }
  assert.deepEqual(graphRanges([], STOCK_RANGE_OPTIONS, true).options,[]);
  assert.ok(graphRanges(["2015-01-01",...recent], STOCK_RANGE_OPTIONS, false).options.includes("MAX"));
});

test("valuation charts and historical ranges stop at ten calendar years", () => {
  const dates = ["2016-12-19","2016-12-23","2021-12-22","2026-10-01","2026-12-22"];
  for (const daily of [true,false]) {
    for (const interrupted of [true,false]) {
      for (const [first,range,start] of [
        ["2016-12-19","10Y",1],["2016-12-22","10Y",0],["2016-12-23","MAX",0],
      ]) {
        const ranges = valuationRanges([first,...dates.slice(first==="2016-12-23"?2:1)],daily,interrupted);
        assert.deepEqual(ranges.filter(r => ["10Y","MAX"].includes(r.range)), [{range,start}]);
      }
    }
  }
  assert.deepEqual(valuationRanges([],true,false),[]);
  assert.equal(valuationRanges(dates.slice(2),true,false).at(-1).range,"MAX");
});
