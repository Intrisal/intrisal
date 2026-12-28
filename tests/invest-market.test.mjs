import test from "node:test";
import assert from "node:assert/strict";
import { require } from "../scripts/market-runtime.mjs";
const {priceBand,marketBand}=require("../lib/investMarketRisk.ts");
test("Invest price bands and Steady gates",()=>{
  assert.equal(priceBand(.16,.21,.7),1);
  assert.equal(priceBand(.17,.22,.95),1);
  assert.equal(priceBand(.27,.34,.7),2);
  assert.equal(priceBand(.39,.48,.7),3);
  assert.equal(priceBand(.46,.56,null),4);
  assert.equal(priceBand(.2,.15,.5),2);
  assert.equal(priceBand(.1,.25,.5),2);
});
test("Invest uses adjusted history available on the evaluation date",()=>{
  const prices=Array.from({length:800},(_,i)=>({date:new Date(Date.UTC(2020,0,1+i)).toISOString().slice(0,10),adjusted_close:100+Math.sin(i)}));
  const end=prices.at(-1).date;
  assert.equal(marketBand(prices,prices,end),1);
  assert.equal(marketBand(prices.slice(-400),prices,end),null);
  assert.equal(marketBand([...prices,{date:"2022-04-01",adjusted_close:1}],[],end),1);
});
