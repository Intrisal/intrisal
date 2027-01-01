"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BrandLogo } from "./BrandLogo";
import type { InvestActions, InvestDraft } from "./InvestLauncher";
import { InvestPeers } from "./InvestPeers";
import { depositAmount, riskLabels } from "@/lib/investPeerMatch";
import type { InvestSuggestion } from "@/lib/investSuggestions";
import { displayCompanyName, normalizeTicker } from "@/lib/market";
import { rankStockSearch, useStockSearchDirectory } from "@/lib/useStockSearchDirectory";
import "./invest.css";

type Screen = { marketRisk?: boolean; suggestions: InvestSuggestion[]; bands: Record<string, number>; asOf: string };
type Session = { input: string; currency: InvestDraft["currency"]; tickers: string[]; peers: boolean };

function readSession(key: string, ownerId: string): Session {
  const empty: Session = { input: "", currency: "USD", tickers: [], peers: false };
  try {
    if (localStorage.getItem(`intrisal.holdings.displayCurrency.v1.${ownerId}`) === "CAD") empty.currency = "CAD";
    const draft = JSON.parse(sessionStorage.getItem(key) || "null");
    if (draft && typeof draft.input === "string" && ["USD", "CAD"].includes(draft.currency)
        && Array.isArray(draft.tickers) && draft.tickers.every((tk: unknown) => typeof tk === "string")) {
      return { input: draft.input, currency: draft.currency, tickers: [...new Set<string>(draft.tickers)], peers: draft.peers === true };
    }
  } catch { /* Continue in memory. */ }
  return empty;
}

function readTier(key: string) {
  try {
    const tier = Number(localStorage.getItem(key));
    if ([1, 2, 3, 4].includes(tier)) return tier;
  } catch { /* Default to Balanced. */ }
  return 2;
}

const riskDescriptions = [
  "Prioritize steadier businesses with less sensitivity to the economic cycle.",
  "Allow moderate swings in business results and exposure to economic cycles.",
  "Include businesses with more variable results and stronger economic cycles.",
  "Look for highly cyclical businesses or companies with the largest swings in results.",
];

export default function InvestFlow({ ownerId, preferenceKey, onOpenTicker, onHoldings, onClose }:
  InvestActions & { preferenceKey: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const timer = useRef<number | null>(null);
  const [closing, setClosing] = useState(false);
  const [tier, setTier] = useState(() => readTier(preferenceKey));
  const [session, setSession] = useState(() => readSession(preferenceKey, ownerId));
  const { input, currency, tickers, peers } = session;
  const [remind, setRemind] = useState(() => {
    try { return !!localStorage.getItem(preferenceKey + ".review"); } catch { return false; }
  });
  const [query, setQuery] = useState("");
  const directory = useStockSearchDirectory();
  const [retry, setRetry] = useState(0);
  const [loaded, setLoaded] = useState<{ tier: number; screen: Screen | null }>();
  const screen = loaded?.tier === tier ? loaded.screen : undefined;
  const amount = depositAmount(input);
  const invalidAmount = Number.isNaN(amount);

  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
      dialog.close();
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(preferenceKey, String(tier));
      if (remind) localStorage.setItem(preferenceKey + ".review", String(Date.now() + 7 * 86400000));
      else localStorage.removeItem(preferenceKey + ".review");
    } catch { /* Preferences are best effort. */ }
  }, [tier, preferenceKey, remind]);

  useEffect(() => {
    // This tab's research shortlist only. Never persist unlocked holdings or match results.
    try { sessionStorage.setItem(preferenceKey, JSON.stringify(session)); } catch { /* In memory only. */ }
  }, [session, preferenceKey]);

  useEffect(() => {
    const controller = new AbortController();
    setLoaded(undefined);
    fetch(`/api/invest/suggestions?tier=${tier}`, { signal: controller.signal, cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error();
        const data: Screen = await response.json();
        if (!data.bands || !Array.isArray(data.suggestions)) throw new Error();
        if (!controller.signal.aborted) setLoaded({ tier, screen: data });
      })
      .catch(() => { if (!controller.signal.aborted) setLoaded({ tier, screen: null }); });
    return () => controller.abort();
  }, [tier, retry]);

  function leave(next?: () => void) {
    if (closing || timer.current !== null) return;
    function finish() {
      ref.current?.close();
      onClose();
      next?.();
    }
    if (document.documentElement.dataset.reduced === "true"
      || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return finish();
    setClosing(true);
    timer.current = window.setTimeout(finish, 240);
  }

  function toggle(ticker: string) {
    setSession(prev => ({
      ...prev,
      tickers: prev.tickers.includes(ticker) ? prev.tickers.filter(t => t !== ticker) : [...prev.tickers, ticker],
    }));
  }

  function addButton(ticker: string) {
    const added = tickers.includes(ticker);
    return <button type="button" className="invest-pill" aria-pressed={added}
      aria-label={`${added ? "Remove" : "Add"} ${ticker} ${added ? "from" : "to"} plan`}
      onClick={() => toggle(ticker)}>{added ? "Added" : "Add +"}</button>;
  }
  function openTicker(ticker: string) { leave(() => onOpenTicker(ticker)); }

  function stock(ticker: string, name?: string, suggestion?: InvestSuggestion) {
    const band = screen?.bands[ticker];
    return <li key={ticker} className="invest-card">
      <button className="invest-stock" type="button" onClick={() => openTicker(ticker)}>
        <span className="invest-logo" aria-hidden="true"><BrandLogo tk={ticker} /></span>
        <span><strong>{ticker}</strong><small>{displayCompanyName(ticker, name)}</small></span>
      </button>
      {addButton(ticker)}
      {suggestion ? <>
        <div className="invest-tags">
          <span className={"watchlist-digest-signal " + (suggestion.signal === "Hold" ? "stock-neutral" : "stock-positive")}>
            {suggestion.signal}
          </span>
          <span>Business: {suggestion.businessRisk}</span><span>Cycle: {suggestion.cyclicality}</span>
        </div>
        <p>{suggestion.reason}</p>
      </> : <p>{band ? `${riskLabels[band - 1]} risk` : "Risk not rated"} · Manual selection</p>}
    </li>;
  }

  const searching = query.trim() !== "";
  const matches = searching ? rankStockSearch(query, directory) : [];
  const prompt = screen === undefined ? "Checking signals and business risk…" :
    screen === null ? "Risk data is unavailable. You can still search by name or ticker." : "";

  return createPortal(
    <dialog ref={ref} aria-labelledby="invest-title" className={"watchlist-digest-overlay invest-overlay" + (closing ? " is-closing" : "")}
      onCancel={event => { event.preventDefault(); leave(); }}
      onClick={event => { if (event.target === event.currentTarget) leave(); }}>
      <div className="watchlist-digest-panel invest-panel">
        <header className="invest-top">
          <button type="button" className="watchlist-digest-back" onClick={() => leave()}>
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M13 8H3M7 4 3 8l4 4" />
            </svg>Back
          </button>
          <button type="button" className="invest-link" onClick={() => leave(() => onHoldings())}>Open Holdings</button>
        </header>
        <div className="invest-scroll">
          <div className="invest-intro">
            <div>
              <p className="watchlist-digest-kicker">New deposit</p>
              <h2 id="invest-title" className="watchlist-digest-title">Invest</h2>
            </div>
            <div className="invest-amount">
              <span className="invest-amount-label">Deposit</span>
              <input aria-label="Planned deposit amount" inputMode="decimal" placeholder="Amount"
                aria-invalid={invalidAmount} value={input} maxLength={20}
                onChange={event => setSession({ ...session, input: event.target.value })} />
              <div className="invest-currency" role="group" aria-label="Deposit currency">
                {(["USD", "CAD"] as const).map(code =>
                  <button className="invest-pill" type="button" aria-pressed={currency === code} key={code}
                    onClick={() => setSession({ ...session, currency: code })}>{code}</button>)}
              </div>
            </div>
          </div>
          {invalidAmount && <p role="alert">Enter a positive amount with up to two decimal places.</p>}
          <h3>How much business risk are you comfortable with?</h3>
          <div className="invest-segments" role="group" aria-label="Business risk">
            {riskLabels.map((label, index) => <button key={label} type="button" aria-pressed={tier === index + 1}
              onClick={() => setTier(index + 1)}>{label}</button>)}
          </div>
          <p>{riskDescriptions[tier - 1]}</p>
          <details className="invest-method">
            <summary>How we measure risk</summary>
            <p>We compare eight quarters of revenue and operating margins.
              Risk Outlook adds business model risk and cyclicality. The highest of these risk levels sets the business risk band.</p>
            {screen?.marketRisk && <p>Price swings, past declines and market sensitivity can raise the band. Steady ideas require sufficient price history.</p>}
            <p>Ideas match one band, require at least $1 billion in market cap and exclude Sell signals and data cautions.
              We spread picks across sectors and rank by signal, valuation gap and revenue growth.
              Manual picks and reported holdings can fall outside this screen.</p>
          </details>
          <div className="invest-modes" role="group" aria-label="Explore">
            {["Stock ideas", "Investor portfolios"].map((label, i) => <button key={label} type="button"
              aria-pressed={peers === !!i} onClick={() => setSession({ ...session, peers: !!i })}>{label}</button>)}
          </div>
          {!peers && <input type="search" className="invest-search" placeholder="Search any company or ticker"
            aria-label="Search any company or ticker" value={query} onChange={event => setQuery(event.target.value)} />}
          {!peers && searching ? <>
            <p>Search results are not filtered by risk or signal.</p>
            {matches.length ? <ul className="invest-grid">{matches.map(([tk, name]) => stock(normalizeTicker(tk), name))}</ul>
              : <p role="status">No companies found. Try another name or ticker.</p>}
          </> : !screen ? <p role="status">{prompt} {screen === null &&
            <button type="button" className="invest-link" onClick={() => setRetry(x => x + 1)}>Retry</button>}</p>
            : peers ? <InvestPeers ownerId={ownerId} bands={screen.bands} tier={tier}
              onOpen={openTicker} addButton={addButton} onHoldings={() => leave(() => onHoldings())} />
            : <>
              <p role="status">{screen.suggestions.length} matching stocks
                {screen.asOf && ` · Screen updated ${screen.asOf.slice(0, 10)}`}
                {screen.suggestions.length < 10 && ". Only stocks meeting your criteria are shown."}</p>
              <ul className="invest-grid">{screen.suggestions.map(row => stock(row.ticker, directory.find(([tk]) => tk === row.ticker)?.[1], row))}</ul>
            </>}
          <label className="invest-remind"><input type="checkbox" checked={remind}
            onChange={event => setRemind(event.target.checked)} /> Remind me on Home to review risk in a week</label>
        </div>
        <footer className="invest-bottom">
          {tickers.length > 0 && <div role="group" aria-label="Selected stocks" className="invest-basket">
            {tickers.map(tk => <button type="button" key={tk} className="invest-pill" onClick={() => toggle(tk)}
              aria-label={`Remove ${tk}`}>{tk} ×</button>)}
            <button type="button" className="invest-link" onClick={() => setSession({ ...session, tickers: [] })}>Clear</button>
          </div>}
          <div className="invest-end">
            <p>Research only, not advice. No money moves.<br />Selections stay in this tab across risk levels.</p>
            <button type="button" className="watchlist-digest-btn" disabled={!tickers.length || invalidAmount}
              onClick={() => leave(() => onHoldings({ amount, currency, tickers }))}>
              {tickers.length ? `Plan deposit (${tickers.length})` : "Add a stock to start"}
            </button>
          </div>
        </footer>
      </div>
    </dialog>, document.body,
  );
}
