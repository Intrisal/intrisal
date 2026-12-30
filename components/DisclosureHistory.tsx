import { createContext, useContext, useState, type CSSProperties } from "react";
import { displayCompanyName } from "@/lib/market";
import type { PeerManager } from "@/lib/investPeerMatch";
import type history from "@/lib/thirteenF/history.json";
import type house from "@/lib/thirteenF/house.json";

import { BrandLogo } from "./BrandLogo";

type Member = typeof house[number];
type Trade = Member["trades"][number];
export type Report = typeof history["1649339"][number] & { amendment?: string; amended?: string };
export type Profile = PeerManager & { person?: string; reports?: Report[]; member?: Member };

export function household(member: Member): Profile {
  const prices: Record<string, { base: number; close: number }> = member.prices;
  const balances = new Map<string, { ticker: string; quantity: number }>();
  // Base closes are split-adjusted. Comcast uses its pre-spinoff close since VSNT is added separately.
  for (const row of member.stocks) {
    const price = prices[row.ticker]?.base;
    if (!price) continue;
    // Compare both year-end ranges on the same split-adjusted share basis.
    let low = row.low / price;
    let high = row.high / price;
    if (row.prior) {
      const prior = row.prior;
      const overlapLow = Math.max(low, prior.low / prior.price + prior.shareChange);
      const overlapHigh = Math.min(high, prior.high / prior.price + prior.shareChange);
      if (overlapLow <= overlapHigh) {
        low = overlapLow;
        high = overlapHigh;
      }
    }
    const quantity = row.openingExerciseShares ?? (low + high) / 2;
    balances.set(row.owner + row.ticker, { ticker: row.ticker, quantity });
  }
  for (const trade of [...member.trades].reverse()) {
    if (trade.date <= member.date || trade.date > member.priceDate) continue;
    const key = trade.owner + trade.asset;
    if (trade.action === "Merger proceeds" || trade.action === "Sale") {
      balances.delete(key);
    } else if (trade.shares) {
      const position = balances.get(key) ?? { ticker: trade.asset, quantity: 0 };
      const outgoing = trade.action === "Partial sale" || trade.action === "Donation";
      position.quantity += outgoing ? -trade.shares : trade.shares;
      balances.set(key, position);
    }
  }
  const values = new Map<string, number>();
  for (const { ticker, quantity } of balances.values()) {
    const close = prices[ticker]?.close;
    if (quantity > 0 && close) values.set(ticker, (values.get(ticker) ?? 0) + quantity * close);
  }
  const total = [...values.values()].reduce((sum, value) => sum + value, 0);
  const holdings = [...values].map(([ticker, value]) => ({
    ticker, name: displayCompanyName(ticker), weight: value * 100 / total,
  })).sort((a, b) => b.weight - a.weight);
  return { cik: member.key, person: member.person, name: "U.S. House", member,
    periodEnd: member.date, filedAt: member.filed, url: member.url, holdings };
}

const colors = ["#518dfa", "#53cdb3", "#b098ef", "#f1b767", "#eb868b", "#98a9be"];
const pct = (n: number) => n < .005 ? "<0.01%" : n.toFixed(2) + "%";
type Slice = { label: string; value: number };

export const PortfolioReturn = createContext<{ quarter: number; search: string; slice?: number } | null>(null);

function Breakdown({ slices, count, household = false }: { slices: Slice[]; count: number; household?: boolean }) {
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
      <div><strong>{active ? pct(active.value) : count}</strong>
        <span>{active?.label ?? (household ? "Stocks" : "Holdings")}</span></div>
    </div>
    <div className="portfolio-key">
      <h3>{household ? "Estimated allocation" : "Portfolio allocation"}</h3>
      {slices.map((slice, i) => <button key={i} type="button" aria-pressed={selected === i}
        onFocus={event => { if (event.target.matches(":focus-visible")) setFocus(i); }}
        onBlur={() => setFocus(undefined)} {...interaction(i)}>
        <i style={{ background: colors[i] }} />
        <span>{slice.label}</span><b>{pct(slice.value)}</b>
      </button>)}
    </div>
  </section>;
}

function Security({ ticker, name, onSelect }: { ticker: string | null; name: string; onSelect: (ticker: string) => void }) {
  const linked = ticker && ticker !== "BRKR Series A";
  const content = <>
    <span className="manager-logo">{linked ? <BrandLogo tk={ticker} /> : name[0]}</span>
    <span><b>{ticker ?? name}</b>{ticker && <small>{name}</small>}</span>
  </>;
  return linked ? <button className="stock-id" onClick={() => onSelect(ticker)}>{content}</button>
    : <span className="stock-id">{content}</span>;
}

export function HoldingsView({ holdings, onSelect, household = false }: { household?: boolean; holdings: (PeerManager["holdings"][number] & { shares?: number })[]; onSelect: (ticker: string) => void }) {
  const saved = useContext(PortfolioReturn);
  const [search, setSearch] = useState(saved?.search ?? "");
  const term = search.trim().toLowerCase();
  const visible = holdings.map((position, rank) => ({ position, rank })).filter(({ position }) =>
    !term || [position.name, position.ticker].some(value => value?.toLowerCase().includes(term)));
  const slices: Slice[] = holdings.slice(0, 5).map(p => ({ label: p.ticker ?? p.name, value: p.weight }));
  if (holdings.length > 5) slices.push({ label: "Other holdings", value: holdings.slice(5).reduce((sum, p) => sum + p.weight, 0) });
  return <div className="portfolio-layout">
    <Breakdown slices={slices} count={holdings.length} household={household} />
    <section className="portfolio-table">
    <div className="portfolio-search-row">
      <h3>Holdings <small>{visible.length}</small></h3>
      <input type="search" placeholder="Find a holding" aria-label="Find a holding"
        value={search} onChange={e => setSearch(e.target.value)} />
    </div>
    <div className="position-head"><span>Company</span>{holdings[0]?.shares != null && <span>Shares</span>}<span>{household ? "Est. weight" : "Weight"}</span></div>
    <ol className="positions">
      {!visible.length && <li role="status">No matching holdings</li>}
      {visible.map(({ position: p, rank }) => <li key={rank} style={{ "--slice": colors[Math.min(rank, 5)] } as CSSProperties}>
      <Security ticker={p.ticker} name={p.name} onSelect={onSelect} />
      {p.shares != null && <span>{p.shares.toLocaleString("en-US")}</span>}
      <strong>{pct(p.weight)}<progress max={100} value={p.weight} /></strong>
    </li>)}</ol>
    </section>
  </div>;
}

export function HouseView({ member, holdings, onSelect }: {
  member: Member; holdings: PeerManager["holdings"]; onSelect: (ticker: string) => void;
}) {
  const [view, setView] = useState("Holdings");
  return <>
    <div className="filing-tools portfolio-tools">
      {["Holdings", "Transactions"].map(name =>
        <button key={name} aria-pressed={view === name} onClick={() => setView(name)}>{name}</button>)}
    </div>
    {view === "Transactions" && <Timeline trades={member.trades} />}
    {view === "Holdings" && <>
      <HoldingsView holdings={holdings} household onSelect={onSelect} />
      <p className="filing-note estimate-source">Household estimates as of {member.priceDate} use reported share changes, closing prices and overlapping value ranges from the <a href={member.priorUrl} target="_blank" rel="noreferrer">2024</a> and <a href={member.url} target="_blank" rel="noreferrer">2025 House filings ↗</a>.</p>
    </>}
  </>;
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
    ticker: row.ticker, shares: row.shares, name: displayCompanyName(row.ticker, row.name), weight: row.weight,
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
      <Security ticker={row.position.ticker} name={displayCompanyName(row.position.ticker, row.position.name)} onSelect={onSelect} />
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
        <ol>{options.map(p => <li key={p.code + p.option}><span><b>{p.ticker}</b>{p.option}</span>
          <strong>{p.shares.toLocaleString("en-US")}</strong></li>)}</ol></>}
    </>}
  </>;
}

function Timeline({ trades }: { trades: Trade[] }) {
  const [filters, setFilters] = useState({ action: "", asset: "" });
  const keys = ["action", "asset"] as const;
  const visible = trades.filter(row => keys.every(k => !filters[k] || row[k] === filters[k]));
  return <>
    <div className="filing-tools">{keys.map(k => <select key={k} aria-label={k} value={filters[k]}
      onChange={event => setFilters({ ...filters, [k]: event.target.value })}>
      <option value="">All {k}s</option>
      {[...new Set(trades.map(t => t[k]))].sort().map(value => <option key={value}>{value}</option>)}
    </select>)}</div>
    <p className="filing-note">{visible.length} stock transactions</p>
    <ol className="trade-list">{visible.map(t => <li key={[t.id, t.asset, t.date, t.kind, t.action].join("-")}>
      <div><b>{t.asset}</b>{t.action} · {t.kind}<p>{t.date}</p></div>
      <div><p><a href={`https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/${t.filed.slice(0, 4)}/${t.id}.pdf`}
        target="_blank" rel="noreferrer">Filed {t.filed} ↗</a></p></div>
    </li>)}</ol>
  </>;
}
