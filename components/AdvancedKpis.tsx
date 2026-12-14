"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatedReturn } from "@/components/AnimatedPrice";
import { ChartRangeControl, monthsBefore, RANGE_MONTHS } from "@/components/ChartRangeControl";
import { formatValue, MetricChart } from "@/components/Fundamentals";
import { ExploreChevronIcon, SearchIcon } from "@/components/Icons";
import { advancedMetricOptions, companyKpiTicker, segmentRevenueName } from "@/lib/companyKpiMetrics";
import type { CompanyKpiHistory } from "@/lib/stockStore";

const preferredMetric: Record<string, string> = {
  GOOG: "Google Cloud Revenue",
  AMZN: "AWS Revenue",
  MSFT: "Azure Revenue Growth",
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

function metricTitle(label: string) {
  return label.replace(/ Segment Revenue(?= \(Annual\)$|$)/, " Revenue");
}

function changeBetween(start: number, end: number, points: boolean) {
  return points ? end - start : start > 0 ? (end / start - 1) * 100 : null;
}

function cutoffFor(time: number, range: Exclude<Range, "MAX">) {
  return monthsBefore(new Date(time), RANGE_MONTHS[range]).getTime();
}

export function AdvancedKpis({ ticker, metrics, initialEarningsDates }: { ticker: string; metrics: CompanyKpiHistory[]; initialEarningsDates?: Record<string, string> }) {
  const [selection, setSelection] = useState(preferredMetric[companyKpiTicker(ticker)]);
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [preferredRange, setPreferredRange] = useState<Range>("MAX");
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const menuId = useId();
  const pickerRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const chartRef = useRef<HTMLDivElement>(null);
  const [chartHeight, setChartHeight] = useState<number>();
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
      setChartHeight(fits && chart.clientWidth ? Math.round(600 * chart.clientHeight / chart.clientWidth) : undefined);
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
    if (window.matchMedia("(pointer: fine)").matches) searchRef.current?.focus({ preventScroll: true });
    function closeOnOutsidePointer(event: PointerEvent) {
      if (event.target instanceof Node && !pickerRef.current?.contains(event.target)) {
        setPickerOpen(false);
      }
    }
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [pickerOpen]);

  const options = useMemo(() => advancedMetricOptions(ticker, metrics), [ticker, metrics]);
  const search = query.trim().toLowerCase();
  const filtered = options.filter(({ label }) =>
    metricTitle(label).toLowerCase().includes(search) || label.toLowerCase().includes(search));
  const metric = options.find(({ label }) => label === selection) ?? options.reduce((best, option) => {
    const freshness = option.dates.at(-1)!.localeCompare(best.dates.at(-1)!);
    return freshness > 0 || (freshness === 0 && option.dates.length > best.dates.length) ? option : best;
  }, options[0]);
  const isSegment = Boolean(metric && segmentRevenueName(metric.label));
  const points = (metric?.dates ?? []).map((date, index) => ({ date, time: Date.parse(date), value: metric.values[index]! }));
  const latest = points.at(-1);
  const available = ranges.filter((range) => range === "MAX" || (latest && points[0]!.time <= cutoffFor(latest.time, range)));
  const range = available.includes(preferredRange) ? preferredRange : "MAX";
  const cutoff = range === "MAX" || !latest ? -Infinity : cutoffFor(latest.time, range);
  const visible = points.filter(({ time }) => time >= cutoff);
  const activeIndex = selectedIndex ?? visible.length - 1;
  const displayed = visible[previewIndex ?? activeIndex] ?? latest;
  const period = displayed?.date;
  const [earningsDates, setEarningsDates] = useState<Record<string, string | null>>({});
  const dateKey = ticker + ":" + period;
  const release = earningsDates[dateKey] ?? (period ? initialEarningsDates?.[period] : undefined);


  useEffect(() => {
    if (initialEarningsDates === undefined || isSegment || !period || release !== undefined || earningsDates[dateKey] === null) return;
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
  }, [ticker, period, dateKey, release, earningsDates, initialEarningsDates, isSegment]);

  if (!metric || !latest || !displayed) return null;
  const currency = metric.currency ?? "USD";
  const format = (value: number) => formatValue(value, metric.unit, 2, currency);
  const firstValue = visible[0]!.value;
  const inPoints = metric.unit === "percent";
  const change = visible.length < 2 ? null : changeBetween(firstValue, latest.value, inPoints);
  const title = metricTitle(metric.label);

  function selectRange(next: Range) {
    setPreferredRange(next);
    setSelectedIndex(null);
    setPreviewIndex(null);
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
        <h2>
          {options.length === 1 ? title : (
            <button type="button" className="advanced-metric-toggle" ref={toggleRef}
              aria-label={`Choose metric. Current metric: ${title}`} aria-expanded={pickerOpen}
              aria-controls={menuId} onClick={() => {
                if (!pickerOpen) setQuery("");
                setPickerOpen(!pickerOpen);
              }}>
              {title}<ExploreChevronIcon open={pickerOpen} />
            </button>
          )}
        </h2>
        {options.length > 1 && (
          <div className="advanced-kpi-picker" id={menuId} role="group" aria-label="Available metrics"
            data-open={pickerOpen} inert={!pickerOpen}>
            <label className="advanced-search">
              <SearchIcon />
              <input ref={searchRef} type="search" placeholder="Search metrics" aria-label="Search metrics"
                value={query} onChange={event => setQuery(event.target.value)} />
            </label>
            <div className="advanced-options" key={query}>
              {filtered.map(({ label }) => (
                <button key={label} type="button" aria-pressed={label === metric.label} onClick={() => {
                  if (label !== metric.label) {
                    setSelection(label);
                    selectRange("MAX");
                  }
                  setPickerOpen(false);
                  toggleRef.current?.focus();
                }}>
                  {metricTitle(label)}
                  {label === metric.label && <span aria-hidden="true">✓</span>}
                </button>
              ))}
              {!filtered.length && <p role="status">No matching metrics</p>}
            </div>
          </div>
        )}
      </div>
      {available.length > 1 && (
        <ChartRangeControl range={range} options={available} onChange={selectRange} label="KPI chart range" />
      )}
    </div>
    <div className="advanced-workspace">
      <div className="advanced-trend">
        <div className="advanced-kpi-summary">
          <div className="advanced-kpi-value">
            <p>{displayed === latest ? "Latest value" : "Reported value"}</p>
            <strong>{format(displayed.value)}</strong>
            {isSegment ? <p>Period ended <time dateTime={displayed.date}>{dateFormat.format(displayed.time)}</time></p>
              : release && <p><time dateTime={release}>{dateFormat.format(Date.parse(release))}</time></p>}
          </div>
          <div className="stock-chart-return">
            <span className="stock-chart-return-label">{range === "MAX" ? "Full period" : range} change</span>
            {change !== null && Number.isFinite(change)
              ? <AnimatedReturn key={metric.label} value={change} suffix={inPoints ? " pts" : "%"} />
              : <span className="stock-chart-return-label">Data unavailable</span>}
          </div>
        </div>
        <div className="advanced-chart-frame" ref={chartRef}>
          <MetricChart key={JSON.stringify([ticker, metric.label, range])} label={title} values={visible.map(({ value }) => value)}
            dates={visible.map(({ date }) => date)} unit={metric.unit} currency={currency} wide plotHeight={chartHeight}
            formatDateLabel={date => axisDateFormat.format(Date.parse(date))}
            activeIndex={activeIndex} previewIndex={previewIndex} onPreview={setPreviewIndex} onSelect={setSelectedIndex} compare />
        </div>
        {visible.length > 1 && <p className="advanced-hint">Drag across the chart to compare two reports.</p>}
      </div>
      <aside className="advanced-reports">
        <h3>Report history <span>{visible.length}</span></h3>
        <div className="advanced-kpi-history" key={metric.label + range} tabIndex={0} role="region" aria-label="Reported values">
          <table>
            <thead><tr><th scope="col">{isSegment ? "Period ended" : "Earnings date"}</th><th scope="col">Value</th><th scope="col" aria-label="Change from the previous report">Change</th></tr></thead>
            <tbody>{visible.slice().reverse().map(({ date, value }, index) => {
              const pointIndex = visible.length - 1 - index;
              const previous = visible[pointIndex - 1];
              const delta = previous ? changeBetween(previous.value, value, inPoints) : null;
              const earningsDate = isSegment ? date : earningsDates[ticker + ":" + date] ?? initialEarningsDates?.[date];
              return <tr key={date} data-current={date === displayed.date}><th scope="row">
                <button type="button" aria-pressed={date === displayed.date}
                  aria-label={"Show report for period ending " + date}
                  onClick={() => setSelectedIndex(pointIndex)}>
                  {earningsDate ? <time dateTime={earningsDate}>{dateFormat.format(Date.parse(earningsDate))}</time>
                    : <span aria-label="Earnings date unavailable">—</span>}
                </button>
              </th><td>{format(value)}</td>
              <td className={!delta ? undefined : delta > 0 ? "stock-positive" : "stock-negative"}>
                {delta === null ? "—" : (delta > 0 ? "+" : "") + delta.toFixed(1) + (inPoints ? " pts" : "%")}
              </td></tr>;
            })}</tbody>
          </table>
        </div>
      </aside>
    </div>
  </section>;
}
