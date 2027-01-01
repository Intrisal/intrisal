import { createContext, useContext, useState, type CSSProperties } from "react";
import { displayCompanyName } from "@/lib/market";
import type { PeerManager } from "@/lib/investPeerMatch";
import type history from "@/lib/thirteenF/history.json";
import { BrandLogo } from "./BrandLogo";
import { PageScrollbar } from "./PageScrollbar";

type HistoricalReport = typeof history["1649339"][number];
type Position = Omit<HistoricalReport["positions"][number], "ticker"> & { ticker: string | null; symbol?: string };
export type Report = Omit<HistoricalReport, "positions"> & { positions: Position[]; amendment?: string; amended?: string };
export type Profile = PeerManager & { person?: string; reports?: Report[] };

const colors = ["#518dfa", "#53cdb3", "#b098ef", "#f1b767", "#eb868b", "#98a9be"];
const pct = (n: number) => n < .005 ? "<0.01%" : n.toFixed(2) + "%";
type Slice = { label: string; value: number };

export const PortfolioReturn = createContext<{ quarter: number; search: string; slice?: number } | null>(null);

const dollars = new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", notation: "compact", minimumFractionDigits: 2, maximumFractionDigits: 2,
});

function Breakdown({ slices, count, value }: { slices: Slice[]; count: number; value?: number }) {
  const initial = useContext(PortfolioReturn);
  const [selected, setSelected] = useState(initial?.slice);
  const [hover, setHover] = useState<number>();
  const [focus, setFocus] = useState<number>();
  const total = slices.reduce((sum, item) => sum + item.value, 0);
  if (!total) return null;
  const index = hover ?? focus ?? selected;
  const active = index == null ? undefined : slices[index];
  function interaction(i: number) {
    return {
      "data-active": index === i,
      onPointerEnter: (event: React.PointerEvent) => {
        if (event.pointerType !== "touch") setHover(i);
      },
      onPointerLeave: () => setHover(undefined),
      onClick: () => setSelected(previous => previous === i ? undefined : i),
    };
  }
  let offset = 0;
  return <section className="portfolio-mix" data-slice={selected}>
    <div className="portfolio-ring">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        {slices.map((slice, i) => {
          const start = offset;
          const length = slice.value * 100 / total;
          offset += length;
          const gap = slices.length === 1 ? 0 : Math.min(.42, length / 6);
          return <circle key={i} cx="50" cy="50" r="42" pathLength="100"
            transform="rotate(-90 50 50)" stroke={colors[i]}
            strokeDasharray={length - gap + " 100"} strokeDashoffset={-start} {...interaction(i)} />;
        })}
      </svg>
      <div><strong title={value?.toLocaleString("en-US")}>{active ? pct(active.value) : value == null ? count : dollars.format(value)}</strong>
        <span>{active?.label ?? (value == null ? "Holdings" : "Fund value")}</span></div>
    </div>
    <div className="portfolio-key">
      <h3>Portfolio allocation</h3>
      {slices.map((slice, i) => <button key={i} type="button" aria-pressed={selected === i}
        onFocus={event => { if (event.target.matches(":focus-visible")) setFocus(i); }}
        onBlur={() => setFocus(undefined)} {...interaction(i)}>
        <i style={{ background: colors[i] }} />
        <span>{slice.label}</span><b>{pct(slice.value)}</b>
      </button>)}
    </div>
  </section>;
}

function Security({ ticker: tracked, symbol, name, onSelect }: { ticker: string | null; symbol?: string; name: string; onSelect: (ticker: string) => void }) {
  const ticker = tracked ?? symbol ?? null;
  const linked = ticker && ticker !== "BRKR Series A";
  const content = <>
    <span className="manager-logo">{linked ? <BrandLogo tk={ticker} /> : name[0]}</span>
    <span><b>{ticker ?? name}</b>{ticker && <small>{name}</small>}</span>
  </>;
  return linked ? <button className="stock-id" onClick={() => onSelect(ticker)}>{content}</button>
    : <span className="stock-id">{content}</span>;
}

export function HoldingsView({ holdings, onSelect }: { holdings: (PeerManager["holdings"][number] & { shares?: number; value?: number })[]; onSelect: (ticker: string) => void }) {
  const value = holdings.length && holdings.every(p => p.value != null)
    ? holdings.reduce((sum, p) => sum + (p.value ?? 0), 0) : undefined;
  const saved = useContext(PortfolioReturn);
  const [search, setSearch] = useState(saved?.search ?? "");
  const term = search.trim().toLowerCase();
  const visible = holdings.map((position, rank) => ({ position, rank })).filter(({ position }) =>
    !term || [position.name, position.ticker, position.symbol].some(value => value?.toLowerCase().includes(term)));
  const slices: Slice[] = holdings.slice(0, 5).map(p => ({ label: p.ticker ?? p.symbol ?? p.name, value: p.weight }));
  if (holdings.length > 5) slices.push({ label: "Other holdings", value: holdings.slice(5).reduce((sum, p) => sum + p.weight, 0) });
  return <div className="portfolio-layout">
    <Breakdown slices={slices} count={holdings.length} value={value} />
    <section className="portfolio-table">
    <div className="portfolio-search-row">
      <h3>Holdings <small>{visible.length}</small></h3>
      <input type="search" placeholder="Find a holding" aria-label="Find a holding"
        value={search} onChange={e => setSearch(e.target.value)} />
    </div>
    <div className="position-head"><span>Company</span>{value != null && <span className="holding-value">Value</span>}{holdings[0]?.shares != null && <span className="holding-shares">Shares</span>}<span>Weight</span></div>
    <div className="positions-wrap">
    <ol className="positions">
      {!visible.length && <li role="status">No matching holdings</li>}
      {visible.map(({ position: p, rank }) => <li key={rank} style={{ "--slice": colors[Math.min(rank, 5)] } as CSSProperties}>
      <Security ticker={p.ticker} symbol={p.symbol} name={p.name} onSelect={onSelect} />
      {value != null && p.value != null && <span className="holding-value" title={p.value.toLocaleString("en-US")}>{dollars.format(p.value)}</span>}
      {p.shares != null && <span className="holding-shares">{p.shares.toLocaleString("en-US")}</span>}
      <strong>{pct(p.weight)}<progress max={100} value={p.weight} /></strong>
    </li>)}</ol>
    <PageScrollbar nested inset={10} />
    </div>
    </section>
  </div>;
}

export const quarter = (date: string) => "Q" + Math.ceil(Number(date.slice(5, 7)) / 3) + " " + date.slice(0, 4);
const shares = (report: Report) => report.positions.filter(p => !p.option);

function weightedPositions(report: Report) {
  const rows = shares(report);
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  return rows.map(row => ({
    ...row, weight: total ? row.value * 100 / total : 0,
  }));
}

export function portfolio(report: Report) {
  return weightedPositions(report).map(row => ({
    ticker: row.ticker, symbol: row.symbol, shares: row.shares, value: row.value, name: displayCompanyName(row.ticker ?? "", row.name), weight: row.weight,
  }));
}

function Changes({ current, prior, onSelect }: { current: Report; prior: Report; onSelect: (ticker: string) => void }) {
  const before = new Map(weightedPositions(prior).map(p => [p.code, p]));
  const after = new Map(weightedPositions(current).map(p => [p.code, p]));
  const changes = [...new Set([...after.keys(), ...before.keys()])].map(code => {
    const old = before.get(code);
    const next = after.get(code);
    const difference = (next?.shares ?? 0) - (old?.shares ?? 0);
    const from = old?.weight ?? 0;
    const to = next?.weight ?? 0;
    return {
      code, position: next ?? old!, difference, from, to, delta: to - from,
      label: !old ? "New" : !next ? "Exited" : "",
    };
  }).filter(row => row.difference || row.delta)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  return <>
    <p className="filing-note">Portfolio weight · {quarter(prior.date)} → {quarter(current.date)} · Options excluded</p>
    {!changes.length && <p className="filing-note">No changes.</p>}
    <ol className="weight-changes">{changes.map(row => <li key={row.code}
      data-direction={row.delta > 0 ? "up" : row.delta < 0 ? "down" : "flat"}>
      <Security ticker={row.position.ticker} symbol={row.position.symbol} name={displayCompanyName(row.position.ticker ?? "", row.position.name)} onSelect={onSelect} />
      <span className="weight-pair">
        {row.label && <small>{row.label}</small>}
        {row.from.toFixed(2)}% → <strong>{row.to.toFixed(2)}%</strong>
      </span>
      <span className="weight-delta">
        <strong title="Change in portfolio weight">{row.delta.toLocaleString("en-US", {
          signDisplay: "exceptZero", minimumFractionDigits: 2, maximumFractionDigits: 2,
        })}%</strong>
        <small>{row.difference.toLocaleString("en-US", { signDisplay: "exceptZero" })} {Math.abs(row.difference) === 1 ? "share" : "shares"}</small>
      </span>
    </li>)}</ol>
  </>;
}

export function FundHistory({ reports, onSelect }: { reports: Report[]; onSelect: (ticker: string) => void }) {
  const restored = useContext(PortfolioReturn);
  const [index, setIndex] = useState(restored?.quarter ?? 0);
  const [changedQuarter, setChangedQuarter] = useState(false);
  const [changes, setChanges] = useState(false);
  const report = reports[index];
  const previous = reports[index + 1];
  const gapDays = previous ? (Date.parse(report.date) - Date.parse(previous.date)) / 86_400_000 : 0;
  const prior = gapDays >= 89 && gapDays <= 92 ? previous : undefined;
  const options = report.positions.filter(p => p.option);
  return <>
    <div className="filing-tools portfolio-tools">
      <select className="report-quarter" aria-label="Report quarter" value={index} onChange={event => {
        const next = Number(event.target.value);
        setChangedQuarter(true);
        setIndex(next);
        if (!reports[next + 1]) setChanges(false);
      }}>
        {reports.map((r, i) => <option key={r.date} value={i}>{quarter(r.date)}</option>)}
      </select>
      <button aria-pressed={!changes} onClick={() => setChanges(false)}>Holdings</button>
      <button disabled={!prior} aria-pressed={changes} onClick={() => setChanges(true)}>Changes</button>
    </div>
    {changes && prior ? <Changes onSelect={onSelect} current={report} prior={prior} /> : <>
      <PortfolioReturn.Provider value={changedQuarter ? null : restored}>
        <HoldingsView key={report.date} holdings={portfolio(report)} onSelect={onSelect} />
      </PortfolioReturn.Provider>
      {!!options.length && <><p className="filing-note">Options · Underlying shares</p>
        <ol>{options.map(p => <li key={p.code + p.option}><span><b>{p.ticker ?? p.symbol}</b>{p.option}</span>
          <strong>{p.shares.toLocaleString("en-US")}</strong></li>)}</ol></>}
    </>}
  </>;
}
