"use client";

import { RiskArtwork } from "./RiskArtwork";
import { useId, useRef, useState } from "react";
import { Logo } from "./LandingDemos";
import { formatPercent } from "./demoData";
import replay from "./signalReplay.json";

// Frozen AMZN example, Q4 2023 through Q3 2026. Quarterly USD billions except EPS and multiples.
const metrics = [
  { label: "AWS revenue", color: "#286657", values: [24.204,25.037,26.281,27.452,28.786,29.267,30.873,33.006,35.579,37.587,42.232,45.984] },
  { label: "AWS operating income", color: "#cd8124", values: [7.167,9.421,9.334,10.447,10.632,11.547,10.16,11.434,12.465,14.161,16.621,17.773] },
  { label: "Subscription sales", color: "#6277aa", values: [10.488,10.722,10.866,11.278,11.508,11.715,12.208,12.574,13.122,13.427,13.73,14.006] },
  { label: "Online store sales", color: "#ac5651", values: [70.543,54.67,55.392,61.411,75.556,57.407,61.485,67.407,82.988,64.254,70.432,68.47] },
];
// Sum the four reported quarters ending at each date to smooth holiday seasonality.
const fundamentals = [
  { label: "Revenue", values: [574.785,590.74,604.334,620.128,637.959,650.313,670.038,691.33,716.924,742.776,775.68,797.455] },
  { label: "Diluted EPS", values: [2.9,3.57,4.18,4.67,5.53,6.14,6.56,7.08,7.17,8.36,12.43,12.37] },
  { label: "Operating income", values: [36.852,47.385,54.376,60.599,68.593,71.691,76.19,76.201,79.975,85.422,93.712,104.366] },
];
const multiples = [
  { label: "EV/NOPAT", values: [52.17,48.18,44.74,38.25,38.44,32.43,35.45,36.79,37.69,32.83,35.56,34.05] },
  { label: "Adjusted TTM P/E", values: [53.82,49.90,45.85,38.79,39.03,31.29,33.74,33.93,35.50,30.39,33.09,32.24] },
];
const latest = metrics[0].values.length - 1;
const quarter = (i: number) => `Q${(i + 3) % 4 + 1} ${2023 + Math.floor((i + 3) / 4)}`;
const billions = (n: number) => "$" + n.toFixed(2) + "B";
const multiple = (n: number) => n.toFixed(2) + "×";
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

function line(values: number[], low: number, high: number) {
  return values.map((v, i) => (i * 1000 / (values.length - 1)).toFixed(2) + "," +
    (200 - 200 * (v - low) / (high - low || 1)).toFixed(2)).join(" ");
}

function FinancialSeries({ valuation = false }: { valuation?: boolean }) {
  const gradient = useId();
  const series = valuation ? multiples : fundamentals;
  const [index, setIndex] = useState(0);
  const [period, setPeriod] = useState(latest);
  const { label, values } = series[index];
  const sorted = [...values].sort((a,b) => a - b);
  const median = (sorted[5] + sorted[6]) / 2;
  const value = values[period];
  const change = period >= 4 ? formatPercent(100 * (value / values[period - 4] - 1)) + " year over year" : "";
  const amount = valuation ? multiple : label === "Diluted EPS" ? (v: number) => "$" + v.toFixed(2) : billions;
  const low = valuation ? sorted[0] * .9 : 0;
  const high = sorted[latest] * 1.06;
  const baseline = (high - median) / (high - low);
  const points = line(values,low,high);
  return (
    <article>
      <h3>{valuation ? "Valuation" : "Fundamentals"}</h3>
      <div className="research-switch" role="group" aria-label={valuation ? "Valuation multiple" : "Trailing 12-month fundamental"}>
        {series.map((item, i) => <button key={item.label} aria-pressed={i === index} onClick={() => setIndex(i)}>{item.label}</button>)}
      </div>
      <div className="financial-reading">
        <strong>{amount(value)}</strong>
        <span>{quarter(period)}<br />{valuation ? `12-quarter median  ${multiple(median)}` : "TTM" + (change ? " · " + change : "")}</span>
      </div>
      <div className="financial-plot">
        <svg key={label} viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden="true">
          {valuation ? <>
            <defs>
              <linearGradient id={gradient} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="200">
                <stop offset={baseline} stopColor="#cd5546" />
                <stop offset={baseline} stopColor="#13815c" />
              </linearGradient>
            </defs>
            <polygon points={`0,${baseline*200} ${points} 1000,${baseline*200}`} fill={`url(#${gradient})`} opacity=".13" />
            <polyline className="median-line" points={line([median,median],low,high)} />
            <polyline style={{stroke: `url(#${gradient})`}} points={points} />
          </> : values.map((v,i) => <rect key={i} x={i * 84 + 8} y={200 - v / high * 200} width="60" height={v / high * 200} rx="6" opacity={i === period ? 1 : .76} />)}
        </svg>
        {valuation && <i className="multiple-dot" style={{
          left: period / latest * 100 + "%", top: (high-value)/(high-low)*100 + "%",
          background: value > median ? "#cd5546" : "#13815c",
        }} />}
        <input type="range" min={0} max={latest} value={period} aria-label={label + " by quarter"}
          aria-valuetext={quarter(period) + ", " + amount(value)} onChange={e => setPeriod(Number(e.target.value))}
          onPointerMove={e => {
            if (e.pointerType !== "mouse" || e.buttons) return;
            const ratio = e.nativeEvent.offsetX / e.currentTarget.clientWidth;
            const next = valuation ? Math.round(ratio * latest) : Math.floor(ratio * values.length);
            if (next !== period) setPeriod(Math.max(0, Math.min(next, latest)));
          }} />
      </div>
      <div className="research-axis"><span>{quarter(0)}</span><span>{quarter(latest)}</span></div>
      <div className="metric-explanation">
        {(valuation ? [
          "Compare enterprise value with after-tax operating profit.",
          "Compare the quarter-end price with adjusted earnings per share over the prior 12 months.",
        ] : [
          "See how much Amazon sold across all its businesses.",
          "See how much profit each share represents after potential dilution.",
          "See what Amazon earned from operations before interest and taxes.",
        ]).map((text,i) => <p key={text} aria-hidden={i !== index}>{text}</p>)}
      </div>
    </article>
  );
}

function KpiLab() {
  const [selected, setSelected] = useState([0,1]);
  const [period, setPeriod] = useState(latest);
  const visible = metrics.filter((_, i) => selected.includes(i));
  const max = Math.ceil(Math.max(...visible.flatMap(m => m.values)) / 10) * 10;
  return (
    <div className="kpi-lab">
      <div>
        <div className="kpi-company"><Logo ticker="AMZN" />Amazon <small>{quarter(period)}</small></div>
        <div role="group" aria-label="Choose Amazon metrics">
          {metrics.map(({label,color,values}, i) => {
            const active = selected.includes(i);
            return <button className="kpi-choice" key={label} aria-pressed={active} aria-disabled={active && selected.length === 1}
              onClick={() => {
                if (!active) setSelected([...selected,i]);
                else if (selected.length > 1) setSelected(selected.filter(n => n !== i));
              }}>
              <i aria-hidden="true" style={active ? {background:color,borderColor:color} : undefined}>{active && "✓"}</i>
              {label}<strong>{billions(values[period])}</strong>
            </button>;
          })}
        </div>
        <small>Select metrics to compare. Choose a quarter on the chart to see its figures.</small>
      </div>
      <div className="example-kpi-plot" data-single={visible.length === 1}>
        {[1,.75,.5,.25,0].map(step => <span key={step} className="example-kpi-grid" style={{bottom:step * 100 + "%"}}>${max * step}B</span>)}
        {metrics[0].values.map((_, i) => (
          <button key={i} aria-label={quarter(i) + ", " + visible.map(m => m.label + " " + billions(m.values[i])).join(", ")}
            onPointerEnter={e => { if (e.pointerType === "mouse") setPeriod(i); }}
            onFocus={() => setPeriod(i)} onClick={() => setPeriod(i)} aria-pressed={period === i}>
            {metrics.map(m => {
              const slot = visible.indexOf(m);
              const offset = ((slot + .5) / visible.length - .5) * 100;
              const width = .92 / visible.length;
              return <i key={m.label} style={{
                background: m.color,
                opacity: slot < 0 ? 0 : 1,
                transform: slot < 0 ? "translateX(0%) scale(0,0)"
                  : `translateX(${offset}%) scale(${width},${m.values[i] / max})`,
              }} />;
            })}
            {[0,4,8,latest].includes(i) && <span>{quarter(i).replace("20","’")}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

export function CompanyResearch() {
  return (
    <section className="company-research" id="features">
      <div className="research-inner">
        <div className="research-kicker">Advanced KPIs</div>
        <h2>What drives the business?</h2>
        <p className="research-lead">Look inside Amazon’s quarterly results. Compare AWS sales with cloud profits, or bring its retail and subscription businesses into the picture.</p>
        <KpiLab />
        <div id="financials" className="company-financials">
          <FinancialSeries />
          <FinancialSeries valuation />
        </div>
        <small className="example-source">Fundamentals show trailing 12 months (TTM). Amazon · <a target="_blank" rel="noopener noreferrer" href="https://ir.aboutamazon.com/news-release/news-release-details/2026/Amazon-com-Announces-Third-Quarter-Results/default.aspx">Quarterly results ↗</a> · Historical multiples calculated by Intrisal using quarter-end prices and earnings for the corresponding period.</small>
      </div>
    </section>
  );
}

// Examples from the December 15, 2026 Risk Outlook review.
const profiles = [
  { name: "NVIDIA", ticker: "NVDA", risk: "Medium", cycle: "High",
    title: "What if customers make their own chips?",
    driver: "Some of NVIDIA’s biggest customers are designing their own AI chips. Even a partial switch could reduce orders.",
    defense: "Developers already use NVIDIA’s software, and its chips and networking equipment work together.",
    demand: "Large data center projects come in waves. A pause in spending can quickly slow chip orders.",
    up: "A major customer switches to its own chips and NVIDIA’s margins shrink.",
    down: "More customers drive growth while margins hold up." },
  { name: "Amazon", ticker: "AMZN", risk: "Low", cycle: "Low",
    title: "Who owns the shopping experience?",
    driver: "AI shopping assistants could steer orders away from Amazon by choosing other stores for customers.",
    defense: "Prime, a large marketplace and fast delivery give shoppers reasons to stay.",
    demand: "Cloud services and recurring subscriptions help cushion changes in retail spending.",
    up: "Sellers start moving a meaningful share of orders to outside shopping assistants.",
    down: "Assistants keep routing purchases through Amazon as sales grow." },
  { name: "Nike", ticker: "NKE", risk: "High", cycle: "Moderate",
    title: "Can Nike win back demand?",
    driver: "Weaker sales of classic shoes and pressure in China make a recovery harder. Both affect important parts of Nike’s business.",
    defense: "New running shoes and stronger wholesale demand in North America could help offset those declines.",
    demand: "Shoppers can put off buying new shoes when household budgets tighten.",
    up: "Sales in China keep falling while competitors grow.",
    down: "Classic shoes and sales in China recover as margins improve." },
];

function Disclosure({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="research-disclosure">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {title}<span aria-hidden="true" />
      </button>
      <div id={id} inert={!open}><div>{children}</div></div>
    </div>
  );
}

function RiskScale({ title, level }: { title: string; level: string }) {
  const count = level === "High" ? 3 : level === "Low" ? 1 : 2;
  return <div className="outlook-scale" data-level={level}>
    {title}
    <strong>{level}</strong>
    <div aria-hidden="true">{[1,2,3].map(i => <i key={i} data-lit={i <= count} />)}</div>
  </div>;
}

export function RiskProfiles() {
  const [profile, setProfile] = useState(profiles[0]);
  const dialog = useRef<HTMLDialogElement>(null);
  function openReport(item: typeof profiles[number]) {
    setProfile(item);
    dialog.current?.showModal();
  }

  async function closeReport() {
    const report = dialog.current;
    if (!report?.open || report.hasAttribute("data-closing")) return;

    report.setAttribute("data-closing", "");
    const exit = report.getAnimations().find(
      animation => animation instanceof CSSAnimation && animation.animationName === "risk-report-out",
    );
    if (exit) await exit.finished.catch(() => {});
    if (report.open) report.close();
    report.removeAttribute("data-closing");
  }
  return (
    <section id="risk-outlook" className="risk-profiles" aria-labelledby="risk-heading">
      <div className="risk-stage">
        <div className="risk-copy">
          <div className="research-kicker">Risk Outlook</div>
          <h2 id="risk-heading">Where’s<br />the risk?</h2>
          <p>Explore what could hurt each business and what helps it weather a downturn.</p>
          <button type="button" onClick={() => openReport(profiles[0])}>Explore risk profiles <span aria-hidden="true">&rarr;</span></button>
        </div>
        {profiles.map(item => (
          <button type="button" key={item.ticker} className="risk-tile risk-art" data-stock={item.ticker}
            onClick={() => openReport(item)} aria-label={`View ${item.name} risk profile`}>
            <RiskArtwork ticker={item.ticker} />
            <span>{item.name}</span>
          </button>
        ))}
        {profiles.map(item => (
          <button type="button" key={item.name} className="risk-tile risk-stat" data-stock={item.ticker}
            onClick={() => openReport(item)}>
            <b>{item.ticker}</b>
            <RiskScale title="Business Model Risk" level={item.risk} />
          </button>
        ))}
        <div className="risk-tile risk-wave" aria-hidden="true" />
        <div className="risk-tile risk-wave risk-wave-alt" aria-hidden="true" />
      </div>
      <dialog ref={dialog} className="risk-report" aria-label="Example risk profiles" data-lenis-prevent=""
        onCancel={event => {
          event.preventDefault();
          void closeReport();
        }}
        onClick={event => { if (event.target === event.currentTarget) void closeReport(); }}>
        <div className="risk-content">
          <button className="risk-dismiss" type="button" aria-label="Close risk profile" onClick={closeReport}>&times;</button>
          <div className="profile-picker" role="group" aria-label="Explore an example risk profile">
            {profiles.map(item => (
              <button key={item.name} aria-pressed={item === profile} onClick={() => setProfile(item)}>
                {item.name}
              </button>
            ))}
          </div>
          <div key={profile.name}>
            <header><strong>{profile.name}</strong><small>Example profile</small></header>
            <div className="risk-rating">
              <RiskScale title="Business Model Risk" level={profile.risk} />
              <RiskScale title="Cyclicality" level={profile.cycle} />
            </div>
            <h3>{profile.title}</h3>
            <p>{profile.driver}</p>
            <Disclosure title={"What protects " + profile.name + "?"}><p>{profile.defense}</p></Disclosure>
            <Disclosure title="What drives the cycle?"><p>{profile.demand}</p></Disclosure>
            <Disclosure title="What could change the rating?">
              <p><strong>Higher risk</strong> · {profile.up}</p>
              <p><strong>Lower risk</strong> · {profile.down}</p>
            </Disclosure>
          </div>
        </div>
      </dialog>
    </section>
  );
}

const dateLabel = (date: string) => new Date(date).toLocaleDateString("en-US", { month:"short", day:"numeric", year:"numeric", timeZone:"UTC" });
export function SignalReplay() {
  const fillId = useId();
  const [period, setPeriod] = useState(replay.periods.find(p => p.years === 5) ?? replay.periods[0]);
  const { signal, spy, first, trades, years } = period;
  const strategies = [
    { id: "signal", label: "Intrisal signals", values: signal },
    { id: "spy", label: "S&P 500 ETF (SPY)", values: spy },
  ];
  const values = [...signal, ...spy];
  const interval = years === 1 ? 1000 : 5000;
  const low = Math.floor(Math.min(...values) / interval) * interval;
  const high = Math.ceil(Math.max(...values) / interval) * interval;
  const ticks = Array.from({ length: (high - low) / interval + 1 }, (_, index) => low + index * interval);
  const plotBottom = (value: number) => (5 + (value - low) / (high - low) * 200) / 2.1 + "%";
  const signalPoints = line(signal, low, high);
  const result = signal.at(-1)!;
  const difference = (benchmark: number[]) => {
    const delta = result - benchmark.at(-1)!;
    return money.format(Math.abs(delta)) + (delta >= 0 ? " ahead of " : " behind ");
  };

  return (
    <section id="signals" className="signal-replay" data-nosnippet="">
      <div className="research-inner">
        <div className="research-kicker">Intrisal signals</div>
        <h2>How hard is it to beat the S&amp;P 500?</h2>
        <div className="replay-body">
          <div className="benchmark-stat">
            <p><strong><span>Only</span> 10.7%</strong> of active U.S. large-cap funds matched or beat the S&amp;P 500 over <b>five years.</b></p>
            <div className="benchmark-dots" aria-hidden="true">
              {Array.from({ length: 100 }, (_, index) => <i key={index} />)}
            </div>
            <p>Over 20 years, the share fell to <b>7.4%.</b></p>
            <small>Periods ending June 30, 2026 · <a href="https://www.spglobal.com/spdji/en/spiva/article/spiva-us/" target="_blank" rel="noopener noreferrer">SPIVA U.S. Mid-Year 2026</a></small>
          </div>
          <div className="replay-example">
            <div className="replay-controls">
              <div>
                <h3>Hypothetical backtest</h3>
                <p>Growth of {money.format(replay.initial)} over {years} {years === 1 ? "year" : "years"}</p>
              </div>
              <div className="research-switch replay-periods" role="group" aria-label="Backtest length">
                <span className="replay-period-thumb" data-position={replay.periods.indexOf(period)} aria-hidden="true" />
                {replay.periods.map(p => <button key={p.years} aria-pressed={years === p.years} onClick={() => setPeriod(p)}>{p.years}Y</button>)}
              </div>
            </div>
            <div className="replay-totals" aria-live="polite">
              {strategies.map(({ id, label, values }) => {
                const ending = values.at(-1)!;
                return <div key={id} className={`replay-${id}`}>
                  <span>{label}</span>
                  <div key={years} className="replay-total-value">
                    <strong>{money.format(ending)}</strong>
                    <b>{formatPercent(100 * (ending / replay.initial - 1))}</b>
                  </div>
                </div>;
              })}
            </div>
            <div className="replay-chart" key={years}>
              <div className="replay-plot">
                <svg viewBox="0 -5 1000 210" preserveAspectRatio="none" aria-label="Monthly portfolio values for Intrisal signals and SPY" role="img">
                  <defs>
                    <linearGradient id={fillId} x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--signal-gold)" stopOpacity=".27" />
                      <stop offset="100%" stopColor="var(--signal-gold)" stopOpacity=".015" />
                    </linearGradient>
                  </defs>
                  <polygon points={`0,200 ${signalPoints} 1000,200`} fill={`url(#${fillId})`} />
                  {strategies.slice().reverse().map(({ id, values }) => (
                    <polyline key={id} className={`replay-${id}`} points={id === "signal" ? signalPoints : line(values, low, high)} />
                  ))}
                </svg>
                {ticks.map(value => <small key={value} style={{ bottom: plotBottom(value) }}>{money.format(value)}</small>)}
                {strategies.map(({ id, values }) => (
                  <span key={id} className={`replay-endpoint replay-${id}`} style={{ bottom: plotBottom(values.at(-1)!) }} aria-hidden="true" />
                ))}
              </div>
              <div className="research-axis"><span>{dateLabel(first)}</span><span>{dateLabel(replay.end)}</span></div>
            </div>
            <div className="replay-summary">
              <p>Signals finished <strong>{difference(spy)}SPY</strong>.</p>
              <span>{replay.tickers.join(" · ")}</span>
            </div>
          </div>
        </div>
        <div className="replay-disclosure">
          <p>We selected six stocks from 52 candidates in hindsight because the reconstructed signals beat SPY in all three periods. Other portfolios may perform differently. Past performance does not predict future returns.</p>
          <Disclosure title="How we calculated it">
            <p>We tested four combinations of entry and exit rules and chose the six stocks and rule with the largest estimated minimum lead against both SPY and holding the same stocks across all three periods. All three periods overlap and end on the same date.</p>
            <p>Each period starts with {money.format(replay.initial)} split equally among {replay.tickers.join(", ")}. The model invests each allocation at the next close after a Buy or Strong Buy signal and moves it back to cash after a Sell. Hold leaves it unchanged. Cash earns no interest.</p>
            <p>Intrisal reconstructed historical signals using stored data, which may include later revisions. This run made {trades} trades. The comparison invests the same starting amount in SPY at the first close and holds it throughout. Values use adjusted closing prices, sampled monthly, with no taxes, trading costs or slippage. Stock selection can explain outperformance against SPY.</p>
          </Disclosure>
        </div>
      </div>
    </section>
  );
}
