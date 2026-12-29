"use client";

import { FundamentalCardSkeleton, FundamentalLoading } from "@/components/FundamentalLoading";
import uberMargins from "@/data/uber-gross-margin.json";
import { useFundamentalRatios, type FundamentalRatioState } from "@/lib/useFundamentalRatios";
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { availableChartRanges } from "@/components/ChartRangeControl";
import type { CompanySnapshot } from "@/lib/companyData";
import type { loadFundamentalRatios, ReportingCurrency } from "@/lib/edgar";
import { currentFundamentalHistory, DAY_MS, isAnnualSeries, isFiscalQuarterGap } from "@/lib/fiscalQuarter";
import { fmt } from "@/lib/market";
import { useCompanySnapshot } from "@/lib/useCompanyData";

const PERIODS = [1, 2, 5, 10, 15] as const;
type Period = (typeof PERIODS)[number] | "MAX";
const DEFAULT_PERIOD = 15;
type Unit = "billions" | "perShare" | "percent" | "peopleBillions" | "units" | "countBillions" | "shareCount";
type Ratios = Awaited<ReturnType<typeof loadFundamentalRatios>>;
type RatioMetrics = Omit<Ratios, "roicHistory" | "capitalMetrics" | "nikeDisplay">;
const CURRENCY_PREFIX: Partial<Record<ReportingCurrency, string>> = {
  USD: "$", EUR: "€", TWD: "NT$", CAD: "C$", GBP: "£", JPY: "¥", CNY: "CN¥",
};

function quarterLabelFromEnd(iso: string) {
  const d = new Date(iso + "T00:00:00Z");
  if (!Number.isFinite(d.getTime())) return iso;
  const month = d.getUTCMonth();
  const q = Math.floor(month / 3) + 1;
  return `Q${q} ${d.getUTCFullYear()}`;
}

function chartPeriodLabel(iso: string, annual: boolean) {
  const d = new Date(iso + "T00:00:00Z");
  return Number.isFinite(d.getTime())
    ? annual ? String(d.getUTCFullYear()) : quarterLabelFromEnd(iso)
    : iso;
}

export function formatValue(value: number, unit: Unit, decimals = 2, currency: ReportingCurrency = "USD", compactScale = false) {
  if (unit === "percent") return fmt(value, decimals) + "%";
  if (unit === "peopleBillions") return fmt(value, decimals) + "B";
  if (unit === "countBillions") return fmt(value, decimals) + "B";
  if (unit === "shareCount") {
    const magnitude = Math.abs(value);
    if (magnitude >= 1) return fmt(value, Math.min(decimals, 2)) + "B";
    if (magnitude >= 0.001) return fmt(value * 1_000, Math.min(decimals, 2)) + "M";
    return fmt(value * 1e9, 0);
  }
  if (unit === "units") return fmt(value, 0);
  if (compactScale && unit === "billions" && Math.abs(value) >= 1_000) {
    return (value < 0 ? "-" : "") + (CURRENCY_PREFIX[currency] ?? `${currency} `) + fmt(Math.abs(value) / 1_000, 2) + "T";
  }
  if (compactScale && unit === "billions" && Math.abs(value) > 0 && Math.abs(value) < 1) {
    const magnitude = Math.abs(value);
    const [scale, suffix] = magnitude >= 0.001 ? [1e3, "M"] : magnitude >= 0.000001 ? [1e6, "K"] : [1e9, ""];
    const amount = magnitude * Number(scale);
    const precision = Math.min(12, Math.max(2, 1 - Math.floor(Math.log10(amount))));
    return (value < 0 ? "-" : "") + (CURRENCY_PREFIX[currency] ?? `${currency} `) + fmt(amount, precision) + suffix;
  }
  return (value < 0 ? "-" : "") + (CURRENCY_PREFIX[currency] ?? `${currency} `)
    + fmt(Math.abs(value), decimals) + (unit === "billions" ? "B" : "");
}

export function metricAxis(values: number[]) {
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const span = high - low || 1;
  const targetStep = span / 5;
  const exponent = Math.floor(Math.log10(targetStep));
  const magnitude = 10 ** exponent;
  const multiplier = [1, 2, 2.5, 5, 10].find((size) => size >= targetStep / magnitude) ?? 10;
  const interval = multiplier * magnitude;
  const first = Math.floor(low / interval);
  const last = Math.ceil((high === low ? 1 : high) / interval);
  const roundedMin = first * interval;
  const roundedMax = last * interval;
  // Prefer a round edge when it closely matches the data, otherwise fit the edge to the bar.
  const min = low - roundedMin <= span * 0.02 ? roundedMin : low;
  const max = high === low ? 1 : roundedMax - high <= span * 0.02 ? roundedMax : high;
  const ticks = Array.from({ length: last - first + 1 }, (_, index) => (first + index) * interval)
    .filter((value) => value - min >= interval * 0.65 && max - value >= interval * 0.65);
  const decimals = Math.min(12, Math.max(0, -exponent + (multiplier === 2.5 ? 1 : multiplier === 10 ? -1 : 0)));
  return {
    min,
    max,
    ticks: [min, ...ticks, max],
    decimals,
  };
}

export function periodChange(values: number[], dates: string[], index: number, unit: Unit) {
  const latest = values.at(-1);
  const start = values[index];
  if (latest == null || start == null) return null;
  if (unit === "percent") return latest - start;
  const actualYears = (Date.parse(dates.at(-1) ?? "") - Date.parse(dates[index])) / (365.25 * DAY_MS);
  if (!(start > 0) || !(latest > 0) || !(actualYears > 0)) return null;
  return ((latest / start) ** (1 / actualYears) - 1) * 100;
}

function formatChange(value: number, unit: Unit) {
  return (value > 0 ? "+" : "") + fmt(value, 1) + (unit === "percent" ? " pts" : "%");
}

export function MetricChart({ label, values, dates, unit, currency, activeIndex, previewIndex, onPreview, onSelect, expanded = false, wide = false, compare = false, absoluteComparison = false, formatDateLabel, plotHeight = 220 }: {
  label: string;
  values: number[];
  dates: string[];
  unit: Unit;
  currency: ReportingCurrency;
  activeIndex: number;
  previewIndex: number | null;
  onPreview: (index: number | null) => void;
  onSelect: (index: number) => void;
  expanded?: boolean;
  wide?: boolean;
  plotHeight?: number;
  compare?: boolean;
  absoluteComparison?: boolean;
  formatDateLabel?: (date: string) => string;
}) {
  const [keyboardActive, setKeyboardActive] = useState(false);
  const [pointerFocused, setPointerFocused] = useState(false);
  const [comparison, setComparison] = useState<{ start: number; end: number; complete: boolean } | null>(null);
  const drag = useRef<{ pointerId: number; start: number; clientX: number; moved: boolean } | null>(null);
  const highlightedIndex = previewIndex ?? (keyboardActive ? activeIndex : null);
  const axis = metricAxis(values);
  const nativeCurrency = currency !== "USD" && currency !== "EUR";
  const axisLabels = axis.ticks.map((value) => formatValue(value, unit,
    Math.abs(value - Number(value.toFixed(axis.decimals))) < 1e-10 ? axis.decimals : Math.min(12, axis.decimals + 2),
    currency, nativeCurrency));
  // Leave room for the longest right-aligned label, including its currency prefix.
  const longestAxisLabel = Math.max(...axisLabels.map((label) => label.length));
  const svgRef = useRef<SVGSVGElement>(null);
  const [axisLabelWidth, setAxisLabelWidth] = useState<number | null>(null);
  const axisLabelKey = axisLabels.join("|");
  // Expanded charts have different label sizes on desktop and mobile.
  // Measure in SVG units so their gutter follows the visible labels.
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!expanded || !svg) return;
    let active = true;
    function measure() {
      if (!active || !svg) return;
      const widths = Array.from(svg.querySelectorAll<SVGTextElement>("[data-axis-label]"),
        node => node.getComputedTextLength());
      const width = Math.ceil(Math.max(0, ...widths));
      if (width > 0) setAxisLabelWidth(width);
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    void document.fonts.ready.then(measure);
    return () => { active = false; observer.disconnect(); };
  }, [expanded, axisLabelKey]);

  const left = expanded
    ? Math.max(15, (axisLabelWidth ?? 7.1 * longestAxisLabel) + 8)
    : Math.max(wide ? 26 : 32, 7 + (wide ? 5.3 : 7.1) * longestAxisLabel);
  const right = wide ? 582 : expanded ? 379 : 373;
  const top = 14;
  const bottom = plotHeight - 29;
  const step = (right - left) / Math.max(1, values.length);
  const yAt = (value: number) => bottom - (value - axis.min) / (axis.max - axis.min) * (bottom - top);
  const zero = yAt(0);
  const tickCount = expanded && values.length >= 7 ? 7 : Math.min(values.length, 4);
  const annual = isAnnualSeries(dates);
  const barCenter = (index: number) => left + (index + 0.4) * step;

  function indexAtPointer(event: PointerEvent<SVGSVGElement>) {
    const matrix = event.currentTarget.getScreenCTM();
    if (!matrix) return null;
    const local = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return Math.max(0, Math.min(values.length - 1, Math.floor((local.x - left) / step)));
  }

  function beginComparison(event: PointerEvent<SVGSVGElement>) {
    if (!compare || !event.isPrimary || event.button !== 0 || drag.current) return;
    if (!(event.target instanceof Element) || !event.target.classList.contains("fundamental-bar-target")) return;
    const start = indexAtPointer(event);
    if (start === null) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointerId: event.pointerId, start, clientX: event.clientX, moved: false };
    setComparison(null);
  }

  function moveComparison(event: PointerEvent<SVGSVGElement>) {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    if (!active.moved && Math.abs(event.clientX - active.clientX) < 4) return;
    if (!active.moved) onPreview(null);
    active.moved = true;
    const end = indexAtPointer(event);
    if (end !== null) {
      setComparison(current => current?.end === end ? current
        : end === active.start ? null : { start: active.start, end, complete: false });
    }
  }

  function finishComparison(event: PointerEvent<SVGSVGElement>) {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    drag.current = null;
    const end = indexAtPointer(event);
    if (end !== null && end !== active.start && (active.moved || Math.abs(event.clientX - active.clientX) >= 4)) {
      setComparison({ start: active.start, end, complete: true });
      onPreview(null);
    } else {
      setComparison(null);
      if (!active.moved) onSelect(active.start);
    }
  }

  function cancelComparison(event: PointerEvent<SVGSVGElement>) {
    if (drag.current?.pointerId !== event.pointerId) return;
    drag.current = null;
    setComparison(null);
    onPreview(null);
  }

  function browseQuarters(event: KeyboardEvent<SVGSVGElement>) {
    const last = values.length - 1;
    let next: number;
    if (event.key === "Escape" && comparison) {
      event.stopPropagation();
      event.preventDefault();
      setComparison(null);
      return;
    }
    switch (event.key) {
      case "ArrowLeft": next = Math.max(0, activeIndex - 1); break;
      case "ArrowRight": next = Math.min(last, activeIndex + 1); break;
      case "Home": next = 0; break;
      case "End": next = last; break;
      default: return;
    }
    event.preventDefault();
    setComparison(null);
    setKeyboardActive(true);
    onPreview(null);
    onSelect(next);
  }

  const chart = (
    <svg ref={svgRef} className={wide ? "fundamental-plot advanced-kpi-chart" : "fundamental-plot"}
      data-pointer-focus={wide && pointerFocused ? true : undefined}
      viewBox={`0 0 ${wide ? 600 : 384} ${plotHeight}`} role="group" tabIndex={0}
      aria-label={label + (annual ? " by year." : " by quarter.") + " Use the arrow keys to select a period."
        + (compare ? " Drag between bars to compare two periods." : "")}
      onKeyDown={event => {
        setPointerFocused(false);
        browseQuarters(event);
      }}
      onBlur={() => {
        setPointerFocused(false);
        setKeyboardActive(false);
      }}
      onPointerDown={event => {
        if (wide) setPointerFocused(true);
        beginComparison(event);
      }}
      onPointerMove={moveComparison} onPointerUp={finishComparison}
      onPointerCancel={cancelComparison} onLostPointerCapture={cancelComparison}>
      {axis.ticks.map((value, index) => {
        const y = yAt(value);
        return <g key={index}>
          <line x1={left} x2={right} y1={y} y2={y} />
          <text data-axis-label="" x={left - 5} y={y} textAnchor="end" dominantBaseline="middle">
            {axisLabels[index]}
          </text>
        </g>;
      })}
      {comparison && <rect className="fundamental-comparison-shade" aria-hidden="true"
        x={barCenter(Math.min(comparison.start, comparison.end))} y={top}
        width={Math.abs(comparison.end - comparison.start) * step} height={bottom - top} />}
      <g onPointerLeave={() => onPreview(null)}>
        {values.map((value, index) => {
          const y = yAt(value);
          const x = left + index * step;
          return (
            <g key={index} onPointerEnter={() => {
              if (drag.current || comparison) return;
              setKeyboardActive(false);
              onPreview(index);
            }} onClick={compare ? undefined : () => onSelect(index)}>
              <rect className="fundamental-bar" data-active={index === highlightedIndex || comparison?.start === index || comparison?.end === index}
                data-negative={value < 0 || undefined}
                style={{ "--bar-entry-delay": `${360 * index / Math.max(1, values.length - 1)}ms` } as CSSProperties}
                x={x} y={Math.min(y, zero)} width={step * 0.8} height={Math.abs(y - zero)} rx={Math.min(2, step / 4)} />
              <rect className="fundamental-bar-target" x={x} y={top} width={step} height={bottom - top} />
            </g>
          );
        })}
      </g>
      {comparison && [comparison.start, comparison.end].map(index => (
        <line key={index} className="fundamental-comparison-edge" aria-hidden="true"
          x1={barCenter(index)} x2={barCenter(index)} y1={top} y2={bottom} />
      ))}
      {Array.from({ length: tickCount }, (_, tick) => {
        const lastTick = tick === tickCount - 1;
        const index = Math.round(tick * (values.length - 1) / Math.max(1, tickCount - 1));
        const x = tickCount === 1 ? left + step * 0.4 : lastTick ? right : left + index * step;
        return <text key={tick} x={x} y={plotHeight - 10} data-extra-tick={tickCount === 7 && tick % 2 === 1}
          textAnchor={tickCount === 1 ? "middle" : tick === 0 ? "start" : lastTick ? "end" : "middle"}>
          {dates[index] ? (formatDateLabel?.(dates[index]) ?? chartPeriodLabel(dates[index], annual)) : ""}
        </text>;
      })}
    </svg>
  );
  if (!compare) return chart;

  const startValue = comparison ? values[comparison.start]! : 0;
  const difference = comparison ? values[comparison.end]! - startValue : 0;
  const change = !absoluteComparison && startValue !== 0
    ? formatChange(difference / Math.abs(startValue) * 100, "units")
    : unit === "percent" ? formatChange(difference, unit)
      : (difference > 0 ? "+" : "") + formatValue(difference, unit, 2, currency);
  return <div className="fundamental-comparable-chart">
    {chart}
    {comparison && <div className="fundamental-comparison-tip">
      <div role={comparison.complete ? "status" : undefined}>
        <strong className={difference > 0 ? "stock-positive" : difference < 0 ? "stock-negative" : undefined}>{change}</strong>
        <span>{chartPeriodLabel(dates[comparison.start]!, annual)} → {chartPeriodLabel(dates[comparison.end]!, annual)}</span>
      </div>
      {comparison.complete && <button type="button" aria-label="Clear chart comparison" onClick={() => setComparison(null)}>×</button>}
    </div>}
  </div>;
}

function MetricCard({ label, values, dates, unit, currency, sourceNote, shareBasis, estimatedEnds, missingUsd, unavailableMessage, historyRequirement, dataLoading, frequency, preliminaryEnd }: {
  label: string; values: number[]; dates: string[]; unit: Unit; currency: ReportingCurrency; sourceNote: string;
  preliminaryEnd?: string; shareBasis?: string; estimatedEnds?: string[]; missingUsd?: boolean; unavailableMessage?: string; historyRequirement?: string; dataLoading?: boolean; frequency?: CompanySnapshot["fundamentalFrequency"];
}) {
  const dialogId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [mounted, setMounted] = useState(false);
  const [selectedPeriod, setPeriod] = useState<Period | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [preview, setPreview] = useState<number | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);
  // Fiscal quarters can shift by a week across years.
  const ranges = availableChartRanges(dates, PERIODS, (years) => years * 12, 7, 7);
  const visibleRange = ranges.find(({ range }) => range === (selectedPeriod ?? DEFAULT_PERIOD)) ?? ranges.at(-1);
  const periodOptions: readonly Period[] = ranges.some(({ range }) => range === "MAX") ? [...PERIODS, "MAX"] : PERIODS;
  const period = visibleRange?.range;
  const start = visibleRange?.start ?? 0;
  const displayedValues = values.slice(start);
  const last = displayedValues.length - 1;
  const displayedDates = dates.slice(start);
  const selectedIndex = selected == null ? -1 : displayedDates.indexOf(selected);
  const activeIndex = Math.min(preview ?? (selectedIndex < 0 ? last : selectedIndex), last);
  const annual = frequency ? frequency === "annual" : isAnnualSeries(dates);
  const periodName = annual ? "Annual" : "Quarterly";
  const activeDate = displayedDates[activeIndex];
  const preliminary = Boolean(preliminaryEnd && activeDate === preliminaryEnd);
  const quarter = activeDate ? chartPeriodLabel(activeDate, annual) : null;
  const title = label.replace(/^TTM\s+/, "");
  const releaseLabel = title === "Shares Outstanding" ? "Quarter average" : title === "Free Cash Flow Yield" ? "Est. · avg. shares" : "Preliminary";
  const isTtm = label !== title;
  const rangeLabel = unit === "percent" ? "Change in percentage points" : "Compound annual growth";
  const estimated = estimatedEnds?.includes(displayedDates[activeIndex]);

  function selectPeriod(next: Period) {
    if (next === period) return;
    setPeriod(next);
    setPreview(null);
    setSelected(null);
  }

  if (dataLoading) return <FundamentalCardSkeleton label={title} />;

  if (!visibleRange || displayedValues.length < 2) {
    const hasValue = last === 0 && Boolean(quarter);
    const status = unavailableMessage ? "Chart data" : missingUsd ? "USD history unavailable"
      : hasValue ? "One period available" : "Limited history";
    const explanation = unavailableMessage ?? (missingUsd
      ? "Historical currency conversions are unavailable for this metric. Switch to the reported currency to view its history."
      : historyRequirement ?? "This chart needs at least two comparable periods of reported data.");
    return (
      <article className="panel fundamental-card fundamental-card-empty">
        <header className="fundamental-card-header">
          <div>
            <h3>{title}</h3>
            <p>{hasValue ? quarter + (isTtm ? " · TTM" : "") + (preliminary ? " · " + releaseLabel : "") : sourceNote}</p>
            {hasValue && <strong className="fundamental-value">{formatValue(displayedValues[0], unit, 2, currency)}</strong>}
          </div>
        </header>
        <div className="fundamental-empty-note" role={unavailableMessage ? "status" : undefined}>
          <div className="fundamental-empty-icon" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 4v16h16M8 15v-3m4 3V9m4 6V6" />
            </svg>
          </div>
          <div>
            <strong>{status}</strong>
            <p>{explanation}</p>
          </div>
        </div>
      </article>
    );
  }

  function chart(isExpanded: boolean) {
    return <MetricChart key={period} label={label} values={displayedValues} dates={displayedDates} unit={unit} currency={currency}
      activeIndex={activeIndex} previewIndex={preview} onPreview={setPreview}
      onSelect={(index) => setSelected(displayedDates[index] ?? null)} expanded={isExpanded} compare />;
  }

  const headline = (estimated ? "≈" : "") + formatValue(displayedValues[activeIndex], unit, 2, currency);

  const periodControls = (
      <div className="fundamental-ranges" data-count={periodOptions.length}
        data-index={periodOptions.indexOf(visibleRange.range)}
        role="group" aria-label={label + " chart period"}>
        {periodOptions.map((range) => {
          const available = ranges.find((item) => item.range === range);
          const change = available ? periodChange(values, dates, available.start, unit) : null;
          return <button key={range} type="button" aria-pressed={range === period} disabled={!available}
            data-tooltip={available ? undefined : "Not enough history for this range"}
            onClick={() => selectPeriod(range)}>
            <span>{range === "MAX" ? range : `${range}Y`}</span>
            <strong
              className={change == null ? undefined : change < 0 ? "chg-dn" : "chg-up"}
              data-tooltip={unit === "percent" && change != null
                ? `${change > 0 ? "+" : ""}${fmt(change, 1)} percentage points`
                : undefined}
            >
              {change == null ? "—" : formatChange(change, unit)}
            </strong>
          </button>;
        })}
      </div>
  );

  return (
    <article className="panel fundamental-card">
      <header className="fundamental-card-header">
        <div><h3>{title}</h3><p>{quarter ?? sourceNote} · {isTtm ? "TTM" : periodName}{shareBasis && ` · ${shareBasis}`}{preliminary && " · " + releaseLabel}</p></div>
        <button type="button" className="fundamental-chart-action" aria-haspopup="dialog"
          aria-controls={dialogId} aria-label={"Expand " + title + " chart"}
          onClick={() => {
            if (document.querySelector(".walkthrough-layer")) {
              dialogRef.current?.show();
            } else {
              dialogRef.current?.showModal();
            }
            setPreview(null);
            setExpanded(true);
          }}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5M4 4l5 5m11-5l-5 5m5 11-5-5M4 20l5-5" />
          </svg>
        </button>
      </header>
      <strong className="fundamental-value" data-tooltip={estimated ? "Estimated using historical exchange rates" : undefined}>{headline}</strong>
      {chart(false)}
      <p className="fundamental-range-label">{rangeLabel}</p>
      {periodControls}

      {mounted && createPortal(
        <dialog id={dialogId} ref={dialogRef} className="fundamental-dialog" aria-labelledby={dialogId + "-title"}
          onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
          onClose={() => { setExpanded(false); setPreview(null); }}>
          <div className="fundamental-dialog-content">
            <header className="fundamental-card-header">
              <div>
                <h2 id={dialogId + "-title"}>{periodName} {label}</h2>
                <p>{isTtm ? "Trailing 12 months" : annual ? "Reported annually" : "Reported by quarter"}{shareBasis && ` · ${shareBasis}`}</p>
              </div>
              <button type="button" className="fundamental-chart-action" aria-label={"Close " + title + " chart"}
                onClick={() => dialogRef.current?.close()}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
                  strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
              </button>
            </header>
            {expanded && <>
              <div className="fundamental-dialog-value">
                {quarter && <span>{quarter}{preliminary && " · " + releaseLabel}</span>}
                <strong className="fundamental-value" data-tooltip={estimated ? "Estimated using historical exchange rates" : undefined}>{headline}</strong>
              </div>
              <div className="fundamental-dialog-chart">{chart(true)}</div>
              <div className="fundamental-dialog-footer">
                <p className="fundamental-range-label">{rangeLabel}</p>
                {periodControls}
              </div>
            </>}
          </div>
        </dialog>,
        document.body,
      )}
    </article>
  );
}

export function FundamentalSummary({ ticker }: { ticker: string }) {
  const { snapshot, loading } = useCompanySnapshot(ticker);
  const s = snapshot?.sources.fundamentals === "edgar" ? snapshot : null;
  const items = [
    { label: "TTM Revenue", value: s?.revBillions, unit: "billions" as const },
    { label: s?.fundamentalEpsBasis === "basic" ? "TTM Basic EPS" : "TTM Diluted EPS", value: s?.fundamentalEpsTtm ?? s?.epsTtm, unit: "perShare" as const },
    { label: "TTM Operating Income", value: s?.opincBillions, unit: "billions" as const },
  ];

  return (
    <dl className="panel fundamental-summary" aria-label="Fundamentals summary">
      {items.map(({ label, value, unit }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{loading && value == null ? "…" : value == null ? "Data unavailable" : formatValue(value, unit, 2, s?.reportingCurrency)}</dd>
        </div>
      ))}
    </dl>
  );
}


export function Fundamentals({ ticker, snapshot, loading, showUsd = false, quarterlyView = false, ratioState }: {
  ticker: string;
  snapshot: CompanySnapshot | null;
  loading: boolean;
  showUsd?: boolean;
  ratioState: FundamentalRatioState;
  quarterlyView?: boolean;
}) {
  const localCurrency = snapshot?.reportingCurrency ?? "USD";
  const reportedPeriods = snapshot?.fundamentalFrequency;
  const quarterly = quarterlyView && !reportedPeriods && Boolean(snapshot?.quarterlyFundamentals);
  const prefix = reportedPeriods || quarterly ? "" : "TTM ";
  const { data: ratios, loading: ratiosLoading } = ratioState;
  const formalEnd = snapshot?.quarterlyFundamentals?.revenue.ends.at(-1)
    ?? snapshot?.filingDates?.revenue.at(-1) ?? "";
  const storedQuarterly = snapshot?.projectedFundamentals?.quarterly_currency === localCurrency
    ? snapshot.projectedFundamentals.quarterly_charts : null;
  const fallbackQuarterly = useFundamentalRatios(ticker, quarterly && !storedQuarterly, localCurrency, formalEnd);
  const quarterlyRatios = storedQuarterly ? { data: storedQuarterly, loading: false } : fallbackQuarterly;
  const preliminary = snapshot?.preliminaryEarnings;
  if (loading && !snapshot) return <FundamentalLoading />;
  if (snapshot?.sources.fundamentals !== "edgar") return <p className="panel">Data unavailable. No fundamental filings for {ticker}.</p>;
  const isUsdView = showUsd && localCurrency !== "USD" && !reportedPeriods;
  const usd = isUsdView
    ? quarterly ? snapshot.usdQuarterlyFundamentals : snapshot.usdFundamentals
    : undefined;
  const singleQuarter = quarterly ? snapshot.quarterlyFundamentals : undefined;
  const currency = isUsdView ? "USD" : localCurrency;
  const dates = snapshot.filingDates;
  function ratioMetric(label: string, key: keyof RatioMetrics, formula: string, historyRequirement: string) {
    const view = quarterly && key !== "roic" ? quarterlyRatios : ratioState;
    const storedSeries = view.data?.[key];
    const series = ticker === "UBER" && key === "grossMargin" && !storedSeries?.ends.length
      ? (quarterly ? uberMargins.quarterly : uberMargins.ttm) : storedSeries;
    let next: number | undefined;
    if (series && preliminary && preliminary.currency === localCurrency && preliminary.revenue > 0
      && (series.ends.at(-1) ?? "") < preliminary.periodEnd && (key === "grossMargin" || key === "capexIntensity")) {
      const amount = key === "grossMargin" ? preliminary.grossProfit : preliminary.capex;
      const sales = snapshot?.quarterlyFundamentals?.revenue;
      const prior = storedQuarterly?.[key];
      if (quarterly && amount != null) next = amount / preliminary.revenue * 100;
      else if (!quarterly && key === "grossMargin" && preliminary.annualGrossMargin != null) next = preliminary.annualGrossMargin;
      else if (!quarterly && amount != null && sales && prior && sales.ends.length >= 3) {
        const ends = [...sales.ends.slice(-3), preliminary.periodEnd];
        const indexes = ends.slice(0, 3).map(end => prior.ends.indexOf(end));
        if (indexes.every(i => i >= 0) && ends.slice(1).every((end, i) =>
          isFiscalQuarterGap((Date.parse(end) - Date.parse(ends[i])) / DAY_MS))) {
          const revenues = sales.values.slice(-3);
          const total = revenues.reduce((sum, v) => sum + v, preliminary.revenue / 1e9);
          next = revenues.reduce((sum, v, i) => sum + v * prior.values[indexes[i]], amount / 1e9 * 100) / total;
        }
      }
    }
    if (preliminary && preliminary.currency === localCurrency && series && (series.ends.at(-1) ?? "") < preliminary.periodEnd) {
      if (key === "roic") next = preliminary.annualRoic;
      if (key === "fcfYield" && preliminary.periodClose && preliminary.averageBasicShares && preliminary.averageBasicShares > 0) {
        const cash = monetaryMetric(prefix + "Free Cash Flow", "fcf", snapshot?.fcfHistory ?? [], "billions");
        const value = cash.values.at(-1);
        if (cash.dates.at(-1) === preliminary.periodEnd && value != null) {
          next = value * 1e9 / (preliminary.periodClose * preliminary.averageBasicShares) * 100;
        }
      }
    }
    const append = preliminary && series && next != null && Number.isFinite(next);
    return {
      label,
      dates: append ? [...series.ends, preliminary.periodEnd] : series?.ends ?? [],
      values: append && next != null ? [...series.values, next] : series?.values ?? [],
      preliminaryEnd: append ? preliminary.periodEnd : undefined,
      unit: "percent" as const,
      currency: localCurrency,
      sourceNote: formula,
      historyRequirement: key === "roic" ? "The company's latest reported figures don't support a reliable calculation of ROIC." : historyRequirement,
      dataLoading: view.loading,
      unavailableMessage: !view.loading && !view.data ? "Filing data could not be loaded. Try refreshing the page." : undefined,
    };
  }

  function monetaryMetric(label: string, key: "revenue" | "operatingIncome" | "eps" | "fcf", local: number[], unit: Unit) {
    const reported = singleQuarter?.[key];
    const base = {
      label, unit, currency,
      values: isUsdView ? usd?.[key].values ?? [] : reported?.values ?? local,
      dates: isUsdView ? usd?.[key].ends ?? [] : reported?.ends ?? (key === "eps" ? snapshot?.fundamentalEpsDates : undefined) ?? dates?.[key] ?? [],
      sourceNote: isUsdView ? "SEC filings · historical FX" : "SEC filings",
      missingUsd: isUsdView && (reported?.values ?? local).length >= 2,
    };
    if (!preliminary || isUsdView || preliminary.currency !== currency || reportedPeriods === "annual"
      || (base.dates.at(-1) ?? "") >= preliminary.periodEnd) return base;
    const value = key === "revenue" ? preliminary.revenue / 1e9
      : key === "operatingIncome" ? preliminary.operatingIncome !== undefined ? preliminary.operatingIncome / 1e9 : undefined
      : key === "fcf" ? preliminary.fcf !== undefined ? preliminary.fcf / 1e9 : undefined
      : snapshot?.fundamentalEpsBasis === "diluted" && !snapshot.fundamentalEpsShareBasis ? preliminary.dilutedEps : undefined;
    if (value === undefined) return base;
    let nextValue = value;
    if (!quarterly && reportedPeriods !== "quarterly") {
      const prior = snapshot?.quarterlyFundamentals?.[key];
      if (!prior || prior.values.length < 3 || base.values.length === 0) return base;
      const ends = [...prior.ends.slice(-3), preliminary.periodEnd];
      if (ends.length !== 4 || !ends.slice(1).every((end, i) =>
        isFiscalQuarterGap((Date.parse(end) - Date.parse(ends[i])) / DAY_MS))) return base;
      nextValue += prior.values.slice(-3).reduce((sum, value) => sum + value, 0);
    }
    return { ...base, values: [...base.values, nextValue], dates: [...base.dates, preliminary.periodEnd],
      preliminaryEnd: preliminary.periodEnd };
  }

  const shares = ratios?.sharesOutstanding;
  const average = preliminary?.averageBasicShares;
  const appendAverage = preliminary && shares && average && average > 0 && !snapshot.fundamentalEpsShareBasis
    && (shares.ends.at(-1) ?? "") < preliminary.periodEnd;
  const metrics = [
    monetaryMetric(prefix + "Revenue", "revenue", snapshot.revenueHistory, "billions"),
    {
      ...monetaryMetric(prefix + (snapshot.fundamentalEpsBasis === "basic" ? "Basic EPS" : "Diluted EPS"), "eps", snapshot.fundamentalEpsHistory ?? snapshot.epsHistory, "perShare"),
      shareBasis: snapshot.fundamentalEpsShareBasis ?? (usd?.epsPerAdr ? "per ADR" : ticker === "TSM" ? "per ordinary share" : undefined),
      estimatedEnds: usd?.estimatedEpsEnds,
      sourceNote: !quarterly && !isUsdView && snapshot.recoveredEpsEnds?.length
        ? "SEC filings · Includes trailing EPS derived from annual and interim reports."
        : snapshot.fundamentalEpsBasis === "basic" ? "SEC filings · basic EPS fallback" : usd?.epsPerAdr ? "SEC filings · reported ADR EPS where available" : isUsdView ? "SEC filings · historical FX" : "SEC filings",
    },
    monetaryMetric(prefix + "Free Cash Flow", "fcf", snapshot.fcfHistory, "billions"),
    {
      label: "Shares Outstanding",
      shareBasis: "split adjusted",
      unit: "shareCount" as const,
      currency: localCurrency,
      dates: appendAverage ? [...shares.ends, preliminary.periodEnd] : shares?.ends ?? [],
      values: appendAverage ? [...shares.values, average / 1e9] : shares?.values ?? [],
      preliminaryEnd: appendAverage ? preliminary.periodEnd : undefined,
      sourceNote: "Split-adjusted reported share counts. Uses a nearby filing count when the fiscal period-end count is unavailable.",
      dataLoading: ratiosLoading,
      unavailableMessage: !ratiosLoading && !ratios ? "Share counts could not be loaded. Try refreshing the page." : undefined,
      historyRequirement: "This chart needs at least two periods with share counts that can be adjusted for splits.",
    },
    ratioMetric(prefix + "Capex Intensity", "capexIntensity", "Capital expenditures ÷ revenue",
      "This chart needs at least two periods with both capital spending and revenue."),
    ratioMetric(prefix + "Free Cash Flow Yield", "fcfYield", "Free cash flow divided by fiscal period-end market cap. Uses weighted average shares when period-end shares are unavailable.",
      "This chart needs at least two periods with free cash flow and enough price and share data to calculate market cap."),
    ratioMetric(prefix + "Gross Margin", "grossMargin", ["CTSH", "DASH", "EFX", "GDDY", "IONQ", "IQV", "IRM", "LIN", "UBER"].includes(ticker)
      ? "Revenue minus cost of revenue, divided by revenue. Reported cost of revenue excludes depreciation and amortization."
      : "Gross profit divided by revenue",
      "This chart needs at least two periods with revenue and either gross profit or cost of revenue."),
    ratioMetric((reportedPeriods === "annual" ? "" : "TTM ") + "ROIC", "roic",
      "After-tax operating income divided by average invested capital. Reserves up to 2% of sales as operating cash for nonfinancial firms and smooths unusual tax rates using prior periods. Operating losses are shown without assuming a tax benefit. Uses estimated EBIT when operating income is unreported.",
      "This chart needs at least two periods with enough earnings and balance sheet data to calculate ROIC."),
    ...([
      ["roe", "Return on Equity", "Net income divided by average parent equity for financial companies."],
      ["roa", "Return on Assets", "Net income divided by average assets for financial companies."],
    ] as const).flatMap(([key,title,description]) => {
      const series = ratioState.data?.capitalMetrics?.[key];
      if (!series || series.ends.length < 2 || series.ends.at(-1) !== formalEnd) return [];
      return [{ ...ratioMetric((reportedPeriods === "annual" ? "" : "TTM ") + title, "roic", description, ""),
        dates: series.ends, values: series.values, preliminaryEnd: undefined }];
    }),
    monetaryMetric(prefix + "Operating Income", "operatingIncome", snapshot.operatingIncomeHistory, "billions"),
  ];

  const annual = reportedPeriods === "annual";
  const reports: Record<string, { annual: boolean; end: string; currency: ReportingCurrency;
    series: { label: string; dates: string[]; values: number[]; perShare: boolean }[] }> = require("../data/sec-reported-charts.json");
  const report = reports[ticker];
  const latest = [
    formalEnd, ...Object.values(snapshot.filingDates ?? {}).map(series => series.at(-1) ?? ""),
    annual ? "" : preliminary?.periodEnd ?? "",
  ].sort().at(-1) ?? "";
  const showReport = report && report.end > formalEnd;
  const cards = metrics.map(metric => {
    // A press release may omit cash flows and other filing-only inputs.
    // Keep the last formal chart, with its actual date, until the filing arrives.
    const through = preliminary && latest === preliminary.periodEnd && !metric.dates.includes(latest)
      && formalEnd && formalEnd < latest ? formalEnd : latest;
    const history = currentFundamentalHistory(metric.dates, metric.values, through, annual);
    if (showReport && !history.dates.length) return null;
    const reason = metric.dates.length && !history.dates.length
      ? metric.dates.includes(through)
        ? "This chart needs two consecutive reports, including the latest one."
        : "The company's latest reported figures don't support a reliable calculation of this metric."
      : undefined;
    return <MetricCard key={metric.label} {...metric} {...history}
      unavailableMessage={("unavailableMessage" in metric && metric.unavailableMessage) || reason}
      frequency={quarterly ? "quarterly" : reportedPeriods} />;
  });
  return (
    <>
      {showReport && <>
        <p className="fundamental-report-caption">
          {ticker === "NEE.PN" ? "NextEra Energy issuer financials" : "SEC filings"} &middot; {report.annual ? "Annual" : "Quarterly"} &middot; {report.currency} &middot; Through {report.end}
        </p>
        <div className="fundamental-grid">
          {report.series.map(item => <MetricCard key={item.label} {...item}
            frequency={report.annual ? "annual" : "quarterly"} currency={report.currency}
            unit={item.perShare ? "perShare" : "billions"} sourceNote="SEC filings"
            shareBasis={item.perShare ? "per reported share" : undefined} />)}
        </div>
        {cards.some(Boolean) && <p className="fundamental-report-caption">Earlier filing history{formalEnd && " \u00b7 Through " + formalEnd}</p>}
      </>}
      {cards.some(Boolean) && <div className="fundamental-grid">{cards}</div>}
    </>
  );
}

// Keep export for any leftover imports of quarter helpers in other files.
export { quarterLabelFromEnd };



