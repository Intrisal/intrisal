"use client";

import type { ValuationHistories } from "@/lib/useValuationHistories";
import type { FundamentalRatioState } from "@/lib/useFundamentalRatios";
import { useCallback, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AnimatedNumber, AnimatedPrice } from "@/components/AnimatedPrice";
import { FundamentalLoading } from "@/components/FundamentalLoading";
import { BrandLogo } from "@/components/BrandLogo";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { RemoveIcon } from "@/components/Icons";
import { MuseDisruptionContext } from "@/components/MuseDisruptionContext";
import { SignalDataWarning } from "@/components/SignalDataWarning";
import { ValuationOverallSignal } from "@/components/ValuationOverallSignal";
import type { CompanySnapshot } from "@/lib/companyData";
import type { MuseTag } from "@/lib/museDisruption";
import { fmt, isKnownFund, nameOf } from "@/lib/market";
import type { SimState } from "@/lib/portfolioSim";
import { stockSignalClass, stockSignalRank } from "@/lib/stockSignal";
import { useCompanySnapshot, useCompanySnapshots, useWatchlistRows } from "@/lib/useCompanyData";
import { useAccountWatchSort } from "@/lib/useAccountWatchSort";
import type { WatchSort, WatchSortKey } from "@/lib/watchlistSort";
import type { SignalAlertsApi } from "@/lib/useSignalAlerts";
import { SignalAlertButton } from "@/components/SignalAlertButton";

export type Section = "home" | "fundamental" | "learn" | "simulation" | "valuation" | "watchlist" | "strong-buys";

const Fundamentals = dynamic(() => import("@/components/Fundamentals").then((module) => module.Fundamentals), {
  loading: FundamentalLoading,
});
const Holdings = dynamic(() => import("./Holdings"));
const ValuationHistory = dynamic(() => import("@/components/ValuationHistory").then((module) => module.ValuationHistory));
const SimulationPanels = dynamic(() => import("@/components/Simulation").then((module) => module.SimulationPanels));
const LearnFlashcards = dynamic(() => import("@/components/LearnFlashcards").then((module) => module.LearnFlashcards));
const StrongBuysPanel = dynamic(() => import("@/components/StrongBuys").then((module) => module.StrongBuysPanel));

function AnimatedPercent({ value, decimals, showPlus = value > 0 }: {
  value: number;
  decimals: number;
  showPlus?: boolean;
}) {
  const sign = value < 0 ? "-" : showPlus ? "+" : "";
  return <AnimatedNumber value={value} format={(shown) => sign + fmt(Math.abs(shown), decimals) + "%"} />;
}

function Chg({ c }: { c: number }) {
  const up = c >= 0;
  return (
    <span className={up ? "chg-up" : "chg-dn"}>
      {up ? "▲" : "▼"} <AnimatedPercent value={c} decimals={2} showPlus={up} />
    </span>
  );
}

function PanelHead({ title, sub }: { title: string; sub?: string }) {
  return <div className="panel-head"><h2>{title}</h2><span className="sub">{sub || ""}</span></div>;
}

function WatchlistTitle({ count }: { count: number }) {
  return (
    <span className="watchlist-title-group" role="group" aria-label={`Watchlist, ${count} ${count === 1 ? "stock" : "stocks"}`}>
      <span className="watch-table-title" aria-hidden="true">Watchlist</span>
      <span className="watchlist-count" aria-hidden="true">{count}</span>
    </span>
  );
}

function FootNote({ children }: { children: string }) {
  return <div className="foot">{children}</div>;
}

function metric(value: number | null | undefined, decimals: number, suffix = "", prefix = "") {
  return value == null ? "Data unavailable" : prefix + fmt(value, decimals) + suffix;
}

export function LineChart({ data, w, h, pad, label }: { data: number[]; w: number; h: number; pad: number; label: string }) {
  const min0 = Math.min.apply(null, data);
  const max0 = Math.max.apply(null, data);
  let span = max0 - min0 || 1;
  const min = min0 - span * 0.08;
  const max = max0 + span * 0.08;
  span = max - min;
  const pts = data.map(function (v, i) {
    const x = pad + (w - pad * 2) * (i / (data.length - 1));
    const y = pad + (h - pad * 2) * (1 - (v - min) / span);
    return [x, y] as const;
  });
  const d = pts
    .map(function (p, i) {
      return (i === 0 ? "M" : "L") + p[0].toFixed(1) + " " + p[1].toFixed(1);
    })
    .join(" ");
  const area = d + " L" + pts[pts.length - 1][0].toFixed(1) + " " + (h - pad) + " L" + pts[0][0].toFixed(1) + " " + (h - pad) + " Z";
  const grid = [];
  for (let g = 1; g <= 3; g++) {
    const gy = pad + ((h - pad * 2) * g) / 4;
    grid.push(<line key={g} x1={pad} y1={gy} x2={w - pad} y2={gy} stroke="var(--line)" strokeWidth="1" />);
  }
  const last = pts[pts.length - 1];
  return (
    <svg viewBox={"0 0 " + w + " " + h} role="img" aria-label={label}>
      {grid}
      <path d={area} fill="var(--ink)" opacity="0.07" />
      <path d={d} fill="none" stroke="var(--ink)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r="3.5" fill="var(--ink)" />
    </svg>
  );
}

const watchMetrics: Record<WatchSortKey, { label: string; subtitle: string }> = {
  signal: { label: "Signal", subtitle: "current rating" },
  value: { label: "Valuation", subtitle: "EV/NOPAT & adj. P/E" },
  risk: { label: "Business Model Risk", subtitle: "from Risk Outlook" },
  pe: { label: "Adjusted TTM P/E", subtitle: "latest multiple" },
};

const watchRiskRank: Record<MuseTag["exposure"], number | null> = {
  "very-low": 0, low: 1, med: 2, high: 3, "insufficient-data": null,
};

function WatchMetricHead({ metric, sort, onSort }: {
  metric: WatchSortKey;
  sort: WatchSort;
  onSort: (key: WatchSortKey) => void;
}) {
  const sorted = metric === sort.key;
  const { label, subtitle } = watchMetrics[metric];
  return <th scope="col" aria-sort={!sorted ? "none" : sort.descending ? "descending" : "ascending"}>
    <button type="button" onClick={() => onSort(metric)}>
      {label} <span aria-hidden="true">{!sorted ? "↕" : sort.descending ? "↓" : "↑"}</span>
    </button>
    <small>{subtitle}</small>
  </th>;
}

function WatchLoadingDots() {
  return (
    <>
      <span className="sr-only">Loading</span>
      <span className="watch-loading-dots" aria-hidden="true">
        <span /><span /><span />
      </span>
    </>
  );
}

function WatchPanel({
  watchlist,
  selected,
  onSelect,
  onRemove,
  ownerId,
  signalAlerts,
  watchlistReady = true,
}: {
  watchlist: string[];
  selected: string;
  onSelect: (tk: string) => void;
  onRemove: (tk: string) => void;
  ownerId?: string;
  signalAlerts?: SignalAlertsApi;
  watchlistReady?: boolean;
}) {
  const { snapshots, loading, error } = useWatchlistRows(watchlist);
  const [editing, setEditing] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [sort, setSort] = useAccountWatchSort(ownerId);
  const [riskRanks, setRiskRanks] = useState<Record<string, number | null>>({});
  const updateRiskLevel = useCallback((ticker: string, level: MuseTag["exposure"] | null) => {
    const rank = level === null ? null : watchRiskRank[level];
    setRiskRanks(previous => (previous[ticker] ?? null) === rank ? previous : { ...previous, [ticker]: rank });
  }, []);
  const rows = watchlist.map(tk => {
    const snap = snapshots[tk.toUpperCase()];
    const overall = snap?.overallValuation ?? null;
    const value = overall && Number.isFinite(overall.gap) ? overall.gap : null;
    return {
      tk, snap, overall, value,
      signal: stockSignalRank(snap?.signal),
      risk: riskRanks[tk] ?? null,
      pe: snap?.adjustedTtmPe ?? null,
    };
  }).sort((left, right) => {
    const a = left[sort.key], b = right[sort.key];
    if (a === b) return left.tk.localeCompare(right.tk);
    if (a == null) return 1;
    if (b == null) return -1;
    return sort.descending ? b - a : a - b;
  });
  const visibleRows = searchQuery.trim()
    ? rows.filter(({ tk, snap }) => `${tk} ${snap?.name ?? nameOf(tk)}`.toLowerCase().includes(searchQuery.trim().toLowerCase()))
    : rows;

  function toggleSort(key: WatchSortKey) {
    setSort((prev) => ({
      key,
      descending: prev.key === key ? !prev.descending : false,
    }));
  }

  return (
    <article className={"panel watch-panel" + (!rows.length ? " is-empty" : "")}>
      {!rows.length ? <>
        <div className="panel-head"><h2><WatchlistTitle count={watchlist.length} /></h2></div>
        <div className="watch-empty"><p>{watchlistReady ? "Search to add stocks to your watchlist." : "Waiting for your saved watchlist."}</p></div>
      </> :
        <div className="watch-table-wrap">
          {error && (
            <p role="status">
              {Object.keys(snapshots).length
                ? "Quotes refresh delayed. Showing the last available values."
                : "Could not load watchlist metrics. Try again shortly."}
            </p>
          )}
          <table className={editing ? "watch-table is-editing" : "watch-table"} aria-label="Watchlist comparison">
            <thead><tr>
              <th colSpan={2} aria-label="Company" className="watch-company-heading">
                <WatchlistTitle count={watchlist.length} />
                <div className="watchlist-actions">
                  <button type="button" className="watch-table-edit" onClick={() => setEditing(!editing)}>
                    {editing ? "Done" : "Edit"}
                  </button>
                  <button
                    type="button"
                    className="watch-table-edit watch-table-search-toggle"
                    aria-expanded={searchOpen}
                    aria-label={searchOpen ? "Close watchlist search" : "Search watchlist"}
                    onClick={() => {
                      setSearchOpen((open) => !open);
                      setSearchQuery("");
                    }}
                  >Search</button>
                </div>
                {searchOpen && <input
                  className="watch-table-search-input"
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Ticker or company"
                  aria-label="Search watchlist by ticker or company"
                  autoFocus
                />}
              </th>
              <th scope="col">
                <span className="watch-price-heading">Price</span>
                <small>last close</small>
              </th>
              <WatchMetricHead metric="signal" sort={sort} onSort={toggleSort} />
              <WatchMetricHead metric="value" sort={sort} onSort={toggleSort} />
              <WatchMetricHead metric="risk" sort={sort} onSort={toggleSort} />
              <WatchMetricHead metric="pe" sort={sort} onSort={toggleSort} />
              {ownerId && signalAlerts ? (
                <th scope="col">
                  <span className="watch-price-heading">Alert</span>
                  <small>notify on signal</small>
                </th>
              ) : null}
            </tr></thead>
            <tbody>{visibleRows.length ? visibleRows.map(({ tk, snap, overall, value, pe }, index) => {
              const name = snap?.name ?? nameOf(tk);
              const missing = loading && !snap ? <WatchLoadingDots /> : "—";
              const alertSignals = ownerId && signalAlerts ? signalAlerts.getRule(tk) : [];
              return <tr key={tk} style={{
                "--watch-row-delay": `${48 + Math.min(index, 7) * 22}ms`,
                "--watch-loading-row": index % 12,
              } as CSSProperties}>
                <td className="watch-remove-cell" aria-hidden={!editing}>
                  <div className="watch-remove-slot">
                    <button className="watch-row-remove" type="button" disabled={!editing} aria-label={"Remove " + tk + " from watchlist"} onClick={() => {
                      if (rows.length === 1) setEditing(false);
                      onRemove(tk);
                    }}><RemoveIcon /></button>
                  </div>
                </td>
                <th scope="row"><button className="watch-company" type="button" onClick={() => onSelect(tk)} aria-label={"Open " + name + " (" + tk + ")"} aria-current={selected === tk || undefined}>
                  <span className="watch-card-logo" aria-hidden="true"><BrandLogo tk={tk} /></span>
                  <span><strong>{tk}</strong><small>{name}</small></span>
                </button></th>
                <td title={snap?.priceAsOf ? "Close as of " + snap.priceAsOf : undefined}>
                  {snap?.price != null ? <><AnimatedPrice price={snap.price} />{snap.change != null && <small><Chg c={snap.change} /></small>}</>
                    : loading ? <WatchLoadingDots /> : "—"}
                </td>
                <td className={stockSignalClass(snap?.signal)}>
                  <span className="watch-signal">
                    <span className="stock-signal-row">
                      {snap?.signal ?? missing}
                      {snap?.signal && snap.signalCaution && !isKnownFund(tk) && !("isFund" in snap && snap.isFund) && <SignalDataWarning />}
                    </span>
                  </span>
                </td>
                <td className="watch-valuation" data-side={overall?.side}>{overall && value != null ? <>
                  <strong>{overall.label}</strong>
                  <small><AnimatedPercent value={value} decimals={1} /></small>
                </> : missing}</td>
                <td className="watch-context"><MuseDisruptionContext ticker={tk} watchlist onRiskLevel={updateRiskLevel} /></td>
                <td className="watch-adjusted-pe">{pe == null ? missing : `${pe.toFixed(1)}x`}</td>
                {ownerId && signalAlerts ? (
                  <td className="watch-alert-cell">
                    <SignalAlertButton
                      ticker={tk}
                      companyName={name}
                      variant="chip"
                      activeSignals={alertSignals}
                      onSave={(signals) => signalAlerts.setRule(tk, signals)}
                    />
                  </td>
                ) : null}
              </tr>;
            }) : <tr><td className="watch-search-empty" colSpan={ownerId && signalAlerts ? 8 : 7}>No matching stocks.</td></tr>}</tbody>
          </table>
        </div>}
    </article>
  );
}

type InvestHandoff = {
  investDraft?: import("./InvestLauncher").InvestDraft | null;
  onInvestDraftClose?: () => void;
};

function WatchlistViews({ ownerId, watchlistReady, sandbox = false, onBacktest, investDraft, onInvestDraftClose, ...props }: Parameters<typeof WatchPanel>[0] & InvestHandoff & {
  ownerId?: string;
  watchlistReady: boolean;
  sandbox?: boolean;
  onBacktest?: (state: SimState) => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const view = pathname === "/mystocks/holdings" ? "holdings" : "watchlist";

  return (
    <section className="panels watchlist-panels" id="panels">
      <div className="stock-analysis-switch watchlist-view-switch" data-view={view} role="group" aria-label="Watchlist views">
        <button type="button" aria-pressed={view === "watchlist"} aria-controls="watchlist-view"
          onClick={() => {
            if (view !== "watchlist") router.push("/mystocks/watchlist", { scroll: false });
          }}>Watchlist</button>
        <button type="button" aria-pressed={view === "holdings"} aria-controls="holdings-view"
          onClick={() => {
            if (view !== "holdings") router.push("/mystocks/holdings", { scroll: false });
          }}>Holdings</button>
      </div>
      <div className="watchlist-view" id="watchlist-view" hidden={view !== "watchlist"} aria-live="polite">
        <WatchPanel {...props} ownerId={ownerId} watchlistReady={watchlistReady || sandbox} />
      </div>
      <div className="watchlist-view" id="holdings-view" hidden={view !== "holdings"}>
        {view === "holdings" && (ownerId || sandbox) && (
          <Holdings
            key={sandbox ? "holdings-sandbox" : ownerId}
            investDraft={investDraft}
            onInvestDraftClose={onInvestDraftClose}
            ownerId={ownerId ?? "sandbox"}
            watchlist={props.watchlist}
            onSelect={props.onSelect}
            watchlistReady={watchlistReady}
            sandbox={sandbox}
            onBacktest={onBacktest}
          />
        )}
      </div>
    </section>
  );
}

function ValuationPanel({ watchlist, selected, onSelect }: { watchlist: string[]; selected: string; onSelect: (tk: string) => void }) {
  const { snapshots, loading } = useCompanySnapshots(watchlist);
  const row = (tk: string) => {
    const snap = snapshots[tk.toUpperCase()];
    return {
      pe: snap?.peTtm ?? null,
      evn: snap?.evNopat ?? null,
      avg: snap?.evNopatAvg ?? null,
    };
  };
  const sorted = watchlist.slice().sort(function (a, b) {
    const left = row(a).evn;
    const right = row(b).evn;
    return left == null ? (right == null ? 0 : 1) : right == null ? -1 : left - right;
  });
  return (
    <article className="panel">
      <PanelHead title="Valuation" sub="sorted by EV/NOPAT" />
      <table className="mini">
        <thead>
          <tr>
            <th>Ticker</th>
            <th className="num">P/E (TTM)</th>
            <th className="num">EV/NOPAT</th>
            <th className="num">Avg</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map(function (tk) {
            const s = row(tk);
            return (
              <tr key={tk} data-tk={tk} className={tk === selected ? "sel" : undefined} onClick={() => onSelect(tk)}>
                <td className="tk">{tk}</td><td className="num mono">{metric(s.pe, 1, "x")}</td><td className="num mono">{metric(s.evn, 1, "x")}</td><td className="num mono">{metric(s.avg, 1, "x")}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {loading ? <FootNote>Loading…</FootNote> : null}
    </article>
  );
}

function BarRow({ label, val, max, suffix }: { label: string; val: number | null; max: number; suffix: string }) {
  const pct = val == null ? 0 : Math.max(4, Math.min(100, (val / max) * 100));
  return (
    <div className="bar-row">
      <span>{label}</span><div className="bar-track"><div className="bar-fill" style={{ width: pct + "%" }} /></div><span className="mono" style={{ textAlign: "right" }}>{metric(val, 1, suffix)}</span>
    </div>
  );
}

function ValuationDetailPanel({ selected, watchlist, showStockName = true }: { selected: string; watchlist: string[]; showStockName?: boolean }) {
  const { snapshot } = useCompanySnapshot(selected);
  const { snapshots } = useCompanySnapshots(watchlist);
  const s = {
    fpe: snapshot?.peTtm ?? null,
    evn: snapshot?.evNopat ?? null,
    avg: snapshot?.evNopatAvg ?? null,
  };
  const evs = watchlist.flatMap((tk) => snapshots[tk.toUpperCase()]?.evNopat ?? []).sort((a, b) => a - b);
  const med = evs[Math.floor(evs.length / 2)] ?? null;
  const verdict = s.evn == null || med == null ? ""
    : s.evn === med ? "Trading at the watchlist median EV/NOPAT."
    : s.evn < med ? "Trading below the watchlist median EV/NOPAT." : "Trading above the watchlist median EV/NOPAT.";
  return (
    <article className="panel">
      <PanelHead title={showStockName ? "Valuation · " + selected : "Valuation"} sub={showStockName ? (snapshot?.name ?? nameOf(selected)) : undefined} />
      <BarRow label="P/E (TTM)" val={s.fpe} max={50} suffix="x" />
      <BarRow label="EV/NOPAT" val={s.evn} max={55} suffix="x" />
      <BarRow label={(snapshot?.valuationAverageYears ?? 10) + "Y average"} val={s.avg} max={55} suffix="x" />
      <BarRow label="Median" val={med} max={55} suffix="x" />
      <p style={{ fontSize: "14.5px", lineHeight: 1.6, color: "var(--ink-2)", margin: "14px 0 0" }}>
        {verdict} EV/NOPAT is enterprise value divided by after-tax operating income, the v2 headline multiple.
      </p>
    </article>
  );
}

function FundamentalPanel({ selected }: { selected: string }) {
  const { snapshot, loading } = useCompanySnapshot(selected);
  const vals = snapshot?.revenueHistory.slice(-5) ?? [];
  const growth = snapshot?.growthYoY;
  const max = Math.max(1, ...vals);
  const bw = 64;
  const gap = 26;
  const base = 168;
  const top = 16;
  return (
    <article className="panel">
      <PanelHead title={"Revenue · " + selected} sub="trailing twelve months, $B" />
      {vals.length ? <svg viewBox="0 0 480 200" role="img" aria-label="Revenue by period chart" style={{ width: "100%", height: "auto", display: "block" }}>
        {vals.map(function (val, i) {
          const h = (val / max) * (base - top);
          const x = 20 + i * (bw + gap);
          return (
            <g key={i}>
              <rect x={x} y={base - h} width={bw} height={h} rx="5" fill="var(--ink)" opacity={i === vals.length - 1 ? "1" : "0.35"} />
              <text x={x + bw / 2} y={base + 22} textAnchor="middle" fontSize="12" fill="var(--ink-3)">
                {i === vals.length - 1 ? "TTM" : `${vals.length - 1 - i}q`}
              </text>
              <text x={x + bw / 2} y={base - h - 8} textAnchor="middle" fontSize="12" fontWeight="700" fill="var(--ink)">
                ${fmt(val, 0)}B
              </text>
            </g>
          );
        })}
      </svg> : <FootNote>{loading ? "Loading…" : "Data unavailable"}</FootNote>}
      <p style={{ fontSize: "14px", color: "var(--ink-2)", margin: "10px 0 0" }}>
        TTM revenue growth <strong style={{ color: "var(--ink)" }}>{metric(growth, 1, "%", growth != null && growth >= 0 ? "+" : "")}</strong> year over year.
      </p>
    </article>
  );
}

function Stat({ k, v, d }: { k: string; v: string; d: string }) {
  return (
    <div className="stat">
      <div className="k">{k}</div>
      <div className="v mono">{v}</div>
      <div className="d">{d}</div>
    </div>
  );
}

function StatsPanel({ selected }: { selected: string }) {
  const { snapshot } = useCompanySnapshot(selected);
  const rev = snapshot?.revBillions;
  const growth = snapshot?.growthYoY;
  const eps = snapshot?.epsTtm;
  const fcf = snapshot?.fcfBillions;
  const opinc = snapshot?.opincBillions;
  const pe = snapshot?.peTtm;
  const de = snapshot?.de;
  return (
    <article className="panel">
      <PanelHead title={"Fundamentals · " + selected} sub="TTM" />
      <div className="stat-grid">{[
        <Stat key="rev" k="Revenue" v={metric(rev, 1, "B", "$")} d={growth == null ? "" : metric(growth, 1, "% YoY", growth >= 0 ? "+" : "")} />,
        <Stat key="eps" k="EPS" v={metric(eps, 2, "", "$")} d="diluted, TTM" />,
        <Stat key="fcf" k="Free cash flow" v={metric(fcf, 1, "B", "$")} d={fcf != null && rev && rev > 0 ? metric(fcf / rev * 100, 0, "% of revenue") : ""} />,
        <Stat key="op" k="Operating income" v={metric(opinc, 1, "B", "$")} d={opinc != null && rev && rev > 0 ? metric(opinc / rev * 100, 0, "% margin") : ""} />,
      ]}</div>
      <div className="stat-grid" style={{ marginTop: 12 }}>{[
        <Stat key="pe" k="P/E (TTM)" v={metric(pe, 1, "x")} d="price ÷ TTM diluted EPS" />,
        <Stat key="de" k="Debt / Equity" v={de ?? "Data unavailable"} d="from filings" />,
      ]}</div>
    </article>
  );
}

export function StockAnalysis({ mode, selected, snapshot, loading, showUsd, quarterlyView, ratioState = { data: null, loading: false }, valuationHistories }: {
  selected: string;
  loading: boolean;
  showUsd?: boolean;
  ratioState?: FundamentalRatioState;
  quarterlyView?: boolean;
  valuationHistories?: ValuationHistories;
} & (
  | { mode: "fundamental"; snapshot: CompanySnapshot | null }
  | { mode: "valuation"; snapshot: import("@/lib/companyData").ValuationSnapshot | null }
)) {
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const [valuationGaps, setValuationGaps] = useState<{
    ticker: string;
    evGap: number | null;
    peGap: number | null;
  }>({ ticker: selected, evGap: null, peGap: null });
  const reportGap = useCallback((metric: "evGap" | "peGap", gap: number | null) => {
    // Ignore cleanup reports from charts belonging to the previously selected ticker.
    if (selectedRef.current !== selected) return;
    setValuationGaps((current) => current.ticker === selected
      ? { ...current, [metric]: gap }
      : { ticker: selected, evGap: metric === "evGap" ? gap : null, peGap: metric === "peGap" ? gap : null });
  }, [selected]);
  const onEvGap = useCallback((gap: number | null) => reportGap("evGap", gap), [reportGap]);
  const onPeGap = useCallback((gap: number | null) => reportGap("peGap", gap), [reportGap]);
  const evGap = valuationGaps.ticker === selected ? valuationGaps.evGap : null;
  const peGap = valuationGaps.ticker === selected ? valuationGaps.peGap : null;

  if (mode === "fundamental") return (
    <section className="panels stock-analysis-panels" data-analysis={mode} aria-label="Stock fundamentals">
      <Fundamentals ticker={selected} snapshot={snapshot} loading={loading} showUsd={showUsd} quarterlyView={quarterlyView} ratioState={ratioState} />
    </section>
  );
  return (
    <section className="panel panels stock-analysis-panels" data-analysis={mode} data-paired="true" aria-label="Stock valuation">
      <ValuationOverallSignal evGap={evGap} peGap={peGap} />
      <ValuationHistory ticker={selected} snapshot={snapshot} loading={loading} paired dailyHistory={valuationHistories?.daily} onGapChange={onEvGap} />
      <ValuationHistory ticker={selected} snapshot={snapshot} loading={loading} paired adjustedPe peHistory={valuationHistories?.adjustedPe} onGapChange={onPeGap} />
    </section>
  );
}

export function Panels({
  ownerId,
  investDraft,
  onInvestDraftClose,
  watchlistReady,
  signalAlerts,
  section,
  selected,
  watchlist,
  onSelect,
  onRemove,
  onAdd,
  onBacktest,
  sim,
  onSim,
  onOpenSimTicker,
  sandbox = false,
}: InvestHandoff & {
  ownerId?: string;
  watchlistReady: boolean;
  signalAlerts?: SignalAlertsApi;
  section: Section;
  selected: string;
  watchlist: string[];
  onSelect: (tk: string) => void;
  onRemove: (tk: string) => void;
  onAdd: (tk: string) => void;
  onBacktest?: (state: SimState) => void;
  sim: SimState;
  onSim: (next: SimState) => void;
  onOpenSimTicker?: (tk: string) => void;
  sandbox?: boolean;
}) {
  let body: ReactNode = null;
  if (section === "watchlist") {
    return (
      <WatchlistViews
        ownerId={ownerId}
        investDraft={investDraft}
        onInvestDraftClose={onInvestDraftClose}
        watchlistReady={watchlistReady}
        signalAlerts={signalAlerts}
        watchlist={watchlist}
        selected={selected}
        onSelect={onSelect}
        onRemove={onRemove}
        onBacktest={onBacktest}
        sandbox={sandbox}
      />
    );
  }
  if (section === "strong-buys") {
    body = (
      <StrongBuysPanel
        key="strong-buys"
        onSelect={onSelect}
        onAdd={onAdd}
        watchlist={watchlist}
        watchlistReady={watchlistReady || sandbox}
      />
    );
  } else if (section === "valuation") {
    body = [
      <ValuationPanel key="valuation" watchlist={watchlist} selected={selected} onSelect={onSelect} />,
      <ValuationDetailPanel key="detail" selected={selected} watchlist={watchlist} />,
    ];
  } else if (section === "fundamental") {
    body = [<FundamentalPanel key="revenue" selected={selected} />, <StatsPanel key="stats" selected={selected} />];
  } else if (section === "simulation") {
    body = (
      <SimulationPanels
        key={sandbox ? "simulation-sandbox" : "simulation:" + (ownerId ?? "")}
        ownerId={ownerId}
        sim={sim}
        onSim={onSim}
        watchlist={watchlist}
        onOpenTicker={onOpenSimTicker}
        sandbox={sandbox}
      />
    );
  } else if (section === "learn") {
    body = <LearnFlashcards key={sandbox ? "tour" : ownerId} ownerId={sandbox ? undefined : ownerId} />;
  }
  return (
    <section
      className={"panels" + (section === "simulation" ? " sim-panels" : "")}
      id="panels"
      aria-live={section === "learn" ? undefined : "polite"}
    >
      {body}
    </section>
  );
}
