import { useEffect, useState } from "react";
import { displayCompanyName } from "@/lib/market";
import { rankStockSearch, useStockSearchDirectory } from "@/lib/useStockSearchDirectory";
import { BrandLogo } from "./BrandLogo";
import { headline, sans } from "./landing/publicFonts";
import { HoldingsLockIcon } from "./HoldingsVaultMotion";

export function HoldingsSetup({ locked, skipped, saving, watchlist, onImport, onLock, onBegin, onSkip, onSave, onCancelDeposit }: {
  locked: boolean; skipped: boolean; saving: boolean; watchlist: string[];
  onLock?: () => void;
  onImport: () => void;
  onCancelDeposit?: () => void;
  onBegin: () => void; onSkip: () => void; onSave: (tickers: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const directory = useStockSearchDirectory();
  const [remote, setRemote] = useState<{ term: string; rows: [string, string][]; failed?: boolean }>();
  const term = query.trim();
  useEffect(() => {
    if (term.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/stock/search?q=" + encodeURIComponent(term), { signal: controller.signal });
        if (!response.ok) throw new Error("Stock search unavailable");
        const rows = await response.json();
        if (!controller.signal.aborted && Array.isArray(rows)) setRemote({ term, rows });
      } catch {
        if (!controller.signal.aborted) setRemote({ term, rows: [], failed: true });
      }
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [term]);
  const resolvedSearch = remote?.term === term ? remote : null;
  const matches = rankStockSearch(term, directory, resolvedSearch?.rows ?? []);
  const searchStatus = term.length < 2 ? "Type at least two characters to search."
    : !resolvedSearch ? "Searching…"
    : resolvedSearch.failed ? "Search unavailable. Try again."
    : "No matching investments";
  const toggle = (tk: string) => setSelected(prev => prev.includes(tk) ? prev.filter(t => t !== tk) : [...prev, tk]);
  return <section className={`portfolio-start ${headline.variable} ${sans.variable}`} aria-labelledby="portfolio-start-title">
    <span className="portfolio-mark">{locked ? <HoldingsLockIcon /> :
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
        <path d="M10 3a9 9 0 1 0 11 11H10ZM14 2v8h8a9 9 0 0 0-8-8Z"/>
      </svg>}</span>
    <h2 id="portfolio-start-title">{locked ? <>Holdings <em>locked.</em></> : skipped ? <>Your <em>portfolio.</em></> : <>Add your <em>investments.</em></>}</h2>
    {locked || skipped ? <>
      <p>{locked ? onCancelDeposit
        ? "Your deposit plan is ready. Unlock Holdings to preview your picks alongside your investments."
        : "Use your portfolio password or recovery key to view your investments."
        : "Bring your investments together to track their value, gains and allocation."}</p>
      <button className="portfolio-primary" onClick={onBegin}>{locked ? "Unlock holdings" : "Begin setup"}</button>
      {locked && onCancelDeposit && <button type="button" onClick={onCancelDeposit}>Dismiss deposit plan</button>}
    </> : <>
      <p>Choose stocks or ETFs now. Enter your share counts with Edit after setup.</p>
      <input type="search" aria-label="Search stocks and ETFs" placeholder="Search by name or ticker" value={query}
        onChange={e => setQuery(e.target.value)} />
      {term && <div className="portfolio-results">
        {!matches.length && <p role="status">{searchStatus}</p>}
        {matches.map(([tk, name]) => <button key={tk} disabled={saving} aria-pressed={selected.includes(tk)} onClick={() => toggle(tk)}>
          <span className="watch-card-logo"><BrandLogo tk={tk} /></span>
          <strong>{tk}</strong>{displayCompanyName(tk, name)}<b>{selected.includes(tk) ? "✓" : "+"}</b>
        </button>)}
      </div>}
      <div className="portfolio-import-actions">
        <button type="button" disabled={saving || watchlist.every(t => selected.includes(t))}
          onClick={() => setSelected(prev => [...new Set([...prev, ...watchlist])])}>
          + Add watchlist {watchlist.length > 0 && `(${watchlist.length})`}
        </button>
        <button type="button" disabled={saving} onClick={onImport}>Import CSV</button>
      </div>
      {!!selected.length && <div className="portfolio-chips">{selected.map(tk =>
        <button key={tk} disabled={saving} aria-label={"Remove " + tk} onClick={() => toggle(tk)}>{tk} ×</button>)}</div>}
      <button className="portfolio-primary" disabled={saving || !selected.length} onClick={() => onSave(selected)}>
        {saving ? "Saving…" : selected.length ? "Add to holdings (" + selected.length + ")" : "Add to holdings"}</button>
      <div>
        <button disabled={saving} onClick={onSkip}>Skip for now</button>
      </div>
    </>}
    {onLock && <button disabled={saving} onClick={onLock}>Lock holdings</button>}
  </section>;
}
