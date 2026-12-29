import {require as l} from './market-runtime.mjs';
import fs from 'node:fs';
const s=l('../lib/stockStore.ts'),m=l('../lib/market.ts'),e=l('../lib/edgar.ts');
const all=(await s.listSignalHistoryTickers()).filter(t=>!m.isKnownFund(t));
const rows=[];
for(let i=0;i<all.length;i+=40){
for(const {ticker:t,cik,edgar_snapshot:a} of await s.readTickers(all.slice(i,i+40))){
const file='.cache/sec-facts/CIK'+String(a?.cik??cik).padStart(10,'0')+'.json';
const end=a?.revenue?.ends?.at(-1);
let status=!end?'no period':!fs.existsSync(file)?'uncached':'pending';
if(status==='pending')try{
const facts=JSON.parse(fs.readFileSync(file,'utf8')).body;
const x=await e.loadFundamentalRatios(t,a.reportingCurrency??'USD',true,a.periodFrequency==='annual',null,false,false,true,0,facts,a.revenue,a.balances);
status=x.capexIntensity.ends.includes(end)?'current':x.capexIntensity.ends.length?'older':'none'
}catch{status='error'}
rows.push([t,end,status])
}}
console.log(all.length,rows.length,Object.fromEntries([...new Set(rows.map(r=>r[2]))].map(k=>[k,rows.filter(r=>r[2]===k).length])));
fs.writeFileSync('../capex-check.csv',['Ticker,Period,Status',...rows.map(r=>r.join(','))].join('\n'))
const audit=[];
const queue=rows.slice();
await Promise.all(Array.from({length:8},async()=>{
while(queue.length){
 const [t,end,status]=queue.pop();
 try{
 const p=await s.readFundamentalProjection(t,"charts,quarterly_charts,quarterly_currency,latest_period");
 const last=p?.charts?.capexIntensity?.ends?.at(-1);
 audit.push([t,end,status,p?.latest_period,last,!p?.charts?"no stored chart":!last?"empty":last===p.latest_period?"current":status==="current"&&end===p.latest_period?"recoverable":"different date"])
 }catch{audit.push([t,end,status,"","","error"])}
}
}));
console.log(Object.fromEntries([...new Set(audit.map(r=>r[5]))].map(k=>[k,audit.filter(r=>r[5]===k).length])),audit.filter(r=>r[0]==="FTNT"));
fs.writeFileSync("../capex-check.csv",["Ticker,Snapshot period,Local calculation,Stored period,Last CapEx,Status",...audit.map(r=>r.join(","))].join("\n"))

