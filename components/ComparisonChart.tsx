import { motion, useReducedMotionConfig } from "motion/react";
import { useMemo, useState } from "react";
import { graphRanges } from "./ChartRangeControl";
import { fmt, isCanadianFund } from "@/lib/market";
import type { StockHistory } from "@/lib/useMarketData";

const periods = ["1M", "3M", "6M", "1Y", "5Y", "10Y"] as const;
const dateLabel = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const percent = (n: number) => (n > 0 ? "+" : "") + n.toFixed(2) + "%";
const price = (ticker: string, value: number) => (isCanadianFund(ticker) ? "C$" : "$") + fmt(value, 2);
const validClose = (value: number | null | undefined): value is number =>
  value != null && Number.isFinite(value) && value > 0;

export function ComparisonChart({ left, right, loadOlder, loadingOlder }: {
  left: StockHistory; right: StockHistory; loadOlder: () => void; loadingOlder: boolean;
}) {
  const [range, setRange] = useState<typeof periods[number] | "MAX">("1Y");
  const reduced = useReducedMotionConfig();
  const [scrubDate, setScrubDate] = useState<string>();
  const { options, selected, points, x, y, lines } = useMemo(() => {
    // Keep raw closing prices for the readout and use adjusted closes for return calculations.
    const rightSessions = new Map(right.dates.map((date, i) => [date, i]));
    const sessions = left.dates.flatMap((date, i) => {
      const j = rightSessions.get(date);
      if (j === undefined || !validClose(left.closes[i]) || !validClose(right.closes[j])) return [];
      return [{ date, adjustedA: left.closes[i], adjustedB: right.closes[j],
        priceA: left.rawCloses?.[i], priceB: right.rawCloses?.[j] }];
    });
    const { ranges: options } = graphRanges(sessions.map(s => s.date), periods, true);
    const selected = options.find(o => o.range === range) ?? options.at(-1);
    const start = selected?.start ?? 0;
    const points = sessions.slice(start).map(({ date, adjustedA, adjustedB, priceA, priceB }) => ({
      date, priceA, priceB,
      returnA: (adjustedA / sessions[start].adjustedA - 1) * 100,
      returnB: (adjustedB / sessions[start].adjustedB - 1) * 100,
    }));
    const values = points.flatMap(p => [p.returnA, p.returnB]);
    const low = Math.min(-0.01, ...values);
    const high = Math.max(low + 0.01, ...values);
    const x = (i: number) => 1000 * i / Math.max(points.length - 1, 1);
    const y = (v: number) => 8 + 184 * (high - v) / (high - low);
    const line = (key: "returnA" | "returnB") => points.map((p, i) => x(i).toFixed(2) + "," + y(p[key]).toFixed(2)).join(" ");
    return { options, selected, points, x, y, lines: { a: line("returnA"), b: line("returnB") } };
  }, [left, right, range]);
  const index = scrubDate ? points.findIndex(point => point.date === scrubDate) : -1;
  const active = index < 0 ? points.length - 1 : index;
  const current = points[active];
  const partial = left.hasOlder || right.hasOlder;
  const summaries = current ? [
    { ticker: left.ticker, close: current.priceA, adjustedReturn: current.returnA },
    { ticker: right.ticker, close: current.priceB, adjustedReturn: current.returnB },
  ] : [];
  return <section className="cmp-chart">
    <div className="cmp-heading"><h3>Adjusted return</h3>
      {(options.length > 0 || partial) && <div className="cmp-options" role="group" aria-label="Chart period">
        {options.filter(o => !partial || o.range !== "MAX").map(({ range: r }) => <button key={r} aria-pressed={r === selected?.range}
          onClick={() => { setRange(r); setScrubDate(undefined); }}>{r}</button>)}
        {partial && <button disabled={loadingOlder} onClick={loadOlder}>
          {loadingOlder ? "Loading…" : "More"}
        </button>}
      </div>}
    </div>
    {selected && current && points.length > 1 ? <>
    <div className="cmp-chart-readout">
      {summaries.map(({ ticker, close, adjustedReturn }) => <div key={ticker} className="cmp-chart-quote">
        <span className="cmp-chart-ticker">{ticker}</span>
        <strong aria-label={validClose(close) ? `Closing price ${price(ticker, close)}` : "Closing price unavailable"}>
          {validClose(close) ? price(ticker, close) : "—"}
        </strong>
        <span className="cmp-chart-return" aria-label={`Adjusted return ${percent(adjustedReturn)}`}>{percent(adjustedReturn)}</span>
      </div>)}
      <time dateTime={current.date}>{dateLabel.format(Date.parse(current.date))}</time>
    </div>
    <div className="cmp-plot" role="slider" tabIndex={0} aria-label="Trading day" aria-valuemin={0}
      aria-valuemax={points.length - 1} aria-valuenow={active}
      aria-valuetext={[current.date, ...summaries.map(({ ticker, close, adjustedReturn }) =>
        `${ticker}, ${validClose(close) ? price(ticker, close) : "closing price unavailable"}, ${percent(adjustedReturn)} adjusted return`)].join(", ")}
      onKeyDown={e => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
        e.preventDefault();
        const next = e.key === "Home" ? 0 : e.key === "End" ? points.length - 1 :
          Math.min(points.length - 1, Math.max(0, active + (e.key === "ArrowLeft" ? -1 : 1)));
        setScrubDate(points[next].date);
      }}
      onPointerMove={e => {
        const rect = e.currentTarget.getBoundingClientRect();
        setScrubDate(points[Math.round((e.clientX - rect.left) / rect.width * (points.length - 1))]?.date);
      }} onPointerLeave={() => setScrubDate(undefined)} onBlur={() => setScrubDate(undefined)}>
      <svg viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden="true">
        <path d={`M0 ${y(0)}H1000`} stroke="var(--ink-3)" strokeDasharray="4 6" />
        {(["a", "b"] as const).map(k => <motion.polyline key={k + selected.range}
          initial={reduced ? false : { clipPath: "inset(-4px 100% -4px -4px)" }} animate={{ clipPath: "inset(-4px 0% -4px -4px)" }}
          transition={{ duration: 0.85, delay: k === "b" ? 0.1 : 0, ease: "easeOut" }} fill="none" vectorEffect="non-scaling-stroke"
          stroke={`var(--cmp-${k})`} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"
          points={lines[k]} />)}
        <path d={`M${x(active)} 0V200`} stroke="var(--ink-3)" />
      </svg>
      {([["a", current.returnA], ["b", current.returnB]] as const).map(([key, value]) => <i key={key}
        style={{ left: x(active) / 10 + "%", top: y(value) / 2 + "%", background: `var(--cmp-${key})` }} />)}
    </div>
    <div className="cmp-axis"><span>{dateLabel.format(Date.parse(points[0].date))}</span><span>0% baseline</span>
      <span>{dateLabel.format(Date.parse(points.at(-1)!.date))}</span></div>
    <p className="cmp-spread">{current.returnA === current.returnB ? "Equal returns" :
      (current.returnA > current.returnB ? left.ticker : right.ticker) + " leads by " +
      Math.abs(current.returnA - current.returnB).toFixed(2) + " percentage points"}</p>
    </> : <p role="status">These stocks have too few shared trading days to chart.</p>}
  </section>;
}
