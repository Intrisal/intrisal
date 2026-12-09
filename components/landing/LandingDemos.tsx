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
import type { BillingAccessStatus } from "@/lib/billing";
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

function LockIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3.25" y="7.25" width="9.5" height="6.5" rx="1.75" />
      <path d="M5.5 7.25V5.25a2.5 2.5 0 0 1 5 0v2" />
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
          {inView && <PriceChart stock={stock} days={days} size={size} drawKey={drawKey} />}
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
            <dt>52-week range</dt>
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

type PortfolioLeg = {
  ticker: string;
  shares: number;
  target: number;
  averagePrice: number;
};

const PORTFOLIO_LEGS: readonly PortfolioLeg[] = [
  { ticker: "NVDA", shares: 48, target: 28, averagePrice: 96.4 },
  { ticker: "MSFT", shares: 22, target: 26, averagePrice: 372.1 },
  { ticker: "AMZN", shares: 36, target: 18, averagePrice: 168.5 },
  { ticker: "GOOG", shares: 40, target: 16, averagePrice: 141.2 },
];

function PortfolioPreview() {
  const rows = PORTFOLIO_LEGS.map((leg) => {
    const stock = demoStock(leg.ticker);
    const value = stock.price * leg.shares;
    const cost = leg.averagePrice * leg.shares;
    const gain = value - cost;
    return { ...leg, stock, value, cost, gain, gainPct: (gain / cost) * 100 };
  });
  const cash = 4200;
  const invested = rows.reduce((sum, row) => sum + row.value, 0);
  const total = invested + cash;
  const gainTotal = rows.reduce((sum, row) => sum + row.gain, 0);
  const costTotal = rows.reduce((sum, row) => sum + row.cost, 0);

  return (
    <article className="landing-portfolio" aria-label="Portfolio sample">
      <header className="landing-portfolio-head">
        <div>
          <p className="landing-reading-label">Portfolio</p>
          <strong className="landing-portfolio-value">${Math.round(total).toLocaleString("en-US")}</strong>
          <span className="landing-portfolio-gain" data-dir={gainTotal >= 0 ? "up" : "down"}>
            {formatPercent((gainTotal / costTotal) * 100, 1)} unrealized
          </span>
        </div>
        <div className="landing-portfolio-meta">
          <span className="landing-privacy-pill">
            <LockIcon />
            Encrypted vault
          </span>
          <span>{rows.length} positions · USD</span>
        </div>
      </header>

      <div className="landing-alloc" aria-hidden="true">
        {rows.map((row) => (
          <span
            key={row.ticker}
            className="landing-alloc-seg"
            style={{ width: `${((row.value / total) * 100).toFixed(2)}%` }}
            title={row.ticker}
          />
        ))}
        <span className="landing-alloc-seg is-cash" style={{ width: `${((cash / total) * 100).toFixed(2)}%` }} />
      </div>
      <ul className="landing-alloc-legend" aria-label="Allocation">
        {rows.map((row) => (
          <li key={row.ticker}>
            <Coin ticker={row.ticker} />
            <span>{row.ticker}</span>
            <b>{((row.value / total) * 100).toFixed(0)}%</b>
          </li>
        ))}
        <li>
          <span className="landing-cash-dot" aria-hidden="true">$</span>
          <span>Cash</span>
          <b>{((cash / total) * 100).toFixed(0)}%</b>
        </li>
      </ul>

      <ul className="landing-hold-rows" aria-label="Sample holdings">
        {rows.map((row) => (
          <li key={row.ticker}>
            <Coin ticker={row.ticker} />
            <span className="landing-row-name">
              <strong>{row.ticker}</strong>
              <span>{row.shares} shares · {row.target}% target</span>
            </span>
            <span className="landing-row-price">${Math.round(row.value).toLocaleString("en-US")}</span>
            <span className="landing-row-chg" data-dir={row.gain >= 0 ? "up" : "down"}>
              {formatPercent(row.gainPct, 1)}
            </span>
          </li>
        ))}
      </ul>
    </article>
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

      <PortfolioPreview />
      <p className="landing-sample-note">Sample data</p>
    </div>
  );
}

const growthRates: Record<string, number> = { NVDA: 93, MSFT: 18, COST: 8, LLY: 45, AMZN: 15, GOOG: 22 };
const signals = ["All", "Strong Buy", "Buy", "Hold"] as const;
type FilterSignal = (typeof signals)[number];
const tour: readonly [FilterSignal, number][] = [["All", 0], ["Strong Buy", 0], ["Strong Buy", 25], ["All", 25], ["Buy", 10]];

function ScreenerDemo() {
  const [frameRef, inView] = useInView<HTMLDivElement>(0.25, false);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [[signal, minimum], setFilter] = useState(tour[0]);
  useEffect(() => {
    setPlaying(!window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);
  useEffect(() => {
    if (!playing || !inView) return;
    const timer = window.setTimeout(() => {
      const next = (step + 1) % tour.length;
      setStep(next);
      setFilter(tour[next]);
    }, 3300);
    return () => window.clearTimeout(timer);
  }, [playing, inView, step]);

  function select(nextSignal: FilterSignal, growth: number) {
    setPlaying(false);
    setFilter([nextSignal, growth]);
  }
  const matches = DEMO_STOCKS.filter(stock => (signal === "All" || stock.signal === signal) && growthRates[stock.ticker] >= minimum);
  return (
    <div className={"landing-screen-wrap landing-reveal" + (inView ? " is-inview" : "")} ref={frameRef} data-nosnippet="">
      <div className="landing-screen">
        <header className="screen-toolbar">
          <span>Sample screener</span>
          <button type="button" onClick={() => setPlaying(!playing)}>{playing ? "Pause demo" : "Play demo"}</button>
        </header>
        <div className="screen-controls">
          <div role="group" aria-label="Filter by signal" className="screen-pills">
            {signals.map(item => (
              <button type="button" key={item} aria-pressed={item === signal} onClick={() => select(item, minimum)}>
                {item}
              </button>
            ))}
          </div>
          <label>
            Minimum TTM revenue growth <strong>{minimum}%</strong>
            <input type="range" min="0" max="100" value={minimum} onChange={event => select(signal, Number(event.target.value))} />
          </label>
        </div>
        <div className="screen-results">
          <header>
            <span>{matches.length} {matches.length === 1 ? "match" : "matches"}</span>
            <span>TTM growth</span>
          </header>
          {matches.map(stock => (
            <div className="screen-result" key={stock.ticker}>
              <div>
                <Coin ticker={stock.ticker} />
                <strong>{stock.ticker}</strong>
                <span className="screen-result-name">{stock.name}</span>
              </div>
              <span data-tone={signalTone(stock.signal)}>{stock.signal}</span>
              <b>+{growthRates[stock.ticker]}%</b>
            </div>
          ))}
          {!matches.length && <p>No matches. Lower the growth minimum or choose another signal.</p>}
        </div>
      </div>
      <p className="landing-sample-note">Sample data</p>
    </div>
  );
}

const SIM_WEIGHTS = [
  { ticker: "NVDA", weight: 35 },
  { ticker: "MSFT", weight: 30 },
  { ticker: "AMZN", weight: 20 },
] as const;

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

function SimulationDemo() {
  const [frameRef, inView] = useInView<HTMLDivElement>(0.25);
  const [plotRef, size] = useBoxSize<HTMLDivElement>({ w: 640, h: 220 });
  const portfolio = useMemo(() => buildSimSeries(120, 0x51a7, 0.0018, 0.012), []);
  const spy = useMemo(() => buildSimSeries(120, 0x82c1, 0.0009, 0.008), []);
  const capital = 100_000;
  const portfolioReturn = portfolio[portfolio.length - 1] / portfolio[0] - 1;
  const spyReturn = spy[spy.length - 1] / spy[0] - 1;
  const cashWeight = 15;

  const chart = useMemo(() => {
    const left = 8;
    const right = size.w - 8;
    const top = 12;
    const bottom = size.h - 18;
    const low = Math.min(...portfolio, ...spy);
    const high = Math.max(...portfolio, ...spy);
    const pad = (high - low) * 0.08 || 1;
    const min = low - pad;
    const max = high + pad;
    const xAt = (i: number, len: number) => left + (i / (len - 1)) * (right - left);
    const yAt = (value: number) => bottom - ((value - min) / (max - min)) * (bottom - top);
    const toPoints = (line: number[]) =>
      line.map((value, i) => `${xAt(i, line.length).toFixed(1)},${yAt(value).toFixed(1)}`).join(" ");
    return {
      portfolio: toPoints(portfolio),
      spy: toPoints(spy),
    };
  }, [portfolio, spy, size.h, size.w]);

  return (
    <div className={"landing-sim landing-reveal" + (inView ? " is-inview" : "")} ref={frameRef} data-nosnippet="">
      <article className="landing-sim-card" aria-label="Simulation sample">
        <header className="landing-sim-head">
          <div>
            <p className="landing-reading-label">Paper portfolio</p>
            <strong>${capital.toLocaleString("en-US")}</strong>
            <span>Starting capital</span>
          </div>
          <dl className="landing-sim-metrics">
            <div>
              <dt>Portfolio</dt>
              <dd data-dir={portfolioReturn >= 0 ? "up" : "down"}>{formatPercent(portfolioReturn * 100, 1)}</dd>
            </div>
            <div>
              <dt>vs SPY</dt>
              <dd data-dir={portfolioReturn - spyReturn >= 0 ? "up" : "down"}>
                {formatPercent((portfolioReturn - spyReturn) * 100, 1)}
              </dd>
            </div>
          </dl>
        </header>

        <div className="landing-sim-plot" ref={plotRef}>
          <svg className="landing-sim-chart" viewBox={`0 0 ${size.w} ${size.h}`} role="img" aria-label="Sample portfolio versus SPY">
            <polyline className="landing-sim-spy" points={chart.spy} />
            <polyline className={"landing-draw landing-sim-port" + (inView ? " is-draw" : "")} points={chart.portfolio} pathLength={1} />
          </svg>
        </div>
        <ul className="landing-sim-legend" aria-label="Chart legend">
          <li className="is-port">Your simulation</li>
          <li className="is-spy">SPY benchmark</li>
        </ul>

        <ul className="landing-sim-weights" aria-label="Sample allocation">
          {SIM_WEIGHTS.map((row) => (
            <li key={row.ticker}>
              <Coin ticker={row.ticker} />
              <span>{row.ticker}</span>
              <div className="landing-sim-bar" aria-hidden="true">
                <i style={{ width: `${row.weight}%` }} />
              </div>
              <b>{row.weight}%</b>
            </li>
          ))}
          <li>
            <span className="landing-cash-dot" aria-hidden="true">$</span>
            <span>Cash</span>
            <div className="landing-sim-bar" aria-hidden="true">
              <i className="is-cash" style={{ width: `${cashWeight}%` }} />
            </div>
            <b>{cashWeight}%</b>
          </li>
        </ul>
      </article>
      <p className="landing-sample-note">Sample data</p>
    </div>
  );
}

/* ---------- Page sections ---------- */

function SectionHead({
  kicker,
  title,
  children,
  callout,
}: {
  kicker: string;
  title: string;
  children: string;
  callout?: { title: string; body: string };
}) {
  const [ref, inView] = useInView<HTMLElement>(0.35);
  return (
    <header className={"landing-section-head landing-reveal" + (inView ? " is-inview" : "")} ref={ref}>
      <p className="landing-kicker">{kicker}</p>
      <h2>{title}</h2>
      <p className="landing-section-copy">{children}</p>
      {callout ? (
        <div className="landing-privacy-callout">
          <span className="landing-privacy-icon" aria-hidden="true">
            <LockIcon />
          </span>
          <div>
            <strong>{callout.title}</strong>
            <p>{callout.body}</p>
          </div>
        </div>
      ) : null}
    </header>
  );
}

/** Product demos sampled from the platform — landing-only markup, sample data. */
export function LandingDemos() {
  return (
    <div className="landing-demos">
      <section className="landing-section landing-section-graph" id="graph-analysis" aria-label="Graph Analysis">
        <header className="landing-graph-intro">
          <p className="landing-kicker">Graph Analysis</p>
          <h2>See the signal take shape.</h2>
          <p>
            Closing price, moving averages, fundamentals, and valuation, combined into a rule-based research signal for your own review.
          </p>
        </header>
        <GraphDemo />
      </section>

      <section className="landing-section landing-section-split" aria-label="Watchlist and Portfolio">
        <SectionHead
          kicker="Watchlist & Portfolio"
          title="Follow names. Track what you own."
          callout={{
            title: "Encrypted holdings, private by default",
            body: "Optional sync stores holdings as client-side encrypted ciphertext. Intrisal does not hold your decryption password or recovery key. Anyone with your password, recovery key, or unlocked device may still access that data.",
          }}
        >
          A dock for the stocks you watch, and a clean portfolio view for holdings, target weights, and unrealized gains.
        </SectionHead>
        <WatchDemo />
      </section>

      <section className="landing-section landing-section-split landing-section-flip" aria-label="Signal Screener">
        <SectionHead kicker="Signal Screener" title="Narrow the market to your criteria.">
          Filter by signal and revenue growth. The list tightens as you move the controls.
        </SectionHead>
        <ScreenerDemo />
      </section>

      <section className="landing-section landing-section-split" aria-label="Simulation">
        <SectionHead kicker="Simulation" title="Practice the allocation before you commit.">
          Set capital, weight each name, and compare your paper portfolio against SPY with no real money at risk.
        </SectionHead>
        <SimulationDemo />
      </section>
    </div>
  );
}

/** Closing band: one last way into the platform, set on a planet's horizon, with the footer below it. */
export function LandingClose() {
  const [ctaRef, ctaInView] = useInView<HTMLDivElement>(0.35);
  const { user, loading } = useSessionUser();
  const [billing, setBilling] = useState<BillingAccessStatus | null>(null);

  useEffect(() => {
    if (!user?.id) {
      setBilling(null);
      return;
    }
    let cancelled = false;
    fetch("/api/billing/status", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: BillingAccessStatus | null) => {
        if (!cancelled) setBilling(data);
      })
      .catch(() => {
        if (!cancelled) setBilling(null);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  const hasAccess = billing?.hasAccess === true;

  return (
    <div className="landing-end">
      <div className="landing-horizon" aria-hidden="true" />
      <section className="landing-cta" aria-label="Enter Intrisal">
        <div className={"landing-cta-inner landing-reveal" + (ctaInView ? " is-inview" : "")} ref={ctaRef}>
          <h2>{hasAccess ? "Back into your platform." : "Look up your first stock."}</h2>
          {loading ? null : hasAccess ? (
            <button
              type="button"
              className="landing-btn landing-btn-primary landing-btn-lg"
              onClick={() => void navigateWithCurtain("/home", "to-platform")}
            >
              Open platform
              <ArrowIcon />
            </button>
          ) : (
            <a href="/pricing" className="landing-btn landing-btn-primary landing-btn-lg">
              Start 7-day free trial
              <ArrowIcon />
            </a>
          )}
        </div>
      </section>
      <footer className="landing-foot">
        <div className="landing-foot-brand">
          <span className="landing-foot-mark">Intrisal</span>
          <span>Educational tools only, not investment advice. Sample data shown for illustration.</span>
        </div>
        <nav className="landing-foot-legal" aria-label="Legal">
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
        </nav>
      </footer>
    </div>
  );
}
