"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { availableChartRanges } from "@/components/ChartRangeControl";
import type { CompanySnapshot } from "@/lib/companyData";
import type { loadFundamentalRatios, ReportingCurrency } from "@/lib/edgar";
import { DAY_MS } from "@/lib/fiscalQuarter";
import { fmt } from "@/lib/market";
import { useCompanySnapshot } from "@/lib/useCompanyData";

const PERIODS = [1, 2, 5, 10, 15] as const;
type Period = (typeof PERIODS)[number] | "MAX";
type Unit = "billions" | "perShare" | "percent" | "peopleBillions" | "units" | "countBillions";
type RatioMetrics = Awaited<ReturnType<typeof loadFundamentalRatios>>;
type Ratios = RatioMetrics;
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

function isAnnualSeries(dates: string[]) {
  if (dates.length < 2) return false;
  const gaps = dates.slice(1).map((date, index) => Date.parse(date) - Date.parse(dates[index]!));
  return gaps.filter((gap) => gap >= 300 * DAY_MS).length / gaps.length >= 0.7;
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
  if (unit === "units") return fmt(value, 0);
  if (compactScale && unit === "billions" && Math.abs(value) >= 1_000) {
    return (value < 0 ? "-" : "") + (CURRENCY_PREFIX[currency] ?? `${currency} `) + fmt(Math.abs(value) / 1_000, 2) + "T";
  }
  return (value < 0 ? "-" : "") + (CURRENCY_PREFIX[currency] ?? `${currency} `)
    + fmt(Math.abs(value), decimals) + (unit === "billions" ? "B" : "");
}

function metricAxis(values: number[]) {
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

function periodChange(values: number[], dates: string[], index: number, unit: Unit) {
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

export function MetricChart({ label, values, dates, unit, currency, activeIndex, previewIndex, onPreview, onSelect, expanded = false, wide = false }: {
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
}) {
  const [keyboardActive, setKeyboardActive] = useState(false);
  const highlightedIndex = previewIndex ?? (keyboardActive ? activeIndex : null);
  const axis = metricAxis(values);
  const nativeCurrency = currency !== "USD" && currency !== "EUR";
  const axisLabels = axis.ticks.map((value) => formatValue(value, unit,
    Math.abs(value - Number(value.toFixed(axis.decimals))) < 1e-10 ? axis.decimals : Math.min(12, axis.decimals + 2),
    currency, nativeCurrency));
  // Leave room for the longest right-aligned label, including its currency prefix.
  const longestAxisLabel = Math.max(...axisLabels.map((label) => label.length));
  const left = Math.max(wide ? 26 : 32, 7 + (wide ? 5.3 : 7.1) * longestAxisLabel);
  const right = wide ? 582 : 373;
  const top = 14;
  const bottom = 191;
  const step = (right - left) / Math.max(1, values.length);
  const yAt = (value: number) => bottom - (value - axis.min) / (axis.max - axis.min) * (bottom - top);
  const zero = yAt(0);
  const tickCount = expanded && values.length >= 7 ? 7 : Math.min(values.length, 4);
  const annual = isAnnualSeries(dates);

  function browseQuarters(event: KeyboardEvent<SVGSVGElement>) {
    const last = values.length - 1;
    let next: number;
    switch (event.key) {
      case "ArrowLeft": next = Math.max(0, activeIndex - 1); break;
      case "ArrowRight": next = Math.min(last, activeIndex + 1); break;
      case "Home": next = 0; break;
      case "End": next = last; break;
      default: return;
    }
    event.preventDefault();
    setKeyboardActive(true);
    onPreview(null);
    onSelect(next);
  }

  return (
    <svg className={wide ? "fundamental-plot advanced-kpi-chart" : "fundamental-plot"}
      viewBox={wide ? "0 0 600 220" : "0 0 384 220"} role="group" tabIndex={0}
      aria-label={label + (annual ? " by year." : " by quarter.") + " Use the arrow keys to select a period."}
      onKeyDown={browseQuarters} onBlur={() => setKeyboardActive(false)}>
      {axis.ticks.map((value, index) => {
        const y = yAt(value);
        return <g key={index}>
          <line x1={left} x2={right} y1={y} y2={y} />
          <text x={left - 5} y={y} textAnchor="end" dominantBaseline="middle">
            {axisLabels[index]}
          </text>
        </g>;
      })}
      <g onPointerLeave={() => onPreview(null)}>
        {values.map((value, index) => {
          const y = yAt(value);
          const x = left + index * step;
          return (
            <g key={index} onPointerEnter={() => { setKeyboardActive(false); onPreview(index); }} onClick={() => onSelect(index)}>
              <rect className="fundamental-bar" data-active={index === highlightedIndex}
                data-negative={value < 0 || undefined}
                style={{ "--bar-entry-delay": `${360 * index / Math.max(1, values.length - 1)}ms` } as CSSProperties}
                x={x} y={Math.min(y, zero)} width={step * 0.8} height={Math.abs(y - zero)} rx={Math.min(2, step / 4)} />
              <rect className="fundamental-bar-target" x={x} y={top} width={step} height={bottom - top} />
            </g>
          );
        })}
      </g>
      {Array.from({ length: tickCount }, (_, tick) => {
        const lastTick = tick === tickCount - 1;
        const index = Math.round(tick * (values.length - 1) / Math.max(1, tickCount - 1));
        const x = tickCount === 1 ? left + step * 0.4 : lastTick ? right : left + index * step;
        return <text key={tick} x={x} y={210} data-extra-tick={tickCount === 7 && tick % 2 === 1}
          textAnchor={tickCount === 1 ? "middle" : tick === 0 ? "start" : lastTick ? "end" : "middle"}>
          {dates[index] ? chartPeriodLabel(dates[index], annual) : ""}
        </text>;
      })}
    </svg>
  );
}

function MetricCard({ label, values, dates, unit, currency, sourceNote, shareBasis, estimatedEnds, missingUsd, unavailableMessage, frequency }: {
  label: string; values: number[]; dates: string[]; unit: Unit; currency: ReportingCurrency; sourceNote: string;
  shareBasis?: string; estimatedEnds?: string[]; missingUsd?: boolean; unavailableMessage?: string; frequency?: CompanySnapshot["fundamentalFrequency"];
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
  const visibleRange = ranges.find(({ range }) => range === selectedPeriod) ?? ranges.at(-1);
  const period = visibleRange?.range;
  const start = visibleRange?.start ?? 0;
  const displayedValues = values.slice(start);
  const last = displayedValues.length - 1;
  const displayedDates = dates.slice(start);
  const selectedIndex = selected == null ? -1 : displayedDates.indexOf(selected);
  const activeIndex = Math.min(preview ?? (selectedIndex < 0 ? last : selectedIndex), last);
  const annual = frequency ? frequency === "annual" : isAnnualSeries(dates);
  const quarter = displayedDates[activeIndex] ? chartPeriodLabel(displayedDates[activeIndex], annual) : null;
  const periodName = annual ? "Annual" : "Quarterly";
  const title = label.replace(/^TTM\s+/, "");
  const isTtm = label !== title;
  const rangeLabel = unit === "percent" ? "Change in percentage points" : "Compound annual growth";
  const estimated = estimatedEnds?.includes(displayedDates[activeIndex]);

  function selectPeriod(next: Period) {
    if (next === period) return;
    setPeriod(next);
    setPreview(null);
    setSelected(null);
  }

  if (!visibleRange || displayedValues.length < 2) {
    return (
      <article className="panel fundamental-card">
        <header className="fundamental-card-header">
          <div><h3>{label.replace(/^TTM\s+/, "")}</h3><p>{sourceNote}</p></div>
        </header>
        <p className="fundamental-range-label" role={unavailableMessage ? "status" : undefined}>
          {unavailableMessage ?? (missingUsd ? "USD history unavailable for this metric." : "Not enough filing history yet.")}
        </p>
      </article>
    );
  }

  function chart(isExpanded: boolean) {
    return <MetricChart label={label} values={displayedValues} dates={displayedDates} unit={unit} currency={currency}
      activeIndex={activeIndex} previewIndex={preview} onPreview={setPreview}
      onSelect={(index) => setSelected(displayedDates[index] ?? null)} expanded={isExpanded} />;
  }

  const headline = (estimated ? "≈" : "") + formatValue(displayedValues[activeIndex], unit, 2, currency);

  const periodControls = (
      <div className="fundamental-ranges" data-count={ranges.length}
        data-index={ranges.findIndex(({ range }) => range === period)}
        role="group" aria-label={label + " chart period"}>
        {ranges.map(({ range, start }) => {
          const change = periodChange(values, dates, start, unit);
          return <button key={range} type="button" aria-pressed={range === period} onClick={() => selectPeriod(range)}>
            <span>{range === "MAX" ? range : `${range}Y`}</span>
            <strong
              className={change == null ? undefined : change < 0 ? "chg-dn" : "chg-up"}
              title={unit === "percent" && change != null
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
        <div><h3>{title}</h3><p>{quarter ?? sourceNote} · {isTtm ? "TTM" : periodName}{shareBasis && ` · ${shareBasis}`}</p></div>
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
      <strong className="fundamental-value" title={estimated ? "Estimated using historical exchange rates" : undefined}>{headline}</strong>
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
                <p>{isTtm ? "Trailing 12 months" : annual ? "Reported annually" : "Reported by quarter"} · {sourceNote}{shareBasis && ` · ${shareBasis}`}</p>
              </div>
              <button type="button" className="fundamental-chart-action" aria-label={"Close " + title + " chart"}
                onClick={() => dialogRef.current?.close()}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
                  strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
              </button>
            </header>
            {expanded && <>
              <div className="fundamental-dialog-value">
                {quarter && <span>{quarter}</span>}
                <strong className="fundamental-value" title={estimated ? "Estimated using historical exchange rates" : undefined}>{headline}</strong>
              </div>
              {chart(true)}
              <p className="fundamental-range-label">{rangeLabel}</p>
              {periodControls}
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

export function Fundamentals({ ticker, snapshot, loading, showUsd = false, active = true }: {
  ticker: string;
  snapshot: CompanySnapshot | null;
  loading: boolean;
  showUsd?: boolean;
  active?: boolean;
}) {
  const localCurrency = snapshot?.reportingCurrency ?? "USD";
  const annual = snapshot?.fundamentalFrequency === "annual";
  const reportedPeriods = snapshot?.fundamentalFrequency;
  const prefix = reportedPeriods ? "" : "TTM ";
  const ratiosUrl = snapshot?.ticker === ticker && snapshot.sources.fundamentals === "edgar" && reportedPeriods !== "quarterly"
    ? `/api/stock/${encodeURIComponent(ticker)}/fundamental-ratios?currency=${localCurrency}${annual ? "&frequency=annual" : ""}`
    : null;
  const [ratioResult, setRatioResult] = useState<{ url: string; data: Ratios | null } | null>(null);
  const ratiosLoaded = ratiosUrl === null || ratioResult?.url === ratiosUrl;
  useEffect(() => {
    if (!active || !ratiosUrl || ratiosLoaded) return;
    const controller = new AbortController();
    async function load(url: string) {
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error("Filing data unavailable");
        const data = await response.json() as Ratios;
        if (!controller.signal.aborted) setRatioResult({ url, data });
      } catch {
        if (!controller.signal.aborted) setRatioResult({ url, data: null });
      }
    }
    void load(ratiosUrl);
    return () => controller.abort();
  }, [active, ratiosUrl, ratiosLoaded]);

  if (loading && !snapshot) return <p className="panel" role="status">Loading quarterly filings…</p>;
  if (snapshot?.sources.fundamentals !== "edgar") return <p className="panel">Data unavailable. No fundamental filings for {ticker}.</p>;
  const isUsdView = showUsd && localCurrency !== "USD" && !reportedPeriods;
  const usd = isUsdView ? snapshot.usdFundamentals : undefined;
  const currency = isUsdView ? "USD" : localCurrency;
  const dates = snapshot.filingDates;
  const ratios = ratiosLoaded ? ratioResult?.data : null;
  function ratioMetric(label: string, key: keyof RatioMetrics, formula: string) {
    return {
      label,
      dates: ratios?.[key].ends ?? [],
      values: ratios?.[key].values ?? [],
      unit: "percent" as const,
      currency: localCurrency,
      sourceNote: formula,
      unavailableMessage: !ratiosLoaded ? "Loading filing data…" : ratios ? undefined : "Filing data unavailable.",
    };
  }

  function monetaryMetric(label: string, key: "revenue" | "operatingIncome" | "eps" | "fcf", local: number[], unit: Unit) {
    return {
      label, unit, currency,
      values: isUsdView ? usd?.[key].values ?? [] : local,
      dates: isUsdView ? usd?.[key].ends ?? [] : dates?.[key] ?? [],
      sourceNote: isUsdView ? "SEC filings · historical FX" : "SEC filings",
      missingUsd: isUsdView && local.length >= 2,
    };
  }

  const metrics = [
    monetaryMetric(prefix + "Revenue", "revenue", snapshot.revenueHistory, "billions"),
    {
      ...monetaryMetric(prefix + (snapshot.fundamentalEpsBasis === "basic" ? "Basic EPS" : "Diluted EPS"), "eps", snapshot.fundamentalEpsHistory ?? snapshot.epsHistory, "perShare"),
      shareBasis: snapshot.fundamentalEpsShareBasis ?? (usd?.epsPerAdr ? "per ADR" : ticker === "TSM" ? "per ordinary share" : undefined),
      estimatedEnds: usd?.estimatedEpsEnds,
      sourceNote: snapshot.fundamentalEpsBasis === "basic" ? "SEC filings · basic EPS fallback" : usd?.epsPerAdr ? "SEC filings · reported ADR EPS where available" : isUsdView ? "SEC filings · historical FX" : "SEC filings",
      // A basic-series fallback can have a different coverage window than diluted EPS.
      dates: isUsdView ? usd?.eps.ends ?? [] : snapshot.fundamentalEpsDates ?? dates?.eps ?? [],
    },
    monetaryMetric(prefix + "Free Cash Flow", "fcf", snapshot.fcfHistory, "billions"),
    ratioMetric(prefix + "Profit Margin", "profitMargin", "Net income ÷ revenue"),
    ratioMetric(prefix + "Capex Intensity", "capexIntensity", "Capital expenditures ÷ revenue"),
    monetaryMetric(prefix + "Operating Income", "operatingIncome", snapshot.operatingIncomeHistory, "billions"),
  ];

  return (
    <div className="fundamental-grid">
      {metrics.map((metric) => (
        <MetricCard key={metric.label} {...metric} frequency={reportedPeriods} />
      ))}
    </div>
  );
}

// Keep export for any leftover imports of quarter helpers in other files.
export { quarterLabelFromEnd };
