import { require } from "./market-runtime.mjs";
import { readFileSync } from "node:fs";
const { marketBand } = require("../lib/investMarketRisk.ts");
// JSON input: adjusted prices by symbol and dated, point-in-time eligible universes.
// Each cohort supplies the original business bands and contemporaneous benchmarks.
const { prices, cohorts } = JSON.parse(readFileSync(process.argv[2],"utf8"));
const results = [];
for (const { date, stocks } of cohorts) {
  const end = new Date(date);
  end.setUTCFullYear(end.getUTCFullYear()+1);
  for (const {ticker,band,benchmark} of stocks) {
    const rows = prices[ticker] ?? [];
    const risk = marketBand(rows,prices[benchmark] ?? [],date);
    const proposed = Math.max(band,risk ?? 2);
    const future = rows.filter(p=>p.date>=date && Date.parse(p.date)<=+end && p.adjusted_close>0)
      .sort((a,b)=>a.date.localeCompare(b.date));
    let peak=0,loss=0;
    for(const p of future){
      peak=Math.max(peak,p.adjusted_close);
      loss=Math.max(loss,1-p.adjusted_close/peak);
    }
    const complete=future.length>=230 && future[0].date===date && +end-Date.parse(future.at(-1).date)<7*86400000;
    results.push({date,ticker,band,proposed,covered:risk!=null,loss:complete?loss:null,
      gain:complete?future.at(-1).adjusted_close/future[0].adjusted_close-1:null});
  }
}
for(const key of ["band","proposed"]) for(const band of [1,2,3,4]){
  const group=results.filter(r=>r[key]===band);
  const valid=group.filter(r=>r.loss!=null);
  const avg=field=>valid.length?valid.reduce((sum,r)=>sum+r[field],0)/valid.length:null;
  console.log({key,band,total:group.length,covered:group.filter(r=>r.covered).length,
    changed:group.filter(r=>r.band!==r.proposed).length,observations:valid.length,meanDrawdown:avg("loss"),meanReturn:avg("gain")});
}
