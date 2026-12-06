"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { BrandLogo } from "@/components/BrandLogo";
import {
  CHART_TICKERS,
  DEMO_STOCKS,
  SIGNAL_REASON,
  demoStock,
  formatPercent,
  formatPrice,
  type DemoSignal,
  type DemoStock,
} from "@/components/landing/demoData";
import { navigateWithCurtain } from "@/lib/routeTransition";
import { useSessionUser } from "@/lib/useSessionUser";

type Size = { w: number; h: number };

const RANGES = [
  ["3M", 63],
  ["6M", 126],
  ["1Y", 252],
] as const;
type RangeKey = (typeof RANGES)[number][0];

const cssVars = (vars: Record<string, string | number>) => vars as CSSProperties;

/** True once the element has scrolled into view (and, unless `once` is false, stays true). */
function useInView<T extends Element>(threshold: number, once = true) {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          if (once) observer.disconnect();
        } else if (!once) {
          setInView(false);
        }
      },
      { threshold },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [threshold, once]);

  return [ref, inView] as const;
}

/** Tracks an element's pixel box so SVG demos can draw 1:1 — crisp strokes and text at any width. */
function useBoxSize<T extends Element>(initial: Size) {
  const ref = useRef<T>(null);
  const [size, setSize] = useState(initial);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const apply = () => {
      const w = Math.round(node.clientWidth);
      const h = Math.round(node.clientHeight);
      if (!w || !h) return;
      setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    apply();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(apply);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return [ref, size] as const;
}

function ArrowIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 8h10M9 4l4 4-4 4" />
    </svg>
  );
}

function Coin({ ticker }: { ticker: string }) {
  return (
    <span className="landing-coin" aria-hidden="true">
      <BrandLogo tk={ticker} />
    </span>
  );
}

const signalTone = (signal: DemoSignal) => (signal === "Hold" ? "neutral" : "positive");

/* ---------- Graph Analysis ---------- */

function PriceChart({ stock, days, size, drawKey }: { stock: DemoStock; days: number; size: Size; drawKey: string }) {
  const maskId = "landing-mask-" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const compact = size.w < 560;
  const left = compact ? 46 : 62;
  const right = size.w - (compact ? 14 : 22);
  const top = 14;
  const bottom = size.h - (compact ? 28 : 34);

  const lines = [stock.closes, stock.shortSma, stock.longSma].map((line) => line.slice(-days));
  const values = lines.flat();
  const low = Math.min(...values);
  const high = Math.max(...values);
  const padding = (high - low) * 0.08 || 1;
  const max = high + padding;
  const min = Math.max(0, low - padding);
  const xAt = (progress: number) => left + progress * (right - left);
  const yAt = (value: number) => bottom - ((value - min) / (max - min)) * (bottom - top);
  const [closePoints, shortPoints, longPoints] = lines.map((line) =>
    line.map((value, i) => `${xAt(i / (line.length - 1)).toFixed(1)},${yAt(value).toFixed(1)}`).join(" "),
  );
  const tipY = yAt(lines[0][lines[0].length - 1]);
  const timeTicks = compact ? [0, 2, 4] : [0, 1, 2, 3, 4];

  return (
    <svg
      className="landing-chart"
      viewBox={`0 0 ${size.w} ${size.h}`}
      role="img"
      aria-label={stock.ticker + " sample closing prices with 50-day and 200-day moving averages"}
    >
      {[0, 1, 2, 3, 4].map((tick) => {
        const value = max - ((max - min) * tick) / 4;
        const y = yAt(value);
        return (
          <g key={tick}>
            <line x1={left} x2={right} y1={y} y2={y} />
            <text x={left - 10} y={y} textAnchor="end" dominantBaseline="middle">
              ${Math.round(value).toLocaleString("en-US")}
            </text>
          </g>
        );
      })}
      {timeTicks.map((tick) => (
        <text key={tick} x={xAt(tick / 4)} y={size.h - 6} textAnchor={tick === 4 ? "end" : tick === 0 ? "start" : "middle"}>
          {tick === 4 ? "Latest" : `${Math.round((days - 1) * (1 - tick / 4))}d ago`}
        </text>
      ))}
      {/* Keyed so a new stock or range remounts the lines and they draw in again. */}
      <g key={drawKey}>
        <mask id={maskId} maskUnits="userSpaceOnUse" x={0} y={0} width={size.w} height={size.h}>
          <polyline className="landing-draw landing-chart-reveal" points={longPoints} pathLength={1} />
        </mask>
        <polyline className="landing-chart-long" points={longPoints} mask={`url(#${maskId})`} />
        <polyline className="landing-draw landing-chart-short" points={shortPoints} pathLength={1} />
        <polyline className="landing-draw landing-chart-close" points={closePoints} pathLength={1} />
        <g className="landing-tip" transform={`translate(${right.toFixed(1)} ${tipY.toFixed(1)})`}>
          <circle className="landing-tip-ring" r={5} />
          <circle className="landing-tip-dot" r={4} />
        </g>
      </g>
    </svg>
  );
}

const graphTour: readonly RangeKey[] = ["1Y", "6M", "3M"];

function GraphDemo() {
  const [frameRef, inView] = useInView<HTMLDivElement>(0.2);
  const [demoRef, visible] = useInView<HTMLElement>(0.2, false);
  const [plotRef, size] = useBoxSize<HTMLDivElement>({ w: 960, h: 420 });
  const [{ stockIndex, range }, setView] = useState({ stockIndex: 0, range: graphTour[0] });
  const [redrawn, setRedrawn] = useState(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    setPlaying(!window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  useEffect(() => {
    if (!playing || !visible) return;
    const timer = window.setInterval(() => {
      setView(({ stockIndex }) => {
        const nextIndex = (stockIndex + 1) % CHART_TICKERS.length;
        return { stockIndex: nextIndex, range: graphTour[nextIndex] };
      });
      setRedrawn(true);
    }, 4200);
    return () => window.clearInterval(timer);
  }, [playing, visible]);

  const ticker = CHART_TICKERS[stockIndex];
  const stock = demoStock(ticker);
  const days = RANGES.find(([key]) => key === range)?.[1] ?? 252;
  const drawKey = ticker + ":" + range;
  const tone = signalTone(stock.signal);

  return (
    <div
      className={"landing-graph landing-reveal" + (inView ? " is-inview" : "")}
      ref={frameRef}
      data-redrawn={redrawn ? "true" : undefined}
      data-nosnippet=""
    >
      <div className="landing-graph-controls">
        <div
          className="landing-switch"
          role="group"
          aria-label="Sample stock"
          style={cssVars({ "--index": stockIndex })}
        >
          {CHART_TICKERS.map((item, index) => (
            <button
              type="button"
              key={item}
              aria-pressed={item === ticker}
              onClick={() => {
                setPlaying(false);
                if (item === ticker) return;
                setView({ stockIndex: index, range });
                setRedrawn(true);
              }}
            >
              {item}
            </button>
          ))}
        </div>
        <button type="button" className="landing-demo-playback" onClick={() => setPlaying(value => !value)}>
          {playing ? "Pause demo" : "Play demo"}
        </button>
      </div>

      <article className="landing-window" aria-label={stock.ticker + " graph analysis sample"} ref={demoRef}>
        <header className="landing-window-head">
          <div className="landing-ident">
            <Coin ticker={stock.ticker} />
            <div>
              <strong>{stock.ticker}</strong>
              <span className="landing-ident-name">
                {stock.name} · {stock.exchange}
              </span>
            </div>
          </div>
          <div className="landing-featured-signal" aria-live={playing ? "off" : "polite"}>
            <span className="landing-reading-label">Sample signal</span>
            <strong key={stock.ticker} className="landing-signal" data-tone={tone}>{stock.signal}</strong>
            <small>{SIGNAL_REASON[stock.signal]}</small>
          </div>
          <div className="landing-ranges" role="group" aria-label="Chart range">
            {RANGES.map(([key]) => (
              <button
                type="button"
                key={key}
                aria-pressed={key === range}
                onClick={() => {
                  setPlaying(false);
                  if (key === range) return;
                  setView({ stockIndex, range: key });
                  setRedrawn(true);
                }}
              >
                {key}
              </button>
            ))}
          </div>
        </header>

        <div className="landing-plot" ref={plotRef}>
          <PriceChart stock={stock} days={days} size={size} drawKey={drawKey} />
        </div>

        <div className="landing-legend-row">
          <ul className="landing-legend" aria-label="Chart legend">
            <li className="landing-legend-close">Closing price</li>
            <li className="landing-legend-short">50-day SMA</li>
            <li className="landing-legend-long">200-day SMA</li>
          </ul>
          <span className="landing-sample-note">Sample data</span>
        </div>

        <dl className="landing-strip" aria-label="Latest sample snapshot">
          <div>
            <dt>Price</dt>
            <dd className="landing-figure">${formatPrice(stock.price)}</dd>
            <dd className="landing-caption">Sample closing price</dd>
          </div>
          <div>
            <dt>1Y return</dt>
            <dd className="landing-figure" data-tone={stock.yearReturn >= 0 ? "positive" : "negative"}>
              {formatPercent(stock.yearReturn)}
            </dd>
            <dd className="landing-caption">252 sessions</dd>
          </div>
          <div className="landing-strip-range">
            <dt>52-Week Range</dt>
            <dd>
              <div className="landing-range-track" aria-hidden="true">
                <span style={{ left: stock.position.toFixed(1) + "%" }} />
              </div>
              <div className="landing-range-labels">
                <span>${formatPrice(stock.low)}</span>
                <span>${formatPrice(stock.high)}</span>
              </div>
            </dd>
          </div>
        </dl>
      </article>
    </div>
  );
}

/* ---------- Watchlist ---------- */

function Sparkline({ values }: { values: number[] }) {
  const width = 104;
  const height = 30;
  const low = Math.min(...values);
  const high = Math.max(...values);
  const span = high - low || 1;
  const points = values
    .map((value, i) => `${((i / (values.length - 1)) * width).toFixed(1)},${(height - 3 - ((value - low) / span) * (height - 6)).toFixed(1)}`)
    .join(" ");
  return (
    <svg className="landing-spark" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <polyline className="landing-draw" points={points} pathLength={1} />
    </svg>
  );
}

function WatchDemo() {
  const [frameRef, inView] = useInView<HTMLDivElement>(0.25);
  const [selected, setSelected] = useState(DEMO_STOCKS[0].ticker);
  // Three months of closes, thinned so the row sparkline stays light.
  const sparks = useMemo(
    () => DEMO_STOCKS.map((stock) => stock.closes.slice(-63).filter((_, i) => i % 3 === 0)),
    [],
  );

  return (
    <div className={"landing-watch landing-reveal" + (inView ? " is-inview" : "")} ref={frameRef} data-nosnippet="">
      <div className="landing-dock" role="group" aria-label="Stock shortcuts">
        {DEMO_STOCKS.map((stock, index) => (
          <button
            type="button"
            key={stock.ticker}
            className="landing-chip"
            aria-pressed={stock.ticker === selected}
            aria-label={stock.ticker + ", " + formatPercent(stock.change) + " today"}
            style={cssVars({ "--d": index })}
            onClick={() => setSelected(stock.ticker)}
          >
            <Coin ticker={stock.ticker} />
            <span className="landing-chip-ticker">{stock.ticker}</span>
            <span className="landing-chip-chg" data-dir={stock.change >= 0 ? "up" : "down"}>
              {formatPercent(stock.change)}
            </span>
          </button>
        ))}
      </div>

      <ul className="landing-rows" aria-label="Watchlist sample">
        {DEMO_STOCKS.map((stock, index) => (
          <li key={stock.ticker} style={cssVars({ "--d": index })}>
            <button type="button" aria-pressed={stock.ticker === selected} onClick={() => setSelected(stock.ticker)}>
              <Coin ticker={stock.ticker} />
              <span className="landing-row-name">
                <strong>{stock.ticker}</strong>
                <span>{stock.name}</span>
              </span>
              <Sparkline values={sparks[index]} />
              <span className="landing-row-price">${formatPrice(stock.price)}</span>
              <span className="landing-row-chg" data-dir={stock.change >= 0 ? "up" : "down"}>
                {formatPercent(stock.change, 2)}
              </span>
              <span className="landing-row-signal" data-tone={signalTone(stock.signal)}>
                {stock.signal}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className="landing-sample-note">Sample data</p>
    </div>
  );
}

const growthRates: Record<string, number> = { NVDA: 93, MSFT: 18, COST: 8, LLY: 45, AMZN: 15, GOOG: 22 };
const signals = ["All", "Strong Buy", "Buy", "Hold"] as const;
type FilterSignal = (typeof signals)[number];
const tour: readonly [FilterSignal, number][] = [["All", 0], ["Strong Buy", 0], ["Strong Buy", 25], ["All", 25], ["Buy", 10]];

function ScreenerDemo() {
  const [ref, visible] = useInView<HTMLDivElement>(0.35, false);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [[signal, minimum], setFilter] = useState(tour[0]);
  useEffect(() => {
    setPlaying(!window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);
  useEffect(() => {
    if (!playing || !visible) return;
    const timer = window.setTimeout(() => {
      const next = (step + 1) % tour.length;
      setStep(next);
      setFilter(tour[next]);
    }, 3300);
    return () => window.clearTimeout(timer);
  }, [playing, visible, step]);

  function select(nextSignal: FilterSignal, growth: number) {
    setPlaying(false);
    setFilter([nextSignal, growth]);
  }
  const matches = DEMO_STOCKS.filter(stock => (signal === "All" || signal === stock.signal) && growthRates[stock.ticker] >= minimum);
  return (
    <div className="landing-screen" ref={ref} data-nosnippet="">
      <header className="screen-toolbar"><span>Sample screener</span>
        <button type="button" onClick={() => setPlaying(!playing)}>{playing ? "Pause demo" : "Play demo"}</button>
      </header>
      <div className="screen-controls">
        <div role="group" aria-label="Filter by signal" className="screen-pills">
          {signals.map(item => <button type="button" key={item} aria-pressed={item === signal} onClick={() => select(item, minimum)}>{item}</button>)}
        </div>
        <label>Minimum TTM revenue growth <strong>{minimum}%</strong>
          <input type="range" min="0" max="100" value={minimum} onChange={event => select(signal, Number(event.target.value))} />
        </label>
      </div>
      <div className="screen-results">
        <header><span>{matches.length} {matches.length === 1 ? "match" : "matches"}</span><span>TTM growth</span></header>
        {matches.map(stock => <div className="screen-result" key={stock.ticker}>
          <div><Coin ticker={stock.ticker} /><strong>{stock.ticker}</strong></div>
          <span data-tone={signalTone(stock.signal)}>{stock.signal}</span>
          <b>+{growthRates[stock.ticker]}%</b>
        </div>)}
        {!matches.length && <p>No matches. Lower the growth minimum or choose another signal.</p>}
      </div>
    </div>
  );
}

/* ---------- Page sections ---------- */

function SectionHead({ kicker, title, children }: { kicker: string; title: string; children: string }) {
  const [ref, inView] = useInView<HTMLElement>(0.35);
  return (
    <header className={"landing-section-head landing-reveal" + (inView ? " is-inview" : "")} ref={ref}>
      <p className="landing-kicker">{kicker}</p>
      <h2>{title}</h2>
      <p className="landing-section-copy">{children}</p>
    </header>
  );
}

/** Product demos sampled from the platform — landing-only markup, sample data. */
export function LandingDemos() {
  return (
    <div className="landing-demos">
      <section className="landing-section landing-section-graph" id="graph-analysis" aria-label="Graph Analysis">
        <header className="landing-graph-intro">
          <h2>Graph Analysis</h2>
          <p>The signal reads the gap between the closing price and its moving averages, along with company fundamentals and valuation.</p>
        </header>
        <GraphDemo />
      </section>

      <section className="landing-section landing-section-split" aria-label="Watchlist">
        <SectionHead kicker="Watchlist" title="Your names, one glance away.">
          Keep the stocks you follow in a dock. Each one carries its price, its day and its signal.
        </SectionHead>
        <WatchDemo />
      </section>

      <section className="landing-section landing-section-split landing-section-flip" aria-label="Signal Screener">
        <SectionHead kicker="Signal Screener" title="Find stocks that fit your criteria.">
          Choose a signal and set a minimum for revenue growth. Watch the list narrow as you filter.
        </SectionHead>
        <ScreenerDemo />
      </section>
    </div>
  );
}

/** Closing band: one last way into the platform, set on a planet's horizon, with the footer below it. */
export function LandingClose() {
  const [ctaRef, ctaInView] = useInView<HTMLDivElement>(0.35);
  const { user, loading } = useSessionUser();

  return (
    <div className="landing-end">
      <div className="landing-horizon" aria-hidden="true" />
      <section className="landing-cta" aria-label="Enter Intrisal">
        <div className={"landing-cta-inner landing-reveal" + (ctaInView ? " is-inview" : "")} ref={ctaRef}>
          <h2>{user ? "Back to your watchlist." : "Look up your first stock."}</h2>
          {loading ? null : user ? (
            <button
              type="button"
              className="landing-btn landing-btn-primary landing-btn-lg"
              onClick={() => void navigateWithCurtain("/home", "to-platform")}
            >
              Open platform
              <ArrowIcon />
            </button>
          ) : (
            <a href="/signup" className="landing-btn landing-btn-primary landing-btn-lg">
              Create account
              <ArrowIcon />
            </a>
          )}
        </div>
      </section>
      <footer className="landing-foot">
        <div className="landing-foot-brand">
          <span className="landing-foot-mark">Intrisal</span>
          <span>Sample data shown for illustration. Not investment advice.</span>
        </div>
        <nav className="landing-foot-legal" aria-label="Legal">
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
        </nav>
      </footer>
    </div>
  );
}
