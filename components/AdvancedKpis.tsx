"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AnimatedReturn } from "@/components/AnimatedPrice";
import { ChartRangeControl, monthsBefore, RANGE_MONTHS } from "@/components/ChartRangeControl";
import { formatValue, MetricChart } from "@/components/Fundamentals";
import { ExploreChevronIcon } from "@/components/Icons";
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

function cutoffFor(time: number, range: Exclude<Range, "MAX">) {
  return monthsBefore(new Date(time), RANGE_MONTHS[range]).getTime();
}

export function AdvancedKpis({ ticker, metrics }: { ticker: string; metrics: CompanyKpiHistory[] }) {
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

  const metric = metrics.find(({ label }) => label === selection) ?? metrics[0];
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
  const release = earningsDates[dateKey];

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/stock/" + encodeURIComponent(ticker) + "/kpis?earningsDates=1", { signal: controller.signal })
      .then(response => response.ok ? response.json() as Promise<{ earningsDates: Record<string, string> }> : null)
      .then(data => {
        if (!data || controller.signal.aborted) return;
        const entries = Object.entries(data.earningsDates).map(([day, date]) => [ticker + ":" + day, date]);
        setEarningsDates(previous => ({ ...previous, ...Object.fromEntries(entries) }));
      }).catch(() => undefined);
    return () => controller.abort();
  }, [ticker]);

  useEffect(() => {
    if (!period || release !== undefined) return;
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
  }, [ticker, period, dateKey, release]);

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
        {metrics.length > 1 && (
          <button type="button" className="search-explore-toggle" ref={toggleRef}
            aria-label={`Choose metric. Current metric: ${metric.label}`} aria-expanded={pickerOpen}
            aria-controls={pickerOpen ? menuId : undefined} onClick={() => setPickerOpen((open) => !open)}>
            <ExploreChevronIcon open={pickerOpen} />
          </button>
        )}
        {metrics.length > 1 && (
          <div className="search-explore-menu advanced-kpi-picker" id={menuId} role="group" aria-label="Available metrics"
            data-open={pickerOpen} inert={!pickerOpen}>
            {metrics.map(({ label }) => (
              <button key={label} type="button" className={label === metric.label ? "is-active" : undefined}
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
        {release && <p><time dateTime={release}>{dateFormat.format(Date.parse(release))}</time></p>}
      </div>
      <div className="stock-chart-return">
        <span className="stock-chart-return-label">Change</span>
        {change !== null && Number.isFinite(change)
          ? <AnimatedReturn key={metric.label} value={change} suffix={inPoints ? " pts" : "%"} />
          : <span className="stock-chart-return-label">Data unavailable</span>}
      </div>
    </div>
    <MetricChart key={JSON.stringify([metric.label, range])} label={metric.label} values={visible.map(({ value }) => value)}
      dates={visible.map(({ date }) => date)} unit={metric.unit} currency={currency} wide formatDateLabel={date => axisDateFormat.format(Date.parse(date))}
      activeIndex={activeIndex} previewIndex={previewIndex} onPreview={setPreviewIndex} onSelect={setSelectedIndex} />
    <div className="advanced-kpi-history" tabIndex={0} role="region" aria-label="Reported values">
      <table>
        <thead><tr><th scope="col">Earnings date</th><th scope="col">{metric.label}</th></tr></thead>
        <tbody>{visible.slice().reverse().map(({ date, value }) => {
          const earningsDate = earningsDates[ticker + ":" + date];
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
