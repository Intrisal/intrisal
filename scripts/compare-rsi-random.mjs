import {require as load} from "./market-runtime.mjs";
import fs from "node:fs";
import ts from "typescript";
import {randomInt} from "node:crypto";
const build=fs.readFileSync("lib/buildSignalHistory.ts","utf8").replace("return recentSignalChanges({","return ({").replace("}, limit);","});");
const mod={exports:{}};
new Function("exports","require",ts.transpile(build,{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2023}))(mod.exports,n=>load(n.replace("@/","../")));
const {stockSignalSeries,riskRuleAsOf}=load("../lib/signalHistory.ts");
const {signalFromAverages,signalWithRiskOutlook}=load("../lib/stockSignal.ts");
const {isKnownFund}=load("../lib/market.ts");
const pool=[...new Set(await load("../lib/stockStore.ts").listSignalHistoryTickers())].filter(t=>!isKnownFund(t));
function draw(list,n){
 const copy=list.slice();
 return Array.from({length:n},()=>copy.splice(randomInt(copy.length),1)[0]);
}
const groups=Array.from({length:20},(_,i)=>draw(pool,randomInt(5+Math.floor(i*46/20),5+Math.floor((i+1)*46/20))));
async function run(t){
 const a=await mod.exports.computeSignalHistory(t);
 if(!a.dates||a.isFund)return null;
 const start=a.dates.indexOf("2022-01-03"),end=a.dates.indexOf("2026-12-24");
 if(start<1||end<start)return null;
 const old=[];
 const fresh=stockSignalSeries(a,(i,f)=>old[i]=signalWithRiskOutlook(signalFromAverages(...f.slice(0,5),29),riskRuleAsOf(a.businessRiskHistory,a.dates[i])));
 return [false,true].flatMap(broad=>[old,fresh].map(series=>{
 let cash=10000,shares=0;
 for(let i=start;i<=end;i++){
 const s=series[i-1];
 if((s==="Strong Buy"||broad&&s==="Buy")&&cash){shares=cash/a.closes[i];cash=0}
 if(s==="Sell"&&shares){cash=shares*a.closes[i];shares=0}
 }
 return (cash+shares*a.closes[end])/100-100
 }))
}
const results=new Map();
let excluded=0;
while(true){
const jobs=[...new Set(groups.flat())].filter(t=>!results.has(t));
if(!jobs.length)break;
for(let i=0;i<jobs.length;i+=6){
 await Promise.all(jobs.slice(i,i+6).map(async t=>results.set(t,await run(t))));
 if(i%60===0)console.log(i,jobs.length)
}
for(const g of groups){
 const missing=g.filter(t=>!results.get(t));
 excluded+=missing.length;
 const replacements=draw(pool.filter(t=>!g.includes(t)&&(!results.has(t)||results.get(t))),missing.length);
 for(const t of missing)g[g.indexOf(t)]=replacements.pop();
}
}
const rows=groups.map((g,i)=>[i+1,g.length,...[0,1,2,3].map(k=>g.reduce((v,t)=>v+results.get(t)[k],0)/g.length)]);
fs.writeFileSync("../rsi-portfolios.csv",["Portfolio,Size,Old strong %,New strong %,Old broad %,New broad %,Tickers",...rows.map((r,i)=>r.map(x=>+x.toFixed(4)).join(",")+","+groups[i].join(" "))].join("\n"));
console.log(excluded,new Set(groups.flat()).size);
for(const k of [2,4])console.log([k,k+1].map(j=>rows.reduce((s,r)=>s+r[j],0)/20),rows.filter(r=>r[k+1]>r[k]+1e-8).length,rows.filter(r=>r[k+1]<r[k]-1e-8).length);
console.log(rows.map(r=>r.map(x=>+x.toFixed(2)).join(" ")).join("\n"))
