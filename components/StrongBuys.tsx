"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { AnimatedNumber } from "@/components/AnimatedPrice";
import { BrandLogo } from "@/components/BrandLogo";
import { InvestorPortfolios } from "./InvestorPortfolios";
import "./research.css";
import { SearchIcon } from "@/components/Icons";
import { SignalDataWarning } from "@/components/SignalDataWarning";
import { fmt } from "@/lib/market";
import { businessRiskLabels, type MuseTag } from "@/lib/museDisruption";
import { stockSignalClass } from "@/lib/stockSignal";
import { STOCK_SECTORS, type StockSector } from "@/lib/stockSectors";

const REFRESH_MS = 60_000;
const SCREENER_PAGE_SIZE = 50;

type StrongBuySort = "undervalued" | "marketCap" | "revenueGrowth";
const PREVIEW_SIZE = 4;

export type StrongBuyRow = {
  ticker: string;
  name: string;
  signal: "Strong Buy" | "Buy" | "Hold" | "Sell";
  revenueGrowth: number | null;
  momentum?: "oversold" | "balanced" | "overbought" | null;
  minimumRevenueGrowthByYears?: (number | null)[];
  price: number | null;
  change: number | null;
  adjustedTtmPe?: number | null;
  gap: number | null;
  label: string | null;
  marketCapBillions: number | null;
  caution: boolean;
  businessRisk?: MuseTag["exposure"] | null;
  sector?: StockSector | null;
  industry?: string | null;
};

let cachedRows: StrongBuyRow[] | null = null;
let cachedComputedAt: string | null = null;
const snapshotDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/New_York" });

function sortStrongBuys(rows: StrongBuyRow[], sort: StrongBuySort) {
  return [...rows].sort((a, b) => {
    if (sort === "marketCap" || sort === "revenueGrowth") {
      const key = sort === "marketCap" ? "marketCapBillions" : "revenueGrowth";
      if (a[key] == null && b[key] == null) return a.ticker.localeCompare(b.ticker);
      if (a[key] == null) return 1;
      if (b[key] == null) return -1;
      if (a[key] !== b[key]) return b[key] - a[key];
      return a.ticker.localeCompare(b.ticker);
    }
    if (a.gap == null && b.gap == null) return a.ticker.localeCompare(b.ticker);
    if (a.gap == null) return 1;
    if (b.gap == null) return -1;
    if (a.gap !== b.gap) return a.gap - b.gap;
    return a.ticker.localeCompare(b.ticker);
  });
}

function formatMarketCap(billions: number) {
  if (billions >= 1000) return "$" + fmt(billions / 1000, 2) + "T";
  if (billions >= 100) return "$" + fmt(billions, 0) + "B";
  if (billions >= 10) return "$" + fmt(billions, 1) + "B";
  return "$" + fmt(billions, 2) + "B";
}

function GapPercent({ value }: { value: number }) {
  const sign = value > 0 ? "+" : value < 0 ? "-" : "";
  return <AnimatedNumber value={value} format={(shown) => sign + fmt(Math.abs(shown), 1) + "%"} />;
}

function FilterIcon() {
  return (
    <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
      <path
        d="M3 4h14l-5.4 6.1v4.7l-3.2 1.7v-6.4L3 4Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const SIGNAL_OPTIONS = ["Strong Buy", "Buy", "Hold", "Sell"] as const;
type SignalFilter = (typeof SIGNAL_OPTIONS)[number];
const DEFAULT_SIGNAL_FILTERS: SignalFilter[] = ["Strong Buy", "Buy"];
const RISK_OPTIONS = ["very-low", "low", "med", "high"] as const satisfies readonly (keyof typeof businessRiskLabels)[];
type RiskFilter = (typeof RISK_OPTIONS)[number];
const MOMENTUM_OPTIONS = ["oversold", "balanced", "overbought"] as const;
type MomentumFilter = (typeof MOMENTUM_OPTIONS)[number];
const MOMENTUM_LABELS: Record<MomentumFilter, string> = { oversold: "Oversold", balanced: "Balanced", overbought: "Overbought" };
const SECTOR_OPTIONS = [...STOCK_SECTORS, "Unclassified"] as const;
type SectorFilter = (typeof SECTOR_OPTIONS)[number];

// The panel unmounts when opening a stock. Keep selections for this browser tab.
let rememberedPortfolioView = false;
const DEFAULT_FILTERS = {
  sort: "marketCap" as StrongBuySort,
  selectedSignals: new Set<SignalFilter>(DEFAULT_SIGNAL_FILTERS),
  selectedRisks: new Set<RiskFilter>(RISK_OPTIONS),
  selectedMomentum: new Set<MomentumFilter>(MOMENTUM_OPTIONS),
  selectedSectors: new Set<SectorFilter>(),
  selectedIndustry: "",
  includeCaution: true,
  revenueGrowthEnabled: false,
  minimumRevenueGrowth: 5,
  revenueGrowthYears: 1,
};
let rememberedFilters = DEFAULT_FILTERS;

export function StrongBuysPanel({
  onSelect, onAdd, watchlist, watchlistReady, sandbox = false,
}: {
  sandbox?: boolean;
  onSelect: (ticker: string) => void;
  onAdd: (ticker: string) => void;
  watchlist: string[];
  watchlistReady: boolean;
}) {
  const watched = new Set(watchlist);
  const [result, setResult] = useState(cachedRows);
  const [computedAt, setComputedAt] = useState(cachedComputedAt);
  const [partial, setPartial] = useState<StrongBuyRow[]>([]);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(PREVIEW_SIZE);
  // Walkthroughs start from the defaults and leave the user's selections alone.
  const initialFilters = sandbox ? DEFAULT_FILTERS : rememberedFilters;
  const [portfolios, setPortfolios] = useState(sandbox ? false : rememberedPortfolioView);
  const panel = useRef<HTMLElement>(null);
  function switchView(next: boolean) {
    setFiltersOpen(false);
    if (!sandbox) rememberedPortfolioView = next;
    setPortfolios(next);
    if (panel.current && panel.current.getBoundingClientRect().top < 0) {
      panel.current.scrollIntoView({ block: "start" });
    }
  }
  const [sort, setSort] = useState(initialFilters.sort);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedSignals, setSelectedSignals] = useState(initialFilters.selectedSignals);
  const [selectedRisks, setSelectedRisks] = useState(initialFilters.selectedRisks);
  const [selectedMomentum, setSelectedMomentum] = useState(initialFilters.selectedMomentum);
  const [selectedSectors, setSelectedSectors] = useState(initialFilters.selectedSectors);
  const [industryQuery, setIndustryQuery] = useState("");
  const [selectedIndustry, setSelectedIndustry] = useState(initialFilters.selectedIndustry);
  const [includeCaution, setIncludeCaution] = useState(initialFilters.includeCaution);
  const [revenueGrowthEnabled, setRevenueGrowthEnabled] = useState(initialFilters.revenueGrowthEnabled);
  const [revenueGrowthYears, setRevenueGrowthYears] = useState(initialFilters.revenueGrowthYears);
  const [minimumRevenueGrowth, setMinimumRevenueGrowth] = useState(initialFilters.minimumRevenueGrowth);
  const filtersRef = useRef<HTMLDivElement>(null);
  const filterButtonRef = useRef<HTMLButtonElement>(null);
  const hadCacheOnMount = useRef(cachedRows !== null);

  useEffect(() => {
    if (sandbox) return;
    rememberedFilters = {
      sort, selectedSignals, selectedRisks, selectedMomentum, selectedSectors, selectedIndustry,
      includeCaution, revenueGrowthEnabled, minimumRevenueGrowth, revenueGrowthYears,
    };
  }, [sandbox, sort, selectedSignals, selectedRisks, selectedMomentum, selectedSectors, selectedIndustry,
    includeCaution, revenueGrowthEnabled, minimumRevenueGrowth, revenueGrowthYears]);

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !filtersRef.current?.contains(event.target)) setFiltersOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (filtersRef.current?.querySelector(".signal-option-popover:popover-open")) return;
      setFiltersOpen(false);
      if (filtersRef.current?.contains(document.activeElement)) filterButtonRef.current?.focus();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    let retryTimer: number | undefined;
    let retryDelay = 5000;
    async function refresh() {
      if (pending || document.hidden || controller.signal.aborted) return;
      pending = true;
      try {
        const response = await fetch("/api/signals/strong-buys", { signal: controller.signal });
        if (!response.ok || !response.body) throw new Error("Could not refresh signal history");
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffered = "";
        let complete = false;
        try {
          while (!controller.signal.aborted) {
            const { value, done } = await reader.read();
            if (done) break;
            buffered += value;
            const lines = buffered.split("\n");
            buffered = lines.pop() ?? "";
            for (const line of lines) {
              const data = JSON.parse(line) as {
                rows: StrongBuyRow[]; tickerCount: number; scanned?: number; computedAt?: string; error?: string; retry?: boolean;
              };
              if (data.error) throw new Error(data.error);
              if (data.retry) {
                complete = true;
                window.clearTimeout(retryTimer);
                retryTimer = window.setTimeout(refresh, retryDelay);
                retryDelay = Math.min(30_000, retryDelay * 2);
              }
              if (data.computedAt) {
                complete = true;
                retryDelay = 5000;
                cachedRows = data.rows;
                setResult(data.rows);
                cachedComputedAt = data.computedAt;
                setComputedAt(data.computedAt);
                setError(null);
              } else if (cachedRows === null && data.scanned != null) {
                setPartial(data.rows);
                setProgress(Math.min(100, Math.round(data.scanned / Math.max(1, data.tickerCount) * 100)));
              }
            }
          }
        } finally {
          await reader.cancel().catch(() => {});
        }
        if (!complete && !controller.signal.aborted) throw new Error("Signal history response interrupted");
      } catch {
        if (!controller.signal.aborted) {
          if (cachedRows === null) setError("Could not refresh signal history");
          window.clearTimeout(retryTimer);
          retryTimer = window.setTimeout(refresh, retryDelay);
          retryDelay = Math.min(30_000, retryDelay * 2);
        }
      } finally {
        pending = false;
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.clearTimeout(retryTimer);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  const allRows = result ?? partial;
  const industries = useMemo(() => [...new Set(allRows.flatMap(row =>
    row.industry && (!selectedSectors.size || selectedSectors.has(row.sector ?? "Unclassified")) ? [row.industry] : [],
  ))].sort((a, b) => a.localeCompare(b)), [allRows, selectedSectors]);

  function toggleSector(sector: SectorFilter) {
    const next = new Set(selectedSectors);
    if (next.has(sector)) next.delete(sector);
    else next.add(sector);
    setSelectedSectors(next);
    if (selectedIndustry && next.size && !allRows.some(row =>
      row.industry === selectedIndustry && next.has(row.sector ?? "Unclassified"),
    )) setSelectedIndustry("");
  }

  const rows = useMemo(() => sortStrongBuys(allRows.filter((row) => {
    const growth = revenueGrowthYears === 1
      ? row.revenueGrowth : row.minimumRevenueGrowthByYears?.[revenueGrowthYears - 2];
    return selectedSignals.has(row.signal)
      // A stock with no rating stays listed until that filter is narrowed.
      && (row.businessRisk && row.businessRisk !== "insufficient-data"
        ? selectedRisks.has(row.businessRisk) : selectedRisks.size === RISK_OPTIONS.length)
      && (row.momentum ? selectedMomentum.has(row.momentum) : selectedMomentum.size === MOMENTUM_OPTIONS.length)
      && (!selectedSectors.size || selectedSectors.has(row.sector ?? "Unclassified"))
      && (!selectedIndustry || row.industry === selectedIndustry)
      && (includeCaution || !row.caution)
      && (!revenueGrowthEnabled || (growth != null && growth >= minimumRevenueGrowth));
  }), sort), [allRows, sort, selectedSignals, selectedRisks, selectedMomentum, selectedSectors, selectedIndustry, includeCaution, revenueGrowthEnabled, minimumRevenueGrowth, revenueGrowthYears]);
  const stillBootstrapping = result === null;

  useEffect(() => {
    setVisibleCount(PREVIEW_SIZE);
  }, [sort, selectedSignals, selectedRisks, selectedMomentum, selectedSectors, selectedIndustry, includeCaution, revenueGrowthEnabled, minimumRevenueGrowth, revenueGrowthYears]);

  const usesDefaultSignals = selectedSignals.size === DEFAULT_SIGNAL_FILTERS.length
    && DEFAULT_SIGNAL_FILTERS.every((signal) => selectedSignals.has(signal));
  const activeFilterCount = Number(revenueGrowthEnabled) + Number(!usesDefaultSignals) + Number(!includeCaution)
    + Number(selectedRisks.size !== RISK_OPTIONS.length) + Number(selectedMomentum.size !== MOMENTUM_OPTIONS.length) + Number(selectedSectors.size > 0) + Number(Boolean(selectedIndustry));

  function closeFilters() {
    setFiltersOpen(false);
    filterButtonRef.current?.focus();
  }

  function clearFilters() {
    setSelectedSignals(new Set(DEFAULT_SIGNAL_FILTERS));
    setSelectedRisks(new Set(RISK_OPTIONS));
    setSelectedMomentum(new Set(MOMENTUM_OPTIONS));
    setSelectedSectors(new Set());
    setIndustryQuery("");
    setSelectedIndustry("");
    setIncludeCaution(true);
    setRevenueGrowthEnabled(false);
    setMinimumRevenueGrowth(5);
    setRevenueGrowthYears(1);
  }

  return (
    <article ref={panel} className="panel strong-buys-panel research" aria-label="Research">
      <header className="strong-buys-head">
        <div className="research-heading">
          <h2 className="workspace-title">Research</h2>
          {!portfolios && <p className="strong-buys-count">
            {stillBootstrapping
              ? progress > 0 ? `Scanning the market · ${progress}%` : "Preparing signal history…"
              : `${rows.length} of ${allRows.length} compan${allRows.length === 1 ? "y" : "ies"}`}
            {computedAt && Number.isFinite(Date.parse(computedAt)) && <>
              {" · Data as of "}<time dateTime={computedAt}>{snapshotDate.format(Date.parse(computedAt))}</time>
            </>}
          </p>}
        </div>
        {portfolios && <button type="button" className="manager-link" aria-label="Back to stocks" title="Back to stocks" onClick={() => switchView(false)}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 12H4m7-7-7 7 7 7" />
          </svg>
        </button>}
        {!portfolios && <div className="signal-history-controls">
          <div className="signal-history-filter-wrap" ref={filtersRef}>
            <button
              type="button"
              className="signal-history-filter-button"
              ref={filterButtonRef}
              aria-expanded={filtersOpen}
              aria-haspopup="dialog"
              aria-controls="signalHistoryFilters"
              onClick={() => setFiltersOpen((open) => !open)}
            >
              <FilterIcon />
              <span>Filters</span>
              {activeFilterCount ? <small>{activeFilterCount}</small> : null}
            </button>
            <div
              className="signal-history-filter-menu"
              id="signalHistoryFilters"
              role="dialog"
              aria-labelledby="signalFilterTitle"
              hidden={!filtersOpen}
              inert={!filtersOpen}
            >
              <div className="signal-history-filter-head">
                <h3 id="signalFilterTitle">Filters</h3>
                <button type="button" className="signal-history-filter-close" aria-label="Close filters" onClick={closeFilters}>×</button>
              </div>
              <div className="signal-history-filter-body">
                <div className="signal-history-filter-section">
                  <span className="signal-history-filter-label" id="signalFilterSignals">Signal</span>
                  <div className="signal-history-signal-options" role="group" aria-labelledby="signalFilterSignals">
                    {SIGNAL_OPTIONS.map((signal) => (
                      <label key={signal}>
                        <input
                          type="checkbox"
                          checked={selectedSignals.has(signal)}
                          onChange={() => setSelectedSignals((current) => {
                            const next = new Set(current);
                            if (next.has(signal)) next.delete(signal);
                            else next.add(signal);
                            return next;
                          })}
                        />
                        <span className="signal-history-checkmark" aria-hidden="true" />
                        <span className={stockSignalClass(signal)}>{signal}</span>
                      </label>
                    ))}
                  </div>
                </div>
                <div className="signal-history-filter-section">
                  <span className="signal-history-filter-label" id="signalFilterRisk">Risk Outlook</span>
                  <div className="signal-history-signal-options" role="group" aria-labelledby="signalFilterRisk">
                    {RISK_OPTIONS.map((risk) => (
                      <label key={risk}>
                        <input
                          type="checkbox"
                          checked={selectedRisks.has(risk)}
                          onChange={(event) => {
                            const checked = event.target.checked;
                            setSelectedRisks((current) => {
                              const next = new Set(current);
                              if (checked) next.add(risk);
                              else next.delete(risk);
                              return next;
                            });
                          }}
                        />
                        <span className="signal-history-checkmark" aria-hidden="true" />
                        <span className="context-trigger" data-risk={risk} style={{ color: "var(--risk)" }}>
                          {businessRiskLabels[risk]}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
                <div className="signal-history-filter-section">
                  <span className="signal-history-filter-label" id="signalFilterMomentum">Momentum</span>
                  <div className="signal-history-signal-options" role="group" aria-labelledby="signalFilterMomentum">
                    {MOMENTUM_OPTIONS.map((momentum) => (
                      <label key={momentum}>
                        <input
                          type="checkbox"
                          checked={selectedMomentum.has(momentum)}
                          onChange={() => setSelectedMomentum((current) => {
                            const next = new Set(current);
                            if (next.has(momentum)) next.delete(momentum);
                            else next.add(momentum);
                            return next;
                          })}
                        />
                        <span className="signal-history-checkmark" aria-hidden="true" />
                        <span>{MOMENTUM_LABELS[momentum]}</span>
                      </label>
                    ))}
                  </div>
                </div>
                <div className="signal-history-filter-section signal-history-filter-settings">
                  <label className="signal-history-toggle-row">
                    <span>Include stocks with a caution flag</span>
                    <input type="checkbox" role="switch" checked={includeCaution} onChange={(event) => setIncludeCaution(event.target.checked)} />
                    <span className="signal-history-switch-track" aria-hidden="true" />
                  </label>
                  <label className="signal-history-toggle-row">
                    <span>Minimum TTM revenue growth</span>
                    <input type="checkbox" role="switch" checked={revenueGrowthEnabled} onChange={(event) => setRevenueGrowthEnabled(event.target.checked)} />
                    <span className="signal-history-switch-track" aria-hidden="true" />
                  </label>
                  {revenueGrowthEnabled && <div className="signal-history-revenue-filter">
                    <label className="signal-history-growth-period">
                      <span>Growth period</span>
                      <select value={revenueGrowthYears} onChange={event => setRevenueGrowthYears(Number(event.target.value))}>
                        <option value={1}>1 year (YoY)</option>
                        {Array.from({ length: 9 }, (_, index) => index + 2).map(years =>
                          <option key={years} value={years}>{years} years</option>
                        )}
                      </select>
                    </label>
                    <div className="signal-history-slider-heading">
                      <span>At least{revenueGrowthYears > 1 ? " every year" : ""}</span>
                      <strong>{minimumRevenueGrowth}%</strong>
                    </div>
                    <input
                      className="signal-history-range"
                      type="range"
                      min="0"
                      max="100"
                      step="1"
                      value={minimumRevenueGrowth}
                      aria-label="Minimum TTM revenue growth percentage"
                      onChange={(event) => setMinimumRevenueGrowth(Number(event.target.value))}
                    />
                    <div className="signal-history-range-labels"><span>0%</span><span>100%+</span></div>
                    {revenueGrowthYears > 1 && !allRows.some(row => row.minimumRevenueGrowthByYears) &&
                      <small>Historical growth will be available after the Research data refresh.</small>}
                  </div>}
                </div>
                <div className="signal-history-filter-section">
                  <div className="signal-sector-filter signal-option-picker">
                    <button type="button" className="signal-sector-trigger" popoverTarget="signalSectorOptions">
                      <span>Sector</span>
                      <span className="signal-sector-status">{selectedSectors.size ? selectedSectors.size + " selected" : "All sectors"}</span>
                      <span className="signal-sector-chevron" aria-hidden="true" />
                    </button>
                    <div id="signalSectorOptions" className="signal-option-popover" popover="auto" role="group" aria-label="Sectors">
                      <div className="signal-sector-options">
                        {SECTOR_OPTIONS.map(sector => (
                          <label key={sector} className="signal-sector-option">
                            <input type="checkbox" checked={selectedSectors.has(sector)} onChange={() => toggleSector(sector)} />
                            <span>{sector}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="signal-sector-filter signal-option-picker">
                    <button type="button" className="signal-sector-trigger" popoverTarget="signalIndustryOptions">
                      <span>Industry</span>
                      <span className="signal-sector-status">{selectedIndustry || "All industries"}</span>
                      <span className="signal-sector-chevron" aria-hidden="true" />
                    </button>
                    <div id="signalIndustryOptions" className="signal-option-popover" popover="auto" role="group" aria-label="Industries"
                      onToggle={event => { if (event.newState === "closed") setIndustryQuery(""); }}>
                      <div className="signal-sector-search">
                        <SearchIcon />
                        <input type="search" autoFocus placeholder="Search industries…" aria-label="Search industries"
                          value={industryQuery} onChange={event => setIndustryQuery(event.target.value)} />
                      </div>
                      <div className="signal-industry-options">
                        {["", ...new Set(selectedIndustry ? [...industries, selectedIndustry] : industries)]
                          .filter(industry => (industry || "All industries").toLowerCase().includes(industryQuery.trim().toLowerCase()))
                          .map(industry => (
                            <button key={industry} type="button" aria-pressed={selectedIndustry === industry}
                              popoverTarget="signalIndustryOptions" popoverTargetAction="hide"
                              onClick={() => setSelectedIndustry(industry)}>
                              {industry || "All industries"}
                              {selectedIndustry === industry && <span aria-hidden="true">✓</span>}
                            </button>
                          ))}
                        <p className="signal-industry-empty" role="status">No matching industries</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div className="signal-history-filter-footer">
                <button type="button" className="signal-history-clear-filters" onClick={clearFilters}>Clear filters</button>
                <button type="button" className="signal-history-filter-done" onClick={closeFilters}>Done</button>
              </div>
            </div>
          </div>
          <div className="strong-buys-sort-wrap">
            <span className="strong-buys-sort-label">Sort by</span>
          <div className="strong-buys-sort research-sort" data-sort={sort} role="group" aria-label="Sort signal history">
            <button
              type="button"
              className={sort === "marketCap" ? "is-active" : undefined}
              aria-pressed={sort === "marketCap"}
              onClick={() => setSort("marketCap")}
            >
              Market cap
            </button>
            <button
              type="button"
              className={sort === "undervalued" ? "is-active" : undefined}
              aria-pressed={sort === "undervalued"}
              onClick={() => setSort("undervalued")}
            >
              Undervalued
            </button>
            <button type="button" className={sort === "revenueGrowth" ? "is-active" : undefined}
              aria-pressed={sort === "revenueGrowth"} onClick={() => setSort("revenueGrowth")}>
              Revenue growth
            </button>
          </div>
          </div>
        </div>}
      </header>
      {!portfolios && <>

      {stillBootstrapping ? (
        <div className="strong-buys-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
          <span style={{ width: `${progress}%` }} />
        </div>
      ) : null}

      {error && !rows.length ? (
        <p className="strong-buys-empty" role="alert">{error}</p>
      ) : null}
      {!rows.length && stillBootstrapping && !error ? (
        <p className="strong-buys-empty" role="status">Loading signal history…</p>
      ) : !rows.length && !error ? (
        <p className="strong-buys-empty">{allRows.length ? "No companies match these filters." : "No current signals are available."}</p>
      ) : rows.length ? (
        <ul className="strong-buys-list">
          <li className="research-columns" aria-hidden="true">
            <span>Company</span><span>Signal</span><span>Risk Outlook</span><span>Valuation</span>
            <span>Adj. P/E</span><span>TTM rev. growth</span><span>Market cap</span>
          </li>
          {rows.slice(0, visibleCount).map((row, index) => (
              <li key={row.ticker} className="strong-buys-list-item">
                <button
                  type="button"
                  className={"strong-buys-row" + (hadCacheOnMount.current ? " is-cached" : "")}
                  style={{ "--sb-delay": `${Math.min(index, 12) * 28}ms` } as CSSProperties}
                  onClick={() => onSelect(row.ticker)}
                >
                  <span className="strong-buys-logo" aria-hidden="true">
                    <BrandLogo tk={row.ticker} />
                  </span>
                  <span className="strong-buys-identity">
                    <strong>{row.ticker}</strong>
                    <small data-tooltip={row.sector && row.industry ? `${row.sector} · ${row.industry}` : undefined}>{row.name}</small>
                  </span>
                  <span className="research-metrics">
                    <span className={"strong-buys-signal " + (stockSignalClass(row.signal) ?? "")}>
                      <span className="stock-signal-row">
                        {row.signal}
                        {row.caution ? <SignalDataWarning /> : null}
                      </span>
                    </span>
                    <span className="strong-buys-risk">
                      <span className="context-trigger context-rating" data-risk={row.businessRisk ?? "insufficient-data"}>
                        {businessRiskLabels[row.businessRisk ?? "insufficient-data"]}
                      </span>
                      <small><span className="research-label-full">Risk Outlook</span><span className="research-label-short">Risk</span></small>
                    </span>
                    <span className="strong-buys-value" data-side={row.gap == null ? undefined : row.gap < -10 ? "below" : row.gap > 10 ? "above" : "fair"}>
                      {row.label && row.gap != null ? <>
                        <strong><span className="research-val-label">{row.label}</span> <GapPercent value={row.gap} /></strong>
                        <i className="research-meter" aria-hidden="true">
                          <i style={{ left: Math.max(0, Math.min(100, 50 + row.gap / 2)) + "%" }} />
                        </i>
                      </> : <small className="strong-buys-muted">No valuation</small>}
                    </span>
                    <span className="research-pe">
                      <strong>{row.adjustedTtmPe != null && Number.isFinite(row.adjustedTtmPe) ? row.adjustedTtmPe.toFixed(1) + "x" : "—"}</strong>
                      <small>Adj. P/E</small>
                    </span>
                    <span className="strong-buys-growth" data-growth={row.revenueGrowth == null ? "unavailable" : row.revenueGrowth >= 0 ? "positive" : "negative"}>
                      <strong>{row.revenueGrowth == null ? "Unavailable" : <GapPercent value={row.revenueGrowth} />}</strong>
                      <small><span className="research-label-full">TTM revenue growth</span><span className="research-label-short">Growth</span></small>
                    </span>
                    <span className="research-cap">
                      <strong>{row.marketCapBillions != null ? formatMarketCap(row.marketCapBillions) : "—"}</strong>
                      <small><span className="research-label-full">Market cap</span><span className="research-label-short">Mkt cap</span></small>
                    </span>
                  </span>
                </button>
                <button type="button" className="strong-buys-watch"
                  data-watched={watched.has(row.ticker)}
                  disabled={!watchlistReady || watched.has(row.ticker)}
                  aria-label={watched.has(row.ticker) ? row.ticker + " is on your watchlist" : "Add " + row.ticker + " to watchlist"}
                  data-tooltip={watched.has(row.ticker) ? "On your watchlist" : "Add to watchlist"}
                  onClick={() => onAdd(row.ticker)}>
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor"
                    strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d={watched.has(row.ticker) ? "m3 8 3 3 7-7" : "M8 3v10M3 8h10"} />
                  </svg>
                </button>
              </li>
          ))}
        </ul>
      ) : null}
      {rows.length > visibleCount && <button type="button" className="strong-buys-show-more"
        onClick={() => setVisibleCount(count => count + SCREENER_PAGE_SIZE)}>
        Show {Math.min(SCREENER_PAGE_SIZE, rows.length - visibleCount)} more stocks
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor"
          strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>}
      </>}
      <InvestorPortfolios expanded={portfolios} onExpand={() => switchView(true)} onSelect={onSelect} />
      <p className="strong-buys-disclaimer">Educational research signals only. Not investment advice.</p>
    </article>
  );
}
