"use client";

import { useEffect, useEffectEvent, useId, useRef, useState, type KeyboardEvent } from "react";
import { ProfileIcon, HelpIcon, HomeIcon, LearnIcon, SimulationIcon, SignalHistoryIcon, WatchlistIcon, SearchIcon } from "../Icons";
import { stockSignalClass } from "@/lib/stockSignal";
import { BrandLogo } from "@/components/BrandLogo";
import { LearnLessonDemo } from "@/components/LearnLessonDemo";
import { LearnCoverArt } from "@/components/LearnCoverArt";
import { learnDecks, type LearnLessonId } from "@/lib/learnDecks";
import { GoogleMark } from "./GoogleAuthButton";
import {
  DEMO_STOCKS, demoStock, formatPercent, formatPrice,
  type DemoStock, type DemoSignal,
} from "./demoData";

// Play once while the preview is visible. A visitor taking control ends the tour.
function useScrollDemo(duration: number, update: (ms: number) => void, threshold = 0.45, loop = false) {
  const ref = useRef<HTMLDivElement>(null);
  const [started, setStarted] = useState(false);
  const stop = useRef(() => {});
  const renderFrame = useEffectEvent(update);

  useEffect(() => {
    const node = ref.current;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!node || motion.matches || !window.IntersectionObserver) return;

    let elapsed = 0;
    let previous = 0;
    let frame = 0;
    function tick(now: number) {
      if (previous) elapsed += Math.min(now - previous, 80);
      previous = now;
      renderFrame(Math.min(elapsed, duration));
      if (loop && elapsed >= duration) elapsed = 0;
      if (elapsed < duration) frame = requestAnimationFrame(tick);
      else finish();
    }

    const observer = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      previous = 0;
      if (entry.intersectionRatio >= threshold) {
        setStarted(true);
        frame = requestAnimationFrame(tick);
      }
    }, { threshold });

    function finish() {
      observer.disconnect();
      cancelAnimationFrame(frame);
      motion.removeEventListener("change", finish);
    }

    stop.current = finish;
    motion.addEventListener("change", finish);
    observer.observe(node);
    return finish;
  }, [duration, threshold, loop]);

  return { ref, started, stop: () => stop.current() };
}

function ease(ms: number, start: number, length: number) {
  const t = Math.min(1, Math.max(0, (ms - start) / length));
  return t * t * (3 - 2 * t);
}

function Logo({ ticker }: { ticker: string }) {
  return <span className="market-logo" aria-hidden="true">{ticker === "GOOG" ? <GoogleMark /> : <BrandLogo tk={ticker} />}</span>;
}

function Change({ value }: { value: number }) {
  return <span className={value < 0 ? "loss" : "gain"}>{formatPercent(value, 2)}</span>;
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

function PricePlot({ values, comparison, label, longAverage, preview = null }: {
  longAverage?: number[];
  preview?: number | null;
  values: number[];
  comparison: number[];
  label: string;
}) {
  const id = useId();
  const low = Math.min(...values, ...comparison, ...(longAverage ?? []));
  const high = Math.max(...values, ...comparison, ...(longAverage ?? []));
  const line = points(values, low, high);
  const baseline = 228 - 216 * (values[0] - low) / (high - low || 1);
  const [cursor, setCursor] = useState<number | null>(null);
  const position = cursor ?? preview;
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
            <polyline style={{ stroke: "#ffbb39" }} points={points(comparison, low, high)} />
            <polyline className="compare-line" style={{ stroke: "#77baff" }} points={points(longAverage, low, high)} />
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
          <i data-demo-pointer={cursor === null && preview !== null}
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

const demoSequence = ["MSFT", "NVDA", "GOOG", "AMZN"];
const demoIcons = [HomeIcon, LearnIcon, SimulationIcon, SignalHistoryIcon, WatchlistIcon];

function PlatformDemo({ initialTicker }: { initialTicker: string }) {
  const [ticker, setTicker] = useState(initialTicker);
  const [range, setRange] = useState<keyof typeof ranges>("1Y");
  const [preview, setPreview] = useState<number | null>(null);
  const tour = useScrollDemo(demoSequence.length * 8000, ms => {
    const phase = ms % 8000;
    const step = Math.floor(ms / 8000) % demoSequence.length;
    setTicker(step === 0 ? initialTicker : demoSequence[step]);
    setRange(phase < 4250 ? "1Y" : "3M");
    const sweep = phase < 4250 ? phase : phase - 4250;
    setPreview(sweep < 650 || sweep > 3450 ? null : .08 + .82 * ease(sweep, 650, 2600));
  }, .35, true);

  function takeControl() {
    tour.stop();
    setPreview(null);
  }

  const stock = demoStock(ticker);
  const prices = stock.closes.slice(-ranges[range]);
  const low = Math.min(...stock.closes);
  const high = Math.max(...stock.closes);
  const bullish = stock.shortSma.at(-1)! > stock.longSma.at(-1)!;
  return (
    <div className="research-window" ref={tour.ref} data-started={tour.started}
      onPointerDownCapture={takeControl} onFocusCapture={takeControl}
      onPointerMove={event => { if (event.pointerType === "mouse") takeControl(); }}>
      <div className="demo-toolbar" aria-hidden="true">
        <ProfileIcon /><span><SearchIcon />Search stocks: ticker or name</span><HelpIcon />
      </div>
      <div className="demo-company"><Logo ticker={ticker} /><div><h2>{stock.name}</h2><small>{ticker} &middot; {stock.exchange}</small></div></div>
      <div className="demo-tabs" aria-hidden="true"><b>Graph Analysis</b><span>Valuation</span><span>Fundamental</span><span>Advanced</span></div>
      <div className="demo-workspace">
        <div className="demo-rail" aria-hidden="true">{demoIcons.map((Icon, i) => <Icon key={i} />)}</div>
        <div className="demo-panel">
          <article className="research-chart">
            <div className="demo-quote">
              <div><small>{ticker} / Closing price</small><strong>${formatPrice(stock.price)}</strong></div>
              <div>
                <div className="market-options" role="group" aria-label="Chart range">
                  {(Object.keys(ranges) as (keyof typeof ranges)[]).map(key => (
                    <button key={key} aria-pressed={range === key} onClick={() => setRange(key)}>{key}</button>
                  ))}
                </div>
                <Change value={(stock.price / prices[0] - 1) * 100} />
              </div>
            </div>
            <PricePlot key={ticker + range} values={prices} comparison={stock.shortSma.slice(-ranges[range])}
              longAverage={stock.longSma.slice(-ranges[range])} preview={preview}
              label={`${stock.name} closing price and moving averages over ${range}`} />
            <div className="demo-key"><span>Closing price</span><span>50-day SMA</span><span>200-day SMA</span></div>
          </article>
          <aside className="demo-stats">
            <div className={"featured-signal " + stockSignalClass(stock.signal)}><small>Current signal</small><Signal signal={stock.signal} /></div>
            <div><small>Market trend</small><strong className={bullish ? "gain" : "loss"}>{bullish ? "Bullish" : "Bearish"} Trend</strong></div>
            <div><small>1Y return</small><Change value={stock.yearReturn} /></div>
            <div><small>52-week range</small>
              <div className="demo-track"><i style={{ left: (stock.price - low) / (high - low || 1) * 100 + "%" }} /></div>
              <div className="demo-bounds"><span>${formatPrice(low)}</span><span>${formatPrice(high)}</span></div>
            </div>
          </aside>
        </div>
        <div className="demo-rail demo-tickers" role="group" aria-label="Watchlist">
          {DEMO_STOCKS.map(item => <button key={item.ticker} aria-label={item.name} title={item.name}
            aria-pressed={ticker === item.ticker} onClick={() => setTicker(item.ticker)}><Logo ticker={item.ticker} /></button>)}
        </div>
      </div>
      <small className="demo-caption">Sample data</small>
    </div>
  );
}

const floatingTickers = ["GOOG", "MSFT", "NVDA", "COST"];

export function ResearchDemo({ children }: { children: React.ReactNode }) {
  const [ticker, setTicker] = useState("MSFT");
  return (
    <div className="market-stage">
      <section className="market-intro">
        <h1>Find the <em>signal.</em></h1>
        <p>Explore stock signals, research companies, and test your portfolio before you invest.</p>
        {children}
        <div className="hero-stocks">
        {floatingTickers.map(symbol => {
          const stock = demoStock(symbol);
          return (
            <a className={"floating-stock stock-" + symbol} key={symbol} href="#graph-analysis"
              aria-label={"Explore " + stock.name + " sample chart, " + stock.signal} onClick={() => setTicker(symbol)}>
              <Logo ticker={symbol} />
              <div className="signal-name"><strong>{symbol}</strong><Signal signal={stock.signal} /></div>
              <Sparkline stock={stock} />
            </a>
          );
        })}
        </div>
      </section>
      <section className="research-frame" id="graph-analysis" aria-label="Interactive stock research demo" data-nosnippet="">
        <div className="research-browser" aria-hidden="true">
          <span className="research-lights" />
          <span className="research-address">intrisal.com</span>
        </div>
        <div className="research-phone-top" aria-hidden="true"><span /></div>
        <PlatformDemo key={ticker} initialTicker={ticker} />
        <div className="research-phone-bottom" aria-hidden="true" />
        <div className="research-base" aria-hidden="true" />
      </section>
    </div>
  );
}

const growthRates: Record<string, number> = { NVDA: 93, MSFT: 18, COST: 8, LLY: 45, AMZN: 15, GOOG: 22 };
const signals = ["All", "Strong Buy", "Buy", "Hold"] as const;

export function Screener() {
  const [filter, setFilter] = useState<DemoSignal | "All">("All");
  const [minimum, setMinimum] = useState(0);
  const tour = useScrollDemo(4650, ms => {
    setMinimum(Math.round(20 * (ease(ms, 550, 1200) - ease(ms, 3750, 900))));
    setFilter(ms >= 2150 && ms < 3500 ? "Strong Buy" : "All");
  });
  const matches = DEMO_STOCKS.filter(stock =>
    (filter === "All" || filter === stock.signal) && growthRates[stock.ticker] >= minimum
  );
  return (
    <section className="market-feature screener" onFocusCapture={tour.stop} onChangeCapture={tour.stop} onClickCapture={tour.stop}>
      <div className="feature-copy">
        <p className="feature-tag">Signal screener</p>
        <h2>Find stocks that <em>fit your criteria.</em></h2>
        <p>Pick a research signal and set a minimum for revenue growth over the last 12 months.</p>
        <div className="market-options" role="group" aria-label="Filter by signal">
          {signals.map(key => (
            <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>{key}</button>
          ))}
        </div>
        <label className="market-slider">
          Minimum revenue growth <b>{minimum}%</b>
          <input type="range" min="0" max="100" value={minimum} onChange={e => setMinimum(Number(e.target.value))} />
        </label>
      </div>
      <div className="feature-panel" ref={tour.ref} data-started={tour.started} data-nosnippet="">
        <div className="feature-sheet">
          <div className="watch-title">
            <h3 aria-live="polite">{matches.length} {matches.length === 1 ? "match" : "matches"}</h3>
            <small>Sample data</small>
          </div>
          <div className="screen-line screen-label"><span>Company</span><span>Signal</span><span>Growth</span></div>
          {matches.map(stock => (
            <div className="screen-line" key={stock.ticker}>
              <strong><Logo ticker={stock.ticker} />{stock.name}</strong>
              <Signal signal={stock.signal} />
              <span>+{growthRates[stock.ticker]}%</span>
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

const previewLessons = [
  { id: "stock", label: "Stocks" },
  { id: "etf", label: "ETFs" },
  { id: "diversification", label: "Diversification" },
] as const;
const investingDeck = learnDecks.find(deck => deck.id === "investing");

export function LearnDemo() {
  const [lessonId, setLessonId] = useState<LearnLessonId>("stock");
  const lesson = investingDeck?.cards.find(card => card.id === lessonId);
  const panel = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    if (panel.current) observer.observe(panel.current);
    return () => observer.disconnect();
  }, []);
  if (!lesson) return null;
  const [title] = lesson.cover;
  return (
    <section className="market-feature learn-preview">
      <div className="feature-copy">
        <p className="feature-tag">Learn</p>
        <h2>New to investing? <em>Start here.</em></h2>
        <p>What do you actually own when you buy a share? How can one fund hold hundreds of companies? See how it works in short, animated lessons you can pause and replay at your own pace.</p>
      </div>
      <div className="feature-panel" ref={panel}>
        <div className="feature-sheet learn-lesson-preview">
          <div className="lesson-deck">
            <LearnIcon /> {investingDeck?.title}
            <span>{previewLessons.findIndex(item => item.id === lessonId) + 1} / {previewLessons.length}</span>
          </div>
          <h3 aria-live="polite">{lesson.question}</h3>
          <LearnLessonDemo key={lesson.id} id={lesson.id} hue={213} title={title} visible={visible} />
          <div className="lesson-choices" role="group" aria-label="Choose an Investing 101 lesson">
            {previewLessons.map(({ id, label }) => (
              <button type="button" key={id} aria-pressed={id === lessonId} onClick={() => setLessonId(id)}>
                <LearnCoverArt id={id} />
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function Portfolio() {
  const [weight, setWeight] = useState(60);
  const [first, setFirst] = useState("MSFT");
  const [second, setSecond] = useState("GOOG");
  const tour = useScrollDemo(4450, ms => {
    const mix = 60 - 35 * ease(ms, 700, 950) + 55 * ease(ms, 2150, 1050) - 20 * ease(ms, 3750, 700);
    setWeight(Math.round(mix));
  });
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
    <section className="market-feature simulation" onFocusCapture={tour.stop} onChangeCapture={tour.stop} onClickCapture={tour.stop}>
      <div className="feature-copy">
        <p className="feature-tag">Portfolio simulator</p>
        <h2>Put an idea <em>to the test.</em></h2>
        <p>Split a virtual $10,000 between two stocks. Adjust the mix to see how a year of simulated returns compares with SPY.</p>
        <div className="stock-pickers">
          <DemoHoldingPicker label="First holding" stock={stocks[0]} excludedTicker={second} onSelect={setFirst} />
          <DemoHoldingPicker label="Second holding" stock={stocks[1]} excludedTicker={first} onSelect={setSecond} />
        </div>
        <label className="market-slider">
          {first} {weight}% <b>{second} {100 - weight}%</b>
          <input type="range" min="0" max="100" value={weight} onChange={e => setWeight(Number(e.target.value))} />
        </label>
      </div>
      <div className="feature-panel" ref={tour.ref} data-started={tour.started} data-nosnippet="">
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

export function EncryptedHoldings() {
  const [locked, setLocked] = useState(true);
  const tour = useScrollDemo(1450, ms => {
    if (ms >= 1450) setLocked(false);
  });

  return (
    <section className="market-feature vault">
      <div className="feature-copy">
        <p className="feature-tag">Encrypted holdings</p>
        <h2>Your portfolio, <em>kept private.</em></h2>
        <p>Track each position, its share of your portfolio, and your unrealized gains. Keep holdings in this browser or turn on encrypted sync across devices.</p>
        <p className="vault-note">
          <VaultIcon locked />
          Your device encrypts holdings before syncing. Unlock them with your portfolio password or recovery key.
        </p>
      </div>
      <div className="feature-panel" ref={tour.ref} data-started={tour.started} data-nosnippet="">
        <article className="feature-sheet vault-sheet" data-locked={locked}>
          <div className="watch-title">
            <h3>Holdings</h3>
            <button className="vault-button" onClick={() => {
              tour.stop();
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
