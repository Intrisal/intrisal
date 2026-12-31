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
const original=fs.readFileSync("../rsi-portfolios.csv","utf8").trim().split(/\r?\n/).slice(1).map(l=>l.split(",").at(-1).split(" "));
const fresh=fs.readFileSync("../rsi-delay.csv","utf8").trim().split(/\r?\n/).filter(l=>l.startsWith("2017-21,")&&l.includes(",Strong,")).map(l=>l.split(",").at(-1).split(" "));
const cache=new Map();
async function run(t){
 const a=await mod.exports.computeSignalHistory(t);
 if(!a.dates||a.isFund)return [];
 const old=[],hot=[],dip=[];
 let prev=null;
 stockSignalSeries(a,(i,f)=>{
 const s=old[i]=signalWithRiskOutlook(signalFromAverages(...f.slice(0,5),29),riskRuleAsOf(a.businessRiskHistory,a.dates[i]));
 const r=f[5];
 hot[i]=signalWithRiskOutlook(signalFromAverages(...f),riskRuleAsOf(a.businessRiskHistory,a.dates[i]));
 dip[i]=s==="Buy" && f[4]>=15 && f[0]>=5 && f[3]==="below" && prev!=null && prev<30 && r>=30 && r<=70 && !riskRuleAsOf(a.businessRiskHistory,a.dates[i]) ? "Strong Buy":s;
 prev=r;
 });
 return [['2022-01-03','2026-12-24'],['2017-01-03','2021-12-31']].map(([first,last])=>{
 const start=a.dates.indexOf(first),end=a.dates.indexOf(last);
 if(start<1||end<=start)return null;
 return [false,true].flatMap(broad=>[old,hot,dip].map(series=>{
 let cash=1,shares=0;
 const path=[];
 for(let i=start;i<=end;i++){
 const s=series[i-1],p=a.closes[i];
 if((s==='Strong Buy'||broad&&s==='Buy')&&cash){shares=cash/p;cash=0}
 if(s==='Sell'&&shares){cash=shares*p;shares=0}
 path.push(cash+shares*p)
 }
 return new Map(a.dates.slice(start,end+1).map((date,i)=>[date,path[i]]))
 }))
 })
}
const lines=['Period,Portfolio,Size,Entry,Original %,Strict cap %,Recovery wait %,Original drawdown %,Strict drawdown %,Recovery drawdown %,Stocks'];
for(const [period,groups] of [original,fresh].entries()){
 while(true){
 const jobs=[...new Set(groups.flat())].filter(t=>!cache.has(t));
 if(!jobs.length)break;
 for(let i=0;i<jobs.length;i+=10){
 await Promise.all(jobs.slice(i,i+10).map(async t=>cache.set(t,await run(t))));
 if(i%80===0)console.log(period,i,jobs.length)
 }
 for(const g of groups){
 const bad=g.filter(t=>!cache.get(t)[period]);
 if(!period&&bad.length)throw Error(bad.join());
 const replacements=draw(pool.filter(t=>!g.includes(t)&&(!cache.has(t)||cache.get(t)[period])),bad.length);
 for(const t of bad)g[g.indexOf(t)]=replacements.pop()
 }
 }
 for(const b of [0,3]){
 const rows=groups.map((g,i)=>{
 const paths=g.map(t=>cache.get(t)[period]);
 const dates=[...new Set(paths.flatMap(p=>[...p[0].keys()]))].sort();
 const data=[b,b+1,b+2].map(k=>{
 let peak=1,dd=0,v=1;
 const last=paths.map(()=>1);
 for(const date of dates){
 v=paths.reduce((s,p,i)=>s+(last[i]=p[k].get(date)??last[i]),0)/g.length;
 peak=Math.max(peak,v);dd=Math.min(dd,v/peak-1)
 }
 return [(v-1)*100,dd*100]
 });
 const row=[...data.map(d=>d[0]),...data.map(d=>d[1])];
 lines.push([period?'2017-21':'2022-26',i+1,g.length,b?'Broad':'Strong',...row.map(v=>v.toFixed(5)),g.join(' ')].join(','));
 return row
 });
 console.log(period,b,rows[0].map((_,k)=>rows.reduce((s,r)=>s+r[k],0)/20),[1,2].map(k=>[rows.filter(r=>r[k]>r[0]+1e-8).length,rows.filter(r=>r[k]<r[0]-1e-8).length]))
 fs.writeFileSync('../rsi-recovery.csv',lines.join('\n'))
 }
}


