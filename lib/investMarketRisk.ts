type Point = {date:string; adjusted_close:number|null};
const day = 86400000;
function windowPrices(rows:Point[], asOf:string) {
  const end = Date.parse(asOf);
  const prices = new Map<string,number>();
  for (const {date,adjusted_close} of rows) {
    const age = (end-Date.parse(date))/day;
    if (age >= 0 && age <= 1096 && adjusted_close != null && Number.isFinite(adjusted_close) && adjusted_close > 0)
      prices.set(date,adjusted_close);
  }
  return [...prices].sort(([a],[b])=>a.localeCompare(b));
}

export function marketMetrics(rows:Point[], benchmark:Point[], asOf:string) {
  const prices = windowPrices(rows,asOf);
  if (prices.length < 480 || Date.parse(asOf)-Date.parse(prices.at(-1)![0]) > 7*day ||
      Date.parse(prices.at(-1)![0])-Date.parse(prices[0][0]) < 720*day) return null;
  const index = new Map(windowPrices(benchmark,asOf));
  let peak=0, drawdown=0;
  const weeks = new Map<number,[number,number]>();
  const aligned = new Map<number,[number,number,number]>();
  for (const [date,price] of prices) {
    peak=Math.max(peak,price);
    drawdown=Math.max(drawdown,1-price/peak);
    const week=Math.floor((Date.parse(date)/day+3)/7);
    weeks.set(week,[week,price]);
    const market=index.get(date);
    if (market) aligned.set(week,[week,price,market]);
  }
  function returns(series:Map<number,number[]>, column:number) {
    const values:number[]=[];
    for (const [week,row] of series) {
      const prev=series.get(week-1);
      if (prev) values.push(row[column]/prev[column]-1);
    }
    return values;
  }
  const mean=(v:number[])=>v.reduce((a,b)=>a+b,0)/v.length;
  const centered=(v:number[])=>{const avg=mean(v);return v.map(x=>x-avg)};
  const dot=(a:number[],b:number[])=>a.reduce((sum,x,i)=>sum+x*b[i],0);
  const weekly=centered(returns(weeks,1));
  if (weekly.length<100) return null;
  const vol=Math.sqrt(52*dot(weekly,weekly)/(weekly.length-1));
  const x=centered(returns(aligned,2)), y=centered(returns(aligned,1));
  const xx=dot(x,x), xy=dot(x,y), yy=dot(y,y);
  const slope=x.length>=100 && x.length>=weekly.length*.9 && xx>0 && yy>0 ? xy/xx : null;
  // A weak link to the market is a real reading, usually a low beta. Withhold only
  // estimates too imprecise to mean anything, such as a history with a corrupt price.
  const error=slope===null ? Infinity : Math.sqrt(Math.max(0,yy-slope*xy)/(x.length-2)/xx);
  const beta=error<=1 ? slope : null;
  // Invest bands count beta only when the market explains at least a quarter of the moves.
  const bandBeta=slope!==null && xy*xy/(xx*yy)>=.25 ? slope : null;
  return { beta, band: priceBand(vol,drawdown,bandBeta) };
}

export function marketBand(rows: Point[], benchmark: Point[], asOf: string) {
  return marketMetrics(rows, benchmark, asOf)?.band ?? null;
}

export function priceBand(vol:number, loss:number, beta:number|null) {
  const v=vol<.2?1:vol<=.3?2:vol<=.45?3:4;
  const d=loss<.25?1:loss<=.4?2:loss<=.55?3:4;
  const b=beta==null?0:beta<.85?1:beta<=1.1?2:beta<=1.4?3:4;
  const score=(5*v+3*d+2*b)/(b?10:8);
  return Math.max(v===1 && d===1?1:2,Math.round(score));
}

