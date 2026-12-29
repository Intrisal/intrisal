"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { DAY_MS, isFiscalQuarterGap, priorYearReport, reportedPeriodChange } from "@/lib/fiscalQuarter";
import { ChartRangeControl, monthsBefore, RANGE_MONTHS } from "@/components/ChartRangeControl";
import { formatValue, metricAxis } from "@/components/Fundamentals";
import { ExploreChevronIcon, SearchIcon } from "@/components/Icons";
import { advancedMetricOptions, advancedMetricName, isAnnualAdvancedMetric, companyKpiTicker } from "@/lib/companyKpiMetrics";
import type { CompanyKpiHistory } from "@/lib/stockStore";

const preferredMetric: Record<string, string> = {
  GOOG: "Google Cloud Revenue",
  AMZN: "AWS Revenue",
  MSFT: "Azure Revenue",
  META: "Family Daily Active People",
  NOW: "Subscription Revenue",
  ADBE: "Subscription Revenue",
  SHOP: "Monthly Recurring Revenue",
  SPOT: "Monthly Active Users",
};
const dateFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const axisDateFormat = new Intl.DateTimeFormat("en-US", { month: "short", year: "2-digit", timeZone: "UTC" });
const ranges = ["1Y", "5Y", "10Y", "MAX"] as const;
type Range = (typeof ranges)[number];

type Metric = CompanyKpiHistory;
type Mode = "Bars" | "Lines" | "Stacked";
const palette = ["var(--fundamental-bar)", "var(--kpi-secondary-series, #548ef6)", "#18ae93", "#aa81ed"];
const changeFormat = new Intl.NumberFormat("en-US", {
  style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: "exceptZero",
});

// Only combine mutually exclusive components of a single reporting breakdown.
const breakdowns: Record<string, string[][]> = {
  AMZN: [["AWS Revenue", "North America Revenue", "International Revenue"],
    ["Online Stores Net Sales", "Subscription Services Net Sales", "AWS Revenue"]],
  MSFT: [["Agents And Infra Revenue", "Devices And Consumer Revenue"],
    ["Productivity and Business Processes Revenue", "Intelligent Cloud Revenue", "More Personal Computing Revenue"]],
  META: [["Family of Apps Revenue", "Reality Labs Revenue"]],
  GOOG: [["Google Services Revenue", "Google Cloud Revenue", "All Other Segments Revenue"],
    ["Google Search Revenue", "YouTube Ads Revenue", "Google Network Revenue", "Google Subscriptions, Platforms, and Devices Revenue", "Google Cloud Revenue"]],
  AAPL: [["iPhone Revenue", "Services Revenue", "Mac Revenue", "iPad Revenue", "Wearables, Home and Accessories Revenue"],
    ["Americas Revenue", "Europe Revenue", "Greater China Revenue", "Japan Revenue", "Rest Of Asia Pacific Revenue"]],
};

function compatible(a: Metric, b: Metric) {
  return a.unit === b.unit && a.currency === b.currency && isAnnualAdvancedMetric(a) === isAnnualAdvancedMetric(b);
}

function amount(metric: Metric, value?: number) {
  return value == null ? "—" : formatValue(value, metric.unit, 2, metric.currency ?? "USD", true);
}

type Preference = { labels: string[]; mode: Mode };

function readPreference(key: string, options: Metric[]): Preference | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    const selected = options.filter(m => saved?.labels?.includes(m.label));
    if (selected.length && selected.length <= 4 && selected.every(m => compatible(selected[0], m))) {
      const labels = selected.map(m => m.label).sort((a,b) => saved.labels.indexOf(a) - saved.labels.indexOf(b));
      const mode: Mode = saved.mode === "Lines" || saved.mode === "Stacked" ? saved.mode : "Bars";
      return { labels, mode };
    }
  } catch { /* Storage may be disabled. */ }
  return null;
}

function cutoffFor(time: number, range: Exclude<Range, "MAX">) {
  return monthsBefore(new Date(time), RANGE_MONTHS[range]).getTime();
}

function contiguousHistory(metric: Metric): Metric {
  const annual = isAnnualAdvancedMetric(metric);
  let first = metric.dates.length - 1;
  while (first > 0) {
    const days = (Date.parse(metric.dates[first]) - Date.parse(metric.dates[first - 1])) / DAY_MS;
    if (annual ? days < 300 || days > 410 : !isFiscalQuarterGap(days)) break;
    first--;
  }
  return first <= 0 ? metric : {
    ...metric, dates: metric.dates.slice(first), values: metric.values.slice(first),
    sources: metric.sources?.slice(first),
  };
}

export function AdvancedKpis({ ticker, metrics, initialEarningsDates, sandbox = false }: {
  ticker: string; metrics: CompanyKpiHistory[]; initialEarningsDates?: Record<string, string>; sandbox?: boolean;
}) {
  const options = useMemo(() => {
    const current = advancedMetricOptions(ticker, metrics);
    // The walkthrough's fixed sample stays usable after its dates age out.
    return sandbox && !current.length ? advancedMetricOptions(ticker, metrics, 0) : current;
  }, [ticker, metrics, sandbox]);
  const storageKey = "intrisal:advanced:" + ticker;
  const first = options.find(m => m.label === preferredMetric[companyKpiTicker(ticker)])
    ?? options.find(metric => metric.sourceNote !== "SEC EDGAR Company Facts") ?? options[0];
  const [preference, setPreference] = useState<Preference>({ labels: first ? [first.label] : [], mode: "Bars" });
  useLayoutEffect(() => {
    const saved = sandbox ? null : readPreference(storageKey, options);
    if (saved) setPreference(saved);
  }, [storageKey, options, sandbox]);
  function savePreference(next: Preference) {
    setPreference(next);
    if (sandbox) return;
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Session only. */ }
  }
  const [draft, setDraft] = useState<string[]>([]);
  const [hidden, setHidden] = useState<string[]>([]);
  const [report, setReport] = useState("");
  const [reportPickerOpen, setReportPickerOpen] = useState(false);
  const [showYearOverYear, setShowYearOverYear] = useState(true);
  const reportPickerId = useId();
  const reportPickerRef = useRef<HTMLDivElement>(null);
  const reportToggleRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!reportPickerOpen) return;
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !reportPickerRef.current?.contains(event.target)) {
        setReportPickerOpen(false);
      }
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [reportPickerOpen]);
  const [pinned, setPinned] = useState("");
  const [hover, setHover] = useState("");
  const title = (m: Metric) => advancedMetricName(ticker, m.label);
  const selected = useMemo(() => preference.labels.flatMap(label => options.find(m => m.label === label) ?? []),
    [options, preference.labels]);
  const active = useMemo(() => selected.filter(m => !hidden.includes(m.label)), [selected, hidden]);
  const metric = active.find(m => m.label === report) ?? active[0];
  const color = (m: Metric) => palette[selected.findIndex(item => item.label === m.label)];
  const separateSegments = active.length > 1 && breakdowns[companyKpiTicker(ticker)]?.some(group =>
    active.every(m => group.some(name => name.toLowerCase() === title(m).toLowerCase())));


  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [preferredRange, setPreferredRange] = useState<Range>("MAX");
  const menuId = useId();
  const pickerRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const chartRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const chart = chartRef.current;
    const center = panel?.closest(".center");
    const footer = center?.querySelector<HTMLElement>(".platform-page-disclaimer");
    const shell = panel?.closest(".shell");
    if (!panel || !chart || !footer || !shell) return;

    function fit() {
      if (!panel || !chart || !footer || !shell) return;
      const panelStyle = getComputedStyle(panel);
      const width = panel.clientWidth - parseFloat(panelStyle.paddingLeft) - parseFloat(panelStyle.paddingRight);
      const footerStyle = getComputedStyle(footer);
      const footerSpace = footer.offsetHeight + parseFloat(footerStyle.marginTop) + parseFloat(footerStyle.marginBottom);
      const top = panel.getBoundingClientRect().top + window.scrollY;
      const height = Math.floor(window.innerHeight - top - footerSpace - parseFloat(getComputedStyle(shell).paddingBottom));
      const fits = width >= 840 && height >= 380;
      panel.toggleAttribute("data-fit-viewport", fits);
      if (fits) panel.style.setProperty("--advanced-panel-height", height + "px");
      else panel.style.removeProperty("--advanced-panel-height");
    }

    const observer = new ResizeObserver(fit);
    observer.observe(chart);
    observer.observe(footer);
    if (center) observer.observe(center);
    const header = panel.querySelector(".advanced-kpi-header");
    if (header) observer.observe(header);
    fit();
    window.addEventListener("resize", fit);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, []);
  useEffect(() => {
    if (!pickerOpen) return;
    pickerRef.current?.querySelector(".advanced-options")?.scrollTo(0, 0);
    if (window.matchMedia("(pointer: fine)").matches) searchRef.current?.focus({ preventScroll: true });
    function closeOnOutsidePointer(event: PointerEvent) {
      if (event.target instanceof Node && !pickerRef.current?.contains(event.target)) {
        setPickerOpen(false);
      }
    }
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [pickerOpen]);

  const metricQuery = query.trim().toLowerCase();
  const filtered = options.filter(m => title(m).toLowerCase().includes(metricQuery) || m.label.toLowerCase().includes(metricQuery));
  const draftFirst = options.find(m => m.label === draft[0]);
  const isAnnualReport = Boolean(metric && isAnnualAdvancedMetric(metric));
  const reportHistory = useMemo(() => (metric?.dates ?? []).map((date, index) =>
    ({ date, time: Date.parse(date), value: metric!.values[index] }))
    .filter(point => Number.isFinite(point.value)), [metric]);
  const { chartSeries, dates, available, range, points, visible, timeline, stackable } = useMemo(() => {
    const chartSeries = active.map(contiguousHistory);
    const reportSeries = chartSeries.find(series => series.label === metric?.label);
    const points = (reportSeries?.dates ?? []).map((date, index) =>
      ({ date, time: Date.parse(date), value: reportSeries!.values[index] }));
    const reportedPeriods = chartSeries.map(series => new Set(series.dates));
    const dates = (chartSeries[0]?.dates ?? []).filter(date => reportedPeriods.every(periods => periods.has(date)));
    const end = Date.parse(dates.at(-1)!);
    const available = ranges.filter(range => range === "MAX" || Date.parse(dates[0]) <= cutoffFor(end, range));
    const range = available.includes(preferredRange) ? preferredRange : "MAX";
    const cutoff = range === "MAX" ? -Infinity : cutoffFor(end, range);
    const visible = points.filter(point => point.time >= cutoff);
    const timeline = dates.filter(date => Date.parse(date) >= cutoff);
    const stackable = separateSegments && timeline.length > 0
      && chartSeries.every(m => m.values.every(value => value >= 0));
    return { chartSeries, dates, available, range, points, visible, timeline, stackable };
  }, [metric, active, preferredRange, separateSegments]);
  const mode = preference.mode === "Stacked" && !stackable ? "Bars" : preference.mode;
  const requestedPeriod = hover || pinned;
  const period = timeline.includes(requestedPeriod) ? requestedPeriod : timeline.at(-1) ?? metric?.dates.at(-1);
  const limitedComparison = active.length > 1 && dates.length < 4;
  const [earningsDates, setEarningsDates] = useState<Record<string, string | null>>({});
  const dateKey = ticker + ":" + period;
  const release = earningsDates[dateKey] ?? (period ? initialEarningsDates?.[period] : undefined);


  useEffect(() => {
    if (initialEarningsDates === undefined || !period || release !== undefined || earningsDates[dateKey] === null) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const url = "/api/stock/" + encodeURIComponent(ticker) + "/kpis?earningsPeriod=" + encodeURIComponent(period);
      fetch(url, { signal: controller.signal })
        .then(response => response.ok ? response.json() as Promise<{ earningsDate: string | null }> : null)
        .then(data => {
          if (data && !controller.signal.aborted) setEarningsDates(previous => ({ ...previous, [dateKey]: previous[dateKey] ?? data.earningsDate }));
        })
        .catch(() => undefined);
    }, 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [ticker, period, dateKey, release, earningsDates, initialEarningsDates]);

  if (!metric || !period) return <p className="panel" role="status">KPI data unavailable.</p>;
  function resetFocus() {
    setPinned("");
    setHover("");
  }
  function selectRange(next: Range) {
    setPreferredRange(next);
    resetFocus();
  }
  function applySelection() {
    savePreference({ labels: draft, mode: draft.length === 1 ? "Bars" : mode });
    setHidden([]);
    setReport(draft[0]);
    selectRange("MAX");
    setPickerOpen(false);
    toggleRef.current?.focus();
  }

  return <section ref={panelRef} className="panel advanced-kpis" aria-label="Advanced company metrics">
    <div className="advanced-kpi-header">
      <div className="advanced-kpi-title" ref={pickerRef}
        onBlur={(event) => {
          if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setPickerOpen(false);
        }}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || !pickerOpen) return;
          event.stopPropagation();
          setPickerOpen(false);
          toggleRef.current?.focus();
        }}>
        <button type="button" className="advanced-metric-toggle" ref={toggleRef}
          aria-expanded={pickerOpen} aria-controls={menuId} onClick={() => {
            setDraft(preference.labels);
            setQuery("");
            setPickerOpen(!pickerOpen);
          }}>
          Select metrics <b>{selected.length}</b><ExploreChevronIcon open={pickerOpen} />
        </button>
        <div className="advanced-kpi-picker" id={menuId} role="group" aria-label="Available metrics"
          data-open={pickerOpen} inert={!pickerOpen}>
          <label className="advanced-search">
            <SearchIcon />
            <input ref={searchRef} type="search" placeholder="Search metrics" aria-label="Search metrics"
              value={query} onChange={event => setQuery(event.target.value)} />
          </label>
          <div className="advanced-options">
            {filtered.map(m => {
              const index = draft.indexOf(m.label);
              const mismatch = draftFirst && !compatible(draftFirst, m);
              return <button key={m.label} type="button" aria-pressed={index >= 0}
                disabled={index < 0 && (draft.length === 4 || Boolean(mismatch))}
                data-tooltip={mismatch ? "Choose metrics with matching units and reporting frequency" : undefined}
                onClick={() => setDraft(index >= 0 ? draft.filter(label => label !== m.label)
                  : [...draft, m.label])}>
                <i className="kpi-checkbox" aria-hidden="true">
                  <svg viewBox="0 0 16 16" style={{ color: palette[index] }}>
                    <path d="m4 8 2.5 2.5L12 5" />
                  </svg>
                </i>
                <span>{title(m)}</span>
                <strong>{amount(m, m.values.at(-1))}</strong>
              </button>;
            })}
            {!filtered.length && <p role="status">No matching metrics</p>}
          </div>
          {draftFirst && options.some(m => !compatible(draftFirst, m)) &&
            <p className="kpi-picker-hint">Chart comparisons require matching units and reporting frequency.</p>}
          <div className="kpi-actions">
            <button onClick={() => setDraft([])}>Clear</button>
            <span>{draft.length} of 4 selected</span>
            <button disabled={!draft.length} onClick={applySelection}>Done</button>
          </div>
        </div>
      </div>
      <div className="kpi-modes" role="group" aria-label="Chart style">
        {(["Bars", "Lines", "Stacked"] as const).map(style =>
          <button key={style} aria-pressed={mode === style} disabled={style === "Stacked" && !stackable}
            data-tooltip={style === "Stacked" && !stackable ? "Select separate segments of the same revenue breakdown" : style}
            onClick={() => savePreference({ ...preference, mode: style })}>
            <svg viewBox="0 0 18 18" aria-hidden="true"><path d={style === "Lines" ? "M2 14 7 7 11 10 16 3" :
              style === "Bars" ? "M3 15V9 M9 15V3 M15 15V6" : "M4 15V10 M4 7V4 M10 15V8 M10 5V2 M16 15V12 M16 9V6"} /></svg>
            {style}
          </button>)}
      </div>
      {available.length > 1 && (
        <ChartRangeControl range={range} options={available} onChange={selectRange} label="KPI chart range" />
      )}
    </div>
    <div className="advanced-workspace">
      <div className="advanced-trend">
        <div>
          <div className="kpi-legend">
            {selected.map(m => {
              const shown = active.includes(m);
              return <button key={m.label} aria-pressed={shown} disabled={shown && active.length === 1}
                onClick={() => {
                  setHidden(shown ? [...hidden, m.label] : hidden.filter(label => label !== m.label));
                  resetFocus();
                }}>
                <span><i style={{ background: color(m) }} />{title(m)}</span>
                <strong>{amount(m, m.values[m.dates.indexOf(period)])}</strong>
              </button>;
            })}
          </div>
          {limitedComparison && dates.length > 0 && <div className="kpi-coverage-notice" role="status">
            <strong>Limited reporting history</strong>
            <p>There’s only enough data to compare these metrics across {dates.length === 1 ? "one period" : `${dates.length} periods`}. View a metric on its own to see more of its history.</p>
          </div>}
        </div>
        <div className="advanced-chart-frame" ref={chartRef}>
          {timeline.length ? <ComparisonChart key={JSON.stringify([active.map(m => m.label), timeline, mode])}
            series={chartSeries} dates={timeline} mode={mode} color={color} title={title}
            focus={period} onHover={setHover} onSelect={setPinned} />
            : <div className="kpi-coverage-empty">
              <div className="kpi-coverage-notice" role="status">
                <span className="kpi-coverage-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                    <path d="M4 19h16M7 15v-4m5 4V5m5 10V9" strokeLinecap="round" />
                  </svg>
                </span>
                <strong>Limited reporting history</strong>
                <p>There isn’t enough reporting history to chart these metrics together. Select one metric to see its available history.</p>
              </div>
            </div>}
        </div>
        {timeline.length > 0 && <p className="advanced-hint">{dateFormat.format(Date.parse(period))} · Period end
          {timeline.length > 1 && " · Drag to compare reports"}</p>}
      </div>
      <aside className="advanced-reports">
        <h3>Report history <span>{visible.length}</span></h3>
        {active.length > 1 && <div className="kpi-history-picker" ref={reportPickerRef}
          onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget)) setReportPickerOpen(false);
          }}
          onKeyDown={event => {
            if (event.key !== "Escape" || !reportPickerOpen) return;
            event.stopPropagation();
            setReportPickerOpen(false);
            reportToggleRef.current?.focus();
          }}>
          <button type="button" className="kpi-history-toggle" ref={reportToggleRef}
            aria-label={`Report metric, ${title(metric)}`} aria-expanded={reportPickerOpen} aria-controls={reportPickerId}
            onClick={() => setReportPickerOpen(open => !open)}>
            <i style={{ background: color(metric) }} />
            <span>{title(metric)}</span>
            <ExploreChevronIcon open={reportPickerOpen} />
          </button>
          <div id={reportPickerId} className="kpi-history-options" role="group" aria-label="Report metrics"
            data-open={reportPickerOpen} inert={!reportPickerOpen}>
            {active.map(m => <button key={m.label} type="button" aria-pressed={m === metric} onClick={() => {
              setReport(m.label);
              resetFocus();
              setReportPickerOpen(false);
              reportToggleRef.current?.focus();
            }}>
              <i style={{ background: color(m) }} />
              <span>{title(m)}</span>
              {m === metric && <b aria-hidden="true">✓</b>}
            </button>)}
          </div>
        </div>}
        {!visible.length && <p className="advanced-hint">No reports in this range.</p>}
        <div className="advanced-kpi-history" key={metric.label + range} tabIndex={0} role="region" aria-label="Reported values">
          <table>
            <thead><tr><th scope="col">Earnings date</th><th scope="col">Value</th>
              <th scope="col">
                <button type="button" className="kpi-change-toggle" aria-label="Year-over-year change"
                  data-tooltip={showYearOverYear ? (isAnnualReport ? "Switch to prior report" : "Switch to QoQ") : "Switch to YoY"}
                  aria-pressed={showYearOverYear} onClick={() => setShowYearOverYear(value => !value)}>
                  {showYearOverYear ? "YoY" : isAnnualReport ? "Prior report" : "QoQ"} <span aria-hidden="true">⇄</span>
                </button>
              </th></tr></thead>
            <tbody>{visible.slice().reverse().map((point, index) => {
              const { date, value } = point;
              const previous = showYearOverYear ? priorYearReport(point, reportHistory) : points[points.length - 2 - index];
              const change = reportedPeriodChange(point, previous, showYearOverYear || isAnnualReport);
              const earningsDate = earningsDates[ticker + ":" + date] ?? initialEarningsDates?.[date];
              const onChart = timeline.includes(date) && chartSeries.some(item => item.label === metric.label && item.dates.includes(date));
              return <tr key={date} data-current={date === period}><th scope="row">
                <button type="button" aria-pressed={date === period}
                  aria-label={"Show report for period ending " + date}
                  disabled={!onChart}
                  onClick={() => setPinned(date)}>
                  {earningsDate ? <time dateTime={earningsDate}>{dateFormat.format(Date.parse(earningsDate))}</time>
                    : <span data-tooltip="Earnings date unavailable. Showing fiscal period end.">
                        <time dateTime={date}>{dateFormat.format(Date.parse(date))}</time>
                        <small style={{ display: "block" }}>Period end</small>
                      </span>}
                </button>
              </th><td>{amount(metric, value)}</td>
              <td className={!change?.fraction ? undefined : change.fraction > 0 ? "stock-positive" : "stock-negative"}
                data-tooltip={change && previous ? `${change.basis} · Period ended ${dateFormat.format(previous.time)}` : undefined}>
                {change ? changeFormat.format(change.fraction)
                  : <span aria-label={previous?.value === 0 ? "Comparison value is zero" : showYearOverYear ? "Year-ago report unavailable" : "No comparison available"}>—</span>}
              </td></tr>;
            })}</tbody>
          </table>
        </div>
      </aside>
    </div>
  </section>;
}

function ComparisonChart({ series, dates, mode, color, title, focus, onHover, onSelect }: {
  series: Metric[]; dates: string[]; mode: Mode; color: (m: Metric) => string;
  title: (m: Metric) => string; focus: string; onHover: (date: string) => void;
  onSelect: (date: string) => void;
}) {
  const [cursor, setCursor] = useState<number | null>(null);
  const [selection, setSelection] = useState<[number, number] | null>(null);
  const plotRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!selection) return;
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !plotRef.current?.contains(event.target)) setSelection(null);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [selection]);
  const start = useRef<number | null>(null);
  const stacked = mode === "Stacked";
  const { rows, axis } = useMemo(() => {
    const byDate = series.map(m => new Map(m.dates.map((date, i) => [date, m.values[i]])));
    const rows = dates.map(date => byDate.map(values => values.get(date)));
    const values = rows.flatMap(row => {
      const numbers = row.filter((v): v is number => v != null);
      if (!stacked) return numbers;
      return numbers.length === series.length ? [numbers.reduce((sum, v) => sum + v, 0)] : [];
    });
    const axis = metricAxis(values.length ? values : [0]);
    return { rows, axis };
  }, [series, dates, stacked]);
  const y = (value: number) => 100 * (axis.max - value) / (axis.max - axis.min);
  const step = 100 / dates.length;
  const x = (i: number) => (i + .5) * step;
  const position = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const target = (event.clientX - rect.left) / rect.width * 100;
    return Math.max(0, Math.min(dates.length - 1, Math.floor(target / step)));
  };
  function preview(index: number | null) {
    setCursor(index);
    onHover(index === null ? "" : dates[index]);
  }
  const index = dates.indexOf(focus);
  const labels = [0];
  for (let i = 1; i < dates.length - 1; i++) {
    if (x(i) - x(labels.at(-1)!) >= 25 && x(dates.length - 1) - x(i) >= 22) labels.push(i);
  }
  if (dates.length > 1) labels.push(dates.length - 1);
  const tip = selection?.[1] ?? cursor;
  const groupWidth = Math.min(22, step * .8);
  const barWidth = groupWidth / (stacked ? 1 : series.length);
  return <div ref={plotRef} className="kpi-plot" tabIndex={0} role="group" aria-label="Reported values. Use arrow keys to inspect periods."
    onKeyDown={event => {
      if (event.key === "Escape") { setSelection(null); preview(null); }
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      setSelection(null);
      preview(Math.max(0, Math.min(dates.length - 1, index + (event.key === "ArrowLeft" ? -1 : 1))));
    }}
    onBlur={() => preview(null)}
    onPointerDown={event => {
      if (!event.isPrimary || event.button !== 0 || (event.target as Element).closest("button")) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      start.current = position(event);
      setSelection(null);
      preview(start.current);
    }}
    onPointerMove={event => {
      if (!event.isPrimary || selection && start.current === null || (event.target as Element).closest("button")) return;
      const i = position(event);
      preview(i);
      if (start.current !== null) setSelection(start.current === i ? null : [start.current, i]);
    }}
    onPointerUp={event => {
      if (start.current === null || !event.isPrimary) return;
      onSelect(dates[position(event)]);
      start.current = null;
    }}
    onPointerCancel={() => { start.current = null; setSelection(null); preview(null); }}
    onPointerLeave={() => { if (start.current === null) preview(null); }}>
    {axis.ticks.map(t => <div className="kpi-grid" key={t} style={{ top: y(t) + "%" }}>
      <span>{formatValue(t, series[0].unit, Math.max(axis.decimals, Number.isInteger(t) ? 0 : 2), series[0].currency ?? "USD", true)}</span>
    </div>)}
    {labels.map(i => <span key={i} className="kpi-date" style={{ left: x(i) + "%" }}>
      {axisDateFormat.format(Date.parse(dates[i]))}
    </span>)}
    {selection && <div className="kpi-region" style={{
      left: x(Math.min(...selection)) + "%", width: Math.abs(x(selection[1]) - x(selection[0])) + "%",
    }} />}
    {cursor !== null && <div className="kpi-guide" style={{ left: x(cursor) + "%" }} />}
    {mode === "Lines" ? series.map((m, j) => {
      const path = rows.map((row, i) => {
        if (row[j] == null) return "";
        return (rows[i - 1]?.[j] != null ? "L" : "M") + x(i) + " " + y(row[j]);
      }).join(" ");
      return <div className="kpi-line" key={m.label} style={{ color: color(m) }}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d={path} fill="none" vectorEffect="non-scaling-stroke" stroke="currentColor" strokeWidth="2.5" />
        </svg>
        {rows.map((row, i) => row[j] != null && <i key={i} data-focus={i === index}
          style={{ left: x(i) + "%", top: y(row[j]) + "%" }} />)}
      </div>;
    }) : rows.map((row, i) => {
      if (stacked && row.some(v => v == null)) return null;
      let sum = 0;
      return row.map((value, j) => {
        if (value == null) return null;
        const base = stacked ? sum : 0;
        sum += value;
        return <div key={j} className="kpi-bar" style={{
          background: color(series[j]), opacity: cursor === null || i === index ? 1 : .55,
          left: (x(i) - groupWidth / 2 + (stacked ? 0 : j * barWidth)) + "%",
          width: barWidth * (stacked ? 1 : .93) + "%", top: y(base + Math.max(0, value)) + "%",
          height: Math.abs(y(base) - y(base + value)) + "%", animationDelay: i / rows.length * 120 + "ms",
        }} />;
      });
    })}
    {tip !== null && <div className="kpi-tip" role="status" style={x(tip) > 50 ? { left: 0 } : { right: 0 }}>
      <b>{selection && axisDateFormat.format(Date.parse(dates[selection[0]])) + " → "}
        {axisDateFormat.format(Date.parse(dates[tip]))}</b>
      {selection && <button aria-label="Close comparison" onClick={() => { setSelection(null); preview(null); }}>×</button>}
      {series.map((m,j) => {
        const value = rows[tip][j];
        const from = selection ? rows[selection[0]][j] : undefined;
        const delta = value != null && from != null ? value - from : undefined;
        return <div key={m.label}><i style={{ background: color(m) }} />{title(m)}
          <strong>{selection && delta != null && delta > 0 && "+"}{amount(m, selection ? delta : value)}</strong>
        </div>;
      })}
    </div>}
  </div>;
}
