import { useEffect, useRef, useState } from "react";
import type { PeerManager } from "@/lib/investPeerMatch";
import { BrandLogo } from "./BrandLogo";

const percent = (value: number) => value < 0.005 ? "<0.01%" : value.toFixed(2) + "%";
const quarter = (date: string) => "Q" + Math.ceil(Number(date.slice(5, 7)) / 3) + " " + date.slice(0, 4);
let lastManagers: PeerManager[] | undefined;

function PortfolioCard({ manager, open }: { manager: PeerManager; open: () => void }) {
  const top = manager.holdings.slice(0, 3);
  const concentration = top.reduce((sum, position) => sum + position.weight, 0);
  const initials = manager.name.split(/\s+/).slice(0, 2).map(word => word[0]).join("");
  return (
    <button type="button" className="manager-card" onClick={open} aria-haspopup="dialog">
      <span className="manager-name">
        <span className="manager-mark" aria-hidden="true">{initials}</span>
        <span><strong>{manager.name}</strong><small>{quarter(manager.periodEnd)} · {manager.holdings.length} positions</small></span>
        <span aria-hidden="true">↗</span>
      </span>
      <span className="manager-caption">Top holdings <span>Weight</span></span>
      {top.map(({ ticker, name, weight }, i) => (
        <span className="manager-position" key={i}>
          <span className="manager-logo">{ticker ? <BrandLogo tk={ticker} /> : i + 1}</span>
          <span>{name}</span><b>{percent(weight)}</b>
        </span>
      ))}
      <span className="manager-total">
        <span>Top {top.length} combined <b>{percent(concentration)}</b></span>
        <span className="manager-bar">{top.map((item, i) => <i key={i} style={{ width: item.weight + "%" }} />)}</span>
      </span>
    </button>
  );
}

export function InvestorPortfolios({ expanded, onExpand, onSelect }: {
  expanded: boolean; onExpand: () => void; onSelect: (ticker: string) => void;
}) {
  const [managers, setManagers] = useState<PeerManager[] | null | undefined>(() => lastManagers);
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<PeerManager>();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/invest/peer-portfolios", { signal: controller.signal, cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("Portfolios unavailable");
        const data: { managers: PeerManager[] } = await response.json();
        for (const manager of data.managers) manager.holdings.sort((a, b) => b.weight - a.weight);
        if (controller.signal.aborted) return;
        if (data.managers.length) {
          lastManagers = data.managers;
          setManagers(data.managers);
        } else {
          setManagers(current => current ?? null);
        }
      })
      .catch(() => { if (!controller.signal.aborted) setManagers(current => current ?? null); });
    return () => controller.abort();
  }, [retry]);

  useEffect(() => {
    if (selected) dialog.current?.showModal();
  }, [selected]);

  const term = query.trim().toLowerCase();
  const shown = expanded ? managers?.filter(manager => manager.name.toLowerCase().includes(term)
    || manager.holdings.some(row => row.ticker?.toLowerCase() === term || row.name.toLowerCase().includes(term)))
    : managers?.slice(0, 3);

  return (
    <section className="manager-directory" data-expanded={expanded}>
      <header>
        <div>
          <h2>Investor Portfolios {managers && <small>{managers.length} tracked</small>}</h2>
          <p>Quarterly 13F disclosures · Weights reflect reported long equities at quarter end.</p>
        </div>
        {expanded ? <input type="search" aria-label="Search managers or holdings" placeholder="Search managers or holdings"
          value={query} onChange={event => setQuery(event.target.value)} />
          : managers && <button type="button" className="manager-view-all" onClick={onExpand}>View all portfolios <span aria-hidden="true">→</span></button>}
      </header>
      {managers === undefined && <p role="status">Loading portfolios…</p>}
      {managers === null && <p role="alert">Portfolios are unavailable. <button type="button" className="manager-link"
        onClick={() => { setManagers(undefined); setRetry(value => value + 1); }}>Try again</button></p>}
      {shown?.length === 0 && <p role="status">No matching portfolios.</p>}
      <div className="manager-grid" key={String(expanded)}>
        {shown?.map(manager => <PortfolioCard key={manager.cik} manager={manager} open={() => setSelected(manager)} />)}
      </div>
      <dialog ref={dialog} className="research-detail" aria-labelledby="manager-title"
        onClose={() => setSelected(undefined)} onClick={event => { if (event.target === dialog.current) dialog.current.close(); }}>
        {selected && <div>
          <header>
            <div><h2 id="manager-title">{selected.name}</h2>
              <p>{quarter(selected.periodEnd)} · Filed {selected.filedAt} · <a href={selected.url} target="_blank" rel="noopener noreferrer">SEC filing ↗</a></p>
            </div>
            <button type="button" className="strong-buys-watch" aria-label="Close portfolio" onClick={() => dialog.current?.close()}>×</button>
          </header>
          <ol>{selected.holdings.map(({ ticker, name, weight }, index) => (
            <li key={index}>
              {ticker ? <button type="button" onClick={() => { dialog.current?.close(); onSelect(ticker); }}>
                <b>{ticker}</b> {name}
              </button> : <span>{name}</span>}
              <strong>{percent(weight)}</strong>
            </li>
          ))}</ol>
        </div>}
      </dialog>
    </section>
  );
}
