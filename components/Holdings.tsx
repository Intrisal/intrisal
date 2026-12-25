"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { allHoldingColumns, defaultHoldingColumns, holdingBadgeBits, holdingBadges, holdingColumnBits, holdingColumns, readHoldingColumns, saveHoldingColumns, subscribeHoldingsView } from "@/lib/holdingsView";
import { BrandLogo } from "./BrandLogo";
import { MuseDisruptionContext } from "@/components/MuseDisruptionContext";
import { SignalDataWarning } from "./SignalDataWarning";
import { HoldingsStorageDialog, type PreparedHoldingsKey } from "./HoldingsStorageDialog";
import { HoldingsVaultMotion } from "./HoldingsVaultMotion";
import { HoldingsShareModal, type HoldingsShareData } from "./HoldingsShareCard";
import { HoldingsActionPlanModal } from "./HoldingsActionPlan";
import { depositSnapshot, type InvestDraft } from "@/lib/holdingsActionPlan";
import { useHoldingsSession, type HoldingPosition as Position } from "./HoldingsSession";
import { cashCurrency, cashId, holdingDrift, holdingsStorageKey, holdingValuation, listingCurrency, readLocalHoldings, readPositions, rebalanceZone, roundWeight, type Currency } from "@/lib/holdingsWeights";
import { DEFAULT_ACCOUNT, mergeHoldingsByKey, positionAccount, positionKey, serializePortfolio } from "@/lib/holdingsPortfolio";
import { headline, sans } from "./landing/publicFonts";
import { HoldingsSetup } from "./HoldingsSetup";
import { HoldingsImportDialog } from "./HoldingsImport";
import { displayCompanyName, isKnownFund, normalizeTicker } from "@/lib/market";
import { rankStockSearch, useStockSearchDirectory } from "@/lib/useStockSearchDirectory";
import { decryptHoldings, encryptHoldings, unlockHoldingsKey } from "@/lib/holdingsCrypto";
import { forgetHoldingsUnlock, rememberHoldingsUnlock, restoreHoldingsUnlock } from "@/lib/holdingsUnlock";
import type { HoldingsEnvelope, HoldingsVault } from "@/lib/holdingsEnvelope";
import type { StockQuote } from "@/lib/useMarketData";
import { stockSignalClass, type StockSignal } from "@/lib/stockSignal";
import type { SimState } from "@/lib/portfolioSim";
import { simStateFromHoldingsPortfolio } from "@/lib/portfolioSim";
import "./holdings.css";

type WatchlistActions = {
  watchlist: string[];
  watchlistReady: boolean;
};
type InvestHandoff = {
  investDraft?: InvestDraft | null;
  onInvestDraftClose?: () => void;
};
type FxRate = { cadPerUsd: number; date: string };
type StorageMode = "local" | "encrypted";
type StorageAction = "add" | "cash" | "import" | "csv" | "settings";
const holdingEditorKey = (p: Position) => cashCurrency(p.ticker) ? p.ticker : positionKey(p.ticker, p.account);
type QuoteCatalog = {
  quotes: Record<string, StockQuote>;
  names: Record<string, string>;
  signals?: Record<string, { signal: StockSignal; caution: boolean }>;
  adjustedPe?: Record<string, number>;
};
const emptyCatalog: QuoteCatalog = { quotes: {}, names: {} };
let lastQuoteCatalog = emptyCatalog;
const holdingViewOptions = [
  ...[0, 1, 2, 4, 3].map(index => ({ label: holdingColumns[index], bit: holdingColumnBits[index] })),
  ...holdingBadges.map((label, index) => ({ label, bit: holdingBadgeBits[index] })),
];

async function requestVault(write?: { revision: string | null; envelope: HoldingsEnvelope }, signal?: AbortSignal): Promise<HoldingsVault | null> {
  const response = await fetch("/api/holdings/vault", {
    ...(write && { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(write) }),
    cache: "no-store",
    signal,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "Could not connect to encrypted sync.");
  return result.vault;
}
const tickerPattern = /^[A-Z][A-Z0-9]{0,7}(?:[.-][A-Z0-9]{1,3})?$/;
const newCash = "cash";
const money = (value: number, currency: Currency, currencyDisplay: "symbol" | "narrowSymbol" = "symbol") =>
  value.toLocaleString("en-US", { style: "currency", currency, currencyDisplay });
const percent = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 2 });

const allocationColors = [
  "#76d5b6", "#82aaf3", "#c39ae1", "#e9bc71", "#e89486",
  "#7fbfc8", "#df8cbb", "#b7cc70", "#748ce0", "#c99772",
];

function AllocationLogo({ ticker, grouped }: { ticker: string; grouped: boolean }) {
  if (grouped) return <span>…</span>;
  if (ticker.endsWith(" CASH")) return <span>$</span>;
  return <BrandLogo tk={ticker} />;
}

function AllocationChart({ rows, total, currency }: {
  rows: { ticker: string; value: number | null }[];
  total: number;
  currency: Currency;
}) {
  const [selected, setSelected] = useState<string>();
  const [hovered, setHovered] = useState<string>();
  const [focused, setFocused] = useState<string>();

  function toggleSelection(ticker: string) {
    setSelected(current => current === ticker ? undefined : ticker);
  }
  const byTicker = new Map<string, number>();
  for (const { ticker, value } of rows) {
    if (value !== null && value > 0) byTicker.set(ticker, (byTicker.get(ticker) ?? 0) + value);
  }
  const ranked = Array.from(byTicker, ([ticker, value]) => ({ ticker, value }))
    .sort((a, b) => b.value - a.value);
  const slices = ranked.slice(0, allocationColors.length)
    .map((item, index) => ({ ...item, color: allocationColors[index] }));
  const rest = ranked.slice(allocationColors.length);
  if (rest.length) {
    slices.push({
      ticker: `Other (${rest.length})`,
      value: rest.reduce((sum, item) => sum + item.value, 0),
      color: "#9ba6b8",
    });
  }
  let end = 0;
  const segments = slices.map((slice, i) => {
    const start = end;
    const weight = slice.value / total * 100;
    end = start + weight;
    return {
      ...slice,
      grouped: i >= allocationColors.length,
      start,
      weight,
    };
  });
  const active = segments.find(segment => segment.ticker === (hovered ?? focused ?? selected));
  if (!segments.length) return null;
  return <figure className="hold-breakdown">
    <figcaption>Portfolio breakdown</figcaption>
    <div className="hold-ring" data-preview={Boolean(active)}>
      <svg className="hold-ring-slices" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
        <circle cx="50" cy="50" r="41" stroke="var(--line)" />
        {segments.map(({ ticker, start, weight, color }) => {
          const gap = segments.length === 1 ? 0 : Math.min(.45, weight / 6);
          return <circle key={ticker} cx="50" cy="50" r="41" pathLength="100" transform="rotate(-90 50 50)"
            stroke={color} strokeDasharray={`${weight - gap} 100`} strokeDashoffset={-start}
            data-active={active?.ticker === ticker}
            onPointerEnter={event => { if (event.pointerType !== "touch") setHovered(ticker); }}
            onPointerLeave={() => setHovered(undefined)} onClick={() => toggleSelection(ticker)} />;
        })}
      </svg>
      <div className="hold-ring-center">{active ? <>
        <span className="hold-allocation-logo hold-ring-logo" aria-hidden="true">
          <AllocationLogo ticker={active.ticker} grouped={active.grouped} />
        </span>
        <strong>{percent(active.weight)}%</strong>
        <span>{active.ticker}</span>
        <small>{money(active.value, currency)}</small>
      </> : <>
        <strong>{ranked.length}</strong>
        <small>{ranked.length === 1 ? "holding" : "holdings"}</small>
      </>}</div>
    </div>
    <ul>{segments.map(({ ticker, value, color, grouped, weight }) => <li key={ticker}>
      <button type="button" aria-pressed={selected === ticker} data-active={active?.ticker === ticker}
        aria-label={`${ticker}, ${percent(weight)}%, ${money(value, currency)}`}
        onPointerEnter={event => { if (event.pointerType !== "touch") setHovered(ticker); }}
        onPointerLeave={() => setHovered(undefined)}
        onFocus={event => { if (event.currentTarget.matches(":focus-visible")) setFocused(ticker); }}
        onBlur={() => setFocused(undefined)}
        onClick={() => toggleSelection(ticker)}>
        <i style={{ background: color }} aria-hidden="true" />
        <span className="hold-allocation-logo hold-legend-logo" aria-hidden="true">
          <AllocationLogo ticker={ticker} grouped={grouped} />
        </span>
        {ticker}<b>{percent(weight)}%</b>
      </button>
    </li>)}</ul>
  </figure>;
}
const gainTone = (value: number) => value > 0 ? "positive" : value < 0 ? "negative" : "flat";
const signedMoney = (value: number, currency: Currency) => (value > 0 ? "+" : "") + money(value, currency);
const signedPercent = (value: number) => (value > 0 ? "+" : "") + percent(value) + "%";
const limitShareDecimals = (value: string) => {
  const separator = value.indexOf(".");
  return separator < 0 ? value : value.slice(0, separator + 1) + value.slice(separator + 1).slice(0, 4);
};

function focusEditorInput(input: HTMLInputElement | null) {
  input?.focus({ preventScroll: true });
}

function HoldingTickerSearch({ value, onChange, label = "Ticker" }: {
  value: string; onChange: (value: string) => void; label?: string;
}) {
  const id = useId();
  const directory = useStockSearchDirectory();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const matches = open ? rankStockSearch(value, directory).slice(0, 5) : [];
  const expanded = matches.length > 0;

  function select(ticker: string) {
    onChange(ticker);
    setOpen(false);
    setActive(-1);
  }

  return <div className="hold-ticker-search" data-expanded={expanded}>
    <label htmlFor={id}>{label}</label>
    <input id={id} ref={focusEditorInput} required value={value} autoComplete="off"
      role="combobox" aria-autocomplete="list" aria-expanded={expanded}
      aria-controls={expanded ? id + "-matches" : undefined}
      aria-activedescendant={expanded && matches[active] ? id + "-match-" + active : undefined}
      placeholder="Name or ticker" onFocus={() => setOpen(true)} onBlur={() => { setOpen(false); setActive(-1); }}
      onChange={event => { onChange(event.target.value); setOpen(true); setActive(-1); }}
      onKeyDown={event => {
        if (event.key === "Escape") { setOpen(false); setActive(-1); }
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          if (!value.trim()) return;
          event.preventDefault();
          setOpen(true);
          setActive(index => event.key === "ArrowDown"
            ? Math.min(index + 1, Math.max(0, matches.length - 1))
            : index < 0 ? Math.max(0, matches.length - 1) : Math.max(index - 1, 0));
        }
        if (event.key === "Enter" && expanded && matches[active]) {
          event.preventDefault();
          select(matches[active][0]);
        }
      }} />
    {expanded && <ul id={id + "-matches"} role="listbox" aria-label="Matching stocks and ETFs">
      {matches.map(([ticker, name], index) => <li key={ticker} id={id + "-match-" + index}
        role="option" aria-selected={active === index} onPointerDown={event => event.preventDefault()}
        onClick={() => select(ticker)}>
        <span className="hold-ticker-logo"><BrandLogo tk={ticker} /></span>
        <strong>{ticker}</strong><span>{displayCompanyName(ticker, name)}</span>
      </li>)}
    </ul>}
  </div>;
}

function DeployCashDialog({ currency, balance, onSave, onClose }: {
  currency: Currency;
  balance: number;
  onSave: (purchase: Position, remainingCents: number) => Promise<boolean>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [ticker, setTicker] = useState("");
  const [shares, setShares] = useState("");
  const [spent, setSpent] = useState("");
  const [tradeCost, setTradeCost] = useState("");
  const [error, setError] = useState("");
  const saving = useRef(false);
  const closeTimer = useRef<number | null>(null);
  const [closing, setClosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const symbol = normalizeTicker(ticker);
  const tradeCurrency = listingCurrency(symbol);
  const crossCurrency = tickerPattern.test(symbol) && currency !== tradeCurrency;
  const balanceCents = Math.round(balance * 100);
  const spentCents = Math.round(Number(spent) * 100);
  const remainingCents = balanceCents - spentCents;

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => {
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
      element?.close();
    };
  }, []);

  function close() {
    if (closeTimer.current !== null) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onClose();
      return;
    }
    setClosing(true);
    closeTimer.current = window.setTimeout(onClose, 300);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving.current || closing) return;
    const shareCount = Number(shares);
    const cost = crossCurrency ? Number(tradeCost) : spentCents / 100;
    const averagePrice = cost / shareCount;
    if (!tickerPattern.test(symbol)) return setError("Enter a valid stock or ETF ticker.");
    if (!Number.isFinite(shareCount) || shareCount <= 0) return setError("Enter the number of shares you bought.");
    if (!Number.isSafeInteger(spentCents) || spentCents < 1 || remainingCents < 0 || spentCents / 100 !== Number(spent)) {
      return setError("Enter a cash amount within your available balance, with at most two decimal places.");
    }
    if (!Number.isFinite(averagePrice) || averagePrice <= 0) return setError("Enter the total purchase cost.");

    saving.current = true;
    setBusy(true);
    setError("");
    try {
      if (await onSave({ ticker: symbol, shares: shareCount, averagePrice, target: 0, account: DEFAULT_ACCOUNT }, remainingCents)) {
        close();
      } else {
        setError("Could not save the purchase. Your cash balance and holdings were left as they were. Try again.");
      }
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return <dialog ref={dialog}
    className={`${headline.variable} ${sans.variable} hold-storage-dialog hold-vault-dialog hold-storage-design hold-deploy-dialog${closing ? " is-closing" : ""}`}
    aria-labelledby={title}
    onAnimationEnd={event => {
      if (closing && event.target === event.currentTarget && event.animationName === "hold-vault-dialog-exit") onClose();
    }}
    onCancel={event => { event.preventDefault(); if (!saving.current) close(); }}>
    <header className="hold-vault-heading">
      <span className="hold-vault-emblem" aria-hidden="true">$</span>
      <h3 id={title}>Deploy cash</h3>
      <p>Record a purchase from your {currency} cash balance.</p>
    </header>
    <form className="hold-storage-choices" onSubmit={submit} inert={closing}>
      <fieldset disabled={busy}>
        <HoldingTickerSearch label="What did you buy?" value={ticker} onChange={value => {
          setTicker(value);
          setTradeCost("");
        }} />
        <div className="hold-deploy-amounts">
          <label>Shares bought<input type="number" min="0" step="any" required value={shares}
            onChange={event => setShares(event.target.value)} /></label>
          <label>Cash spent ({currency})<input type="number" min="0.01" max={balanceCents / 100} step="0.01"
            required value={spent} onChange={event => setSpent(event.target.value)} /></label>
        </div>
        {crossCurrency && <label>Total purchase cost ({tradeCurrency})
          <input type="number" min="0.01" step="0.01" required value={tradeCost}
            onChange={event => setTradeCost(event.target.value)} />
          <small>Use the amount in the trade currency from your broker for the holding’s cost basis.</small>
        </label>}
        <div className="hold-deploy-balance">
          <span>Available <b>{money(balance, currency)}</b></span>
          <button type="button" onClick={() => setSpent((balanceCents / 100).toFixed(2))}>Use all cash</button>
        </div>
        {spent && remainingCents >= 0 && <small>Cash remaining after purchase: {money(remainingCents / 100, currency)}</small>}
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <div className="hold-storage-actions">
        <button type="button" disabled={busy} onClick={close}>Cancel</button>
        <button type="submit" className="hold-add-button" disabled={busy}>{busy ? "Saving…" : "Record purchase"}</button>
      </div>
    </form>
  </dialog>;
}

const SANDBOX_HOLDINGS: Position[] = [
  { ticker: "NVDA", shares: 35, averagePrice: 112.5, target: 30 },
  { ticker: "MSFT", shares: 10, averagePrice: 385, target: 25 },
  { ticker: "GOOG", shares: 18, averagePrice: 158, target: 20 },
  { ticker: "AAPL", shares: 14, averagePrice: 196, target: 15 },
  { ticker: "cash:USD", shares: 1250, target: 0 },
];

export default function Holdings({ ownerId, sandbox = false, onBacktest, ...props }: WatchlistActions & InvestHandoff & {
  ownerId: string; onSelect: (ticker: string) => void; sandbox?: boolean;
  onBacktest?: (state: SimState) => void;
}) {
  const [currency, setCurrency] = useState<Currency>("USD");
  const [currencyPending, setCurrencyPending] = useState(!sandbox);
  const [currencyError, setCurrencyError] = useState("");
  const currencyKey = `intrisal.holdings.displayCurrency.v1.${ownerId}`;
  useEffect(() => {
    if (sandbox) {
      setCurrencyPending(false);
      setCurrencyError("");
      return;
    }
    const controller = new AbortController();
    async function load() {
      setCurrencyPending(true);
      setCurrencyError("");
      let saved: string | null = null;
      try { saved = localStorage.getItem(currencyKey); } catch { /* Use the account preference. */ }
      const cached = saved === "USD" || saved === "CAD" ? saved : null;
      setCurrency(cached ?? "USD");
      try {
        const response = await fetch("/api/holdings/display-currency", { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Currency unavailable");
        const account = (await response.json()).currency as Currency | null;
        if (controller.signal.aborted) return;
        const value = account ?? (cached ? await saveDisplayCurrency(cached, true, controller.signal) : null);
        if (value && !controller.signal.aborted) {
          setCurrency(value);
          cacheDisplayCurrency(currencyKey, value);
        }
      } catch {
        if (!controller.signal.aborted) setCurrencyError("Couldn’t load the display currency from your account.");
      } finally {
        if (!controller.signal.aborted) setCurrencyPending(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [currencyKey, sandbox]);

  async function changeCurrency(next: Currency) {
    if (sandbox) {
      setCurrency(next);
      return;
    }
    const previous = currency;
    setCurrency(next);
    setCurrencyError("");
    setCurrencyPending(true);
    try {
      const saved = await saveDisplayCurrency(next);
      cacheDisplayCurrency(currencyKey, saved);
      setCurrency(saved);
    } catch {
      setCurrency(previous);
      setCurrencyError("Couldn’t save the display currency to your account. Try again.");
    } finally {
      setCurrencyPending(false);
    }
  }

  return <Portfolio key={sandbox ? "sandbox" : ownerId} ownerId={ownerId} currency={currency} setCurrency={changeCurrency}
    currencyPending={currencyPending} currencyError={currencyError}
    storageKey={holdingsStorageKey(ownerId)} sandbox={sandbox} onBacktest={onBacktest} {...props} />;
}

function cacheDisplayCurrency(key: string, currency: Currency) {
  try { localStorage.setItem(key, currency); } catch { /* The account still has the preference. */ }
}

async function saveDisplayCurrency(currency: Currency, initialize = false, signal?: AbortSignal): Promise<Currency> {
  const response = await fetch("/api/holdings/display-currency", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ currency, initialize }),
    keepalive: !initialize,
    signal,
  });
  if (!response.ok) throw new Error("Currency could not be saved");
  return (await response.json()).currency;
}

function HoldingsCurrencyPicker({ value, pending, onChange }: {
  value: Currency;
  pending: boolean;
  onChange: (currency: Currency) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const label = useId();
  const options = useId();

  useEffect(() => {
    if (!open) return;
    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismissOutside);
    return () => document.removeEventListener("pointerdown", dismissOutside);
  }, [open]);

  function closeAndFocus() {
    setOpen(false);
    trigger.current?.focus();
  }

  return <div className="hold-currency" ref={root} data-open={open}
    onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}
    onKeyDown={event => {
      if (open && event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeAndFocus();
      }
    }}>
    <span id={label}>Display currency</span>
    <button type="button" ref={trigger} className="hold-currency-trigger" aria-label={"Display currency: " + value}
      aria-expanded={open} aria-controls={options} aria-disabled={pending}
      onClick={() => { if (!pending) setOpen(previous => !previous); }}>
      {value}
      <svg viewBox="0 0 12 8" width="12" height="8" fill="none" aria-hidden="true">
        <path d="m2 2 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
    <div className="hold-currency-menu" id={options} role="group" aria-labelledby={label} inert={!open}>
      {(["USD", "CAD"] as const).map(code => (
        <button type="button" key={code} aria-pressed={code === value} onClick={() => {
          closeAndFocus();
          if (code !== value) onChange(code);
        }}>
          <span><strong>{code}</strong><small>{code === "USD" ? "US dollar" : "Canadian dollar"}</small></span>
          {code === value && <span aria-hidden="true">{"\u2713"}</span>}
        </button>
      ))}
    </div>
  </div>;
}

function Portfolio({ ownerId, currency, setCurrency, currencyPending, currencyError, storageKey, watchlist, onSelect, watchlistReady, sandbox = false, onBacktest, investDraft, onInvestDraftClose }: WatchlistActions & InvestHandoff & {
  ownerId: string; currency: Currency; setCurrency: (value: Currency) => void; storageKey: string;
  currencyPending: boolean; currencyError: string;
  onSelect: (ticker: string) => void;
  sandbox?: boolean;
  onBacktest?: (state: SimState) => void;
}) {
  const { portfolio, setPortfolio, generation, setStorage } = useHoldingsSession();
  const savedColumns = useSyncExternalStore(subscribeHoldingsView, () => readHoldingColumns(ownerId), () => defaultHoldingColumns);
  const [demoColumns, setDemoColumns] = useState(defaultHoldingColumns);
  const columns = sandbox ? demoColumns : savedColumns;
  const shown = holdingColumnBits.map(bit => !!(columns & bit));
  const [showSignals, showBusinessRisk] = holdingBadgeBits.map(bit => !!(columns & bit));
  const columnTracks = ["minmax(85px, 1.15fr)", "minmax(72px, 1fr)", "minmax(85px, 1fr)", "minmax(82px, .85fr)", "minmax(48px, .65fr)"];
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const addOptionsId = useId();
  const addPicker = useRef<HTMLDivElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!addOpen) return;
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !addPicker.current?.contains(event.target)) setAddOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setAddOpen(false);
      addButton.current?.focus();
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [addOpen]);
  const columnsId = useId();
  const columnsPicker = useRef<HTMLDivElement>(null);
  const columnButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!columnsOpen) return;
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !columnsPicker.current?.contains(event.target)) setColumnsOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setColumnsOpen(false);
      columnButton.current?.focus();
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [columnsOpen]);
  const unlocked = !sandbox && portfolio?.ownerId === ownerId ? portfolio : null;
  const openedUnlocked = useRef(!!unlocked);
  const [localPositions, setLocalPositions] = useState<Position[]>(() => (sandbox ? SANDBOX_HOLDINGS : []));
  const positions = unlocked?.positions ?? localPositions;
  const [mode, setMode] = useState<StorageMode | null>(sandbox ? "local" : unlocked ? "encrypted" : null);
  const [storageAction, setStorageAction] = useState<StorageAction | null>(null);
  const [showLockMotion, setShowLockMotion] = useState(false);
  const saving = !!unlocked?.saving;
  const saveInFlight = useRef(false);
  const localUpdatesAllowed = useRef(false);
  const [ready, setReady] = useState(sandbox || !!unlocked);
  const [vaultCheck, setVaultCheck] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [promptVault, setPromptVault] = useState<HoldingsVault | null>(null);
  const [message, setMessage] = useState("");
  const [editor, setEditor] = useState<string | null>(null);
  const removeDialog = useRef<HTMLDialogElement>(null);
  const removeAllDialog = useRef<HTMLDialogElement>(null);
  const watchlistImportDialog = useRef<HTMLDialogElement>(null);
  const watchlistImportTitle = useId();
  const watchlistImportDescription = useId();
  const removeTitle = useId();
  const removeDescription = useId();
  const removeAllTitle = useId();
  const removeAllDescription = useId();
  const editorTitle = useId();
  const [editorClosing, setEditorClosing] = useState(false);
  const closeTimer = useRef<number | null>(null);
  const pendingEditor = useRef<(() => void) | null>(null);
  const [ticker, setTicker] = useState("");
  const [shares, setShares] = useState("");
  const [cashInputCurrency, setCashInputCurrency] = useState<Currency>(currency);
  const [deployCash, setDeployCash] = useState<{ currency: Currency; balance: number } | null>(null);
  const [averagePrice, setAveragePrice] = useState("");
  const [target, setTarget] = useState("");
  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [importIntent, setImportIntent] = useState<"csv" | "screenshot" | null>(null);
  const [fx, setFx] = useState<FxRate | null>(null);
  const [fxFailed, setFxFailed] = useState(false);
  const [{ quotes, names, signals, adjustedPe }, setCatalog] = useState<QuoteCatalog>(() => lastQuoteCatalog);
  const [quotesDelayed, setQuotesDelayed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [shareOpen, setShareOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [draftDismissed, setDraftDismissed] = useState(false);
  const [applyingDeposit, setApplyingDeposit] = useState(false);
  useEffect(() => { setDraftDismissed(false); }, [investDraft]);
  const pendingDraft = draftDismissed ? null : investDraft;
  function closePlan() {
    setPlanOpen(false);
    if (pendingDraft) {
      setDraftDismissed(true);
      onInvestDraftClose?.();
    }
  }
  useEffect(() => {
    if (sandbox || !ready) return;
    setStorage({ ownerId, encrypted: mode === "encrypted" });
  }, [mode, ownerId, ready, sandbox, setStorage]);

  const locked = !sandbox && mode === "encrypted" && !unlocked;
  useEffect(() => {
    if (!showLockMotion) return;
    const timer = window.setTimeout(() => setShowLockMotion(false), 1100);
    return () => window.clearTimeout(timer);
  }, [showLockMotion]);
  const modeKey = storageKey + ".mode";
  const skipKey = storageKey + ".setupSkipped";
  const [skipped, setSkipped] = useState(false);
  const unlockRequested = useRef(false);
  const addedDuringSetup = useRef(false);
  function skipSetup(value: boolean) {
    setSkipped(value);
    try {
      if (value) localStorage.setItem(skipKey, "1");
      else localStorage.removeItem(skipKey);
    } catch { /* Keep this session's choice. */ }
  }
  useEffect(() => {
    if (sandbox) return;
    try { setSkipped(localStorage.getItem(skipKey) === "1"); } catch {}
  }, [skipKey, sandbox]);
  const canEdit = ready && (sandbox || !!unlocked) && !saving;
  const canAddWatchlist = canEdit && !locked && watchlistReady && missingWatchlistTickers(positions).length > 0;
  const needsFx = positions.some(p => p.shares > 0 && listingCurrency(p.ticker) !== currency);
  useEffect(() => () => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
  }, []);
  useEffect(() => {
    if (sandbox) return;
    if (openedUnlocked.current && vaultCheck === 0) return;
    const controller = new AbortController();
    function readLocal() {
      setLocalPositions(readLocalHoldings(storageKey));
      localUpdatesAllowed.current = true;
    }
    async function openSavedPortfolio() {
      const openedAt = generation.current;
      setReady(false);
      setLoadError("");
      localUpdatesAllowed.current = false;
      try {
        const vault = await requestVault(undefined, controller.signal);
        if (controller.signal.aborted) return;
        if (vault) {
          setMode("encrypted");
          setLocalPositions([]);
          const restored = await restoreHoldingsUnlock(ownerId, controller.signal);
          if (controller.signal.aborted || generation.current !== openedAt) return;
          if (restored) setPortfolio(restored);
          if (unlockRequested.current) {
            unlockRequested.current = false;
            setPromptVault(vault);
            setStorageAction("settings");
          }
          setReady(true);
          return;
        }
      } catch {
        if (!controller.signal.aborted) setLoadError("Could not check for encrypted holdings. Please try again.");
        return;
      }
      try {
        readLocal();
        setMode(null);
        setReady(true);
      } catch {
        setLoadError("Holdings could not be read from this browser.");
      }
    }
    void openSavedPortfolio();
    const sync = (e: StorageEvent) => {
      if (!localUpdatesAllowed.current || e.key !== storageKey) return;
      try { readLocal(); } catch { setMessage("Holdings could not be read from this browser."); }
    };
    window.addEventListener("storage", sync);
    return () => {
      controller.abort();
      window.removeEventListener("storage", sync);
    };
  }, [modeKey, storageKey, vaultCheck]);
  useEffect(() => {
    function onPageShow(event: PageTransitionEvent) {
      if (!event.persisted) return;
      setStorageAction(null);
      setPromptVault(null);
      pendingEditor.current = null;
      clearEditorCloseTimer();
      setEditor(null);
      setEditorClosing(false);
      setTicker("");
      setShares("");
      setAveragePrice("");
      setTarget("");
      setVaultCheck(value => value + 1);
    }
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);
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
      if (document.hidden) return;
      request?.abort();
      const controller = new AbortController();
      request = controller;
      try {
        const response = await fetch("/api/market/holdings-quotes", { signal: controller.signal });
        if (!response.ok) throw new Error("Holdings quote refresh failed");
        const next: QuoteCatalog = await response.json();
        if (!next.quotes || !next.names) throw new Error("Invalid holdings quotes");
        if (controller.signal.aborted) return;
        lastQuoteCatalog = {
          quotes: { ...lastQuoteCatalog.quotes, ...next.quotes },
          names: { ...lastQuoteCatalog.names, ...next.names },
          signals: next.signals ?? lastQuoteCatalog.signals,
          adjustedPe: next.adjustedPe ?? lastQuoteCatalog.adjustedPe,
        };
        setCatalog(lastQuoteCatalog);
        setQuotesDelayed(false);
      } catch {
        if (!controller.signal.aborted) setQuotesDelayed(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 300_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      request?.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  const visiblePositions = locked ? [] : positions;
  const rows = visiblePositions.map(p => {
    const { value, cash, unitPrice, factor } = holdingValuation(p, quotes[p.ticker], currency, fx?.cadPerUsd);
    const cost = !cash && p.shares > 0 && p.averagePrice !== undefined && factor !== null
      ? p.averagePrice * p.shares * factor : null;
    const gain = value !== null && cost !== null && Number.isFinite(cost) && cost > 0
      ? { amount: value - cost, cost } : null;
    return { ...p, value, gain, cash, unitPrice };
  }).sort((a, b) => b.target - a.target || (b.value ?? 0) - (a.value ?? 0));
  const missing = rows.filter(r => r.value === null).length;
  const total = rows.reduce((sum, r) => sum + (r.value ?? 0), 0);
  const fundedCount = rows.filter(row => !row.cash && row.shares > 0).length;
  const gainTotals = rows.reduce((summary, { gain }) => gain
    ? { amount: summary.amount + gain.amount, cost: summary.cost + gain.cost, count: summary.count + 1 }
    : summary, { amount: 0, cost: 0, count: 0 });
  const assigned = visiblePositions.reduce((sum, p) => sum + p.target, 0);
  const displayedAssigned = roundWeight(assigned);
  const cashBalance = rows.reduce((sum, r) => sum + (r.cash && r.value !== null ? r.value : 0), 0);
  const canPlan = ready && !locked && !missing && rows.some(r => !r.cash);
  const actionPlanPositions = rows
    .filter(r => !r.cash)
    .map(r => ({
      ticker: r.ticker,
      name: displayCompanyName(r.ticker, names[r.ticker]),
      currentValue: r.value ?? 0,
      priceInDisplayCurrency: r.unitPrice,
      targetPct: r.target,
      signal: signals?.[r.ticker]?.signal,
    }));
  const canShare = ready && !locked && !missing && total > 0;
  const canBacktest = Boolean(onBacktest) && canShare && rows.some((row) => !row.cash && (row.value ?? 0) > 0);
  const shareData: HoldingsShareData | null = canShare ? (() => {
    const ranked = rows
      .flatMap(row => row.value !== null && row.value > 0 ? [{
        ticker: row.cash ? `${row.cash} CASH` : row.ticker,
        name: row.cash ? undefined : displayCompanyName(row.ticker, names[row.ticker]),
        value: row.value,
      }] : [])
      .sort((a, b) => b.value - a.value);
    if (!ranked.length) return null;
    const slices = ranked.slice(0, allocationColors.length).map((item, index) => ({
      ticker: item.ticker,
      name: item.name,
      percent: (item.value / total) * 100,
      color: allocationColors[index]!,
    }));
    const rest = ranked.slice(allocationColors.length);
    if (rest.length) {
      const restValue = rest.reduce((sum, item) => sum + item.value, 0);
      slices.push({
        ticker: `Other (${rest.length})`,
        name: undefined,
        percent: (restValue / total) * 100,
        color: "#9ba6b8",
      });
    }
    return { holdingCount: ranked.length, totalValue: total, currency, slices };
  })() : null;
  function clearEditorCloseTimer() {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    closeTimer.current = null;
  }
  function finishEditorClose() {
    clearEditorCloseTimer();
    const next = pendingEditor.current;
    pendingEditor.current = null;
    setEditor(null);
    setEditorClosing(false);
    next?.();
  }
  function closeEditor() {
    if (editor === null || editorClosing) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finishEditorClose();
      return;
    }
    setEditorClosing(true);
    // Cover hidden panels and a close requested before the entry transition can start.
    closeTimer.current = window.setTimeout(finishEditorClose, 340);
  }
  async function save(next: Position[], active = unlocked, successMessage = "") {
    if (sandbox) {
      setLocalPositions(next);
      setMessage(successMessage);
      return true;
    }
    if (!active || saveInFlight.current || active.saving) return false;
    saveInFlight.current = true;
    setPortfolio(current => current?.key === active.key ? { ...current, saving: true } : current);
    try {
      const envelope = { ...active.vault.envelope,
        portfolio: await encryptHoldings(active.key, ownerId, serializePortfolio(next)) };
      const vault = await requestVault({ revision: active.vault.revision, envelope });
      if (!vault) throw new Error("Encrypted holdings could not be saved.");
      setPortfolio(current => current?.key === active.key ? { ...current, vault, positions: next, saving: false } : current);
      closeEditor();
      setMessage(successMessage);
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Encrypted holdings could not be saved.");
      return false;
    } finally {
      saveInFlight.current = false;
      setPortfolio(current => current?.key === active.key && current.saving ? { ...current, saving: false } : current);
    }
  }
  const deployCashPosition = deployCash ? positions.find(position => position.ticker === cashId(deployCash.currency)) : undefined;

  async function recordCashPurchase(purchase: Position, remainingCents: number) {
    if (!canEdit || !deployCashPosition || deployCashPosition.shares !== deployCash?.balance) return false;
    const next = positions.flatMap(position => {
      if (position !== deployCashPosition) return [position];
      return remainingCents > 0 ? [{ ...position, shares: remainingCents / 100 }] : [];
    });
    return save(mergeHoldingsByKey([...next, purchase]), unlocked, `Recorded purchase of ${purchase.ticker}.`);
  }
  async function applyDepositPicks(picks: { ticker: string; target: number }[]) {
    if (!canEdit || applyingDeposit) return false;
    setApplyingDeposit(true);
    try {
      const byTicker = new Map(
        picks.map(pick => [normalizeTicker(pick.ticker), pick.target] as const)
          .filter(([ticker]) => tickerPattern.test(ticker)),
      );
      const seen = new Set<string>();
      const next: Position[] = [];
      for (const position of positions) {
        if (cashCurrency(position.ticker)) {
          next.push(position);
          continue;
        }
        const ticker = normalizeTicker(position.ticker);
        if (!byTicker.has(ticker)) {
          next.push(position);
          continue;
        }
        const target = byTicker.get(ticker) ?? 0;
        if (seen.has(ticker)) {
          next.push({ ...position, target: 0 });
        } else {
          seen.add(ticker);
          next.push({ ...position, target });
        }
      }
      let added = 0;
      for (const [ticker, target] of byTicker) {
        if (seen.has(ticker)) continue;
        seen.add(ticker);
        added += 1;
        next.push({ ticker, shares: 0, target, account: DEFAULT_ACCOUNT });
      }
      const assignedNext = next.reduce((sum, position) => sum + position.target, 0);
      if (assignedNext > Math.max(100, assigned) + 0.000001) {
        setMessage("Combined targets must be 100% or less.");
        return false;
      }
      return await save(
        next,
        unlocked,
        added
          ? `${added} compan${added === 1 ? "y" : "ies"} added to Holdings with your target weights.`
          : "Target weights saved to Holdings.",
      );
    } finally {
      setApplyingDeposit(false);
    }
  }
  function missingWatchlistTickers(current: Position[]) {
    const existing = new Set(current.map(p => p.ticker));
    return [...new Set(watchlist.map(normalizeTicker))].filter(t => tickerPattern.test(t) && !existing.has(t));
  }
  function importWatchlist(current: Position[], active = unlocked) {
    const newTickers = missingWatchlistTickers(current);
    if (!newTickers.length) { setMessage("All watchlist stocks are already in this portfolio."); return; }
    void save([...current, ...newTickers.map(ticker => ({ ticker, shares: 0, target: 0 }))], active,
      `${newTickers.length} stock${newTickers.length === 1 ? "" : "s"} added. Enter share amounts to track their values.`);
  }
  function start(action: StorageAction) {
    if (locked) {
      unlockRequested.current = true;
      setVaultCheck(value => value + 1);
    } else if (!mode || action === "settings") {
      pendingEditor.current = null;
      closeEditor();
      setMessage("");
      setStorageAction(action);
    } else if (action === "add" || action === "cash") toggleEditor(undefined, action === "cash");
    else if (action === "csv") setCsvImportOpen(true);
    else importWatchlist(positions);
  }
  function continueAction(current: Position[], active: typeof unlocked) {
    setStorageAction(null);
    setPromptVault(null);
    if (storageAction === "add" || storageAction === "cash") open(undefined, storageAction === "cash");
    if (storageAction === "import") importWatchlist(current, active);
    if (storageAction === "csv") setCsvImportOpen(true);
  }
  function rememberEncrypted() {
    localUpdatesAllowed.current = false;
    setMode("encrypted");
    try { localStorage.setItem(modeKey, "encrypted"); } catch { /* The vault can still be opened on the next visit. */ }
  }
  async function createVault(prepared: PreparedHoldingsKey) {
    const openedAt = generation.current;
    const current = readLocalHoldings(storageKey);
    const envelope: HoldingsEnvelope = {
      version: 1, salt: prepared.salt, wrappedKey: prepared.wrappedKey,
      portfolio: await encryptHoldings(prepared.key, ownerId, serializePortfolio(current)),
    };
    const vault = await requestVault({ revision: null, envelope });
    if (!vault) throw new Error("Could not create encrypted holdings.");
    if (generation.current !== openedAt) return;
    const active = { ownerId, key: prepared.key, vault, positions: current, saving: false };
    await rememberHoldingsUnlock(ownerId, prepared.key);
    return () => {
      if (generation.current !== openedAt) return;
      setPortfolio(active);
      setLocalPositions([]);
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
    };
  }
  async function unlockVault(vault: HoldingsVault, secret: string, recovery: boolean) {
    const openedAt = generation.current;
    const key = await unlockHoldingsKey(vault.envelope, secret, recovery, ownerId);
    const current = readPositions(await decryptHoldings(key, ownerId, vault.envelope));
    if (generation.current !== openedAt) return;
    const active = { ownerId, key, vault, positions: current, saving: false };
    await rememberHoldingsUnlock(ownerId, key);
    if (generation.current !== openedAt) return;
    setPortfolio(active);
    setLocalPositions([]);
    rememberEncrypted();
    if (!locked && positions.length && storageAction !== "import") {
      setMessage("Opened your synced portfolio. Existing local holdings were kept in this browser.");
    }
    return () => {
      if (generation.current === openedAt) continueAction(current, active);
      else {
        setStorageAction(null);
        setPromptVault(null);
      }
    };
  }
  function open(p?: Position, addingCash = false) {
    const nextEditor = p ? holdingEditorKey(p) : (addingCash ? newCash : "");
    const show = () => {
      setTicker(p?.ticker ?? ""); setShares(p ? String(Number(p.shares.toFixed(4))) : "");
      setAveragePrice(p?.averagePrice === undefined ? "" : String(p.averagePrice));
      setCashInputCurrency(currency);
      setTarget(p ? String(p.target) : ""); setEditor(nextEditor); setMessage("");
    };
    if (editor !== null && editor !== nextEditor) {
      pendingEditor.current = show;
      closeEditor();
    } else {
      pendingEditor.current = null;
      clearEditorCloseTimer();
      setEditorClosing(false);
      show();
    }
  }
  function toggleEditor(p?: Position, addingCash = false) {
    const nextEditor = p ? holdingEditorKey(p) : (addingCash ? newCash : "");
    if (editor !== nextEditor) {
      open(p, addingCash);
      return;
    }
    pendingEditor.current = null;
    if (editorClosing) {
      clearEditorCloseTimer();
      setEditorClosing(false);
    } else {
      closeEditor();
    }
  }
  function renderEditor() {
    const editing = editor && editor !== newCash
      ? positions.find(p => holdingEditorKey(p) === editor)
      : undefined;
    const symbol = editing?.ticker ?? (editor && editor !== newCash && !editor.includes("::") ? editor : normalizeTicker(ticker));
    const existingCash = editing ? cashCurrency(editing.ticker) : (editor && cashCurrency(editor));
    const editingCash = !!existingCash || editor === newCash;
    const title = existingCash ? "Edit cash balance" : editingCash ? "Add cash" : editing ? "Edit holding" : "Add holding";
    return <div key={editor} className={`hold-editor-motion${editorClosing ? " is-closing" : ""}`}
      onTransitionEnd={event => {
        if (editorClosing && event.target === event.currentTarget && event.propertyName === "grid-template-rows") {
          finishEditorClose();
        }
      }}>
      <div className="hold-editor-clip">
        <form id={editorTitle + "-card"} className="hold-form" aria-labelledby={editorTitle} inert={saving || editorClosing} onSubmit={submit}>
          <header className="hold-form-header">
            <span className="hold-form-mark" aria-hidden="true">
              {editingCash ? "$" : editing ? <BrandLogo tk={symbol} /> : "+"}
            </span>
            <div>
              <h3 id={editorTitle}>{title}</h3>
              {existingCash ? <p>{existingCash} cash</p> : editing && !editingCash
                ? <p>{symbol} · {displayCompanyName(symbol, names[symbol])}
                  </p> : null}
            </div>
          </header>
          <div className="hold-form-fields" data-cash={editingCash || undefined}>
            {editingCash ? <>
              {editor === newCash && <fieldset className="hold-form-currency">
                <legend>Currency</legend>
                <div>
                  {(["USD", "CAD"] as const).map(code => <label key={code}>
                    <input type="radio" name="cash-currency" value={code} checked={cashInputCurrency === code}
                      onChange={() => setCashInputCurrency(code)} />
                    <span>{code}</span>
                  </label>)}
                </div>
              </fieldset>}
              <label>Amount{existingCash ? ` (${existingCash})` : ""}
                <input ref={focusEditorInput} required type="number" min="0.01" step="0.01" placeholder="0.00" value={shares}
                  onChange={e => setShares(e.target.value)} />
              </label>
            </> : <>
              {!editing && <HoldingTickerSearch value={ticker} onChange={setTicker} />}
              <label>Shares<input ref={editing ? focusEditorInput : undefined} required type="number" min="0" step="0.0001" value={shares}
                onChange={e => setShares(limitShareDecimals(e.target.value))} /></label>
              <label>Average price{tickerPattern.test(symbol) ? ` (${listingCurrency(symbol)})` : ""}
                <input type="number" min="0" step="any" placeholder="Optional" value={averagePrice}
                  onChange={e => setAveragePrice(e.target.value)} /></label>
              <label>Target weight (%)<input required type="number" min="0" max="100" step="0.01"
                value={target} onChange={e => setTarget(e.target.value)} /></label>
            </>}
          </div>
          {message && !editorClosing && <p className="hold-form-message" role="alert">{message}</p>}
          <footer className="hold-form-footer">
            {editing && <button className="hold-remove" type="button"
              onClick={() => removeDialog.current?.showModal()}>{existingCash ? "Remove cash" : "Remove"}</button>}
            <div>
              <button type="button" onClick={() => { closeEditor(); setMessage(""); }}>Cancel</button>
              <button type="submit">{existingCash || (editing && !editingCash) ? "Save changes" : title}</button>
            </div>
          </footer>
        </form>
      </div>
    </div>;
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    const editing = editor && editor !== newCash
      ? positions.find(p => holdingEditorKey(p) === editor)
      : undefined;
    const existingCash = editing ? cashCurrency(editing.ticker) : (editor ? cashCurrency(editor) : null);
    if (editor === newCash || existingCash) {
      const id = cashId(existingCash ?? cashInputCurrency);
      const balance = positions.find(p => p.ticker === id);
      const amount = Number(shares);
      const nextAmount = Number((amount + (existingCash ? 0 : balance?.shares ?? 0)).toFixed(2));
      if (!Number.isFinite(nextAmount) || !Number.isFinite(amount) || amount < 0.01 || Number(amount.toFixed(2)) !== amount) {
        setMessage("Enter a positive cash amount with at most two decimal places.");
        return;
      }
      void save([...positions.filter(p => p.ticker !== id), { ticker: id, shares: nextAmount, target: 0, account: DEFAULT_ACCOUNT }]);
      return;
    }
    const symbol = editing?.ticker ?? normalizeTicker(ticker);
    const nextAccount = editing ? positionAccount(editing) : DEFAULT_ACCOUNT;
    const costPerShare = averagePrice === "" ? undefined : Number(averagePrice);
    const next = positions.filter(p => holdingEditorKey(p) !== editor);
    let error = "";
    if (!tickerPattern.test(symbol)) error = "Enter a valid ticker.";
    else if (costPerShare !== undefined && (!Number.isFinite(costPerShare) || costPerShare <= 0)) error = "Enter an average price greater than zero or leave it blank.";
    else if (next.some(p => positionKey(p.ticker, p.account) === positionKey(symbol, nextAccount))) {
      error = "This holding already exists in that account. Edit its shares instead.";
    } else if (next.reduce((sum, p) => sum + p.target, Number(target)) > Math.max(100, assigned) + 0.000001) error = "Combined targets must be 100% or less.";
    if (error) { setMessage(error); return; }
    save([...next, {
      ticker: symbol,
      shares: Number(Number(shares).toFixed(4)),
      target: Number(target),
      averagePrice: costPerShare,
      account: nextAccount,
    }]);
  }
  function lockPortfolio() {
    generation.current += 1;
    setPortfolio(null);
    void forgetHoldingsUnlock(ownerId);
    setShowLockMotion(true);
    setDeployCash(null);
    pendingEditor.current = null;
    clearEditorCloseTimer();
    setEditor(null);
    setEditorClosing(false);
    setTicker(""); setShares(""); setAveragePrice(""); setTarget(""); setMessage("");
  }
  const empty = !sandbox && ready && !locked && !positions.length;
  const needsChoice = !sandbox && ready && !locked && !unlocked && (!skipped || !!pendingDraft);
  // Never preview an empty substitute for a locked or still-loading book.
  // The handoff does not require existing positions, target weights or quotes.
  const deposit = pendingDraft && ready && (sandbox || !!unlocked) && !needsChoice && !storageAction
    ? depositSnapshot(pendingDraft, visiblePositions, quotes, names, fx?.cadPerUsd)
    : null;
  const showEntry = !sandbox && (!ready || !unlocked || empty);
  const entryClass = showEntry ? "hold-entry" : "panel holdings-panel";
  return <>
  <article className={entryClass} data-setup-complete={addedDuringSetup.current && positions.length > 0 || undefined}>
    {showEntry ? <>
      {!ready ? <div role="status">{loadError || "Loading holdings…"}
        {loadError && <button onClick={() => setVaultCheck(n => n + 1)}>Retry</button>}</div>
        : !needsChoice && <HoldingsSetup key={locked ? "locked" : skipped ? "skipped" : "picker"} locked={locked} skipped={skipped && !unlocked} saving={saving}
          onCancelDeposit={pendingDraft ? closePlan : undefined}
          watchlist={watchlistReady ? missingWatchlistTickers([]) : []}
          onBegin={() => locked ? start("settings") : skipSetup(false)}
          onImport={method => { setImportIntent(method); start("csv"); }}
          onSkip={() => { setMessage(""); skipSetup(true); }}
          onSave={tickers => {
            if (!canEdit || positions.length || !mode) return;
            addedDuringSetup.current = true;
            void save(tickers.map(ticker => ({ ticker, shares: 0, target: 0 })), unlocked,
              "Your watchlist names are in. Use Edit to enter shares and purchase prices.");
          }} />}
      {message && <p role="status">{message}</p>}
    </> : <>

    <header className="hold-head hold-main-head">
      <div className="hold-title-group">
        <h2 className="watch-table-title">Holdings</h2>
        {(unlocked || locked) && <button type="button" className="stock-watchlist-button" data-added="false"
          disabled={!ready || saving} aria-disabled={showLockMotion} onClick={() => {
            if (showLockMotion) return;
            if (locked) {
              start("settings");
              return;
            }
            lockPortfolio();
          }}>
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="4.5" y="9" width="11" height="8" rx="2" />
            <path d="M7 9V6a3 3 0 0 1 6 0v3" />
          </svg>
          <span>{locked ? "Unlock holdings" : "Lock holdings"}</span>
        </button>}
        {ready && !locked && displayedAssigned < 100 && rows.some(row => !row.cash) && (
          <span className="hold-target-warning" role="status">
            {percent(100 - displayedAssigned)}% weighting missing
          </span>
        )}
      </div>
      <div className="hold-head-actions">
        <HoldingsCurrencyPicker value={currency} pending={currencyPending} onChange={setCurrency} />
        <button
          type="button"
          className="sim-share-btn"
          disabled={!canShare}
          aria-label="Share holdings"
          data-tooltip={canShare ? "Share holdings allocation" : "Add holdings to share"}
          onClick={() => setShareOpen(true)}
        >
          <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M10 3.5v9" />
            <path d="m6.5 7 3.5-3.5L13.5 7" />
            <path d="M4.5 11.5v3.5a1.5 1.5 0 0 0 1.5 1.5h8a1.5 1.5 0 0 0 1.5-1.5v-3.5" />
          </svg>
        </button>
      </div></header>
    {currencyError && <p role="status">{currencyError}</p>}
    <div className="hold-dashboard" style={{
      "--hold-column-tracks": ["minmax(155px, 2.35fr)", ...columnTracks.filter((_, i) => shown[i]), "58px"].join(" "),
    } as React.CSSProperties}>
    <aside className="hold-overview" aria-label="Portfolio overview">
    <div className="hold-summary">
      <div className="hold-summary-value">
        <div className="hold-summary-line">
          <small>Market value · {currency}</small>
          {ready && !locked && !missing && !loadError &&
            <small>{positions.length} {positions.length === 1 ? "position" : "positions"}</small>}
        </div>
        <strong>{missing || !ready || locked ? "—" : money(total, currency, "narrowSymbol")}</strong>
        {quotesDelayed && ready && !locked && <small role="status">Quote refresh delayed. Showing the last available prices.</small>}
        <small>{loadError ? "Holdings unavailable" : !ready ? "Loading holdings…" : locked ? "Encrypted holdings are locked" : needsFx && !fx ? (fxFailed ? "USD/CAD exchange rate unavailable" : "Loading USD/CAD exchange rate…")
          : missing ? (loading ? "Loading closing prices…" : "Closing price unavailable for one or more holdings")
          : null}</small></div>
      <div className="hold-summary-gain">
        <small>Total unrealized gain</small>
        {gainTotals.count > 0 ? <>
          <div className="hold-summary-gain-values" data-gain={gainTone(gainTotals.amount)}>
            <b>{signedMoney(gainTotals.amount, currency)}</b>
            <span>{signedPercent(gainTotals.amount / gainTotals.cost * 100)}</span>
          </div>
          {gainTotals.count < fundedCount && <small>Based on {gainTotals.count} of {fundedCount} holdings</small>}
        </> : <>
          <b>—</b>
          {ready && !locked && fundedCount > 0 && <small>{rows.some(row => row.shares > 0 && row.averagePrice !== undefined)
            ? "Waiting for prices or exchange rate" : "Add average purchase prices"}</small>}
        </>}
      </div>
      {<div className="hold-summary-allocation" data-outside-target={ready && !locked && displayedAssigned !== 100}>
        <div className="hold-summary-line">
          <small>Target allocation</small>
          <b>{!ready || locked ? "—" : displayedAssigned > 100
            ? `${percent(displayedAssigned - 100)}% over target`
            : `${percent(displayedAssigned)}% assigned`}</b>
        </div>
        {ready && !locked && <progress value={assigned} max={100} aria-label="Assigned target allocation" />}
      </div>}
    </div>
    {ready && !locked && !missing && total > 0 && <AllocationChart
      rows={rows.map(row => ({ ticker: row.cash ? `${row.cash} CASH` : row.ticker, value: row.value }))}
      total={total} currency={currency} />}
    </aside>
    <section className="hold-book" aria-label="Portfolio positions">
    <div className="hold-head hold-positions-head">
      <div className="hold-view-heading">
        <h3>Positions</h3>
        <div className="hold-columns" ref={columnsPicker}>
          <button type="button" className="hold-columns-toggle hold-control" ref={columnButton}
            aria-expanded={columnsOpen} aria-controls={columnsId} onClick={() => setColumnsOpen(open => !open)}>
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
              <path d="M3 5h14M6 10h8m-6 5h4" />
            </svg>
            View
          </button>
          <div className="hold-columns-picker" id={columnsId}
            role="group" aria-label="Position display options" data-open={columnsOpen} inert={!columnsOpen}>
            <div className="hold-columns-header">
              <strong>Show in positions</strong>
              <button type="button" disabled={columns === allHoldingColumns} onClick={() => {
                if (sandbox) setDemoColumns(allHoldingColumns);
                else saveHoldingColumns(ownerId, allHoldingColumns);
              }}>Show all</button>
            </div>
            <div className="hold-columns-options">
              {holdingViewOptions.map(({ label, bit }) => (
                <button type="button" role="switch" key={label} aria-checked={!!(columns & bit)} onClick={() => {
                  const next = columns ^ bit;
                  if (sandbox) setDemoColumns(next);
                  else saveHoldingColumns(ownerId, next);
                }}>
                  <span>{label}</span>
                  <i aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="hold-position-actions">
        {!unlocked && !locked && <button type="button" className="hold-storage-trigger" disabled={!ready} onClick={() => start("settings")}>
          Set up encrypted holdings
        </button>}
        <button
          type="button"
          className="hold-plan-trigger"
          disabled={!canPlan}
          data-tooltip={canPlan ? "Calculate exact buys to deploy cash or rebalance" : "Add holdings to build an action plan"}
          onClick={() => setPlanOpen(true)}
        >
          Action plan
        </button>
        {onBacktest && (
          <button
            type="button"
            className="hold-backtest-trigger"
            disabled={!canBacktest}
            data-tooltip={canBacktest
              ? "Load this portfolio’s capital and weights into Simulation"
              : "Add valued holdings to backtest them"}
            onClick={() => {
              const state = simStateFromHoldingsPortfolio(
                rows
                  .filter((row) => !row.cash && row.value !== null && row.value > 0)
                  .map((row) => ({ ticker: row.ticker, value: row.value as number })),
                total,
              );
              if (!state.holdings.length) return;
              onBacktest(state);
            }}
          >
            Simulation
          </button>
        )}
        <button type="button" className="hold-control hold-remove-all" disabled={!canEdit || !positions.length}
          onClick={() => removeAllDialog.current?.showModal()}>Remove all holdings</button>
        <button className="hold-control" disabled={!canEdit} onClick={() => { setImportIntent(null); start("csv"); }}>Import holdings</button>
        <div className="hold-add-picker" ref={addPicker}>
          <button type="button" className="hold-control hold-add-trigger" ref={addButton}
            disabled={!canEdit} aria-expanded={addOpen && canEdit} aria-controls={addOptionsId}
            onClick={() => setAddOpen(open => !open)}>
            Add <span aria-hidden="true">▾</span>
          </button>
          <div id={addOptionsId} className="hold-add-options" role="group" aria-label="Add to holdings"
            data-open={addOpen && canEdit} inert={!addOpen || !canEdit}>
            <button type="button" aria-haspopup="dialog" disabled={!canAddWatchlist}
              onClick={() => {
                setAddOpen(false);
                addButton.current?.focus();
                watchlistImportDialog.current?.showModal();
              }}>Add Watchlist</button>
            <button type="button" onClick={() => { setAddOpen(false); start("cash"); }}>Add Cash</button>
            <button type="button" onClick={() => { setAddOpen(false); start("add"); }}>Add Holding</button>
          </div>
        </div>
      </div>
    </div>
    {(editor === "" || editor === newCash) && renderEditor()}
    {saving && <p role="status">Saving holdings…</p>}
    {loadError && <div>
      <p role="alert">{loadError}</p>
      <button type="button" onClick={() => setVaultCheck(value => value + 1)}>Retry</button>
    </div>}
    {message && editor === null && <p role="alert">{message}</p>}
    {ready && !locked && !rows.length && <div className="hold-empty"><h3>Add your first holding</h3>
      <p>Enter shares and a target weight to see how far each position drifts from your plan.</p></div>}
    {rows.length > 0 && <div className="hold-column-head" aria-hidden="true">
      <span>Holding</span>{holdingColumns.map((label, i) => shown[i] && (
        <span key={label}>{label === "Adjusted TTM P/E" ? "Adj. P/E" : label}</span>
      ))}<span />
    </div>}
    {rows.map(row => {
      const weight = !missing && total > 0 && row.value !== null ? row.value / total * 100 : null;
      const { lower, upper } = rebalanceZone(row.target);
      const displayedWeight = weight === null ? null : roundWeight(weight);
      const outsideZone = row.cash || displayedWeight === null ? null
        : holdingDrift(displayedWeight, row.target);
      const zone = `${percent(lower)}–${percent(upper)}%`;
      const rowAccount = positionAccount(row);
      const rowKey = holdingEditorKey(row);
      const positionName = row.cash ? `${row.cash} CASH` : row.ticker;
      const pe = row.cash || isKnownFund(row.ticker) ? undefined : adjustedPe?.[row.ticker];
      const signal = row.cash ? undefined : signals?.[row.ticker];
      const accountTag = !row.cash && rowAccount !== DEFAULT_ACCOUNT
        ? <span className="hold-account-tag">{rowAccount}</span> : null;
      return <div key={rowKey} className="hold-position-group">
        <section className="hold-position">
        {!row.cash ? (
          <div className="hold-company">
            <button className="hold-company-link" type="button" onClick={() => onSelect(row.ticker)}>
              <span className="watch-card-logo" aria-hidden="true">
                <BrandLogo tk={row.ticker} />
              </span>
              <span className="hold-company-label">
                <span className="hold-company-ticker"><b>{row.ticker}</b>{accountTag}</span>
                <small>{displayCompanyName(row.ticker, names[row.ticker])}</small>
              </span>
            </button>
            <span className="hold-company-ticker hold-company-signals">
              {showSignals && signal && (
                <span className={`stock-signal-row hold-simple-signal ${stockSignalClass(signal.signal) ?? ""}`}>
                  {signal.signal}{signal.caution && !isKnownFund(row.ticker) && <SignalDataWarning />}
                </span>
              )}
              {showBusinessRisk && <MuseDisruptionContext ticker={row.ticker} showRiskLabel />}
            </span>
          </div>
        ) : <span className="hold-company">
          <span className="watch-card-logo hold-cash-icon" aria-hidden="true">$</span>
          <span><b>{positionName}</b></span>
        </span>}
        {shown[0] && <div className="hold-position-value"><small className="hold-mobile-label">Value</small><b>{row.value === null ? "—" : money(row.value, currency)}</b>
          {row.cash ? row.cash !== currency && <small>{money(row.shares, row.cash)} {row.cash}</small>
            : <small>{row.shares.toLocaleString("en-US", { maximumFractionDigits: 4 })} shares</small>}
        </div>}
        {shown[1] && <div className="hold-position-gain" aria-label="Unrealized gain"><small className="hold-mobile-label">Gain</small>
          {row.gain ? <>
            <b data-gain={gainTone(row.gain.amount)}>{signedMoney(row.gain.amount, currency)}</b>
            <small>{signedPercent(row.gain.amount / row.gain.cost * 100)} gain</small>
          </> : <small>{row.cash || row.shares === 0 ? "—" : row.averagePrice === undefined ? "No avg. price" : "Gain unavailable"}</small>}
        </div>}
        {shown[2] && <div className="hold-position-weight" aria-label="Weight">
          <small className="hold-mobile-label">Weight</small>
          <div className="hold-allocation-current">
            {displayedWeight === null ? <small>—</small> : <b>{percent(displayedWeight)}%</b>}
            {outsideZone && <span className="hold-rebalance-badge" data-status={outsideZone}
              aria-label={`${outsideZone} rebalance range`}>{outsideZone}</span>}
          </div>
          {!row.cash && lower !== upper && <small>{zone} range</small>}
        </div>}
        {shown[3] && <div className="hold-position-pe">
          <small className="hold-mobile-label">Adj. P/E</small>
          {pe === undefined ? <small>—</small> : <b>{pe.toFixed(1)}x</b>}
        </div>}
        {shown[4] && <div className="hold-position-target" aria-label="Target weight">
          <small className="hold-mobile-label">Target</small>
          {row.cash || (row.shares === 0 && row.target === 0) ? <small>—</small> : <b>{percent(row.target)}%</b>}
        </div>}
        <div className="hold-position-actions-cell">
        {row.cash && row.shares > 0 && <button type="button" className="hold-control hold-position-deploy"
          disabled={!canEdit} aria-haspopup="dialog" aria-label={`Deploy ${row.cash} cash`}
          onClick={() => { if (row.cash) setDeployCash({ currency: row.cash, balance: row.shares }); }}>Deploy</button>}
        <button className="hold-control hold-position-edit" disabled={!canEdit} aria-label={(editor === rowKey && !editorClosing ? "Close edit for " : "Edit ") + positionName}
          aria-expanded={editor === rowKey && !editorClosing}
          aria-controls={editor === rowKey ? editorTitle + "-card" : undefined}
          onClick={() => toggleEditor(row)}>Edit</button>
        </div>
        </section>
        {editor === rowKey && renderEditor()}
      </div>;
    })}
    </section>
    </div>
    </>}
    <dialog ref={watchlistImportDialog} className="hold-storage-dialog hold-remove-dialog"
      aria-labelledby={watchlistImportTitle} aria-describedby={watchlistImportDescription}>
      <h3 id={watchlistImportTitle}>Add your watchlist?</h3>
      <p id={watchlistImportDescription}>Stocks that aren’t already in Holdings will be added with zero shares.</p>
      <div className="hold-remove-actions">
        <button type="button" className="hold-control" autoFocus onClick={() => watchlistImportDialog.current?.close()}>Cancel</button>
        <button type="button" className="hold-control hold-watchlist-confirm" disabled={!canEdit} onClick={() => {
          watchlistImportDialog.current?.close();
          start("import");
        }}>Add stocks</button>
      </div>
    </dialog>
    <dialog ref={removeAllDialog} className="hold-storage-dialog hold-remove-dialog" aria-labelledby={removeAllTitle} aria-describedby={removeAllDescription}>
      <h3 id={removeAllTitle}>Remove all holdings?</h3>
      <p id={removeAllDescription}>Are you sure you want to remove all holdings? Every position and cash balance will be cleared from your portfolio.</p>
      <div className="hold-remove-actions">
        <button type="button" className="hold-control" autoFocus onClick={() => removeAllDialog.current?.close()}>Cancel</button>
        <button type="button" className="hold-control hold-remove-confirm" disabled={!canEdit || !positions.length} onClick={() => {
          removeAllDialog.current?.close();
          if (!canEdit || !positions.length) return;
          void save([]);
          if (sandbox) closeEditor();
        }}>Remove all holdings</button>
      </div>
    </dialog>
    <dialog ref={removeDialog} className="hold-storage-dialog hold-remove-dialog" aria-labelledby={removeTitle} aria-describedby={removeDescription}>
      <h3 id={removeTitle}>{editor && cashCurrency(editor) ? "Remove cash balance?" : "Remove holding?"}</h3>
      <p id={removeDescription}>{editor && cashCurrency(editor)
        ? `Your ${cashCurrency(editor)} cash balance will be removed from your portfolio.`
        : `${positions.find(position => holdingEditorKey(position) === editor)?.ticker || "This holding"} will be removed from your portfolio.`}</p>
      <div className="hold-remove-actions">
        <button type="button" className="hold-control" onClick={() => removeDialog.current?.close()}>Cancel</button>
        <button type="button" className="hold-control hold-remove-confirm" disabled={!canEdit} onClick={() => {
          removeDialog.current?.close();
          if (!editor || editor === newCash || !canEdit) return;
          void save(positions.filter(position => holdingEditorKey(position) !== editor));
          if (sandbox) closeEditor();
        }}>{editor && cashCurrency(editor) ? "Remove cash" : "Remove holding"}</button>
      </div>
    </dialog>
    {!sandbox && csvImportOpen && <HoldingsImportDialog
      existing={positions}
      disabled={!canEdit || saving}
      intent={importIntent}
      onClose={() => { setCsvImportOpen(false); setImportIntent(null); }}
      onConfirm={async (next, meta) => {
        const ok = await save(next, unlocked, `Imported ${meta.importedCount} holding${meta.importedCount === 1 ? "" : "s"}.`);
        if (!ok) throw new Error("Could not save the imported holdings.");
        try {
          await fetch("/api/holdings/imports", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              source: meta.source,
              broker: meta.broker,
              rowCount: meta.rowCount,
              importedCount: meta.importedCount,
              skippedCount: meta.skippedCount,
              warnedCount: meta.warnedCount,
              mode: meta.mode,
            }),
          });
        } catch {
          /* Portfolio save already succeeded; metadata is best-effort. */
        }
      }}
    />}
    {showLockMotion && <HoldingsVaultMotion />}
    <HoldingsShareModal
      open={shareOpen}
      data={shareData}
      onClose={() => setShareOpen(false)}
    />
    <HoldingsActionPlanModal
      key={deposit ? "deposit" : "targets"}
      open={!!deposit || (planOpen && ready && !locked)}
      deposit={deposit}
      currency={currency}
      currentTotal={total}
      cashBalance={cashBalance}
      positions={actionPlanPositions}
      onSelectTicker={unlocked ? undefined : onSelect}
      onClose={closePlan}
      onApplyDeposit={canEdit ? applyDepositPicks : undefined}
      applyingDeposit={applyingDeposit}
    />
  </article>
  {deployCash && !locked && <DeployCashDialog currency={deployCash.currency}
    balance={deployCash.balance} onSave={recordCashPurchase} onClose={() => setDeployCash(null)} />}
  {/* Keep the unlock dialog outside the panel whose styles change on success. */}
  {!sandbox && (storageAction || needsChoice) && <HoldingsStorageDialog ownerId={ownerId} initialVault={promptVault}
    onFindVault={() => requestVault()} onCreate={createVault} onUnlock={unlockVault}
    onClose={() => {
      if (needsChoice) skipSetup(true);
      if (pendingDraft) closePlan();
      setStorageAction(null);
      setPromptVault(null);
    }} />}
  </>;
}
