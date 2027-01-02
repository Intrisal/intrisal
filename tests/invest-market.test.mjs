import test from "node:test";
import assert from "node:assert/strict";
import { require } from "../scripts/market-runtime.mjs";
const {priceBand,marketBand,marketMetrics}=require("../lib/investMarketRisk.ts");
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
test("beta is shown for stocks that loosely track the market, but not for corrupt prices",()=>{
  const noise=(i,seed)=>{const v=Math.sin(i*12.9898+seed)*43758.5453;return v-Math.floor(v)-.5};
  let market=100,stock=100;
  const index=[],prices=[];
  for(let i=0;i<1000;i++){
    const date=new Date(Date.UTC(2020,0,1+i)).toISOString().slice(0,10),move=noise(i,1)*.02;
    index.push({date,adjusted_close:market*=1+move});
    prices.push({date,adjusted_close:stock*=1+.5*move+noise(i,2)*.05});
  }
  const end=prices.at(-1).date;
  const loose=marketMetrics(prices,index,end);
  assert.ok(Math.abs(loose.beta-.5)<.5,`beta ${loose.beta}`);
  // The weak fit still leaves beta out of the Invest band.
  assert.equal(loose.band,marketBand(prices,[],end));
  assert.ok(Math.abs(marketMetrics(index,index,end).beta-1)<1e-9);
  assert.equal(marketMetrics(prices,[],end).beta,null);
  // 2022-05-01 is a Sunday, the last close of its week.
  const corrupt=prices.map(row=>row.date==="2022-05-01"?{...row,adjusted_close:row.adjusted_close*46}:row);
  assert.equal(marketMetrics(corrupt,index,end).beta,null);
});
