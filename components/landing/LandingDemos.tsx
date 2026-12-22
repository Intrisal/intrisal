"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { WatchlistIcon, SimulationIcon, SignalHistoryIcon } from "../Icons";
import { AnimatedNumber, useAnimatedNumber } from "../AnimatedPrice";
import { stockSignalClass } from "@/lib/stockSignal";
import Image from "next/image";
import { GoogleMark } from "./GoogleAuthButton";
import {
  DEMO_STOCKS, demoStock, formatPercent, formatPrice,
  type DemoStock, type DemoSignal,
} from "./demoData";

export function Logo({ ticker }: { ticker: string }) {
  if (ticker === "MSFT") return <span className="market-logo microsoft-mark" aria-hidden="true" />;
  return (
    <span className="market-logo" data-symbol={ticker} aria-hidden="true">
      {ticker === "GOOG" ? <GoogleMark /> :
        <Image src={`/brand/demo-${ticker.toLowerCase()}.png`} alt="" width={48} height={48} unoptimized />}
    </span>
  );
}

function Change({ value }: { value: number }) {
  return <span className={value < 0 ? "loss" : "gain"}>{formatPercent(value, 2)}</span>;
}

function AnimatedChange({ value }: { value: number }) {
  return <Change value={useAnimatedNumber(value)} />;
}

function points(values: number[], low: number, high: number) {
  return values.map((v, i) => {
    const x = 800 * i / (values.length - 1);
    const y = 228 - 216 * (v - low) / (high - low || 1);
    return x.toFixed(1) + "," + y.toFixed(1);
  }).join(" ");
}

function Signal({ signal }: { signal: DemoSignal }) {
  return <span className={"stock-signal-row " + stockSignalClass(signal)}>{signal}</span>;
}

function Sparkline({ stock }: { stock: DemoStock }) {
  const values = stock.closes.filter((_, i) => i % 6 === 0 || i === stock.closes.length - 1);
  return (
    <svg className="mini-price" data-negative={stock.yearReturn < 0} viewBox="0 0 800 240" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={points(values, Math.min(...values), Math.max(...values))} />
    </svg>
  );
}

const ranges = { "1M": 21, "3M": 63, "6M": 126, "1Y": 252 };

function PricePlot({ values, comparison, label, longAverage }: {
  longAverage?: number[];
  values: number[];
  comparison: number[];
  label: string;
}) {
  const id = useId();
  const low = Math.min(...values, ...comparison, ...(longAverage ?? []));
  const high = Math.max(...values, ...comparison, ...(longAverage ?? []));
  const line = points(values, low, high);
  const baseline = 228 - 216 * (values[0] - low) / (high - low || 1);
  const [position, setCursor] = useState<number | null>(null);
  const index = position === null ? null : Math.round(position * (values.length - 1));
  return (
    <div className="price-plot"
      onPointerMove={event => {
        const box = event.currentTarget.getBoundingClientRect();
        setCursor(Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)));
      }}
      onPointerLeave={() => setCursor(null)}
    >
      <svg viewBox="0 0 800 240" preserveAspectRatio="none" role="img" aria-label={label}>
        <defs>
          <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
            <stop stopColor="currentColor" stopOpacity=".23" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
          {longAverage && <linearGradient id={id + "-price"} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="240">
            <stop offset={baseline / 240} stopColor="#60d6a4" />
            <stop offset={baseline / 240} stopColor="#ff8375" />
          </linearGradient>}
          <clipPath id={id + "-reveal"}>
            <rect className="plot-reveal" width="800" height="240" />
          </clipPath>
        </defs>
        <g clipPath={`url(#${id}-reveal)`}>
          {longAverage ? <>
            <polygon fill={`url(#${id}-price)`} opacity=".13" points={`0,${baseline} ${line} 800,${baseline}`} />
            <line x1="0" x2="800" y1={baseline} y2={baseline} stroke="#b7bfcd" strokeDasharray="2 4" />
            <polyline style={{ stroke: "#d8ac67" }} points={points(comparison, low, high)} />
            <polyline className="compare-line" style={{ stroke: "#a4a8ae" }} points={points(longAverage, low, high)} />
            <polyline className="primary-line" style={{ stroke: `url(#${id}-price)` }} points={line} />
          </> : <>
          <polygon fill={`url(#${id})`} points={`0,240 ${line} 800,240`} />
          <polyline className="compare-line" points={points(comparison, low, high)} />
          <polyline className="primary-line" points={line} />
          </>}
        </g>
      </svg>
      {index !== null && (
        <div className="plot-cursor" style={{ left: (index / (values.length - 1)) * 100 + "%" }}>
          <i
            style={{ top: (95 - 90 * (values[index] - low) / (high - low || 1)) + "%" }} />
          <span style={{ right: index > values.length / 2 ? 6 : "auto" }}>
            ${formatPrice(values[index])} · {index === values.length - 1 ? "Latest" : "Day " + (index + 1)}
          </span>
        </div>
      )}
      <div className="plot-axis" aria-hidden="true">
        {[high, (high + low) / 2, low].map((value, i) => (
          <span key={i}>${Math.round(value).toLocaleString("en-US")}</span>
        ))}
      </div>
    </div>
  );
}

function SignalReel({ onSelect }: { onSelect: (symbol: string) => void }) {
  const gradient = useId();
  return (
    <section id="stock-signals" className="signal-reel" aria-label="Stock signal examples" data-nosnippet="">
      <div className="reel-stage">
        <div className="reel-type" aria-hidden="true">
          Stock signals <i>&middot;</i> Stock signals <i>&middot;</i> Stock signals
        </div>
        <p className="reel-caption">Intrisal signals <span>&middot;</span> Sample data</p>
        <div className="reel-view">
          <div className="reel-wheel">
            {DEMO_STOCKS.map((stock, index) => {
              const { ticker, name, closes, yearReturn, price, signal } = stock;
              const line = points(closes, Math.min(...closes), Math.max(...closes));
              return (
                <a className="reel-stock" key={ticker} href="#graph-analysis"
                  onClick={() => onSelect(ticker)} data-symbol={ticker}
                  aria-label={`Explore ${name}, ${signal}, ${formatPercent(yearReturn)} over one year in the demo`}>
                  <div className="reel-head">
                    <span><Logo ticker={ticker} />{ticker}</span>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                      <path d="M5 12h14m-6-6 6 6-6 6" />
                    </svg>
                  </div>
                  <svg className="reel-graph" data-negative={yearReturn < 0} viewBox="0 0 800 240"
                    preserveAspectRatio="none" aria-hidden="true">
                    <defs>
                      <linearGradient id={gradient + index} x1="0" y1="0" x2="0" y2="1">
                        <stop stopColor="currentColor" stopOpacity=".32" />
                        <stop offset="1" stopColor="currentColor" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    <polygon fill={`url(#${gradient + index})`} points={`0,240 ${line} 800,240`} />
                    <polyline className="reel-base" points={line} />
                    <polyline className="reel-line" points={line} />
                  </svg>
                  <div className="reel-detail">
                    <span data-hold={signal === "Hold"}>{signal}</span>
                    <h3>{name}</h3>
                    <p>${formatPrice(price)} <Change value={yearReturn} /> 1Y</p>
                  </div>
                </a>
              );
            })}
          </div>
        </div>
        <div className="reel-picker" role="group" aria-label="Choose a stock example">
          {DEMO_STOCKS.map(({ ticker, name }) => (
            <button type="button" key={ticker} aria-label={name}>{ticker}</button>
          ))}
        </div>
      </div>
    </section>
  );
}

export function ResearchDemo({ children }: { children: React.ReactNode }) {
  const [ticker, setTicker] = useState("MSFT");
  const [range, setRange] = useState<keyof typeof ranges>("1Y");
  const [showGuide, setShowGuide] = useState(false);
  const stock = demoStock(ticker);
  const prices = stock.closes.slice(-ranges[range]);
  const bullish = stock.shortSma.at(-1)! > stock.longSma.at(-1)!;
  return (
    <>
      <div className="market-stage">
        <section className="market-intro">
          <h1><span>Invest</span> <span>with</span> <span>perspective.</span></h1>
          <p>Research stocks, see what drives each signal, and test your portfolio ideas in one place.</p>
          {children}
        </section>
        <section className="research-window" id="graph-analysis" aria-label="Interactive stock research demo" data-nosnippet="">
          <article className="research-chart">
            <div className="quote-head">
              <Logo key={ticker} ticker={ticker} />
              <div key={stock.name}><h2>{stock.name}</h2><small>{ticker} · {stock.exchange}</small></div>
              <button type="button" className="quote-signal" aria-expanded={showGuide}
                aria-controls="sample-guide" onClick={() => setShowGuide(!showGuide)}>
                <small>Current signal</small>
                <Signal key={ticker} signal={stock.signal} />
              </button>
            </div>
            <div className="sample-guide-wrap" id="sample-guide" inert={!showGuide}>
              <div><p key={ticker}>
              In this demo, {ticker} trades {stock.price < stock.shortSma.at(-1)! ? "below" : "at or above"} its
              50-day average of ${formatPrice(stock.shortSma.at(-1)!)} and {stock.price < stock.longSma.at(-1)! ? "below" : "at or above"} its
              200-day average of ${formatPrice(stock.longSma.at(-1)!)}. The full Signal Guide shows which other factors went into a stock’s rating.
              </p></div>
            </div>
            <div className="price-row">
              <strong>$<AnimatedNumber value={stock.price} format={formatPrice} /></strong>
              <AnimatedChange value={(stock.price / prices[0] - 1) * 100} />
              <div className="market-options" role="group" aria-label="Chart range">
                <i aria-hidden="true" style={{ transform: `translateX(${Object.keys(ranges).indexOf(range) * 100}%)` }} />
                {(Object.keys(ranges) as (keyof typeof ranges)[]).map(key => (
                  <button key={key} aria-pressed={range === key} onClick={() => setRange(key)}>{key}</button>
                ))}
              </div>
            </div>
            <PricePlot key={ticker + range} values={prices} comparison={stock.shortSma.slice(-ranges[range])}
              longAverage={stock.longSma.slice(-ranges[range])}
              label={`${stock.name} closing price and moving averages over ${range}`} />
            <div className="plot-legend"><span>Price</span><span>50-day SMA</span><span>200-day SMA</span></div>
            <dl className="quote-stats">
              <div><dt>Market trend</dt><dd key={ticker}>{bullish ? "Bullish" : "Bearish"}</dd></div>
              <div><dt>1Y return</dt><dd><AnimatedChange value={stock.yearReturn} /></dd></div>
              <div><dt>52-week range</dt><dd>$<AnimatedNumber value={Math.min(...stock.closes)} format={formatPrice} /> – $<AnimatedNumber value={Math.max(...stock.closes)} format={formatPrice} /></dd></div>
            </dl>
          </article>
          <aside className="sample-list" aria-label="Sample watchlist">
            <div className="watch-title"><h3><WatchlistIcon />Watchlist</h3><small>Sample data</small></div>
            <i className="sample-selection" aria-hidden="true" style={{ transform: `translateY(${DEMO_STOCKS.findIndex(item => item.ticker === ticker) * 100}%)` }} />
            {DEMO_STOCKS.map(item => (
              <button key={item.ticker} aria-pressed={ticker === item.ticker} onClick={() => setTicker(item.ticker)}>
                <Logo ticker={item.ticker} />
                <span><strong>{item.ticker}</strong><small>{item.name}</small></span>
                <Sparkline stock={item} />
                <span><strong>${formatPrice(item.price)}</strong><Change value={item.yearReturn} /></span>
              </button>
            ))}
          </aside>
        </section>
      </div>
      <SignalReel onSelect={symbol => {
        setTicker(symbol);
        setRange("1Y");
        setShowGuide(false);
      }} />
    </>
  );
}

const tools = [
  { name: "Research", icon: SignalHistoryIcon, demo: Screener,
    detail: "Filter companies by research signal and revenue growth." },
  { name: "Portfolio simulator", icon: SimulationIcon, demo: Portfolio,
    detail: "Test a $10,000 investment against the S&P 500 ETF, SPY." },
  { name: "Holdings", icon: VaultIcon, demo: EncryptedHoldings,
    detail: "Track your allocation and gains with optional encrypted sync." },
];

export function ToolExplorer() {
  const [active, setActive] = useState(0);
  return (
    <section id="tools" className="market-features">
      <h2>From shortlist to portfolio.</h2>
      <div className="tool-index" role="group" aria-label="Try a feature">
        {tools.map(({ name, icon: Icon, detail }, i) => (
          <button type="button" key={name} aria-pressed={active === i} aria-controls={`preview-${i}`} onClick={() => setActive(i)}>
            <Icon locked />
            <strong>{name}</strong>
            <span>{detail}</span>
          </button>
        ))}
      </div>
      <p className="tool-summary">{tools[active].detail}</p>
      <div className="tool-stage">
        {tools.map(({ name, demo: Demo }, i) => (
          <div className="tool-demo" id={`preview-${i}`} hidden={active !== i} key={name} aria-label={name} role="region">
            <Demo />
          </div>
        ))}
      </div>
    </section>
  );
}

const growthRates: Record<string, number> = { NVDA: 93, MSFT: 18, COST: 8, LLY: 45, AMZN: 15, GOOG: 22 };
const signals = ["All", "Strong Buy", "Buy", "Hold"] as const;

function Screener() {
  const [filter, setFilter] = useState<DemoSignal | "All">("All");
  const [minimum, setMinimum] = useState(0);
  const filters = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const group = filters.current!;
    const update = () => {
      const active = group.querySelector<HTMLButtonElement>("button[aria-pressed=true]")!;
      group.style.setProperty("--filter-left", active.offsetLeft + "px");
      group.style.setProperty("--filter-width", active.offsetWidth + "px");
    };
    const observer = new ResizeObserver(update);
    observer.observe(group);
    update();
    return () => observer.disconnect();
  }, [filter]);
  const matches = DEMO_STOCKS.filter(stock =>
    (filter === "All" || filter === stock.signal) && growthRates[stock.ticker] >= minimum
  );
  return (
    <section className="market-feature screener">
      <div className="feature-copy">
        <div ref={filters} className="market-options" role="group" aria-label="Filter by signal">
          {signals.map(key => (
            <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>{key}</button>
          ))}
        </div>
        <label className="market-slider">
          Minimum growth · 12 months <b>{minimum}%</b>
          <input type="range" min="0" max="100" value={minimum} onChange={e => setMinimum(Number(e.target.value))} />
        </label>
      </div>
      <div className="feature-panel" data-nosnippet="">
        <div className="feature-sheet">
          <div className="watch-title">
            <h3 aria-live="polite">{matches.length} {matches.length === 1 ? "match" : "matches"}</h3>
            <small>Sample data</small>
          </div>
          <div className="screen-line screen-label"><span>Company</span><span className="screen-trend">1Y trend</span><span>Signal</span><span>Revenue growth</span></div>
          {DEMO_STOCKS.map(stock => (
            <div className="screen-match" key={stock.ticker} aria-hidden={!matches.includes(stock)}>
              <div><div className="screen-line">
              <strong><Logo ticker={stock.ticker} />{stock.name}</strong>
              <span className="screen-trend"><Sparkline stock={stock} /></span>
              <Signal signal={stock.signal} />
              <span className="growth-value">
                <i aria-hidden="true" style={{ width: growthRates[stock.ticker] + "%" }} />
                +{growthRates[stock.ticker]}%
              </span>
              </div></div>
            </div>
          ))}
          {!matches.length && <p>Try a lower growth rate or a different signal.</p>}
        </div>
      </div>
    </section>
  );
}

function buildSimSeries(length: number, seed: number, drift: number, vol: number) {
  const rand = (() => {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  })();
  const out: number[] = [];
  let value = 100;
  for (let i = 0; i < length; i++) {
    value *= 1 + drift + (rand() + rand() - 1) * vol;
    out.push(value);
  }
  return out;
}

const benchmark = buildSimSeries(252, 0x82c1, 0.00055, 0.014);
const capital = 10000;
const spy = benchmark.map(value => capital * value / benchmark[0]);

function DemoHoldingPicker({ label, stock, excludedTicker, onSelect }: {
  label: string;
  stock: DemoStock;
  excludedTicker: string;
  onSelect: (ticker: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const options = useRef<HTMLDivElement>(null);
  const optionsId = useId();

  useEffect(() => {
    if (!open) return;
    options.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismissOutside);
    return () => document.removeEventListener("pointerdown", dismissOutside);
  }, [open]);

  function closeAndFocusTrigger() {
    setOpen(false);
    trigger.current?.focus();
  }

  function handleKeys(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" && open) {
      event.preventDefault();
      closeAndFocusTrigger();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    if (!open) {
      setOpen(true);
      return;
    }
    const buttons = Array.from(options.current?.querySelectorAll("button") ?? []);
    if (!buttons.length) return;
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "Home" ? 0
      : event.key === "End" ? buttons.length - 1
      : (current + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next]?.focus();
  }

  return (
    <div className="demo-holding-picker" ref={root} onKeyDown={handleKeys}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
      <button type="button" className="demo-holding-trigger" ref={trigger}
        aria-label={`${label}, ${stock.ticker}`} aria-expanded={open} aria-controls={open ? optionsId : undefined}
        onClick={() => setOpen(value => !value)}>
        <Logo ticker={stock.ticker} />
        <span>{stock.ticker}</span>
        <span className="demo-holding-chevron" aria-hidden="true" />
      </button>
      <div ref={options} className="demo-holding-options" id={optionsId} role="group"
        aria-label={label} data-open={open} inert={!open}>
        {DEMO_STOCKS.filter(item => item.ticker !== excludedTicker).map(item => (
          <button type="button" key={item.ticker} aria-pressed={item.ticker === stock.ticker}
            onClick={() => { onSelect(item.ticker); closeAndFocusTrigger(); }}>
            <Logo ticker={item.ticker} />
            <span className="demo-holding-label"><b>{item.ticker}</b><small>{item.name}</small></span>
            {item.ticker === stock.ticker && <span className="demo-holding-check" aria-hidden="true" />}
          </button>
        ))}
      </div>
    </div>
  );
}

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const monthlyRate = 1.07 ** (1 / 12) - 1;

// End-of-month deposits with a hypothetical 7% effective annual return.
function balance(deposit: number, years: number) {
  return deposit * Math.expm1(Math.max(0, years) * 12 * Math.log1p(monthlyRate)) / monthlyRate;
}

export function LearnDemo() {
  const [deposit, setDeposit] = useState(250);
  const [delay, setDelay] = useState(10);
  const early = balance(deposit, 30);
  const late = balance(deposit, 30 - delay);
  const difference = early - late;
  const extraDeposits = deposit * 12 * delay;
  // A shared linear axis with headroom lets the bars grow with the deposit.
  const ceiling = 300_000 + deposit * 900;
  // Keep CSS transforms stable across server and browser math implementations.
  const barScale = (years: number) => {
    const scale = balance(deposit, years) / ceiling;
    return `scaleY(${Number(scale.toPrecision(6))})`;
  };

  return (
    <section id="learn-preview" className="learn-preview" aria-labelledby="lesson-title">
      <div>
        <span className="lesson-label">Learn with Intrisal &nbsp; / &nbsp; Compounding</span>
        <h2 id="lesson-title">What could waiting cost you?</h2>
        <p>Compare two investors who put away the same amount each month. One starts today. The other waits.</p>
        <label className="lesson-control">
          Monthly investment <strong>{dollars.format(deposit)}</strong>
          <input type="range" min="50" max="1000" step="50" value={deposit} aria-label="Monthly investment"
            style={{ backgroundSize: `${100 * (deposit - 50) / 950}% 5px, 100% 5px` }}
            aria-valuetext={dollars.format(deposit)} onChange={e => setDeposit(Number(e.target.value))} />
        </label>
        <label className="lesson-control">
          Time before starting <strong>{delay} years</strong>
          <input type="range" min="2" max="20" value={delay} aria-label="Time before starting"
            style={{ backgroundSize: `${100 * (delay - 2) / 18}% 5px, 100% 5px` }}
            aria-valuetext={delay + " years"} onChange={e => setDelay(Number(e.target.value))} />
        </label>
      </div>
      <div className="lesson-result">
        <div className="lesson-totals">
          <div>Start today<strong><AnimatedNumber value={early} format={dollars.format} /></strong></div>
          <div>Wait {delay} years<strong><AnimatedNumber value={late} format={dollars.format} /></strong></div>
        </div>
        <div className="lesson-bars" aria-hidden="true">
          <span className="lesson-ceiling"><AnimatedNumber value={ceiling} format={dollars.format} /></span>
          {Array.from({ length: 30 }, (_, i) => (
            <div key={i}>
              <i style={{ transform: barScale(i + 1) }} />
              <i style={{ transform: barScale(i + 1 - delay) }} />
            </div>
          ))}
        </div>
        <div className="lesson-years" aria-hidden="true"><span>Today</span><span>10 years</span><span>20 years</span><span>30 years</span></div>
        <p aria-live="polite">After 30 years, starting earlier adds <strong><AnimatedNumber value={difference} format={dollars.format} /></strong>.
          {" "}That includes <AnimatedNumber value={extraDeposits} format={dollars.format} /> in extra deposits and <AnimatedNumber value={difference - extraDeposits} format={dollars.format} /> in growth.</p>
        <small>Illustration assumes a steady 7% annual return and month-end deposits. Excludes taxes and fees. Actual returns vary.</small>
      </div>
    </section>
  );
}

function Portfolio() {
  const [weight, setWeight] = useState(60);
  const [first, setFirst] = useState("MSFT");
  const [second, setSecond] = useState("GOOG");
  const stocks = [demoStock(first), demoStock(second)];
  const allocation = [weight, 100 - weight];
  const holdings = stocks.map((stock, i) => {
    const amount = capital * allocation[i] / 100;
    const shares = amount / stock.closes[0];
    return { stock, amount, shares, gain: shares * stock.price - amount };
  });
  const portfolio = spy.map((_, i) => holdings.reduce((total, row) => total + row.shares * row.stock.closes[i], 0));
  const end = portfolio[portfolio.length - 1];
  return (
    <section className="market-feature simulation">
      <div className="feature-copy">
        <div className="stock-pickers">
          <DemoHoldingPicker label="First holding" stock={stocks[0]} excludedTicker={second} onSelect={setFirst} />
          <DemoHoldingPicker label="Second holding" stock={stocks[1]} excludedTicker={first} onSelect={setSecond} />
        </div>
        <label className="market-slider">
          {first} {weight}% <b>{second} {100 - weight}%</b>
          <input type="range" min="0" max="100" value={weight} onChange={e => setWeight(Number(e.target.value))} />
        </label>
      </div>
      <div className="feature-panel" data-nosnippet="">
        <div className="feature-sheet">
          <div className="watch-title"><h3>Paper portfolio</h3><small>Sample data</small></div>
          <div className="price-row"><strong>${formatPrice(end)}</strong><Change value={(end / capital - 1) * 100} /></div>
          <PricePlot values={portfolio} comparison={spy} label="Simulated portfolio value versus SPY over one year" />
          <div className="plot-legend"><span>Portfolio</span><span>SPY {formatPercent((spy[spy.length - 1] / capital - 1) * 100)}</span></div>
          {holdings.map(({ stock, amount, gain }) => (
            <div className="screen-line holding" key={stock.ticker}>
              <strong><Logo ticker={stock.ticker} />{stock.ticker}</strong>
              <span>${formatPrice(amount + gain)}</span>
              <span className={gain < 0 ? "loss" : "gain"}>{gain < 0 ? "−" : "+"}${formatPrice(Math.abs(gain))}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

const samplePositions = [
  { ticker: "MSFT", shares: 22, cost: 372.1 },
  { ticker: "NVDA", shares: 48, cost: 96.4 },
  { ticker: "GOOG", shares: 40, cost: 141.2 },
  { ticker: "AMZN", shares: 36, cost: 168.5 },
].map(({ ticker, shares, cost }) => {
  const stock = demoStock(ticker);
  return { stock, shares, value: shares * stock.price, gain: (stock.price / cost - 1) * 100 };
});
const totalValue = samplePositions.reduce((sum, row) => sum + row.value, 0);

function VaultIcon({ locked }: { locked: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={locked ? "M7 10V7a5 5 0 0 1 10 0v3" : "M7 10V7a5 5 0 0 1 10 0"} />
      <rect x="4" y="10" width="16" height="12" rx="3" />
      <path d="M12 15v2" />
    </svg>
  );
}

function EncryptedHoldings() {
  const [locked, setLocked] = useState(true);
  return (
    <section className="market-feature vault">
      <div className="feature-copy">
        <p className="vault-note">
          <VaultIcon locked />
          Your device encrypts holdings before syncing. Unlock them with your portfolio password or recovery key.
        </p>
      </div>
      <div className="feature-panel" data-nosnippet="">
        <article className="feature-sheet vault-sheet" data-locked={locked}>
          <div className="watch-title">
            <h3>Holdings</h3>
            <button className="vault-button" onClick={() => {
              setLocked(!locked);
            }}>
              <VaultIcon locked={locked} />
              {locked ? "Unlock demo" : "Lock demo"}
            </button>
          </div>
          <div className="vault-body">
            <div className="vault-summary" aria-hidden={locked}>
              <small>Sample portfolio · USD</small>
              <strong>${formatPrice(totalValue)}</strong>
              <div className="allocation-strip" aria-hidden="true">
                {samplePositions.map(({ stock, value }) => (
                  <i key={stock.ticker} style={{ flex: value }} />
                ))}
              </div>
              <div className="position-row position-labels"><span>Position</span><span>Weight</span><span>Gain</span></div>
              {samplePositions.map(({ stock, shares, value, gain }) => (
                <div className="position-row" key={stock.ticker}>
                  <Logo ticker={stock.ticker} />
                  <div><strong>{stock.ticker}</strong><small>{shares} shares</small></div>
                  <span>{(100 * value / totalValue).toFixed(1)}%</span>
                  <Change value={gain} />
                </div>
              ))}
            </div>
            {locked && (
              <div className="vault-cover" role="status">
                <span><VaultIcon locked /></span>
                <strong>Sample holdings locked</strong>
              </div>
            )}
          </div>
        </article>
      </div>
    </section>
  );
}
