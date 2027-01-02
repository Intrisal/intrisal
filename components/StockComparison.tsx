"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { MotionDialog } from "./MotionDialog";
import { BrandLogo } from "./BrandLogo";
import { ComparisonChart } from "./ComparisonChart";
import { SignalDataWarning } from "./SignalDataWarning";
import { availableChartRanges } from "./ChartRangeControl";
import { formatValue, periodChange } from "./Fundamentals";
import { displayCompanyName, fmt, isCanadianFund, isKnownFund, normalizeTicker, searchCatalog, searchMatchScore } from "@/lib/market";
import { stockSignalClass, movingAverageSeries } from "@/lib/stockSignal";
import { advancedMetricKey, advancedMetricName, advancedMetricOptions, isAnnualAdvancedMetric } from "@/lib/companyKpiMetrics";
import { evNopatBenchmark, gapVsMedianWindow, overallValuationGap } from "@/lib/valuationSignal";
import { useCompanySnapshot } from "@/lib/useCompanyData";
import { useStockHistory, type HistoryState } from "@/lib/useMarketData";
import { useFundamentalRatios } from "@/lib/useFundamentalRatios";
import { useValuationHistories, type ValuationHistories } from "@/lib/useValuationHistories";
import type { CompanyKpiHistory } from "@/lib/stockStore";
import type { CompanySnapshot } from "@/lib/companyData";
import type { FundamentalCharts } from "@/lib/fundamentalProjectionTypes";

type Entry = [string, string];
type Props = {
  ticker: string; name: string; history: HistoryState; valuation: ValuationHistories;
  isFund: boolean;
  metrics?: CompanyKpiHistory[]; recent: Entry[]; graphOnly: Set<string>; onClose: () => void;
};
const defaults = ["NVDA", "AMD", "AAPL", "MSFT", "GOOGL", "AMZN"];
const defaultFunds = ["SPY", "VOO", "QQQ", "VTI", "VFV", "XEQT"];
/** Sections of the comparison rise into place. */
const RISE = { initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, transition: { duration: 0.12 } }, transition: { duration: 0.32, ease: "easeOut" } } as const;
const number = (value: number | null | undefined, suffix = "") =>
  value != null && Number.isFinite(value) ? fmt(value, 2) + suffix : null;
const quote = (tk: string, value?: number | null) => value != null && value > 0
  ? (isCanadianFund(tk) ? "C$" : "$") + fmt(value, 2) : null;

function Logo({ ticker }: { ticker: string }) {
  return <span className="stock-identity-logo" aria-hidden="true"><BrandLogo tk={ticker} /></span>;
}

function Picker({ ticker, recent, isFund, pick }: Pick<Props, "ticker" | "recent" | "isFund"> & { pick: (item: Entry) => void }) {
  const [term, setTerm] = useState("");
  const [remote, setRemote] = useState<{ query: string; rows: Entry[]; failed?: boolean }>();
  const query = term.trim();
  useEffect(() => {
    if (query.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/stock/search?q=" + encodeURIComponent(query) + (isFund ? "&kind=etf" : ""), { signal: controller.signal });
        if (!response.ok) throw new Error();
        const rows: Entry[] = await response.json();
        if (!controller.signal.aborted) setRemote({ query, rows });
      } catch {
        if (!controller.signal.aborted) setRemote({ query, rows: [], failed: true });
      }
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, isFund]);
  const others = recent.filter(([tk]) => normalizeTicker(tk) !== normalizeTicker(ticker) && (!isFund || isKnownFund(tk)));
  const rows = query ? [...searchCatalog(query).filter(([tk]) => !isFund || isKnownFund(tk)), ...(remote?.query === query ? remote.rows : [])]
    .sort(([a, an], [b, bn]) => searchMatchScore(query, a, an) - searchMatchScore(query, b, bn))
    : others.length ? others : (isFund ? defaultFunds : defaults).map(t => [t, displayCompanyName(t)] as Entry);
  const matches = rows.filter(([tk], i) => normalizeTicker(tk) !== normalizeTicker(ticker)
    && rows.findIndex(([id]) => id === tk) === i).slice(0, 6);
  return <motion.div {...RISE} className="cmp-picker">
    <input type="search" autoComplete="off" aria-label={isFund ? "Search for a second ETF" : "Search for a second stock"} placeholder={isFund ? "ETF name or ticker" : "Name or ticker"}
      value={term} onChange={e => setTerm(e.target.value)}
      onKeyDown={e => { if (e.key === "Enter" && matches[0]) pick([matches[0][0], matches[0][1]]); }} />
    <small>{query ? "Results" : others.length ? "Recent searches" : isFund ? "Popular ETFs" : "Popular stocks"}</small>
    {!matches.length && <p role="status">{query.length >= 2 && remote?.query !== query ? "Searching…"
      : normalizeTicker(query) === ticker ? (isFund ? "Choose a different ETF." : "Choose a different stock.")
      : remote?.failed && remote.query === query ? "Search unavailable. Try again." : "No matches found."}</p>}
    {matches.map(([tk, name]) => <button key={tk} onClick={() => pick([tk, name])}>
      <Logo ticker={tk} /><span>{displayCompanyName(tk, name)}</span><b>{tk}</b>
    </button>)}
  </motion.div>;
}

function Identity({ ticker, name, price, change }: { ticker: string; name: string; price?: number | null; change?: () => void }) {
  return <motion.div className="cmp-id" initial={change ? { opacity: 0, y: 14 } : { opacity: 0, x: "48%" }} animate={{ opacity: 1, x: 0, y: 0 }}
    exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={change ? { duration: 0.38, delay: 0.09, ease: "easeOut" } : { duration: 0.46, ease: [0.22, 0.8, 0.26, 1] }}>
    <Logo ticker={ticker} />
    <div className="cmp-company"><b>{ticker}</b><span>{displayCompanyName(ticker, name)}</span></div>
    <span className="cmp-price">
      <strong>{quote(ticker, price)}</strong>
      {change && <button onClick={change} aria-label="Change comparison stock">Change</button>}
    </span>
  </motion.div>;
}

function priceCagr(state: HistoryState, years: number, end?: string) {
  const h = state.history;
  if (!h || !end) return null;
  const day = 86400000;
  const target = new Date(end);
  target.setUTCFullYear(target.getUTCFullYear() - years);
  const closeAt = (date: string) => {
    const i = h.dates.findLastIndex(d => d <= date);
    if (i < 0 || Date.parse(date) - Date.parse(h.dates[i]) > 7 * day) return null;
    const price = h.closes[i];
    return Number.isFinite(price) && price > 0 ? price : null;
  };
  const start = closeAt(target.toISOString().slice(0, 10));
  const finish = closeAt(end);
  if (!start || !finish) return state.loadingOlder ? "..." : null;
  const rate = ((finish / start) ** (1 / years) - 1) * 100;
  return (rate > 0 ? "+" : "") + fmt(rate, 2) + "%";
}

type Row = [string, ReactNode, ReactNode, ReactNode?];
function Rows({ title, rows, tickers, children }: {
  title: string; rows: Row[]; tickers: [string, string]; children?: ReactNode;
}) {
  return <section className="cmp-group">
    <div className="cmp-heading"><h3>{title}</h3>{children}</div>
    <table className="cmp-table" aria-label={title}>
      <thead><tr>
        <th scope="col">Metric</th>
        <th scope="col">{tickers[0]}</th>
        <th scope="col">{tickers[1]}</th>
      </tr></thead>
      <tbody>{rows.map(([label, a, b, control]) => <tr key={label}>
        <th scope="row">{control ?? label}</th><td>{a ?? "—"}</td><td>{b ?? "—"}</td>
      </tr>)}</tbody>
    </table>
  </section>;
}

function market(ticker: string, s: CompanySnapshot | null, state: HistoryState, v: ValuationHistories) {
  const h = state.history;
  const newer = s?.sources.prices === "marketstack" && s.price != null && (!h || (s.priceAsOf ?? "") > (h.asOf ?? ""));
  const daily = v.daily?.daily ?? [], pe = v.adjustedPe?.daily ?? [];
  const benchmark = evNopatBenchmark(
    daily.flatMap(({ date, point }) => point ? [{ date, value: point.ev_nopat }] : []),
    (s?.valuationPoints ?? []).map(p => ({ date: p.quarter, value: p.ev_nopat })),
  );
  const evGap = gapVsMedianWindow(daily.at(-1)?.point?.ev_nopat, benchmark.points, 5, false, daily.at(-1)?.date);
  const peGap = gapVsMedianWindow(pe.at(-1)?.pe, pe.map(p => ({ date: p.date, value: p.pe })));
  const overall = evGap != null && peGap != null ? overallValuationGap(evGap, peGap) : null;
  const sma = (days: number) => h && h.closes.length >= days ? movingAverageSeries(h.closes, days).at(-1) : undefined;
  const short = sma(50), long = sma(200);
  return {
    "Intrisal signal": s?.signal && <span className="cmp-signal">
      <span className={stockSignalClass(s.signal)}>{s.signal}</span>
      {s.signalCaution && !s.isFund && !isKnownFund(ticker) && <SignalDataWarning />}
    </span>,
    "Trend": short && long
      ? <span className={short >= long ? "stock-positive" : "stock-negative"}>{short >= long ? "Bullish" : "Bearish"}</span>
      : null,
    "Market cap": s?.marketCapBillions != null ? formatValue(s.marketCapBillions, "billions", 2, "USD", true) : null,
    "Dividend yield": number(s?.dividendYieldPercent, "%"),
    "52-week high": quote(ticker, h?.high52),
    "52-week low": quote(ticker, h?.low52),
    "50-day SMA": quote(ticker, short),
    "200-day SMA": quote(ticker, long),
    price: newer ? s.price : h?.price,
    "Latest close": newer ? s.priceAsOf : h?.asOf ?? h?.dates.at(-1),
    "Overall valuation": overall && <span className="cmp-valuation-label" data-side={overall.side}>{overall.label}</span>,
    "Gap vs 5Y medians": number(overall?.gap, "%"),
    "EV / NOPAT": number(daily.at(-1)?.point?.ev_nopat ?? s?.evNopat, "×"),
    "EV / NOPAT vs 5Y median": number(evGap, "%"),
    "Adjusted P/E": number(pe.at(-1)?.pe, "×"),
    "Adj. P/E vs 5Y median": number(peGap, "%"),
    "Trailing P/E": number(s?.peTtm, "×"),
    "Debt / equity": s?.de,
  };
}

const years = [1, 2, 5, 10, 15] as const;
function fundamentals(s: CompanySnapshot | null, ratios: FundamentalCharts | null, period: number) {
  const items = new Map<string, ReactNode>();
  if (!s || s.sources.fundamentals !== "edgar") return items;
  const dates = s.filingDates;
  const currency = s.reportingCurrency ?? "USD";
  items.set("Reporting basis", (s.fundamentalFrequency ?? "TTM") + " · " + currency);
  items.set("Revenue period end", dates?.revenue.at(-1));
  function metric(label: string, values: number[], ends: string[] = [], unit: Parameters<typeof formatValue>[1] = "billions") {
    const value = values.at(-1);
    if (value == null) return;
    const start = availableChartRanges(ends, years, y => y * 12, 7, 7).find(r => r.range === period)?.start;
    const delta = start == null ? null : periodChange(values, ends, start, unit);
    items.set(label, <>{formatValue(value, unit, 2, currency, true)}
      <small>{delta == null ? "—" : (delta > 0 ? "+" : "") + fmt(delta, 1) + (unit === "percent" ? " pts" : "%")}</small></>);
  }
  metric("Revenue", s.revenueHistory, dates?.revenue);
  metric("EPS", s.fundamentalEpsHistory ?? s.epsHistory, s.fundamentalEpsDates ?? dates?.eps, "perShare");
  metric("Operating income", s.operatingIncomeHistory, dates?.operatingIncome);
  metric("Free cash flow", s.fcfHistory, dates?.fcf);
  for (const [key, label] of [["grossMargin", "Gross margin"], ["roic", "ROIC"], ["fcfYield", "Free cash flow yield"],
    ["capexIntensity", "Capex intensity"], ["sharesOutstanding", "Shares outstanding"]] as const) {
    const series = ratios?.[key];
    if (series) metric(label, series.values, series.ends, key === "sharesOutstanding" ? "shareCount" : "percent");
  }
  return items;
}

function Advanced({ left, right, ticker, enabled }: { left?: CompanyKpiHistory[]; right: string; ticker: string; enabled: boolean }) {
  const [metrics, setMetrics] = useState<CompanyKpiHistory[]>([]);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    fetch("/api/stock/" + encodeURIComponent(right) + "/kpis", { signal: controller.signal })
      .then(res => res.ok ? res.json() : null)
      .then(data => { if (!controller.signal.aborted) setMetrics(data?.metrics ?? []); })
      .catch(() => {});
    return () => controller.abort();
  }, [right, enabled]);
  const companies = [ticker, right];
  const lists = [left ?? [], metrics].map((list, index) => advancedMetricOptions(companies[index], list.filter(m => m.values.length))
    .slice(0, 15));
  if (!lists.some(list => list.length)) return null;
  const label = (ticker: string, metric: CompanyKpiHistory) => advancedMetricName(ticker, metric.label)
    + (isAnnualAdvancedMetric(metric) ? " (Annual)" : "");
  const value = (m: CompanyKpiHistory) => <>{formatValue(m.values.at(-1)!, m.unit, 2, m.currency ?? "USD", true)}
    <small>{m.dates.at(-1)}</small></>;
  const shared: Row[] = [];
  const matched = new Set<CompanyKpiHistory>();
  for (const item of lists[0]) {
    const key = advancedMetricKey(ticker, item.label);
    const match = lists[1].find(m => advancedMetricKey(right, m.label) === key
      && m.unit === item.unit && isAnnualAdvancedMetric(m) === isAnnualAdvancedMetric(item));
    if (!match) continue;
    shared.push([label(ticker, item), value(item), value(match)]);
    matched.add(item);
    matched.add(match);
  }
  const remaining = lists.map(list => list.filter(m => !matched.has(m)));
  return <details className="cmp-group"><summary>Advanced metrics</summary>
    {shared.length > 0 && <Rows title="Shared metrics" tickers={[ticker, right]} rows={shared} />}
    {remaining.some(list => list.length) && <div className="cmp-pair">{remaining.map((list, i) => <div key={i}>
      <h3>{i ? right : ticker}</h3>
      {list.length ? list.map(m => <p key={m.label}>{label(companies[i], m)}<strong>{value(m)}</strong></p>) : "—"}
    </div>)}</div>}
  </details>;
}

export default function StockComparison({ ticker, name, history, valuation, metrics, graphOnly, recent, isFund, onClose }: Props) {
  const shell = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(true);
  const [selection, setSelection] = useState<Entry>();
  const [period, setPeriod] = useState(5);
  const other = selection?.[0] ?? "";
  const left = useCompanySnapshot(ticker, true);
  const right = useCompanySnapshot(other, true);
  const a = left.snapshot, b = right.snapshot?.ticker === other ? right.snapshot : null;
  const otherHistory = useStockHistory(other, b?.priceAsOf);
  const eligible = (tk: string, s: CompanySnapshot | null) => !!tk && !graphOnly.has(normalizeTicker(tk)) && !isKnownFund(tk) && !s?.isFund;
  const allowA = eligible(ticker, a), allowB = eligible(other, b);
  const otherValuation = useValuationHistories(allowB ? other : "", b?.priceAsOf);
  const ratiosA = useFundamentalRatios(ticker, allowA);
  const ratiosB = useFundamentalRatios(other, allowB);
  useEffect(() => {
    shell.current?.closest("dialog")?.scrollTo(0, 0);
    shell.current?.querySelector<HTMLElement>(other ? ".cmp-id button" : "input")?.focus({ preventScroll: true });
  }, [other]);
  const [cagrYears, setCagrYears] = useState(1);
  const end = [history.history?.dates.at(-1), otherHistory.history?.dates.at(-1)].sort()[0];
  useEffect(() => {
    if (!end) return;
    const target = new Date(end);
    target.setUTCFullYear(target.getUTCFullYear() - cagrYears);
    for (const state of [history, otherHistory]) {
      if (state.history?.hasOlder && Date.parse(state.history.dates[0]) > target.getTime()
          && !state.loadingOlder && !state.error) state.loadOlder();
    }
  }, [cagrYears, end, history, otherHistory]);
  const cagrRow: Row = ["CAGR", priceCagr(history, cagrYears, end), priceCagr(otherHistory, cagrYears, end),
    <div className="cmp-cagr" key="period">CAGR
      <div className="cmp-options" role="group" aria-label="Price CAGR period">
        {[1, 5, 10].map(y => <button type="button" key={y} aria-pressed={cagrYears === y}
          onClick={() => setCagrYears(y)}>{y}Y</button>)}
      </div>
    </div>];
  const first = market(ticker, a, history, valuation);
  const second = market(other, b, otherHistory, otherValuation);
  const rows = (keys: (keyof typeof first)[]): Row[] => keys.map(k => [k, first[k], second[k]]);
  const fa = fundamentals(allowA ? a : null, ratiosA.data, period);
  const fb = fundamentals(allowB ? b : null, ratiosB.data, period);
  const loading = left.loading || right.loading || ratiosA.loading || ratiosB.loading
    || (allowA && valuation.daily === undefined) || (allowB && otherValuation.daily === undefined);
  const requestClose = () => setOpen(false);
  const title = isFund ? "Compare ETFs" : "Compare stocks";
  return createPortal(<MotionDialog open={open} onClose={requestClose} onClosed={onClose} className="cmp" label={title}>
    <div ref={shell} className="cmp-shell">
      <header>
        <div className="cmp-top"><h2>{title}</h2><button onClick={requestClose} aria-label="Close comparison">×</button></div>
        <div className="cmp-matchup">
          <Identity ticker={ticker} name={a?.name ?? name} price={first.price} />
          <span className="cmp-versus" aria-hidden="true">VS</span>
          <AnimatePresence mode="popLayout">
          {selection ? <Identity key={other} ticker={other} name={b?.name ?? selection[1]} price={second.price}
            change={() => setSelection(undefined)} /> : <motion.div key="empty" {...RISE} className="cmp-empty">{isFund ? "Choose an ETF" : "Choose a stock"}</motion.div>}
          </AnimatePresence>
        </div>
      </header>
      {!selection ? <div className="cmp-pair cmp-start">
        <div>{rows(["Intrisal signal", "Market cap", "Dividend yield", "Trailing P/E"]).map(([label, value]) =>
          <p key={label}>{label}<strong>{value ?? "—"}</strong></p>)}</div>
        <Picker ticker={ticker} recent={recent} isFund={isFund} pick={setSelection} />
      </div> : <motion.div key={other} {...RISE} className="cmp-results">
        {(left.error || right.error) && <p role="alert">Couldn’t load company data for {[left.error && ticker, right.error && other].filter(Boolean).join(" and ")}.</p>}
        {history.history && otherHistory.history ? <ComparisonChart left={history.history} right={otherHistory.history}
          loadingOlder={history.loadingOlder || otherHistory.loadingOlder}
          loadOlder={() => { history.loadOlder(); otherHistory.loadOlder(); }} />
          : <p role="status">{history.loading || otherHistory.loading ? "Loading returns…" : "Price history unavailable."}</p>}
        {(history.error || otherHistory.error) && <p role="alert">Some prices couldn’t be loaded.</p>}
        {loading && <p role="status">Loading company metrics…</p>}
        <Rows title="Market snapshot" tickers={[ticker, other]} rows={[cagrRow, ...rows(["Intrisal signal", "Trend", "Market cap", "Dividend yield", "52-week high", "52-week low", "50-day SMA", "200-day SMA", "Latest close"])]} />
        {(allowA || allowB) && <>
          <Rows title="Valuation" tickers={[ticker, other]} rows={rows(["Overall valuation", "Gap vs 5Y medians", "EV / NOPAT", "EV / NOPAT vs 5Y median",
            "Adjusted P/E", "Adj. P/E vs 5Y median", "Trailing P/E", "Debt / equity"])} />
          {(fa.size > 0 || fb.size > 0) && <Rows title="Fundamentals" tickers={[ticker, other]} rows={Array.from(new Set([...fa.keys(), ...fb.keys()]), k => [k, fa.get(k), fb.get(k)])}>
            <div className="cmp-options" role="group" aria-label="Growth period">{years.map(y =>
              <button key={y} onClick={() => setPeriod(y)} aria-pressed={period === y}>{y}Y</button>)}</div>
            <p>Latest reported values with {period}-year compound annual growth below. Rates show the change in percentage points.</p>
          </Rows>}
          <Advanced left={metrics} ticker={ticker} right={other} enabled={!!b?.hasAdvancedKpis && allowB} />
        </>}
        <p>— indicates unavailable data or insufficient history. Growth requires positive starting and ending values.</p>
      </motion.div>}
    </div>
  </MotionDialog>, document.body);
}
