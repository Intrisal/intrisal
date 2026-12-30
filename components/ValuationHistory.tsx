"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { FAIR_VALUE_PERCENT, displayComparison, hasMedianCoverage, valuationColors, type DisplayDay, type DisplayMetric } from "@/lib/displayValuation";
import { ChartReveal } from "@/components/ChartReveal";
import { ChartRangeControl, monthsBefore, valuationRanges, type ChartRange } from "@/components/ChartRangeControl";
import { fittedChartAxis } from "@/lib/chartAxis";
import { fmt } from "@/lib/market";
import type { ValuationSnapshot } from "@/lib/companyData";
import { DAY_MS, isFiscalQuarterGap } from "@/lib/fiscalQuarter";
import { quarterLabelFromEnd } from "@/components/Fundamentals";
import type { DailyValuationHistory } from "@/lib/dailyValuation";
import type { AdjustedPeHistory } from "@/lib/adjustedPe";
import { evNopatBenchmark, medianOf, valuationBenchmarkSample } from "@/lib/valuationSignal";

const VALUATION_MONTH_FORMAT = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const VALUATION_DAY_FORMAT = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const VALUATION_CLOSE_FORMAT = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

const MEDIAN_WINDOWS = [5, 10] as const;
type MedianYears = typeof MEDIAN_WINDOWS[number];
const DEFAULT_CHART_RANGE: ChartRange = "5Y";

function formatMultiple(value: number) {
  return `${fmt(value, 1)}x`;
}

/** Keeps the overall signal in sync with the badge gap this chart is currently showing. */
function GapReporter({ gap, onGapChange }: { gap: number | null; onGapChange?: (gap: number | null) => void }) {
  useEffect(() => {
    onGapChange?.(gap);
    return () => onGapChange?.(null);
  }, [gap, onGapChange]);
  return null;
}

const PLOT_WIDTH = 800;
const DEFAULT_PLOT_HEIGHT = 278;

export function ValuationHistory({ ticker, snapshot, loading, adjustedPe = false, paired = false, displayMetric, displayDays, dailyHistory, peHistory, onGapChange }: {
  ticker: string;
  snapshot: ValuationSnapshot | null;
  loading: boolean;
  adjustedPe?: boolean;
  paired?: boolean;
  displayMetric?: DisplayMetric;
  displayDays?: DisplayDay[];
  dailyHistory?: DailyValuationHistory | null;
  peHistory?: AdjustedPeHistory | null;
  onGapChange?: (gap: number | null) => void;
}) {
  const id = useId();
  const panelClass = paired ? "valuation-history" : "panel valuation-history";
  const [plotHeight, setPlotHeight] = useState(DEFAULT_PLOT_HEIGHT);
  const plotObserver = useRef<ResizeObserver | null>(null);
  const plotRef = useCallback((plot: SVGSVGElement | null) => {
    plotObserver.current?.disconnect();
    if (!paired || !plot) return;
    // Measure the CSS-sized plot so the axes and hover coordinates share an undistorted viewBox.
    plotObserver.current = new ResizeObserver(([{ contentRect: { width, height } }]) => {
      if (width > 0 && height > 0) setPlotHeight(Math.round(height * PLOT_WIDTH / width));
    });
    plotObserver.current.observe(plot);
  }, [paired]);
  const [hovered, setHovered] = useState<string | null>(null);
  const [rangeSelection, setRangeSelection] = useState<{ ticker: string; range: ChartRange }>({ ticker, range: DEFAULT_CHART_RANGE });
  const [medianSelection, setMedianSelection] = useState<{ ticker: string; years: MedianYears }>({ ticker, years: 5 });
  const yieldMetric = displayMetric === "fcfYield";
  const colors = valuationColors(yieldMetric);
  const multiple = yieldMetric ? (value: number) => fmt(value, 2) + "%" : formatMultiple;
  const metric = yieldMetric ? "FCF Yield" : displayMetric ? "EV / Gross Profit" : adjustedPe ? "Adjusted TTM P/E" : "EV/NOPAT";
  const reportingCurrency = snapshot?.ticker === ticker ? snapshot.reportingCurrency : undefined;
  const unsupportedCurrency = reportingCurrency && reportingCurrency !== "USD";
  if (adjustedPe && peHistory === undefined) {
    return <article className={panelClass} aria-labelledby={id + "-title"}>
      <GapReporter gap={null} onGapChange={onGapChange} />
      <h3 id={id + "-title"}>{metric}</h3>
      <p className="valuation-caption" role="status">Loading valuation history…</p>
    </article>;
  }
  if (displayMetric && !displayDays?.length) {
    return <article className={panelClass} aria-labelledby={id + "-title"}>
      <h3 id={id + "-title"}>{metric}</h3>
      <p className="valuation-caption" role="status">{loading ? "Loading valuation history…" : metric + " history is unavailable for this stock."}</p>
    </article>;
  }
  if (!displayMetric && !adjustedPe && !dailyHistory?.daily.length) {
    const unavailable = dailyHistory?.unavailable;
    return (
      <article className={panelClass} aria-labelledby={id + "-title"}>
        <GapReporter gap={null} onGapChange={onGapChange} />
        <h3 id={id + "-title"}>{metric}</h3>
        <p className="valuation-caption" role="status">
          {unavailable ? unavailable.reason
            : unsupportedCurrency ? `EV/NOPAT history currently supports USD financial statements. This company reports in ${reportingCurrency}.`
            : dailyHistory === undefined ? "Loading valuation history…"
            : dailyHistory === null ? "Daily EV/NOPAT history couldn’t load."
            : "The server returned no EV/NOPAT history or explanation. Reload to try again."}
          {unavailable?.breakDate && ` This affected the ${VALUATION_CLOSE_FORMAT.format(new Date(unavailable.breakDate))} trading session.`}
          {unavailable?.availableSince && ` Uninterrupted history starts on ${VALUATION_CLOSE_FORMAT.format(new Date(unavailable.availableSince))}.`}
        </p>
      </article>
    );
  }

  const quarterly = displayMetric || adjustedPe || dailyHistory?.basis ? [] : snapshot?.valuationPoints ?? [];
  const daily = adjustedPe ? [] : dailyHistory?.daily ?? [];
  const peDays = peHistory?.daily ?? [];
  const dailyPoints = displayMetric ? (displayDays ?? []).map(({ date, quarter, value, amount }) => ({
    date, point: { quarter, value, amount },
  })) : adjustedPe ? peDays.map(({ date, quarter, close, adjustedEps, pe }) => ({
    date, point: pe == null ? null : { quarter, close, value: pe, adjustedEps },
  })) : daily.map(({ date, point }) => ({
    date, point: point ? { ...point, value: point.ev_nopat } : null,
  }));
  const dailyAvailable = dailyPoints.filter(({ point }) => point !== null).length >= 2;
  const lastDailyIndex = dailyPoints.findLastIndex(({ point }) => point !== null);
  // Follow the latest run of usable values back to the first missing value or long trading gap.
  const lastDailyBreak = dailyAvailable ? dailyPoints.slice(0, lastDailyIndex).findLastIndex(({ date, point }, index) =>
    !point || Date.parse(dailyPoints[index + 1].date) - Date.parse(date) > 7 * DAY_MS) : -1;
  const series = dailyAvailable ? dailyPoints.slice(lastDailyBreak + 1, lastDailyIndex + 1).flatMap(({ date, point }) =>
    point ? [{ ...point, date }] : []) : quarterly.map((point) => ({ ...point, value: point.ev_nopat, date: point.quarter }));
  const ranges = valuationRanges(series.map(({ date }) => date), dailyAvailable, lastDailyBreak >= 0);
  const selectedRange = rangeSelection.ticker === ticker ? rangeSelection.range : DEFAULT_CHART_RANGE;
  const visibleRange = ranges.find(({ range }) => range === selectedRange) ?? ranges.at(-1);
  const range = visibleRange?.range;
  const visibleSeries = series.slice(visibleRange?.start ?? 0);
  const quarters = visibleSeries.map((point) => ({
    quarter: point.date, financialQuarter: point.quarter,
    value: point.value, price: "close" in point ? point.close : null,
    amount: "amount" in point ? point.amount : null,
    nopat: "nopat" in point ? point.nopat : null,
    adjustedEps: "adjustedEps" in point ? point.adjustedEps : null,
  }));
  const count = quarters.length;
  const benchmark = displayMetric ? { points: series.map(({ date, value }) => ({ date, value })), frequency: "daily" } : adjustedPe
    ? { points: peDays.map(({ date, pe }) => ({ date, value: pe })), frequency: "daily" }
    : evNopatBenchmark(series, quarterly.map(({ quarter, ev_nopat }) => ({ date: quarter, value: ev_nopat })));
  const { points: benchmarkPoints, frequency: medianFrequency } = benchmark;
  const benchmarkAsOf = series.at(-1)?.date ?? benchmarkPoints.at(-1)?.date;
  // The chart median is a display preference. The overall valuation always uses the default 5Y benchmark.
  function windowValues(years: number) {
    if (displayMetric && !hasMedianCoverage(benchmarkPoints, years)) return [];
    return valuationBenchmarkSample(benchmarkPoints, benchmarkAsOf, years, adjustedPe || !!displayMetric, yieldMetric);
  }
  const fiveYearValues = windowValues(5);
  const tenYearValues = windowValues(10);
  const seriesStart = Date.parse(series[0]?.date ?? "");
  const fullWindow = seriesStart <= monthsBefore(new Date(benchmarkAsOf ?? ""), 60).getTime();
  const tenYearMedianAvailable = tenYearValues.length > 0 && seriesStart <= monthsBefore(new Date(benchmarkAsOf ?? ""), 120).getTime();
  const medianYears = medianSelection.ticker === ticker && tenYearMedianAvailable ? medianSelection.years : 5;

  const benchmarkEnd = Date.parse(benchmarkAsOf ?? "");
  const benchmarkStart = monthsBefore(new Date(benchmarkEnd), medianYears * 12).getTime();
  const benchmarkSample = benchmarkPoints.filter(({ date }) =>
    adjustedPe || displayMetric ? Date.parse(date) >= benchmarkStart : Date.parse(date) > benchmarkStart);
  const medianLabel = `${medianYears}Y median`;
  const benchmarkValues = medianYears === 10 ? tenYearValues : fullWindow ? fiveYearValues : [];
  const median = medianOf(benchmarkValues);
  const review = !!displayMetric || adjustedPe || snapshot?.valuationReview === true;
  const currentUnavailable = snapshot?.currentValuationUnavailable;
  const currentCannotCalculate = currentUnavailable?.kind === "nonpositive-nopat";
  const currentMultiple = !displayMetric && !loading && snapshot && (review || snapshot.evNopat == null) && (
    <p className="valuation-caption">
      {snapshot.valuationPriceAsOf && <>
        {"Close as of "}
        <time dateTime={snapshot.valuationPriceAsOf}>
          {VALUATION_CLOSE_FORMAT.format(new Date(snapshot.valuationPriceAsOf + "T00:00:00Z"))}
        </time>
      </>}
      {currentUnavailable && `${snapshot.valuationPriceAsOf ? " · " : ""}${currentUnavailable.detail}`}
    </p>
  );
  if (!range || count < 2) return (
    <article className={panelClass} aria-labelledby={id + "-title"}>
      <GapReporter gap={null} onGapChange={onGapChange} />
      <h3 id={id + "-title"}>{metric}</h3>
      <p className="valuation-caption" role="status">
        {displayMetric ? metric + " history is unavailable for this stock." : adjustedPe ? peHistory === undefined ? "Loading adjusted P/E history…"
          : peHistory === null ? "Adjusted P/E history couldn’t load."
          : unsupportedCurrency ? `Adjusted P/E history currently supports USD financial statements. This company reports in ${reportingCurrency}.`
          : peHistory.latestUnavailable ?? "Fewer than two usable daily adjusted P/E values are available in the latest stretch."
          : loading ? "Loading valuation history…" : "EV/NOPAT history is unavailable for this stock."}
      </p>
    </article>
  );
  const selectedIndex = quarters.findIndex(({ quarter }) => quarter === hovered);
  const active = selectedIndex < 0 ? count - 1 : selectedIndex;
  const values = quarters.map(({ value }) => value);
  const historyValues = series.slice(ranges.at(-1)?.start ?? 0).map(({ value }) => value);
  const low = Math.min(...historyValues);
  const high = Math.max(...historyValues);
  const latest = quarters[count - 1];
  const latestQuarter = quarterly.at(-1);
  const current = quarters[active];
  const currentComparison = adjustedPe ? (peHistory?.latestUnavailable ? null : peDays.at(-1)?.pe)
    : dailyAvailable ? latest.value : review ? snapshot?.evNopat : null;
  const comparison = currentComparison ?? latestQuarter?.ev_nopat;
  const displayGap = displayMetric && comparison != null && median != null
    ? displayComparison(comparison, median, yieldMetric) : null;
  const difference = displayGap?.difference ?? (comparison == null || median == null ? 0 : (comparison / median - 1) * 100);
  // Keep the exact boundaries inclusive despite floating-point noise.
  const comparisonPercent = Number(difference.toFixed(10));
  const valuationSide = displayGap?.side ?? (comparisonPercent < -FAIR_VALUE_PERCENT ? "below"
    : comparisonPercent > FAIR_VALUE_PERCENT ? "above" : "fair");
  const showsBadge = adjustedPe ? currentComparison != null : dailyAvailable || !currentCannotCalculate;
  const hasComparison = showsBadge && comparison != null;
  const defaultMedian = medianOf(fiveYearValues);
  const overallGap = !displayMetric && (adjustedPe || !dailyAvailable || fullWindow) && hasComparison && defaultMedian != null ? (comparison / defaultMedian - 1) * 100 : null;
  const headline = hasComparison ? multiple(comparison)
    : adjustedPe ? multiple(latest.value)
      : currentCannotCalculate ? "Can’t calculate" : "Data unavailable";
  const tickIndexes = [...new Set(Array.from({ length: 5 }, (_, i) => Math.round(i * (count - 1) / 4)))];

  const { min, max, step: tickStep } = fittedChartAxis(Math.min(median ?? Infinity, ...values), Math.max(median ?? -Infinity, ...values), 7);
  const tickDecimals = tickStep.toFixed(12).replace(/0+$/, "").split(".")[1]?.length ?? 0;
  const yTicks = Array.from({ length: Math.round((max - min) / tickStep) + 1 }, (_, index) => {
    const value = Number((min + index * tickStep).toFixed(tickDecimals));
    return { value, label: fmt(value, tickDecimals) + (yieldMetric ? "%" : "x") };
  });
  const longestTick = Math.max(...yTicks.map(({ label }) => label.length));
  const left = 46 + Math.max(0, longestTick - 4) * 13;
  const right = 784;
  const top = 24;
  const height = paired ? plotHeight : DEFAULT_PLOT_HEIGHT;
  const bottom = height - 30;
  const dateLabelY = height - 6;
  const step = (right - left) / Math.max(1, count - 1);
  const dates = quarters.map(({ quarter }) => Date.parse(quarter));
  const firstDate = dates[0];
  const lastDate = dates[count - 1];
  const basis = displayMetric || adjustedPe ? undefined : dailyHistory?.basis;
  const nopatAmount = (value: number) => !basis || basis.currency === "USD" ? "$" + fmt(value, 1) + "B"
    : `${basis.currency} ${fmt(value, value >= 1000 ? 0 : 1)}B`;
  const lastUnavailable = snapshot?.unavailableValuationQuarters?.at(-1);
  const chartEnd = !dailyAvailable && review && lastUnavailable?.kind === "nonpositive-nopat"
    ? Math.max(lastDate, Date.parse(lastUnavailable.quarter)) : lastDate;
  const dateSpan = chartEnd - firstDate;
  const dateX = (date: number) => left + (right - left) * (date - firstDate) / dateSpan;
  const hoverWidth = review ? Math.min(step, (right - left) * 90 * DAY_MS / dateSpan) : step;
  const x = (index: number) => review ? dateX(dates[index]) : left + index * step;
  const visibleGaps = !dailyAvailable && review ? (snapshot?.unavailableValuationQuarters ?? []).filter(({ quarter }) => {
    const date = Date.parse(quarter);
    return date >= firstDate && date <= chartEnd;
  }) : [];
  const activeGap = visibleGaps.find(({ quarter }) => quarter === hovered);
  const activeX = activeGap ? dateX(Date.parse(activeGap.quarter)) : x(active);
  const hitTargets = [
    ...quarters.map(({ quarter }, index) => ({ quarter, x: x(index), gap: false })),
    ...visibleGaps.map(({ quarter }) => ({ quarter, x: dateX(Date.parse(quarter)), gap: true })),
  ].sort((a, b) => a.x - b.x);
  const y = (value: number) => bottom - ((value - min) / (max - min)) * (bottom - top);
  const baseline = median == null ? bottom : y(median);
  const segments: { start: number; end: number; path: string }[] = [];
  for (const [index, value] of values.entries()) {
    const segment = segments.at(-1);
    const elapsedDays = index ? (dates[index] - dates[index - 1]) / DAY_MS : 0;
    const startsNewSegment = !dailyAvailable && review && index > 0 && !isFiscalQuarterGap(elapsedDays);
    if (!segment || startsNewSegment) {
      segments.push({ start: index, end: index, path: `M ${x(index)} ${y(value)}` });
    } else if (dailyAvailable) {
      segment.path += ` L ${x(index).toFixed(2)} ${y(value).toFixed(2)}`;
      segment.end = index;
    } else {
      const mid = (x(index - 1) + x(index)) / 2;
      segment.path += ` C ${mid} ${y(values[index - 1])}, ${mid} ${y(value)}, ${x(index)} ${y(value)}`;
      segment.end = index;
    }
  }
  const line = segments.map(({ path }) => path).join(" ");
  // Close each excursion at its own threshold, interpolating crossings
  // so narrow peaks survive SVG rasterization on long daily series.
  function areaPaths(edge: number, above: boolean) {
    const paths: string[] = [];
    let parts: string[] = [];
    for (const { start, end } of segments) {
      let origin: number | undefined;
      for (let i = start; i <= end; i++) {
        const px = x(i);
        const py = y(values[i]);
        const inside = above ? py < edge : py > edge;
        if (inside !== (origin != null)) {
          const prior = Math.max(start, i - 1);
          const lastY = y(values[prior]);
          const crossing = i === start ? px : x(prior) + (px - x(prior)) * (edge - lastY) / (py - lastY);
          if (inside) {
            origin = crossing;
            parts.push(`M ${crossing} ${edge}`);
          } else {
            parts.push(`L ${crossing} ${edge} Z`);
            paths.push(parts.join(" "));
            parts = [];
            origin = undefined;
          }
        }
        if (inside) parts.push(`L ${px.toFixed(2)} ${py.toFixed(2)}`);
      }
      if (origin != null) {
        parts.push(`L ${x(end)} ${edge} Z`);
        paths.push(parts.join(" "));
        parts = [];
      }
    }
    return paths;
  }
  const firstBenchmarkPeDate = adjustedPe ? benchmarkSample.find(({ value }) => value != null && Number.isFinite(value))?.date : undefined;
  const historyNotes = displayMetric ? (displayDays?.some(day => day.estimatedEV)
    ? ["Some historical enterprise values use estimated shares or debt."] : []) : adjustedPe ? [
    median != null && firstBenchmarkPeDate && Date.parse(firstBenchmarkPeDate) - benchmarkStart > 31 * DAY_MS &&
      `${medianLabel} uses data from ${VALUATION_MONTH_FORMAT.format(Date.parse(firstBenchmarkPeDate))}`,
  ].filter(Boolean) : [
    currentComparison == null && !currentCannotCalculate && "Badge uses latest quarter-end EV/NOPAT",
    medianFrequency === "quarterly" && benchmarkValues.length > 0 && benchmarkValues.length < medianYears * 4 &&
      `${medianLabel} uses ${benchmarkValues.length} available quarters`,
  ].filter(Boolean);

  return (
    <article className={panelClass} aria-labelledby={id + "-title"}>
      {onGapChange && <GapReporter gap={overallGap} onGapChange={onGapChange} />}
      <div className="valuation-chart-controls">
        <div className="valuation-header">
          <div>
            <h3 id={id + "-title"}>
              {metric}
              {yieldMetric && <small aria-hidden="true" className="yield-note">Higher is cheaper</small>}
            </h3>
            <div className="valuation-status-row" data-side={hasComparison ? valuationSide : "fair"}>
              <strong className="valuation-status">{headline}</strong>
              {hasComparison && median != null && <span className="valuation-badge">
                {difference > 0 ? "+" : ""}
                {fmt(difference, 1)}{displayGap?.unit ?? "%"} vs {medianLabel}
              </span>}
            </div>
          </div>
          <ChartRangeControl range={range} options={ranges.map(({ range }) => range)} label={metric + " chart range"} onChange={(item) => {
            setHovered(null);
            setRangeSelection({ ticker, range: item });
          }} />
        </div>
        <div className="valuation-meta">
          {adjustedPe && currentComparison == null ? <p className="valuation-caption">
            Current adjusted P/E unavailable. {peHistory?.latestUnavailable}
            {" "}Last available close: {VALUATION_CLOSE_FORMAT.format(Date.parse(latest.quarter))}.
          </p> : dailyAvailable ? (
            <p className={adjustedPe ? "valuation-caption" : "valuation-caption valuation-latest-close"}>
              {"Close as of "}
              <time dateTime={latest.quarter}>{VALUATION_CLOSE_FORMAT.format(Date.parse(latest.quarter))}</time>
            </p>
          ) : currentMultiple}
          <div className="valuation-median">
            <span>Median</span>
            <div className="valuation-median-control" data-window={median == null ? "none" : medianYears} role="group" aria-label={metric + " median window"}>
              {MEDIAN_WINDOWS.map(years => {
                const available = years === 5 ? fullWindow && fiveYearValues.length > 0 : tenYearMedianAvailable;
                const hint = available ? undefined : `At least ${years} years of usable data are needed for this median.`;
                return (
                  <button type="button" key={years} aria-pressed={available && medianYears === years}
                    aria-disabled={!available} aria-description={hint} data-tooltip={hint}
                    onClick={() => available && setMedianSelection({ ticker, years })}>
                    {years}Y
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
      {basis && <p className="valuation-caption">{basis.note}</p>}
      {historyNotes.length > 0 && <p className="valuation-caption">{historyNotes.join(" · ")}</p>}

      <div className="valuation-plot-wrap">
      <svg
        ref={plotRef}
        className="valuation-plot"
        viewBox={`0 0 ${PLOT_WIDTH} ${height}`}
        role="img"
        aria-label={`${ticker} ${metric} over ${count} ${dailyAvailable ? "trading days" : "quarters"}${median == null ? "" : ` with a dashed ${medianYears + "-year"} ${medianFrequency} median`}`}
        onPointerLeave={() => setHovered(null)}
      >
        {yTicks.map(({ value, label }) => {
          return (
            <g key={value}>
              <line className="valuation-gridline" x1={left} x2={right} y1={y(value)} y2={y(value)} />
              <text x={left - 7} y={y(value)} textAnchor="end" dominantBaseline="middle">
                {label}
              </text>
            </g>
          );
        })}
        {review ? tickIndexes.map((_, index) => {
          const progress = index / (tickIndexes.length - 1);
          const date = new Date(firstDate + dateSpan * progress);
          return <text key={index} x={dateX(date.getTime())} y={dateLabelY} textAnchor={progress === 0 ? "start" : progress === 1 ? "end" : "middle"}>
            {dateSpan >= 4 * 365 * DAY_MS ? date.getUTCFullYear()
              : range === "3M" || range === "6M" || (range === "MAX" && dateSpan <= 180 * DAY_MS) ? VALUATION_DAY_FORMAT.format(date)
                : VALUATION_MONTH_FORMAT.format(date)}
          </text>;
        }) : tickIndexes.map((index) => (
          <text
            key={index}
            x={x(index)}
            y={dateLabelY}
            textAnchor={index === 0 ? "start" : index === count - 1 ? "end" : "middle"}
          >
            {quarterLabelFromEnd(quarters[index].quarter).slice(-4)}
          </text>
        ))}
        {median != null && <line className="valuation-average" x1={left} x2={right} y1={baseline} y2={baseline} />}
        <ChartReveal key={range} quick={range !== "10Y"} left={left} right={right} top={top} bottom={bottom}>
          {median != null && !(yieldMetric && median <= 0) && areaPaths(baseline, true).map((path, index) => <path key={`above-${index}`} data-side={colors.above} className="valuation-area" d={path} />)}
          {median != null && !(yieldMetric && median <= 0) && areaPaths(baseline, false).map((path, index) => <path key={`below-${index}`} data-side={colors.below} className="valuation-area" d={path} />)}
          <path className="valuation-line" d={line} />
          {segments.filter(({ start, end }) => start === end).map(({ start }) => (
            <circle key={start} className="valuation-point" cx={x(start)} cy={y(values[start])} r={2.5} />
          ))}
          <line className="valuation-gridline" x1={activeX} x2={activeX} y1={top} y2={bottom} />
          {!activeGap && <circle className="valuation-point" cx={activeX} cy={y(current.value)} r={4} />}
        </ChartReveal>
        {dailyAvailable ? <rect x={left} y={top} width={right - left} height={bottom - top} fill="transparent"
          onPointerLeave={() => setHovered(null)}
          onPointerMove={(event) => {
            const matrix = event.currentTarget.getScreenCTM();
            if (!matrix) return;
            const { x: pointerX } = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
            const nearest = hitTargets.reduce((best, target) =>
              Math.abs(target.x - pointerX) < Math.abs(best.x - pointerX) ? target : best);
            setHovered(nearest.quarter);
          }}
        /> : hitTargets.map((target) => (
          <rect
            key={target.quarter}
            x={target.x - hoverWidth / 2}
            y={top}
            width={hoverWidth}
            height={bottom - top}
            fill="transparent"
            data-valuation-quarter={target.quarter}
            tabIndex={target.gap ? 0 : undefined}
            aria-label={target.gap ? `${quarterLabelFromEnd(target.quarter)} EV/NOPAT unavailable` : undefined}
            onPointerEnter={() => setHovered(target.quarter)}
            onPointerLeave={review ? () => setHovered(null) : undefined}
            onFocus={() => setHovered(target.quarter)}
            onBlur={() => setHovered(null)}
            onClick={() => setHovered(target.quarter)}
          />
        ))}
      </svg>
      {(selectedIndex >= 0 || activeGap) && (
        <div
          className={"stock-chart-tip valuation-chart-tip" + (activeX > PLOT_WIDTH / 2 ? " is-left" : "")}
          style={{ left: `${activeX / PLOT_WIDTH * 100}%` }}
        >
          <span>{metric}</span>
          <strong>
            {activeGap ? activeGap.kind === "nonpositive-nopat" ? "Can’t calculate" : "Data unavailable" : multiple(current.value)}
          </strong>
          <span>{VALUATION_CLOSE_FORMAT.format(new Date((activeGap?.quarter ?? current.quarter) + "T00:00:00Z"))}</span>
        </div>
      )}
      </div>

      <div className="valuation-legend">
        <span>{metric} by {dailyAvailable ? "trading day" : "quarter"}</span>
        {median != null && <span>{medianYears + "Y"} {medianFrequency} median · {multiple(median)}</span>}
      </div>
      <div className="valuation-footer">
        <dl className="valuation-context">
          <div>
            <dt>{median == null ? "5Y median" : medianLabel}</dt>
            <dd>{median == null ? "Unavailable" : multiple(median)}</dd>
          </div>
          <div>
            <dt>Historical range</dt>
            <dd>{multiple(low)} – {multiple(high)}</dd>
          </div>
          <div>
            <dt>{yieldMetric ? "TTM FCF" : displayMetric ? "TTM Gross Profit" : adjustedPe ? "Adjusted TTM EPS" : basis?.frequency === "annual" ? "Annual NOPAT" : "TTM NOPAT"}</dt>
            <dd>{activeGap ? "—" : current.amount != null ? nopatAmount(current.amount) : adjustedPe
              ? current.adjustedEps == null ? "—" : "$" + fmt(current.adjustedEps, 2)
              : current.nopat == null ? "—" : nopatAmount(current.nopat)}</dd>
          </div>
          <div>
            <dt>{adjustedPe && currentComparison == null ? "Last usable quarter" : basis?.frequency === "annual" ? "Latest fiscal year" : "Latest quarter"}</dt>
            <dd>{basis?.frequency === "annual" ? "Ended " + VALUATION_MONTH_FORMAT.format(Date.parse(latest.financialQuarter))
              : quarterLabelFromEnd(latestQuarter?.quarter ?? latest.financialQuarter)}</dd>
          </div>
        </dl>
        {activeGap && <p className="valuation-caption">{activeGap.detail}</p>}
      </div>
    </article>
  );
}
