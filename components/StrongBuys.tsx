"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { AnimatedNumber, AnimatedPrice } from "@/components/AnimatedPrice";
import { BrandLogo } from "@/components/BrandLogo";
import { SearchIcon } from "@/components/Icons";
import { DisruptionBadge, useDisruptionResults } from "@/components/DisruptionBadge";
import { isDisruptionTicker } from "@/lib/disruptionWatch";
import { SignalDataWarning } from "@/components/SignalDataWarning";
import { fmt } from "@/lib/market";
import { stockSignalClass } from "@/lib/stockSignal";
import { STOCK_SECTORS, type StockSector } from "@/lib/stockSectors";

const REFRESH_MS = 60_000;
const SCREENER_PAGE_SIZE = 50;

type StrongBuySort = "undervalued" | "marketCap";

export type StrongBuyRow = {
  ticker: string;
  name: string;
  signal: "Strong Buy" | "Buy" | "Hold" | "Sell";
  revenueGrowth: number | null;
  price: number | null;
  change: number | null;
  gap: number | null;
  label: string | null;
  marketCapBillions: number | null;
  caution: boolean;
  sector?: StockSector | null;
  industry?: string | null;
};

let cachedRows: StrongBuyRow[] | null = null;
let cachedComputedAt: string | null = null;
const snapshotDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/New_York" });

function sortStrongBuys(rows: StrongBuyRow[], sort: StrongBuySort) {
  return [...rows].sort((a, b) => {
    if (sort === "marketCap") {
      if (a.marketCapBillions == null && b.marketCapBillions == null) return a.ticker.localeCompare(b.ticker);
      if (a.marketCapBillions == null) return 1;
      if (b.marketCapBillions == null) return -1;
      if (a.marketCapBillions !== b.marketCapBillions) return b.marketCapBillions - a.marketCapBillions;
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
const SECTOR_OPTIONS = [...STOCK_SECTORS, "Unclassified"] as const;
type SectorFilter = (typeof SECTOR_OPTIONS)[number];

type DisruptionFilter = "all" | "watch" | "warning";

// The panel unmounts when opening a stock. Keep selections for this browser tab.
let rememberedFilters = {
  sort: "marketCap" as StrongBuySort,
  selectedSignals: new Set<SignalFilter>(DEFAULT_SIGNAL_FILTERS),
  selectedSectors: new Set<SectorFilter>(),
  selectedIndustry: "",
  disruptionFilter: "all" as DisruptionFilter,
  includeCaution: true,
  revenueGrowthEnabled: false,
  minimumRevenueGrowth: 5,
};

export function StrongBuysPanel({
  onSelect, onAdd, watchlist, watchlistReady,
}: {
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
  const [visibleCount, setVisibleCount] = useState(SCREENER_PAGE_SIZE);
  const [sort, setSort] = useState(rememberedFilters.sort);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedSignals, setSelectedSignals] = useState(rememberedFilters.selectedSignals);
  const [selectedSectors, setSelectedSectors] = useState(rememberedFilters.selectedSectors);
  const [sectorsOpen, setSectorsOpen] = useState(false);
  const [sectorSearchOpen, setSectorSearchOpen] = useState(false);
  const [sectorQuery, setSectorQuery] = useState("");
  const sectorSearchRef = useRef<HTMLInputElement>(null);
  const [selectedIndustry, setSelectedIndustry] = useState(rememberedFilters.selectedIndustry);
  const [disruptionFilter, setDisruptionFilter] = useState(rememberedFilters.disruptionFilter);
  const disruptionResults = useDisruptionResults(true);
  const [includeCaution, setIncludeCaution] = useState(rememberedFilters.includeCaution);
  const [revenueGrowthEnabled, setRevenueGrowthEnabled] = useState(rememberedFilters.revenueGrowthEnabled);
  const [minimumRevenueGrowth, setMinimumRevenueGrowth] = useState(rememberedFilters.minimumRevenueGrowth);
  const filtersRef = useRef<HTMLDivElement>(null);
  const filterButtonRef = useRef<HTMLButtonElement>(null);
  const hadCacheOnMount = useRef(cachedRows !== null);

  useEffect(() => {
    rememberedFilters = {
      sort, selectedSignals, selectedSectors, selectedIndustry, disruptionFilter,
      includeCaution, revenueGrowthEnabled, minimumRevenueGrowth,
    };
  }, [sort, selectedSignals, selectedSectors, selectedIndustry, disruptionFilter,
    includeCaution, revenueGrowthEnabled, minimumRevenueGrowth]);

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !filtersRef.current?.contains(event.target)) setFiltersOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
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

  const sectorTerms = sectorQuery.trim().toLowerCase().split(/\s+/);
  const visibleSectors = SECTOR_OPTIONS.filter(sector =>
    sectorTerms.every(term => sector.toLowerCase().includes(term)),
  );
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

  const rows = useMemo(() => sortStrongBuys(allRows.filter((row) =>
    selectedSignals.has(row.signal)
      && (!selectedSectors.size || selectedSectors.has(row.sector ?? "Unclassified"))
      && (!selectedIndustry || row.industry === selectedIndustry)
      && (disruptionFilter === "all" || (isDisruptionTicker(row.ticker)
        && (disruptionFilter === "watch" || disruptionResults[row.ticker]?.warning === true)))
      && (includeCaution || !row.caution)
      && (!revenueGrowthEnabled || (row.revenueGrowth != null && row.revenueGrowth >= minimumRevenueGrowth)),
  ), sort), [allRows, sort, disruptionFilter, disruptionResults, selectedSignals, selectedSectors, selectedIndustry, includeCaution, revenueGrowthEnabled, minimumRevenueGrowth]);
  const stillBootstrapping = result === null;

  useEffect(() => {
    setVisibleCount(SCREENER_PAGE_SIZE);
  }, [sort, disruptionFilter, selectedSignals, selectedSectors, selectedIndustry, includeCaution, revenueGrowthEnabled, minimumRevenueGrowth]);

  const usesDefaultSignals = selectedSignals.size === DEFAULT_SIGNAL_FILTERS.length
    && DEFAULT_SIGNAL_FILTERS.every((signal) => selectedSignals.has(signal));
  const activeFilterCount = Number(revenueGrowthEnabled) + Number(!usesDefaultSignals) + Number(!includeCaution)
    + Number(selectedSectors.size > 0) + Number(Boolean(selectedIndustry)) + Number(disruptionFilter !== "all");

  function closeFilters() {
    setFiltersOpen(false);
    filterButtonRef.current?.focus();
  }

  function clearFilters() {
    setDisruptionFilter("all");
    setSelectedSignals(new Set(DEFAULT_SIGNAL_FILTERS));
    setSelectedSectors(new Set());
    setSectorQuery("");
    setSelectedIndustry("");
    setIncludeCaution(true);
    setRevenueGrowthEnabled(false);
    setMinimumRevenueGrowth(5);
  }

  return (
    <article className="panel strong-buys-panel">
      <header className="strong-buys-head">
        <div className="strong-buys-title">
          <div className="strong-buys-heading-row">
            <h2>Signal Screener</h2>
            <p className="strong-buys-disclaimer">
              Educational research signals only. Not investment advice.
            </p>
          </div>
          <p className="strong-buys-count">
            {stillBootstrapping
              ? progress > 0 ? `Scanning the market · ${progress}%` : "Preparing signal history…"
              : `${rows.length} of ${allRows.length} compan${allRows.length === 1 ? "y" : "ies"}`}
            {computedAt && Number.isFinite(Date.parse(computedAt)) && <>
              {" · Data as of "}<time dateTime={computedAt}>{snapshotDate.format(Date.parse(computedAt))}</time>
            </>}
          </p>
        </div>
        <div className="signal-history-controls">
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
                <div className="signal-history-filter-section signal-history-filter-settings">
                  <label className="disruption-filter">
                    <span>Disruption Watch</span>
                    <select value={disruptionFilter} onChange={event => setDisruptionFilter(event.target.value as typeof disruptionFilter)}>
                      <option value="all">All companies</option>
                      <option value="watch">Watched companies</option>
                      <option value="warning">Warnings only</option>
                    </select>
                  </label>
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
                    <div className="signal-history-slider-heading">
                      <span>At least</span>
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
                  </div>}
                </div>
                <div className="signal-history-filter-section">
                  <div className="signal-sector-filter">
                    <div className="signal-sector-header">
                      <button
                        type="button"
                        className="signal-sector-trigger"
                        aria-expanded={sectorsOpen}
                        aria-controls="signalSectorOptions"
                        onClick={() => {
                          setSectorsOpen(!sectorsOpen);
                          if (sectorsOpen) {
                            setSectorSearchOpen(false);
                            setSectorQuery("");
                          }
                        }}
                      >
                        <span>Sector</span>
                        <span className="signal-sector-status" data-active={selectedSectors.size > 0}>
                          {selectedSectors.size ? `${selectedSectors.size} selected` : "All sectors"}
                        </span>
                        <span className="signal-sector-chevron" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="signal-sector-icon-button"
                        aria-label="Search sectors"
                        aria-expanded={sectorSearchOpen}
                        aria-controls="signalSectorSearch"
                        onClick={() => {
                          setSectorsOpen(true);
                          setSectorSearchOpen(!sectorSearchOpen);
                          if (sectorSearchOpen) setSectorQuery("");
                        }}
                      >
                        <SearchIcon />
                      </button>
                    </div>
                    <div id="signalSectorOptions" hidden={!sectorsOpen}>
                      <div className="signal-sector-search" id="signalSectorSearch" hidden={!sectorSearchOpen}>
                        {sectorSearchOpen && (
                          <input
                            ref={sectorSearchRef}
                            autoFocus
                            type="text"
                            inputMode="search"
                            autoComplete="off"
                            aria-label="Filter sector options"
                            placeholder="Search sectors…"
                            value={sectorQuery}
                            onChange={event => setSectorQuery(event.target.value)}
                          />
                        )}
                        {sectorQuery && (
                          <button
                            type="button"
                            className="signal-sector-icon-button"
                            aria-label="Clear sector search"
                            onClick={() => {
                              setSectorQuery("");
                              sectorSearchRef.current?.focus();
                            }}
                          >×</button>
                        )}
                      </div>
                      <div className="signal-sector-options" role="group" aria-label="Sectors">
                        {visibleSectors.map(sector => (
                          <label key={sector} className="signal-sector-option">
                            <input type="checkbox" checked={selectedSectors.has(sector)} onChange={() => toggleSector(sector)} />
                            <span>{sector}</span>
                          </label>
                        ))}
                        {!visibleSectors.length && <p role="status">No matching sectors</p>}
                      </div>
                    </div>
                  </div>
                  <label className="signal-industry-filter">
                    <span>Industry</span>
                    <select value={selectedIndustry} onChange={event => setSelectedIndustry(event.target.value)}>
                      <option value="">All industries</option>
                      {industries.map(industry => <option key={industry}>{industry}</option>)}
                      {selectedIndustry && !industries.includes(selectedIndustry) && <option>{selectedIndustry}</option>}
                    </select>
                  </label>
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
          <div className="strong-buys-sort" data-sort={sort} role="group" aria-label="Sort signal history">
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
          </div>
          </div>
        </div>
      </header>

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
                    <small title={row.sector && row.industry ? `${row.sector} · ${row.industry}` : undefined}>{row.name}</small>
                  </span>
                  <span className={"strong-buys-signal " + (stockSignalClass(row.signal) ?? "")}>
                    <span className="stock-signal-row">
                      {row.signal}
                      {row.caution ? <SignalDataWarning /> : null}
                      {isDisruptionTicker(row.ticker) && <DisruptionBadge ticker={row.ticker} results={disruptionResults} />}
                    </span>
                  </span>
                  <span className="strong-buys-growth" data-growth={row.revenueGrowth == null ? "unavailable" : row.revenueGrowth >= 0 ? "positive" : "negative"}>
                    <strong>{row.revenueGrowth == null ? "Unavailable" : <GapPercent value={row.revenueGrowth} />}</strong>
                    <small>TTM revenue growth</small>
                  </span>
                  <span className="strong-buys-value" data-side={row.gap == null ? undefined : row.gap < -10 ? "below" : row.gap > 10 ? "above" : "fair"}>
                    {sort === "marketCap" ? (
                      row.marketCapBillions != null ? (
                        <>
                          <strong>{formatMarketCap(row.marketCapBillions)}</strong>
                          {row.label && row.gap != null ? (
                            <small>{row.label} · <GapPercent value={row.gap} /></small>
                          ) : (
                            <small className="strong-buys-muted">No valuation</small>
                          )}
                        </>
                      ) : (
                        <small className="strong-buys-muted">No market cap</small>
                      )
                    ) : row.label && row.gap != null ? (
                      <>
                        <strong>{row.label}</strong>
                        <small><GapPercent value={row.gap} /></small>
                      </>
                    ) : (
                      <small className="strong-buys-muted">No valuation</small>
                    )}
                  </span>
                  <span className="strong-buys-price">
                    {row.price != null ? (
                      <>
                        <AnimatedPrice price={row.price} />
                        {row.change != null ? (
                          <small className={row.change >= 0 ? "chg-up" : "chg-dn"}>
                            {row.change >= 0 ? "+" : ""}{fmt(row.change, 2)}%
                          </small>
                        ) : null}
                      </>
                    ) : (
                      <small className="strong-buys-muted">—</small>
                    )}
                  </span>
                </button>
                <button type="button" className="strong-buys-watch"
                  data-watched={watched.has(row.ticker)}
                  disabled={!watchlistReady || watched.has(row.ticker)}
                  aria-label={watched.has(row.ticker) ? row.ticker + " is on your watchlist" : "Add " + row.ticker + " to watchlist"}
                  title={watched.has(row.ticker) ? "On your watchlist" : "Add to watchlist"}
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
        Show {Math.min(SCREENER_PAGE_SIZE, rows.length - visibleCount)} more
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor"
          strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>}
    </article>
  );
}
