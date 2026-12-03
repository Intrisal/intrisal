"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { BrandLogo } from "./BrandLogo";
import { StockWatchlistButton } from "./StockWatchlistButton";
import { HoldingsStorageDialog, type PreparedHoldingsKey } from "./HoldingsStorageDialog";
import { CATALOG, displayCompanyName, isCanadianFund, normalizeTicker } from "@/lib/market";
import { decryptHoldings, encryptHoldings, unlockHoldingsKey } from "@/lib/holdingsCrypto";
import type { HoldingsEnvelope, HoldingsVault } from "@/lib/holdingsEnvelope";
import type { StockQuote } from "@/lib/useMarketData";
import "./holdings.css";

type Currency = "USD" | "CAD";
type Position = { ticker: string; shares: number; target: number };
type WatchlistActions = {
  watchlist: string[];
  watchlistReady: boolean;
};
type FxRate = { cadPerUsd: number; date: string };
type StorageMode = "local" | "encrypted";
type StorageAction = "add" | "import" | "settings";
type QuoteCatalog = { quotes: Record<string, StockQuote>; names: Record<string, string> };
const emptyCatalog: QuoteCatalog = { quotes: {}, names: {} };

async function requestVault(write?: { revision: string | null; envelope: HoldingsEnvelope }): Promise<HoldingsVault | null> {
  const response = await fetch("/api/holdings/vault", {
    ...(write && { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(write) }),
    cache: "no-store",
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "Could not connect to encrypted sync.");
  return result.vault;
}
const tickerPattern = /^[A-Z][A-Z0-9]{0,7}(?:[.-][A-Z0-9]{1,3})?$/;
const money = (value: number, currency: Currency) => value.toLocaleString("en-US", { style: "currency", currency });
const percent = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 2 });
const limitShareDecimals = (value: string) => {
  const separator = value.indexOf(".");
  return separator < 0 ? value : value.slice(0, separator + 1) + value.slice(separator + 1).slice(0, 4);
};

export default function Holdings({ ownerId, ...props }: WatchlistActions & {
  ownerId: string; onSelect: (ticker: string) => void;
}) {
  const [currency, setCurrency] = useState<Currency>("USD");
  const [currencyOwner, setCurrencyOwner] = useState<string | null>(null);
  const currencyKey = `intrisal.holdings.displayCurrency.v1.${ownerId}`;
  useEffect(() => {
    setCurrencyOwner(null);
    let saved: string | null = null;
    try { saved = localStorage.getItem(currencyKey); } catch { /* Keep the USD default if storage is blocked. */ }
    setCurrency(saved === "CAD" ? "CAD" : "USD");
    setCurrencyOwner(ownerId);
  }, [currencyKey, ownerId]);
  useEffect(() => {
    if (currencyOwner !== ownerId) return;
    try { localStorage.setItem(currencyKey, currency); } catch { /* The selection remains active for this visit. */ }
  }, [currency, currencyKey, currencyOwner, ownerId]);
  return <Portfolio key={ownerId} ownerId={ownerId} currency={currency} setCurrency={setCurrency}
    storageKey={`intrisal.holdings.v1.${ownerId}`} {...props} />;
}

function listingCurrency(ticker: string): Currency {
  return (isCanadianFund(ticker) || ticker.endsWith(".TO")) && !/[-.]U(?:\.TO)?$/.test(ticker) ? "CAD" : "USD";
}

function readPositions(raw: string | null): Position[] {
  const saved: Position[] = JSON.parse(raw ?? "[]");
  if (!Array.isArray(saved) || saved.some(p => !p || typeof p.ticker !== "string" ||
    !Number.isFinite(p.shares) || p.shares < 0 || !Number.isFinite(p.target) || p.target < 0 || p.target > 100)) {
    throw new Error("Invalid saved holdings");
  }
  return saved;
}

function readLocalHoldings(storageKey: string): Position[] {
  const unified = localStorage.getItem(storageKey);
  const saved = unified === null
    ? [...readPositions(localStorage.getItem(storageKey + ".USD")), ...readPositions(localStorage.getItem(storageKey + ".CAD"))]
    : readPositions(unified);
  const byTicker = new Map<string, Position>();
  for (const position of saved) {
    const ticker = normalizeTicker(position.ticker);
    const existing = byTicker.get(ticker);
    byTicker.set(ticker, { ...position, ticker, shares: position.shares + (existing?.shares ?? 0),
      target: Math.max(position.target, existing?.target ?? 0) });
  }
  return [...byTicker.values()];
}

function Portfolio({ ownerId, currency, setCurrency, storageKey, watchlist, onSelect, watchlistReady }: WatchlistActions & {
  ownerId: string; currency: Currency; setCurrency: (value: Currency) => void; storageKey: string;
  onSelect: (ticker: string) => void;
}) {
  const [positions, setPositions] = useState<Position[]>([]);
  const [mode, setMode] = useState<StorageMode | null>(null);
  const [storageAction, setStorageAction] = useState<StorageAction | null>(null);
  const [unlocked, setUnlocked] = useState<{ key: CryptoKey; vault: HoldingsVault } | null>(null);
  const [saving, setSaving] = useState(false);
  const saveInFlight = useRef(false);
  const localUpdatesAllowed = useRef(true);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState("");
  const [editor, setEditor] = useState<string | null>(null);
  const [editorClosing, setEditorClosing] = useState(false);
  const closeTimer = useRef<number | null>(null);
  const [ticker, setTicker] = useState("");
  const [shares, setShares] = useState("");
  const [target, setTarget] = useState("");
  const [fx, setFx] = useState<FxRate | null>(null);
  const [fxFailed, setFxFailed] = useState(false);
  const [{ quotes, names }, setCatalog] = useState<QuoteCatalog>(emptyCatalog);
  const [loading, setLoading] = useState(true);
  const locked = mode === "encrypted" && !unlocked;
  const modeKey = storageKey + ".mode";
  const canEdit = ready && !locked && !saving;
  const needsFx = positions.some(p => p.shares > 0 && listingCurrency(p.ticker) !== currency);
  useEffect(() => () => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
  }, []);
  useEffect(() => {
    function read() {
      try {
        const preference = localStorage.getItem(modeKey);
        localUpdatesAllowed.current = preference !== "encrypted";
        if (preference === "local" || preference === "encrypted") setMode(preference);
        else setMode(null);
        if (preference === "encrypted") {
          setPositions([]);
          setReady(true);
          return;
        }
        setPositions(readLocalHoldings(storageKey));
        setReady(true);
      } catch {
        setReady(false);
        setMessage("Holdings could not be read from this browser.");
      }
    }
    read();
    const sync = (e: StorageEvent) => {
      if (localUpdatesAllowed.current && e.key === storageKey) read();
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [modeKey, storageKey]);
  useEffect(() => {
    let request: AbortController | undefined;
    function refresh() {
      request?.abort();
      const controller = new AbortController();
      request = controller;
      fetch("/api/market/usd-cad", { signal: controller.signal })
        .then(async response => {
          if (!response.ok) throw new Error("Exchange rate unavailable");
          return await response.json() as FxRate;
        })
        .then(rate => {
          if (controller.signal.aborted) return;
          setFx(rate);
          setFxFailed(false);
        })
        .catch(() => {
          if (!controller.signal.aborted) setFxFailed(true);
        });
    }
    refresh();
    const timer = window.setInterval(refresh, 86_400_000);
    window.addEventListener("focus", refresh);
    return () => {
      request?.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  useEffect(() => {
    let request: AbortController | undefined;
    async function refresh() {
      request?.abort();
      const controller = new AbortController();
      request = controller;
      try {
        const response = await fetch("/api/market/holdings-quotes", { signal: controller.signal });
        if (response.ok && !controller.signal.aborted) setCatalog(await response.json());
      } catch {
        // Keep the last complete catalog when refreshing fails.
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 300_000);
    return () => { request?.abort(); window.clearInterval(timer); };
  }, []);
  const visiblePositions = locked ? [] : positions;
  const rows = visiblePositions.map(p => {
    const quote = quotes[p.ticker];
    const native = listingCurrency(p.ticker);
    const factor = native === currency ? 1 : fx ? (currency === "CAD" ? fx.cadPerUsd : 1 / fx.cadPerUsd) : null;
    const value = p.shares === 0 ? 0
      : quote?.source === "marketstack" && Number.isFinite(quote.price) && quote.price > 0 && factor !== null
        ? p.shares * quote.price * factor : null;
    return { ...p, value };
  }).sort((a, b) => b.target - a.target || (b.value ?? 0) - (a.value ?? 0));
  const missing = rows.filter(r => r.value === null).length;
  const total = rows.reduce((sum, r) => sum + (r.value ?? 0), 0);
  const assigned = visiblePositions.reduce((sum, p) => sum + p.target, 0);
  function closeEditor() {
    if (editor === null) return;
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    setEditorClosing(true);
    closeTimer.current = window.setTimeout(() => {
      setEditor(null);
      setEditorClosing(false);
      closeTimer.current = null;
    }, 180);
  }
  async function save(next: Position[], active = unlocked, successMessage = "") {
    if (saveInFlight.current) return;
    saveInFlight.current = true;
    setSaving(true);
    try {
      if (active) {
        const envelope = { ...active.vault.envelope,
          portfolio: await encryptHoldings(active.key, ownerId, JSON.stringify(next)) };
        const vault = await requestVault({ revision: active.vault.revision, envelope });
        if (!vault) throw new Error("Encrypted holdings could not be saved.");
        setUnlocked({ key: active.key, vault });
      } else {
        localStorage.setItem(storageKey, JSON.stringify(next));
      }
      setPositions(next);
      closeEditor();
      setMessage(successMessage);
    } catch (error) {
      setMessage(active && error instanceof Error ? error.message : "Your browser could not save these changes.");
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  }
  function importWatchlist(current: Position[], active = unlocked) {
    if (!watchlist.length) { setMessage("Add stocks to your watchlist first."); return; }
    const existing = new Set(current.map(p => p.ticker));
    const newTickers = [...new Set(watchlist.map(normalizeTicker))].filter(t => tickerPattern.test(t) && !existing.has(t));
    if (!newTickers.length) { setMessage("All watchlist stocks are already in this portfolio."); return; }
    void save([...current, ...newTickers.map(ticker => ({ ticker, shares: 0, target: 0 }))], active,
      `${newTickers.length} stock${newTickers.length === 1 ? "" : "s"} added. Enter share amounts to track their values.`);
  }
  function start(action: StorageAction) {
    if (!mode || locked || action === "settings") {
      closeEditor();
      setMessage("");
      setStorageAction(action);
    } else if (action === "add") open();
    else importWatchlist(positions);
  }
  function continueAction(current: Position[], active: typeof unlocked) {
    setStorageAction(null);
    if (storageAction === "add") open();
    if (storageAction === "import") importWatchlist(current, active);
  }
  function rememberEncrypted() {
    localUpdatesAllowed.current = false;
    setMode("encrypted");
    try { localStorage.setItem(modeKey, "encrypted"); } catch { /* The vault can still be opened on the next visit. */ }
  }
  async function createVault(prepared: PreparedHoldingsKey) {
    const current = readLocalHoldings(storageKey);
    const envelope: HoldingsEnvelope = {
      version: 1, salt: prepared.salt, wrappedKey: prepared.wrappedKey,
      portfolio: await encryptHoldings(prepared.key, ownerId, JSON.stringify(current)),
    };
    const vault = await requestVault({ revision: null, envelope });
    if (!vault) throw new Error("Could not create encrypted holdings.");
    const active = { key: prepared.key, vault };
    setUnlocked(active);
    setPositions(current);
    rememberEncrypted();
    continueAction(current, active);
    try {
      // Remove plaintext only after the new vault has been acknowledged.
      if (JSON.stringify(readLocalHoldings(storageKey)) !== JSON.stringify(current)) {
        setMessage("Local holdings changed in another tab during setup. The local copy was kept.");
        return;
      }
      for (const suffix of ["", ".USD", ".CAD"]) localStorage.removeItem(storageKey + suffix);
    } catch {
      setMessage("Encrypted sync is active. The old local copy could not be removed from this browser.");
    }
  }
  async function unlockVault(vault: HoldingsVault, secret: string, recovery: boolean) {
    const key = await unlockHoldingsKey(vault.envelope, secret, recovery, ownerId);
    const current = readPositions(await decryptHoldings(key, ownerId, vault.envelope));
    const active = { key, vault };
    setUnlocked(active);
    setPositions(current);
    rememberEncrypted();
    continueAction(current, active);
    if (!locked && positions.length && storageAction !== "import") {
      setMessage("Opened your synced portfolio. Existing local holdings were kept in this browser.");
    }
  }
  function open(p?: Position) {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    closeTimer.current = null;
    setEditorClosing(false);
    setTicker(p?.ticker ?? ""); setShares(p ? String(Number(p.shares.toFixed(4))) : "");
    setTarget(p ? String(p.target) : ""); setEditor(p?.ticker ?? ""); setMessage("");
  }
  function renderEditor() {
    return <div className={`hold-editor-motion${editorClosing ? " is-closing" : ""}`}>
      <form className="hold-form" inert={saving || editorClosing} onSubmit={submit}>
      <label>Ticker<input autoFocus required value={ticker} disabled={!!editor}
        placeholder="e.g. AAPL" onChange={e => setTicker(e.target.value.toUpperCase())} /></label>
      <label>Shares<input required type="number" min="0" step="0.0001" value={shares}
        onChange={e => setShares(limitShareDecimals(e.target.value))} /></label>
      <label>Target (%)<input required type="number" min="0" max="100" step="0.01" value={target} onChange={e => setTarget(e.target.value)} /></label>
      <button type="submit">Save</button><button type="button" onClick={() => { closeEditor(); setMessage(""); }}>Cancel</button>
      {editor && <button className="hold-remove" type="button" onClick={() => {
        if (window.confirm("Remove " + editor + " from holdings?")) save(positions.filter(p => p.ticker !== editor));
      }}>Remove</button>}
      </form>
    </div>;
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    const symbol = normalizeTicker(ticker);
    const next = positions.filter(p => p.ticker !== editor);
    let error = "";
    if (!tickerPattern.test(symbol)) error = "Enter a valid ticker.";
    else if (next.some(p => p.ticker === symbol)) error = "This holding already exists. Edit its shares instead.";
    else if (next.reduce((sum, p) => sum + p.target, Number(target)) > Math.max(100, assigned) + 0.000001) error = "Combined targets must be 100% or less.";
    if (error) { setMessage(error); return; }
    save([...next, { ticker: symbol, shares: Number(Number(shares).toFixed(4)), target: Number(target) }]);
  }
  return <article className="panel holdings-panel">
    <header className="hold-head"><h2>Holdings</h2>
      <label>Display currency <select value={currency} onChange={e => setCurrency(e.target.value as Currency)}>
        <option>USD</option><option>CAD</option></select></label></header>
    <div className="hold-summary">
      <div><small>Market value · {currency}</small><strong>{missing || !ready || locked ? "—" : money(total, currency)}</strong>
        <small>{locked ? "Encrypted holdings are locked" : needsFx && !fx ? (fxFailed ? "USD/CAD exchange rate unavailable" : "Loading USD/CAD exchange rate…")
          : missing ? (loading ? "Loading closing prices…" : "Closing price unavailable for one or more holdings")
          : `${positions.length} position${positions.length === 1 ? "" : "s"}`}</small></div>
      <div><small>Target allocation</small><b>{locked ? "—" : `${percent(assigned)}% assigned`}</b>
        <progress value={assigned} max={100} aria-label="Assigned target allocation" />
        {!locked && <small>{assigned > 100 ? `${percent(assigned - 100)}% overallocated` : `${percent(100 - assigned)}% unassigned`}</small>}</div>
    </div>
    <div className="hold-head hold-positions-head">
      <h3>Positions</h3>
      <div className="hold-position-actions">
        {unlocked ? <button disabled={saving} onClick={() => {
          setPositions([]); setUnlocked(null); setEditor(null);
          setTicker(""); setShares(""); setTarget(""); setMessage("");
        }}>Lock holdings</button> : <button disabled={!ready} onClick={() => start("settings")}>
          {locked ? "Unlock holdings" : "Storage options"}
        </button>}
        <StockWatchlistButton addLabel="Add Watchlist" added={false}
          disabled={!ready || !watchlistReady || saving} onAdd={() => start("import")} onRemove={() => {}} />
        <button className="hold-add-button" disabled={!ready || saving} onClick={() => start("add")}>Add holding</button>
      </div>
    </div>
    {editor === "" && renderEditor()}
    {saving && <p role="status">Saving holdings…</p>}
    {message && <p role="alert">{message}</p>}
    {ready && !locked && !rows.length && editor === null && <div className="hold-empty"><h3>Add your first holding</h3>
      <p>Enter shares and a target weight to see how far each position drifts from your plan.</p></div>}
    {rows.map(row => {
      const weight = !missing && total > 0 && row.value !== null ? row.value / total * 100 : null;
      const drift = weight === null ? null : weight - row.target;
      const company = <>
        <span className="watch-card-logo"><BrandLogo tk={row.ticker} /></span>
        <span><b>{row.ticker}</b><small>{displayCompanyName(row.ticker, names[row.ticker])}</small></span>
      </>;
      return <div key={row.ticker} className="hold-position-group">
        <section className="hold-position">
        {unlocked ? <span className="hold-company">{company}</span> :
          <button className="hold-company" onClick={() => onSelect(row.ticker)}>{company}</button>}
        <div><b>{row.value === null ? "—" : money(row.value, currency)}</b><small>{row.shares.toLocaleString("en-US", {maximumFractionDigits:4})} shares</small></div>
        <div className="hold-weight"><span>{weight === null ? "—" : percent(weight) + "%"} <small>/ {percent(row.target)}% target</small></span>
          <div className="hold-track"><i style={{width: (weight ?? 0) + "%"}}/><em style={{left: row.target + "%"}}/></div></div>
        <div><b>{drift === null ? "—" : (drift > 0 ? "+" : "") + percent(drift) + " pts"}</b><small>{drift === null ? "Drift unavailable" : Math.abs(drift) < 0.005 ? "On target" : drift > 0 ? "Over target" : "Under target"}</small></div>
        <button disabled={!canEdit} aria-label={(editor === row.ticker && !editorClosing ? "Close edit for " : "Edit ") + row.ticker}
          aria-expanded={editor === row.ticker && !editorClosing}
          onClick={() => editor === row.ticker && !editorClosing ? closeEditor() : open(row)}>Edit</button>
        </section>
        {editor === row.ticker && renderEditor()}
      </div>;
    })}
    {storageAction && <HoldingsStorageDialog ownerId={ownerId}
      onLocal={() => {
        try {
          const current = readLocalHoldings(storageKey);
          localStorage.setItem(modeKey, "local");
          localUpdatesAllowed.current = true;
          setMode("local");
          setPositions(current);
          continueAction(current, null);
        } catch {
          setMessage("Your browser could not open local holdings.");
          setStorageAction(null);
        }
      }}
      onFindVault={() => requestVault()} onCreate={createVault} onUnlock={unlockVault}
      onClose={() => setStorageAction(null)} />}
  </article>;
}
