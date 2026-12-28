import {require} from "./market-runtime.mjs";
import fs from "node:fs";
const {readRiskPrices,readStrongBuysCache}=require("../lib/stockStore.ts");
const {marketBand}=require("../lib/investMarketRisk.ts");
const {listingExchange,isKnownFund}=require("../lib/market.ts");
const screen=await readStrongBuysCache();
const date=screen.computed_at.slice(0,10);
const symbols=[...new Set(screen.rows.map(row=>row.ticker).filter(t=>t&&!isKnownFund(t)))];
const bands={};
const [spy,xic]=await Promise.all(["SPY","XIC"].map(readRiskPrices));
for(let i=0;i<symbols.length;i+=8){
 await Promise.all(symbols.slice(i,i+8).map(async t=>{
 const benchmark=["TSX","TSXV","CSE","Cboe Canada"].includes(listingExchange(t))?xic:spy;
 bands[t]=marketBand(await readRiskPrices(t),benchmark,date);
 }));
}
console.log(date,symbols.length,Object.values(bands).filter(Boolean).length);
fs.writeFileSync("data/invest-price-bands.json",JSON.stringify({date,bands})+"\n");
