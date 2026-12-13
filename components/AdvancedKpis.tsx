"use client";

import { Fragment, useEffect, useId, useRef, useState } from "react";
import { AnimatedReturn } from "@/components/AnimatedPrice";
import { ChartRangeControl, monthsBefore, RANGE_MONTHS } from "@/components/ChartRangeControl";
import { formatValue, MetricChart } from "@/components/Fundamentals";
import { ExploreChevronIcon } from "@/components/Icons";
import { segmentRevenueName } from "@/lib/companyKpiMetrics";
import type { CompanyKpiHistory } from "@/lib/stockStore";

const preferredMetric: Record<string, string> = {
  GOOG: "Google Cloud Revenue",
  AMZN: "AWS Revenue",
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

function groupMetrics(metrics: CompanyKpiHistory[]) {
  const other: CompanyKpiHistory[] = [];
  const segments = new Map<string, CompanyKpiHistory[]>();
  for (const metric of metrics) {
    const name = segmentRevenueName(metric.label);
    if (!name) {
      other.push(metric);
      continue;
    }
    const series = segments.get(name) ?? [];
    series.push(metric);
    segments.set(name, series);
  }
  const latest = (series: CompanyKpiHistory[]) => series.reduce(
    (date, metric) => (metric.dates.at(-1) ?? "") > date ? metric.dates.at(-1)! : date, "",
  );
  const revenue = [...segments.values()]
    .sort((a, b) => latest(b).localeCompare(latest(a)))
    .slice(0, 15)
    .flat();
  return { other, revenue };
}

function cutoffFor(time: number, range: Exclude<Range, "MAX">) {
  return monthsBefore(new Date(time), RANGE_MONTHS[range]).getTime();
}

export function AdvancedKpis({ ticker, metrics, initialEarningsDates }: { ticker: string; metrics: CompanyKpiHistory[]; initialEarningsDates?: Record<string, string> }) {
  const [selection, setSelection] = useState(preferredMetric[ticker]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [preferredRange, setPreferredRange] = useState<Range>("MAX");
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const menuId = useId();
  const pickerRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!pickerOpen) return;
    function closeOnOutsidePointer(event: PointerEvent) {
      if (event.target instanceof Node && !pickerRef.current?.contains(event.target)) {
        setPickerOpen(false);
      }
    }
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [pickerOpen]);

  const { other, revenue } = groupMetrics(metrics);
  const options = [...revenue, ...other];
  const metric = options.find(({ label }) => label === selection) ?? options[0];
  const isSegment = Boolean(metric && segmentRevenueName(metric.label));
  const points = (metric?.dates ?? []).map((date, index) => ({ date, time: Date.parse(date), value: metric.values[index]!, source: metric.sources?.[index] }));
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
    if (isSegment || !period || release !== undefined || earningsDates[dateKey] === null) return;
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
  }, [ticker, period, dateKey, release, earningsDates, isSegment]);

  if (!metric || !latest || !displayed) return null;
  const currency = metric.currency ?? "USD";
  const format = (value: number) => formatValue(value, metric.unit, 2, currency);
  const firstValue = visible[0]!.value;
  const inPoints = metric.unit === "percent";
  const change = visible.length < 2 ? null
    : inPoints ? latest.value - firstValue
    : firstValue > 0 ? (latest.value / firstValue - 1) * 100 : null;

  function selectRange(next: Range) {
    setPreferredRange(next);
    setSelectedIndex(null);
    setPreviewIndex(null);
  }

  return <section className="panel advanced-kpis" aria-label="Advanced company metrics">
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
        <h2>{metric.label}</h2>
        {options.length > 1 && (
          <button type="button" className="search-explore-toggle" ref={toggleRef}
            aria-label={`Choose metric. Current metric: ${metric.label}`} aria-expanded={pickerOpen}
            aria-controls={pickerOpen ? menuId : undefined} onClick={() => setPickerOpen((open) => !open)}>
            <ExploreChevronIcon open={pickerOpen} />
          </button>
        )}
        {options.length > 1 && (
          <div className="search-explore-menu advanced-kpi-picker" id={menuId} role="group" aria-label="Available metrics"
            data-open={pickerOpen} inert={!pickerOpen}>
            {options.map(({ label }, index) => (
              <Fragment key={label}>
                {index === 0 && revenue.length > 0 && <p className="advanced-kpi-picker-heading">Revenue by segment</p>}
                {index === revenue.length && revenue.length > 0 && <p className="advanced-kpi-picker-heading">Other metrics</p>}
                <button type="button" className={label === metric.label ? "is-active" : undefined}
                  aria-pressed={label === metric.label} onClick={() => {
                    if (label !== metric.label) {
                      setSelection(label);
                      selectRange("MAX");
                    }
                    setPickerOpen(false);
                    toggleRef.current?.focus();
                  }}>
                  <span>{label}</span>
                </button>
              </Fragment>
            ))}
          </div>
        )}
      </div>
      {available.length > 1 && (
        <ChartRangeControl range={range} options={available} onChange={selectRange} label="KPI chart range" />
      )}
    </div>
    <div className="advanced-kpi-summary">
      <div className="advanced-kpi-value">
        <p>{displayed === latest ? "Latest reported value" : "Reported value"}</p>
        <strong>{format(displayed.value)}</strong>
        {isSegment ? <p>Period ended <time dateTime={displayed.date}>{dateFormat.format(displayed.time)}</time></p>
          : release && <p><time dateTime={release}>{dateFormat.format(Date.parse(release))}</time></p>}
      </div>
      <div className="stock-chart-return">
        <span className="stock-chart-return-label">Change</span>
        {change !== null && Number.isFinite(change)
          ? <AnimatedReturn key={metric.label} value={change} suffix={inPoints ? " pts" : "%"} />
          : <span className="stock-chart-return-label">Data unavailable</span>}
      </div>
    </div>
    <MetricChart key={JSON.stringify([ticker, metric.label, range])} label={metric.label} values={visible.map(({ value }) => value)}
      dates={visible.map(({ date }) => date)} unit={metric.unit} currency={currency} wide formatDateLabel={date => axisDateFormat.format(Date.parse(date))}
      activeIndex={activeIndex} previewIndex={previewIndex} onPreview={setPreviewIndex} onSelect={setSelectedIndex} compare />
    <div className="advanced-kpi-history" tabIndex={0} role="region" aria-label="Reported values">
      <table>
        <thead><tr><th scope="col">{isSegment ? "Period ended" : "Earnings date"}</th><th scope="col">{metric.label}</th></tr></thead>
        <tbody>{visible.slice().reverse().map(({ date, value }) => {
          const earningsDate = isSegment ? date : earningsDates[ticker + ":" + date] ?? initialEarningsDates?.[date];
          return <tr key={date}><th scope="row">
            {earningsDate ? <time dateTime={earningsDate}>{dateFormat.format(Date.parse(earningsDate))}</time>
              : <span aria-label="Earnings date unavailable">—</span>}
          </th><td>{format(value)}</td></tr>;
        })}</tbody>
      </table>
    </div>
    {metric.sourceNote && <p className="advanced-kpi-source">Source: {displayed.source?.url?.startsWith("https://")
      ? <a href={displayed.source.url} target="_blank" rel="noreferrer">{metric.sourceNote}</a> : metric.sourceNote}</p>}
  </section>;
}
