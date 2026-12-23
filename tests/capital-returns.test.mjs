import test from "node:test";
import assert from "node:assert/strict";
import { require } from "../scripts/market-runtime.mjs";
const { normalizedRate, operatingCash, capitalMetrics } = require("../lib/capitalReturns.ts");
const { buildAdjustedEps } = require("../lib/adjustedPe.ts");

const dates = [2020,2021,2022,2023,2024].map(y=>y+"-12-31");
const series = values => new Map(values.map((v,i)=>[dates[i],v]));
test("tax normalization uses lagged fiscal years and rejects missing or negative bases",()=>{
  const income = series([100,100,100,-1,100]);
  const tax = series([20,22,95,0]);
  assert.ok(Math.abs(normalizedRate(dates,2,tax,income,true)-.21)<1e-12);
  assert.equal(normalizedRate(dates,3,tax,income,true),null);
  assert.equal(normalizedRate(dates,4,tax,income,true),null);
  assert.equal(operatingCash(3,100),2);
  assert.equal(operatingCash(1,100),1);
});
test("sector returns use average balances",()=>{
  const balances=series([100,120,140,120,122]);
  const constant=v=>series(dates.map(()=>v));
  const run=financial=>capitalMetrics(dates,true,financial,constant(11),balances,constant(200));
  assert.equal(run(true).roe.values[0],10);
  assert.equal(run(true).roa.values[0],5.5);
  assert.deepEqual(run(false),{});
});
test("annual impairment does not reverse or linger after a share count change",()=>{
  const gaap={},filings=[];
  for(let i=0;i<6;i++){
    const year=i<4?2024:2025, q=i%4;
    const end=year+["-03-31","-06-30","-09-30","-12-31"][q];
    const start=year+["-01-01","-04-01","-07-01","-01-01"][q];
    const shares=i===3?120:100, val=i===3?4:1;
    filings.push({accession:String(i),date:end,filed:end});
    for(const [tag,unit,value] of [["NetIncomeLoss","USD",val*shares],
      ["EarningsPerShareDiluted","USD/shares",val],
      ["WeightedAverageNumberOfDilutedSharesOutstanding","shares",shares],
      ["GoodwillImpairmentLossNetOfTax","USD",i===1||i===3?60:0]]){
      (gaap[tag]??={units:{[unit]:[]}}).units[unit].push({start,end,accn:String(i),filed:end,val:value});
    }
  }
  const rows=buildAdjustedEps("TEST",filings,{cik:1,facts:{"us-gaap":gaap}});
  assert.equal(rows[3].adjusted_ttm_eps,4.5);
  assert.equal(rows[3].reported_ttm_eps,4);
  assert.ok(Math.abs(rows[5].adjusted_ttm_eps-4)<1e-8);
});

test("all supplemental capital charts are finite, ordered and replaced by fresh projections",()=>{
  const data=require("../data/sec-capital-metrics.json");
  const { supplementalCharts }=require("../lib/secSupplement.ts");
  for(const [ticker,metrics] of Object.entries(data)){
    assert.deepEqual(supplementalCharts(ticker,{},false).capitalMetrics,metrics);
    assert.deepEqual(supplementalCharts(ticker,{capitalMetrics:{}},false).capitalMetrics,{});
    for(const series of Object.values(metrics)){
      assert.ok(series.ends.length>=2);
      assert.deepEqual(series.ends,[...new Set(series.ends)].sort());
      assert.equal(series.ends.length,series.values.length);
      assert.ok(series.values.every(Number.isFinite));
    }
  }
});

test("parent returns require a reported minority component and preserve direct values", () => {
  const { parentAmounts } = require("../lib/capitalReturns.ts");
  const result = parentAmounts(series([10]), series([20, 40, 30]), series([3, -2]));
  assert.deepEqual([...result.values()], [10, 42]);
});
