"use client";

import { useCallback, useId, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { AnimatedPrice, AnimatedReturn, formatReturn } from "@/components/AnimatedPrice";
import { ChartReveal } from "@/components/ChartReveal";
import { EtfHoldingsPanel } from "@/components/EtfHoldingsPanel";
import { DisruptionBadge, useDisruptionResults } from "@/components/DisruptionBadge";
import { isDisruptionTicker } from "@/lib/disruptionWatch";
import { SignalDataWarning } from "@/components/SignalDataWarning";
import { availableChartRanges, ChartRangeControl, monthsBefore, RANGE_MONTHS, STOCK_RANGE_OPTIONS, type ChartRange } from "@/components/ChartRangeControl";
import { fmt } from "@/lib/market";
import { priceChartAxis } from "@/lib/chartAxis";
import type { CompanySnapshot } from "@/lib/companyData";
import { DAY_MS, trailingGrowth } from "@/lib/fiscalQuarter";
import { movingAverage, stockSignal, stockSignalClass, type StockSignal } from "@/lib/stockSignal";
import { recentSignalChanges, stockSignalAsOf, type SignalChange } from "@/lib/signalHistory";
import { recentTrendChanges, trendClass, type TrendChange } from "@/lib/trendHistory";
import type { HistoryState } from "@/lib/useMarketData";
import {
  currentOverallValuation,
  type ValuationOverallSide,
} from "@/lib/valuationSignal";
import { priceSplits, type DailyValuation } from "@/lib/valuationReview";
import type { AdjustedPeDay } from "@/lib/adjustedPe";
import type { DividendPayment } from "@/lib/dividendHistory";
import type { EtfOverview } from "@/lib/etfHoldingsTypes";
import type { EarningsInfo } from "@/lib/filingTypes";

const TICK_MONTHS = { "6M": 1, "1Y": 2, "5Y": 12, "10Y": 24, YTD: 2 };
const CLOSE_DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
});
const CHART_MONTH_FORMAT = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });
const CHART_DAY_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", timeZone: "UTC",
});

/** e.g. Nov '26 — apostrophe marks the abbreviated year. */
function formatChartMonthYear(date: Date) {
  return `${CHART_MONTH_FORMAT.format(date)} '${String(date.getUTCFullYear()).slice(-2)}`;
}

function chartDateTicks(range: ChartRange, first: Date, last: Date) {
  if (range === "1M" || range === "MAX") {
    const days = (last.getTime() - first.getTime()) / DAY_MS;
    const intervals = Math.min(range === "1M" ? 4 : 5, Math.max(1, days));
    return Array.from({ length: intervals + 1 }, (_, index) =>
      new Date(first.getTime() + Math.round(index * days / intervals) * DAY_MS));
  }
  const ticks: Date[] = [];
  if (range === "3M") {
    const tick = new Date(last);
    tick.setUTCDate(last.getUTCDate() >= 16 ? 16 : 1);
    while (tick >= first) {
      ticks.push(new Date(tick));
      if (tick.getUTCDate() === 16) tick.setUTCDate(1);
      else tick.setUTCMonth(tick.getUTCMonth() - 1, 16);
    }
    return ticks.reverse();
  }

  if (range === "YTD") {
    for (let month = 0; month <= last.getUTCMonth(); month += TICK_MONTHS.YTD) {
      const tick = new Date(Date.UTC(last.getUTCFullYear(), month, 1));
      if (tick >= first) ticks.push(tick);
    }
    return ticks;
  }
  for (let offset = 0; offset <= RANGE_MONTHS[range]; offset += TICK_MONTHS[range]) {
    const tick = monthsBefore(last, offset);
    if (tick < first) break;
    ticks.push(tick);
  }
  return ticks.reverse();
}

function SnapshotGlow({ label }: { label: string }) {
  return <span className="stock-status-glow">{label}</span>;
}

function SignalHistoryChevron({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" className={open ? "is-open" : undefined}>
      <path
        d="M4.4 6.3 8 9.9l3.6-3.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function useSignalHistoryPlacement(open: boolean) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState("");

  useEffect(() => {
    if (!open) return;
    const updatePlacement = () => {
      const menu = menuRef.current;
      if (!menu) return;
      const anchor = menu.parentElement?.getBoundingClientRect();
      if (!anchor) return;
      const watchDock = document.querySelector<HTMLElement>(".layout:not(.home) .watch-dock");
      const dockRect = watchDock?.getBoundingClientRect();
      const rightEdge = dockRect && dockRect.width > 0 && dockRect.height > dockRect.width && dockRect.left > window.innerWidth * 0.5
        ? Math.min(document.documentElement.clientWidth - 12, dockRect.left - 12)
        : document.documentElement.clientWidth - 12;
      const alignEnd = anchor.left + menu.offsetWidth > rightEdge;
      const openAbove = anchor.bottom + 10 + menu.offsetHeight > window.innerHeight - 12
        && anchor.top - 10 >= menu.offsetHeight + 12;
      setPlacement(`${alignEnd ? "is-end" : ""} ${openAbove ? "is-above" : ""}`.trim());
    };

    updatePlacement();
    const observer = new ResizeObserver(updatePlacement);
    if (menuRef.current) observer.observe(menuRef.current);
    window.addEventListener("resize", updatePlacement);
    window.addEventListener("scroll", updatePlacement, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updatePlacement);
      window.removeEventListener("scroll", updatePlacement, true);
    };
  }, [open]);

  return { menuRef, placement };
}

function SignalHistoryMenu({
  changes,
  open,
  loading,
  onToggle,
}: {
  changes: SignalChange[];
  open: boolean;
  loading: boolean;
  onToggle: () => void;
}) {
  const menuId = useId();
  const { menuRef, placement } = useSignalHistoryPlacement(open);

  return (
    <div className="signal-history">
      <button
        type="button"
        className="signal-history-toggle"
        aria-label={open ? "Hide signal history" : "Show signal history"}
        aria-expanded={open}
        aria-controls={menuId}
        onClick={(event) => {
          event.stopPropagation();
          onToggle();
        }}
      >
        <SignalHistoryChevron open={open} />
      </button>
      {open ? (
        <div ref={menuRef} className={`signal-history-menu ${placement}`} id={menuId} role="region" aria-label="Signal history">
          <p className="signal-history-heading">Signal history</p>
          {loading ? (
            <p className="signal-history-empty" role="status" aria-label="Loading signal history">
              <span className="stock-detail-loading"><span /><span /><span /></span>
            </p>
          ) : changes.length ? (
            <ul>
              {changes.map((change) => (
                <li key={`${change.date}-${change.from}-${change.to}`}>
                  <span className="signal-history-transition">
                    <span className={stockSignalClass(change.from)}>{change.from}</span>
                    <span className="signal-history-arrow" aria-hidden="true">→</span>
                    <span className={stockSignalClass(change.to)}>{change.to}</span>
                  </span>
                  <time dateTime={change.date}>
                    {CLOSE_DATE_FORMAT.format(new Date(change.date + "T00:00:00Z"))}
                  </time>
                </li>
              ))}
            </ul>
          ) : (
            <p className="signal-history-empty">No signal changes yet</p>
          )}
        </div>
      ) : null}
    </div>
  );
}

function TrendHistoryMenu({
  changes,
  open,
  loading,
  onToggle,
}: {
  changes: TrendChange[];
  open: boolean;
  loading: boolean;
  onToggle: () => void;
}) {
  const menuId = useId();
  const { menuRef, placement } = useSignalHistoryPlacement(open);

  return (
    <div className="signal-history">
      <button
        type="button"
        className="signal-history-toggle"
        aria-label={open ? "Hide market trend history" : "Show market trend history"}
        aria-expanded={open}
        aria-controls={menuId}
        onClick={(event) => {
          event.stopPropagation();
          onToggle();
        }}
      >
        <SignalHistoryChevron open={open} />
      </button>
      {open ? (
        <div ref={menuRef} className={`signal-history-menu ${placement}`} id={menuId} role="region" aria-label="Market trend history">
          <p className="signal-history-heading">Trend history</p>
          {loading && <p className="signal-history-empty" role="status">Loading older prices…</p>}
          {changes.length ? (
            <ul>
              {changes.map((change) => (
                <li key={`${change.date}-${change.from}-${change.to}`}>
                  <span className="signal-history-transition">
                    <span className={trendClass(change.from)}>{change.from}</span>
                    <span className="signal-history-arrow" aria-hidden="true">→</span>
                    <span className={trendClass(change.to)}>{change.to}</span>
                  </span>
                  <time dateTime={change.date}>
                    {CLOSE_DATE_FORMAT.format(new Date(change.date + "T00:00:00Z"))}
                  </time>
                </li>
              ))}
            </ul>
          ) : !loading ? (
            <p className="signal-history-empty">No trend changes yet</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function DividendHistoryMenu({ ticker, isFund, allowDiscovery }: { ticker: string; isFund: boolean; allowDiscovery: boolean }) {
  const [open, setOpen] = useState(false);
  const [payments, setPayments] = useState<DividendPayment[]>([]);
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const { menuRef, placement } = useSignalHistoryPlacement(open);
  const heading = isFund ? "Distribution history" : "Dividend history";

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        if (root.current?.contains(document.activeElement)) toggle.current?.focus();
      }
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  useEffect(() => {
    const controller = new AbortController();
    const query = allowDiscovery ? "" : "?storedOnly=1";
    void fetch(`/api/stock/${encodeURIComponent(ticker)}/dividends${query}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Dividend history unavailable");
        return (await response.json() as { payments: DividendPayment[] }).payments;
      })
      .then((rows) => { if (!controller.signal.aborted) setPayments(rows); })
      .catch(() => { if (!controller.signal.aborted) setPayments([]); });
    return () => controller.abort();
  }, [ticker, allowDiscovery]);

  if (!payments.length) return null;

  return (
    <div className="signal-history" ref={root}>
      <button ref={toggle} type="button" className="signal-history-toggle" aria-expanded={open}
        aria-controls={menuId} aria-label={heading} onClick={() => setOpen((value) => !value)}>
        <SignalHistoryChevron open={open} />
      </button>
      {open && (
        <div ref={menuRef} className={`signal-history-menu ${placement}`} id={menuId} role="region" aria-label={heading}>
          <p className="signal-history-heading">{heading}</p>
          <ul>
            {payments.map(({ date, amount, currency }) => (
              <li key={`${date}-${amount}-${currency}`}>
                <span className="signal-history-transition">
                  {new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 6 }).format(amount)}
                  {" per "}{isFund ? "unit" : "share"}
                </span>
                <time dateTime={date}>{CLOSE_DATE_FORMAT.format(new Date(date + "T00:00:00Z"))}</time>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

const PRICE_CHART_WIDTH = 720;
const PRICE_CHART_HEIGHT = 378;

function usePriceChartHeight(hasEarningsDates: boolean) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(PRICE_CHART_HEIGHT);
  const [targetIntervals, setTargetIntervals] = useState(4);

  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    const panel = wrap?.closest<HTMLElement>(".stock-chart-panel");
    if (!wrap || !panel) return;

    const desktop = window.matchMedia("(min-width: 901px)");
    const header = panel.querySelector(".analysis-quote");
    const footer = [...panel.querySelectorAll<HTMLElement>(".stock-legend, .stock-chart-earnings-list")];

    function fit() {
      if (!wrap || !panel) return;
      if (desktop.matches) {
        const top = wrap.getBoundingClientRect().top + window.scrollY;
        const belowChart = footer.reduce((sum, element) => {
          const style = getComputedStyle(element);
          return sum + element.offsetHeight + parseFloat(style.marginTop) + parseFloat(style.marginBottom);
        }, parseFloat(getComputedStyle(panel).paddingBottom));
        const room = Math.max(220, Math.floor(window.innerHeight - top - belowChart - 16));
        wrap.style.setProperty("--stock-chart-height-limit", `${room}px`);
      } else {
        wrap.style.removeProperty("--stock-chart-height-limit");
      }
      const bounds = wrap.getBoundingClientRect();
      if (bounds.width <= 0 || bounds.height <= 0) return;
      setHeight(desktop.matches ? PRICE_CHART_WIDTH * bounds.height / bounds.width : PRICE_CHART_HEIGHT);
      setTargetIntervals(bounds.height < 210 ? 2 : bounds.height < 300 ? 3 : 4);
    }

    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(wrap);
    if (header) observer.observe(header);
    footer.forEach(node => observer.observe(node));
    window.addEventListener("resize", fit);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [hasEarningsDates]);

  return { wrapRef, height, targetIntervals };
}

function PriceChart({
  ticker,
  lines,
  range,
  seriesLabel,
  quickReveal,
  dates,
  hoverIndex,
  hoverSignal,
  showShortSma,
  showLongSma,
  showEarnings,
  earningsDates,
  onScrub,
}: {
  ticker: string;
  lines: number[][];
  range: ChartRange;
  seriesLabel: string;
  quickReveal: boolean;
  dates: string[];
  hoverIndex: number | null;
  hoverSignal: StockSignal | null;
  showShortSma: boolean;
  showLongSma: boolean;
  showEarnings: boolean;
  earningsDates: string[];
  onScrub?: (index: number | null) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ pointerId: number; start: number; clientX: number } | null>(null);
  const [comparison, setComparison] = useState<{ start: number; end: number; complete: boolean } | null>(null);
  const { wrapRef, height, targetIntervals } = usePriceChartHeight(earningsDates.length > 0);
  const right = 704;
  const top = 14;
  const bottom = height - 34;
  // Ignore non-positive glitch values so a bad close cannot pin the axis at $0.
  const closes = lines[0] ?? [];
  const visibleSeries = useMemo(() => lines
    .map((line, index) => ({ line, index }))
    .filter(({ index }) => index === 0 || (index === 1 ? showShortSma : showLongSma)), [lines, showShortSma, showLongSma]);
  const { min, max, edgeStep, ticks: priceTicks } = useMemo(() => {
    const values = visibleSeries.flatMap(({ line }) => line).filter((value) => Number.isFinite(value) && value > 0);
    return priceChartAxis(values.length ? Math.min(...values) : 0, values.length ? Math.max(...values) : 1, targetIntervals);
  }, [visibleSeries, targetIntervals]);
  const priceDecimals = edgeStep.toFixed(12).replace(/0+$/, "").split(".")[1]?.length ?? 0;
  const gradientId = useId();
  const strokeGradientId = gradientId + "-stroke";
  const left = Math.max(34, fmt(max, priceDecimals).length * 11 + 19);
  const timestamps = useMemo(() => dates.map((date) => Date.parse(date + "T00:00:00Z")), [dates]);
  const last = timestamps[timestamps.length - 1];
  // Keep the calendar ticks for a full 10Y range, even when the cutoff falls on a closed day.
  const first = range === "YTD"
    ? Date.UTC(new Date(last).getUTCFullYear(), 0, 1)
    : range === "10Y"
    ? monthsBefore(new Date(last), RANGE_MONTHS[range]).getTime()
    : timestamps[0];
  const span = Math.max(1, last - first);
  const xAt = useCallback((time: number) => left + ((time - first) / span) * (right - left), [first, left, span]);
  const yAt = useCallback((value: number) => bottom - ((value - min) / (max - min)) * (bottom - top), [bottom, max, min, top]);
  const baselinePrice = closes[0]!;
  const baselineY = yAt(baselinePrice);
  const baselineOffset = Math.min(1, Math.max(0, (baselineY - top) / (bottom - top)));
  const linePoints = useMemo(() => visibleSeries.map(({ line }) => line
    .map((value, i) => `${xAt(timestamps[i]!).toFixed(2)},${yAt(value).toFixed(2)}`)
    .join(" ")), [visibleSeries, timestamps, xAt, yAt]);
  const dateTicks = chartDateTicks(range, new Date(first), new Date(last));
  const formatTick = (date: Date) => {
    if (range === "1M" || range === "3M" || (range === "MAX" && first >= monthsBefore(new Date(last), 6).getTime())) {
      return CHART_DAY_FORMAT.format(date);
    }
    if (range === "6M") return CHART_MONTH_FORMAT.format(date);
    return formatChartMonthYear(date);
  };

  const setScrub = useCallback((index: number | null) => {
    onScrub?.(index);
  }, [onScrub]);

  const indexFromClientX = useCallback((clientX: number) => {
    const svg = svgRef.current;
    if (!svg || timestamps.length < 2) return null;
    const ctm = svg.getScreenCTM();
    if (!ctm) return null;
    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = 0;
    const localX = point.matrixTransform(ctm.inverse()).x;
    const clamped = Math.min(right, Math.max(left, localX));
    const time = first + ((clamped - left) / (right - left)) * span;
    let low = 0;
    let high = timestamps.length - 1;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (timestamps[middle]! < time) low = middle + 1;
      else high = middle;
    }
    return low > 0 && time - timestamps[low - 1]! <= timestamps[low]! - time ? low - 1 : low;
  }, [first, left, right, span, timestamps]);

  function onPointerDown(ev: ReactPointerEvent<SVGSVGElement>) {
    if (!ev.isPrimary || ev.button !== 0 || drag.current) return;
    if (!(ev.target instanceof Element) || !ev.target.classList.contains("stock-chart-hit")) {
      setComparison(null);
      return;
    }
    const index = indexFromClientX(ev.clientX);
    if (index === null) return;
    setComparison(null);
    setScrub(index);
    if (ev.pointerType === "touch") return;
    ev.preventDefault();
    drag.current = { pointerId: ev.pointerId, start: index, clientX: ev.clientX };
    ev.currentTarget.setPointerCapture(ev.pointerId);
  }

  function onPointerMove(ev: ReactPointerEvent<SVGSVGElement>) {
    const index = indexFromClientX(ev.clientX);
    if (index === null) return;
    const active = drag.current;
    if (active) {
      if (active.pointerId !== ev.pointerId) return;
      if (comparison || Math.abs(ev.clientX - active.clientX) >= 4) {
        setComparison({ start: active.start, end: index, complete: false });
        setScrub(null);
      }
    } else if (!comparison) {
      setScrub(index);
    }
  }

  function onPointerUp(ev: ReactPointerEvent<SVGSVGElement>) {
    const active = drag.current;
    if (!active || active.pointerId !== ev.pointerId) return;
    drag.current = null;
    const end = indexFromClientX(ev.clientX);
    if (end !== null && end !== active.start && (comparison || Math.abs(ev.clientX - active.clientX) >= 4)) {
      setComparison({ start: active.start, end, complete: true });
      setScrub(null);
    } else {
      setComparison(null);
      setScrub(end);
    }
  }

  function onPointerCancel(ev: ReactPointerEvent<SVGSVGElement>) {
    if (drag.current?.pointerId !== ev.pointerId) return;
    drag.current = null;
    setComparison(null);
    setScrub(null);
  }

  function onPointerLeave() {
    setScrub(null);
  }

  const scrub = !comparison && hoverIndex !== null && closes[hoverIndex] != null ? {
    index: hoverIndex,
    x: xAt(timestamps[hoverIndex]!),
    y: yAt(closes[hoverIndex]!),
    price: closes[hoverIndex]!,
    date: dates[hoverIndex]!,
    signal: hoverSignal,
  } : null;
  const tipLeft = scrub ? `${(scrub.x / PRICE_CHART_WIDTH) * 100}%` : "0%";
  const startPrice = comparison ? closes[comparison.start] : undefined;
  const endPrice = comparison ? closes[comparison.end] : undefined;
  const selectedReturn = startPrice != null && endPrice != null && startPrice > 0 && endPrice > 0
    && Number.isFinite(startPrice) && Number.isFinite(endPrice) ? (endPrice / startPrice - 1) * 100 : null;
  const formatComparisonDate = (index: number) => CLOSE_DATE_FORMAT.format(new Date(timestamps[index]!));
  const earningsMarkers = earningsDates.map(date => ({
    date,
    x: xAt(Date.parse(date)),
    label: CLOSE_DATE_FORMAT.format(new Date(date)),
  }));

  return (
    <div ref={wrapRef} className={"stock-chart-wrap" + (scrub ? " is-scrubbing" : "")}>
      <svg
        ref={svgRef}
        className="stock-chart"
        viewBox={`0 0 ${PRICE_CHART_WIDTH} ${height}`}
        role="img"
        aria-label={`${ticker} ${seriesLabel.toLowerCase()} against a starting value of $${fmt(baselinePrice, 2)}${showShortSma ? " with 50-day moving average" : ""}${showLongSma ? " with 200-day moving average" : ""}. Hover for details, or drag between dates to measure the return.`}
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onLostPointerCapture={onPointerCancel}
      >
        <defs>
          <linearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1="0" y1={top} x2="0" y2={bottom}>
            <stop offset={0} stopColor="var(--stock-green)" stopOpacity=".24" />
            <stop offset={baselineOffset} stopColor="var(--stock-green)" stopOpacity=".06" />
            <stop offset={baselineOffset} stopColor="var(--stock-red)" stopOpacity=".06" />
            <stop offset={1} stopColor="var(--stock-red)" stopOpacity=".24" />
          </linearGradient>
          <linearGradient id={strokeGradientId} gradientUnits="userSpaceOnUse" x1="0" y1={top} x2="0" y2={bottom}>
            <stop offset={baselineOffset} stopColor="var(--stock-green)" />
            <stop offset={baselineOffset} stopColor="var(--stock-red)" />
          </linearGradient>
        </defs>
        {priceTicks.map((value) => {
          const y = yAt(value);
          return (
            <g key={value}>
              <line x1={left} x2={right} y1={y} y2={y} />
              <text x={left - 8} y={y} textAnchor="end" dominantBaseline="middle">
                ${fmt(value, priceDecimals)}
              </text>
            </g>
          );
        })}
        <ChartReveal left={left} right={right} top={top} bottom={bottom} quick={quickReveal || undefined} animateWidth>
          <polygon fill={`url(#${gradientId})`} points={[
            `${xAt(timestamps[0]!)},${baselineY}`,
            linePoints[0],
            `${xAt(timestamps[timestamps.length - 1]!)},${baselineY}`,
          ].join(" ")} />
          <line className="stock-chart-baseline" x1={left} x2={right} y1={baselineY} y2={baselineY} />
          {linePoints.map((points, index) => (
            <polyline
              key={visibleSeries[index]!.index}
              className={["stock-close", "stock-sma-short", "stock-sma-long"][visibleSeries[index]!.index]}
              points={points}
              style={visibleSeries[index]!.index === 0 ? { stroke: `url(#${strokeGradientId})` } : undefined}
            />
          ))}
        </ChartReveal>
        {earningsMarkers.length > 0 && <g className="stock-chart-earnings-layer" data-visible={showEarnings} aria-hidden="true">
          {earningsMarkers.map(({ date, x }) => (
            <line key={date} className="stock-chart-earnings-guide" x1={x} x2={x} y1={top} y2={bottom} />
          ))}
        </g>}
        {comparison && timestamps[comparison.start] != null && timestamps[comparison.end] != null && (
          <rect
            className="stock-chart-selection"
            x={Math.min(xAt(timestamps[comparison.start]!), xAt(timestamps[comparison.end]!))}
            y={top}
            width={Math.abs(xAt(timestamps[comparison.end]!) - xAt(timestamps[comparison.start]!))}
            height={bottom - top}
            aria-hidden="true"
          />
        )}
        {dateTicks.map((date) => {
          const x = xAt(date.getTime());
          return (
            <text
              key={date.getTime()}
              x={x}
              y={height - 8}
              textAnchor={x > right - 34 ? "end" : x < left + 34 ? "start" : "middle"}
            >
              {formatTick(date)}
            </text>
          );
        })}
        {comparison && timestamps[comparison.start] != null && timestamps[comparison.end] != null && (
          <g className="stock-chart-scrub" aria-hidden="true">
            {[comparison.start, comparison.end].map((index, endpoint) => {
              const x = xAt(timestamps[index]!);
              return <g key={endpoint}>
                <line className="stock-chart-crosshair" x1={x} x2={x} y1={top} y2={bottom} />
                <circle className="stock-chart-dot" cx={x} cy={yAt(closes[index]!)} r="5.5" />
              </g>;
            })}
          </g>
        )}
        {/* Invisible hit target over the plot so scrubbing works over empty space too. */}
        <rect
          className="stock-chart-hit"
          x={left}
          y={top}
          width={right - left}
          height={bottom - top}
          fill="transparent"
        />
        {scrub ? (
          <g className="stock-chart-scrub" aria-hidden="true">
            <line className="stock-chart-crosshair" x1={scrub.x} x2={scrub.x} y1={top} y2={bottom} />
            <circle className="stock-chart-dot" cx={scrub.x} cy={scrub.y} r="5.5" />
          </g>
        ) : null}
        {earningsMarkers.length > 0 && <g className="stock-chart-earnings-layer" data-visible={showEarnings} aria-hidden="true">
          {earningsMarkers.map(({ date, x, label }) => (
            <g key={date} className="stock-chart-earnings-marker" transform={`translate(${x} ${top + 11})`}>
              <title>Earnings · {label}</title>
              <circle r="9" />
              <text textAnchor="middle" dominantBaseline="central">E</text>
            </g>
          ))}
        </g>}
      </svg>
      {comparison && selectedReturn !== null && (
        <div className="stock-chart-tip stock-chart-comparison">
          <div role={comparison.complete ? "status" : undefined}>
            <strong className={selectedReturn >= 0 ? "stock-positive" : "stock-negative"}>{formatReturn(selectedReturn)}</strong>
            <span>{formatComparisonDate(comparison.start)} → {formatComparisonDate(comparison.end)}</span>
          </div>
          {comparison.complete && <button type="button" aria-label="Clear chart comparison" onClick={() => setComparison(null)}>×</button>}
        </div>
      )}
      {scrub ? (
        <div
          className={"stock-chart-tip" + (scrub.x > (left + right) / 2 ? " is-left" : "")}
          style={{ left: tipLeft }}
        >
          <strong>${fmt(scrub.price, 2)}</strong>
          <span>{CLOSE_DATE_FORMAT.format(new Date(scrub.date + "T00:00:00Z"))}</span>
          {scrub.signal ? (
            <span className={"stock-chart-tip-signal " + (stockSignalClass(scrub.signal) ?? "")}>
              {scrub.signal}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function StockDetail({ ticker, snapshot, snapshotLoading, priceHistory, earnings, isFund, etfOverview }: {
  ticker: string;
  etfOverview: Partial<EtfOverview> | null;
  isFund: boolean; snapshot: CompanySnapshot | null; snapshotLoading: boolean;
  priceHistory: HistoryState;
  earnings: EarningsInfo | undefined;
}) {
  const latestEarnings = earnings?.latest;
  const [showEarnings, setShowEarnings] = useState(false);
  const [totalReturnTicker, setTotalReturnTicker] = useState<string | null>(null);
  const showTotalReturn = totalReturnTicker === ticker;
  const [selection, setSelection] = useState<{ range: ChartRange; ticker: string } | null>(null);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const [showShortSma, setShowShortSma] = useState(true);
  const [showLongSma, setShowLongSma] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [trendHistoryOpen, setTrendHistoryOpen] = useState(false);
  const [signalHistoryByTicker, setSignalHistoryByTicker] = useState<Record<string, SignalChange[]>>({});
  const [signalHistoryLoading, setSignalHistoryLoading] = useState(false);
  const [valuationSeries, setValuationSeries] = useState<{
    ticker: string;
    side: ValuationOverallSide | null;
    peDays: AdjustedPeDay[];
    dailyEv: DailyValuation[];
    /** Snapshot had finished loading when this result was built. */
    snapshotReady: boolean;
  } | null>(null);
  const signalHistoryRef = useRef<HTMLDivElement | null>(null);
  const trendHistoryRef = useRef<HTMLDivElement | null>(null);
  const settledSignalRef = useRef<{ ticker: string; signal: StockSignal | null }>({ ticker: "", signal: null });
  const syncedScreenerRef = useRef<{ ticker: string; signal: StockSignal | null }>({ ticker: "", signal: null });
  const { history, loading, error, loadOlder, loadingOlder } = priceHistory;
  const valuationSide = valuationSeries?.ticker === ticker ? valuationSeries.side : null;

  useEffect(() => {
    setHistoryOpen(false);
    setTrendHistoryOpen(false);
    setSignalHistoryLoading(false);
    // Drop any prior ticker result immediately so we never paint a stale / partial signal.
    setValuationSeries(null);
  }, [ticker]);

  useEffect(() => {
    if (!historyOpen && !trendHistoryOpen) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (historyOpen && !signalHistoryRef.current?.contains(target)) setHistoryOpen(false);
      if (trendHistoryOpen && !trendHistoryRef.current?.contains(target)) setTrendHistoryOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setHistoryOpen(false);
        setTrendHistoryOpen(false);
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [historyOpen, trendHistoryOpen]);

  useEffect(() => {
    // Wait for the company snapshot so we know whether valuation belongs in the signal.
    if (snapshotLoading) return;

    if (!snapshot || snapshot.isFund) {
      setValuationSeries({
        ticker,
        side: null,
        peDays: [],
        dailyEv: [],
        snapshotReady: true,
      });
      return;
    }

    const canLoadEv = snapshot.valuationReview === true;
    const valuationPoints = snapshot.valuationPoints ?? [];
    const controller = new AbortController();
    async function loadValuationSide() {
      try {
        const [dailyRes, peRes] = await Promise.all([
          canLoadEv
            ? fetch(`/api/stock/${encodeURIComponent(ticker)}/valuation-daily`, { signal: controller.signal })
            : Promise.resolve(null),
          fetch(`/api/stock/${encodeURIComponent(ticker)}/adjusted-pe`, { signal: controller.signal }),
        ]);
        if (controller.signal.aborted) return;
        if ((dailyRes && !dailyRes.ok) || !peRes.ok) throw new Error("Valuation inputs could not be refreshed");

        const dailyEv = dailyRes ? (await dailyRes.json() as { daily: DailyValuation[] }).daily : [];
        const { daily: peDays } = await peRes.json() as { daily: AdjustedPeDay[] };
        const overall = currentOverallValuation(dailyEv, valuationPoints, peDays);
        if (!controller.signal.aborted) {
          setValuationSeries({
            ticker,
            side: overall?.side ?? null,
            peDays,
            dailyEv,
            snapshotReady: true,
          });
        }
      } catch {
        if (!controller.signal.aborted) {
          // Final empty result for this ticker — show caution rather than keep spinning forever.
          setValuationSeries({
            ticker,
            side: null,
            peDays: [],
            dailyEv: [],
            snapshotReady: true,
          });
        }
      }
    }
    void loadValuationSide();
    return () => controller.abort();
  }, [ticker, snapshot, snapshotLoading]);

  const chart = useMemo(() => {
    const closes = history?.closes ?? [];
    const dates = history?.dates ?? [];
    if (closes.length < 2) {
      return { closes: [] as number[], shortSma: [] as number[], longSma: [] as number[], dates: [] as string[] };
    }

    // Warm-up window for SMAs when history is short (free plans ≈ 1y).
    const shortSma = closes.map((_, index) => movingAverage(closes, index, 50));
    const longSma = closes.map((_, index) => movingAverage(closes, index, 200));
    return { closes, shortSma, longSma, dates };
  }, [history]);

  // Prepare inputs when data arrives. Calculate the signal for the hovered day only.
  const scrubSignalInputs = useMemo(() => {
    if (!history || history.closes.length < 2 || valuationSeries?.ticker !== ticker || !valuationSeries.snapshotReady) {
      return null;
    }
    const revenueEnds = snapshot && !snapshot.isFund ? (snapshot.filingDates?.revenue ?? []) : [];
    const revenueValues = snapshot && !snapshot.isFund ? snapshot.revenueHistory : [];
    return {
      dates: history.dates,
      closes: history.closes,
      revenueValues,
      revenueEnds,
      roicHistory: snapshot?.signalRoicHistory,
      peDays: valuationSeries.peDays,
      dailyEv: valuationSeries.dailyEv.map(({ date, point }) => ({
        date,
        point: point && point.ev_nopat > 0
          ? { quarter: point.quarter, ev_nopat: point.ev_nopat }
          : null,
      })),
      evQuarters: (snapshot?.valuationPoints ?? []).map(({ quarter, ev_nopat }) => ({
        date: quarter,
        value: ev_nopat,
      })),
    };
  }, [history, snapshot, ticker, valuationSeries]);

  const price = history?.price ?? (snapshot?.sources.prices === "marketstack" ? snapshot.price : null);
  const priceDate = history?.asOf ?? snapshot?.priceAsOf;
  const hasFilings = snapshot?.sources.fundamentals === "edgar";
  // Never substitute sample placeholders for filing-backed fields — show N/A instead of a fake number.
  const marketCapBillions = hasFilings ? snapshot.marketCapBillions : null;
  const dividendYieldPercent = hasFilings ? snapshot.dividendYieldPercent : null;
  const revenueGrowth = hasFilings && !snapshot.isFund
    ? trailingGrowth(snapshot.revenueHistory, snapshot.filingDates?.revenue) : null;
  const signal = stockSignal(revenueGrowth, history, valuationSide, snapshot?.signalRoic);
  const seriesReady = valuationSeries?.ticker === ticker && valuationSeries.snapshotReady;
  // Keep loading until price history, snapshot, and (when applicable) valuation are final —
  // never paint an SMA-only Hold/caution placeholder that later flips to Buy.
  const disruptionResults = useDisruptionResults(isDisruptionTicker(ticker));
  const signalLoading =
    loading
    || snapshotLoading
    || !snapshot
    || !seriesReady;
  // Caution whenever revenue growth and/or valuation side could not be factored in —
  // including stocks with no valuation review (valuationSide stays null).
  const showSignalWarning = !signalLoading && signal !== null &&
    (revenueGrowth === null || valuationSide === null);
  // First open for a ticker: prefer the stored backfill, else compute once and keep it.
  useEffect(() => {
    if (!historyOpen) return;
    if (signalHistoryByTicker[ticker]) {
      setSignalHistoryLoading(false);
      return;
    }
    let cancelled = false;
    setSignalHistoryLoading(true);

    async function loadHistory() {
      try {
        const response = await fetch(
          `/api/stock/${encodeURIComponent(ticker)}/signal-history`,
          { cache: "no-cache" },
        );
        if (cancelled) return;
        if (response.ok) {
          const { changes } = await response.json() as { changes?: SignalChange[] };
          if (Array.isArray(changes) && changes.length) {
            setSignalHistoryByTicker((map) => (
              map[ticker] ? map : { ...map, [ticker]: changes.slice(0, 5) }
            ));
            setSignalHistoryLoading(false);
            return;
          }
        }
      } catch {
        // Fall through to a local walk when the cache is empty or unavailable.
      }
      if (cancelled) return;
      if (!history || history.closes.length < 2 || valuationSeries?.ticker !== ticker || (history.hasOlder && !error)) {
        setSignalHistoryLoading(true);
        return;
      }
      const revenueEnds = snapshot && !snapshot.isFund ? (snapshot.filingDates?.revenue ?? []) : [];
      const revenueValues = snapshot && !snapshot.isFund ? snapshot.revenueHistory : [];
      const changes = recentSignalChanges({
        dates: history.dates,
        closes: history.closes,
        revenueValues,
        revenueEnds,
        roicHistory: snapshot?.signalRoicHistory,
        peDays: valuationSeries.peDays,
        dailyEv: valuationSeries.dailyEv.map(({ date, point }) => ({
          date,
          point: point && point.ev_nopat > 0
            ? { quarter: point.quarter, ev_nopat: point.ev_nopat }
            : null,
        })),
        evQuarters: (snapshot?.valuationPoints ?? []).map(({ quarter, ev_nopat }) => ({
          date: quarter,
          value: ev_nopat,
        })),
      }, 5);
      if (cancelled) return;
      setSignalHistoryByTicker((map) => (
        map[ticker] ? map : { ...map, [ticker]: changes }
      ));
      setSignalHistoryLoading(false);
    }

    void loadHistory();
    return () => {
      cancelled = true;
    };
  }, [historyOpen, history, snapshot, ticker, valuationSeries, signalHistoryByTicker, error]);

  // After history exists for this ticker, prepend live Current signal flips and keep 5.
  useEffect(() => {
    if (signalLoading) return;
    const previous = settledSignalRef.current;
    if (
      previous.ticker === ticker
      && previous.signal
      && signal
      && previous.signal !== signal
    ) {
      const date = (priceDate || history?.asOf || history?.dates.at(-1) || "").slice(0, 10);
      if (date) {
        const entry: SignalChange = { date, from: previous.signal, to: signal };
        setSignalHistoryByTicker((map) => {
          const existing = map[ticker];
          if (!existing) return map;
          const top = existing[0];
          if (top && top.date === entry.date && top.from === entry.from && top.to === entry.to) return map;
          return { ...map, [ticker]: [entry, ...existing].slice(0, 5) };
        });
      }
    }
    settledSignalRef.current = { ticker, signal: signal ?? null };
  }, [ticker, signal, signalLoading, priceDate, history]);

  // Chain reaction: once Graph Analysis settles a Current signal, patch that ticker
  // into Signal Screener + Weekly Digest immediately instead of waiting for a backfill.
  useEffect(() => {
    if (signalLoading || snapshot?.isFund) return;
    const settled = signal ?? null;
    const previous = syncedScreenerRef.current;
    if (previous.ticker === ticker && previous.signal === settled) return;

    let liveChange: SignalChange | null = null;
    if (previous.ticker === ticker && previous.signal && settled && previous.signal !== settled) {
      const date = (priceDate || history?.asOf || history?.dates.at(-1) || "").slice(0, 10);
      if (date) liveChange = { date, from: previous.signal, to: settled };
    }
    syncedScreenerRef.current = { ticker, signal: settled };

    // Fire-and-forget: do not abort on unmount so a remount cannot strand the patch.
    void fetch("/api/signals/strong-buys/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticker, signal: settled, change: liveChange }),
      cache: "no-store",
    })
      .then(async (response) => {
        if (!response.ok) return;
        const data = await response.json() as {
          ticker: string;
          row: {
            ticker: string;
            name: string;
            signal: StockSignal;
            revenueGrowth: number | null;
            price: number | null;
            change: number | null;
            gap: number | null;
            label: string | null;
            marketCapBillions: number | null;
            caution: boolean;
          } | null;
          updated?: boolean;
          change?: SignalChange | null;
        };
        window.dispatchEvent(new CustomEvent("intrisal:strong-buys-sync", { detail: data }));
      })
      .catch(() => {
        // Screener / digest stay on their last published cache if the sync fails.
      });
  }, [ticker, signal, signalLoading, snapshot?.isFund, priceDate, history]);
  const graphDataLoading = loading || snapshotLoading;
  const etfAssets = etfOverview?.facts?.assets;
  const etfExpenseRatio = etfOverview?.facts?.expenseRatio;
  const loadingPlaceholder = <span className="stock-detail-loading" role="status" aria-label="Loading data"><span /><span /><span /></span>;

  const year = chart.closes.slice(-252).filter((value) => value > 0 && Number.isFinite(value));
  const lowCandidate = history?.low52 && history.low52 > 0 ? history.low52 : null;
  const highCandidate = history?.high52 && history.high52 > 0 ? history.high52 : null;
  const low = lowCandidate ?? (year.length ? Math.min(...year) : null);
  const high = highCandidate ?? (year.length ? Math.max(...year) : null);
  const adjustedClose = history?.closes.at(-1);
  const allTimeHigh = history?.allTimeClosingHigh;
  const gainToHigh = adjustedClose && adjustedClose > 0 && allTimeHigh && allTimeHigh > 0
    ? Math.max(0, (allTimeHigh / adjustedClose - 1) * 100) : null;
  const position = price !== null && low !== null && high !== null && high > low
    ? Math.max(0, Math.min(100, ((price - low) / (high - low)) * 100)) : 50;

  const trendChanges = useMemo(() => {
    // A partial history has no prices before its first session. Don't report
    // crossover events until the long SMA has had a full window to warm up.
    const start = history?.hasOlder ? 199 : 0;
    return recentTrendChanges(chart.dates.slice(start), chart.shortSma.slice(start), chart.longSma.slice(start), 5);
  }, [chart, history?.hasOlder]);
  const short = chart.shortSma.at(-1);
  const long = chart.longSma.at(-1);
  const currentTrend = trendChanges[0]?.to ?? (history?.hasOlder && short !== undefined && long !== undefined
    ? short >= long ? "Bullish" : "Bearish"
    : undefined);
  const cross = currentTrend ? { name: `${currentTrend} Trend` as const, up: currentTrend === "Bullish" } : undefined;

  const ranges = availableChartRanges(chart.dates, STOCK_RANGE_OPTIONS, (preset) => preset === "YTD" ? 0 : RANGE_MONTHS[preset]);
  const earliest = history?.earliestDate;
  const rangeOptions = ranges.map(({ range }) => range);
  // Range availability checks normally require actual samples near the range
  // start. Offer older ranges using the database's earliest date, then
  // validate them against the fetched series before drawing.
  if (history?.hasOlder && earliest && chart.dates.length > 1) {
    const last = new Date(chart.dates.at(-1)! + "T00:00:00Z");
    const maxIndex = rangeOptions.indexOf("MAX");
    if (maxIndex !== -1) rangeOptions.splice(maxIndex, 1);
    for (const older of ["5Y", "10Y"] as const) {
      if (Date.parse(earliest) <= monthsBefore(last, RANGE_MONTHS[older]).getTime() + 4 * DAY_MS
        && !rangeOptions.includes(older)) rangeOptions.push(older);
    }
    rangeOptions.push("MAX");
  }
  const preferredRange = selection?.ticker === ticker ? selection.range : "1Y";
  const pendingRange = history?.hasOlder && (preferredRange === "5Y" || preferredRange === "10Y" || preferredRange === "MAX");
  const visibleRange = ranges.find(({ range }) => range === (pendingRange ? "1Y" : preferredRange)) ?? ranges.at(-1);
  const range = visibleRange?.range;
  const rangeStart = visibleRange?.start ?? 0;
  useEffect(() => {
    setScrubIndex(null);
  }, [ticker, range]);
  const priceOnlyChart = useMemo(() => {
    const raw = history?.rawCloses;
    if (!history || !raw || raw.length !== chart.closes.length ||
      !raw.every((close): close is number => close != null && Number.isFinite(close) && close > 0)) return null;
    const splits = new Map(priceSplits(history).map(({ date, factor }) => [date, factor]));
    let factor = 1;
    const prices = raw.slice();
    for (let index = prices.length - 1; index >= 0; index--) {
      prices[index] /= factor;
      factor *= splits.get(chart.dates[index]!) ?? 1;
    }
    return {
      closes: prices,
      shortSma: prices.map((_, index) => movingAverage(prices, index, 50)),
      longSma: prices.map((_, index) => movingAverage(prices, index, 200)),
    };
  }, [chart, history]);
  const seriesLabel = showTotalReturn ? "Reinvested value" : priceOnlyChart ? "Closing price" : "Adjusted close";
  const { rangeCloses, rangeDates, rangeLines } = useMemo(() => {
    const { closes, shortSma, longSma } = showTotalReturn ? chart : priceOnlyChart ?? chart;
    const startingClose = closes[rangeStart];
    const scale = showTotalReturn && startingClose > 0 ? 100 / startingClose : 1;
    const rangeCloses = closes.slice(rangeStart).map((close) => close * scale);
    return {
      rangeCloses,
      rangeDates: chart.dates.slice(rangeStart),
      rangeLines: [rangeCloses, shortSma.slice(rangeStart).map((close) => close * scale),
        longSma.slice(rangeStart).map((close) => close * scale)],
    };
  }, [chart, priceOnlyChart, rangeStart, showTotalReturn]);
  const rangeReturn =
    rangeCloses.length > 1 ? (rangeCloses[rangeCloses.length - 1]! / rangeCloses[0]! - 1) * 100 : 0;
  const canShowEarnings = range != null && range !== "5Y" && range !== "10Y" && range !== "MAX";
  const earningsInRange = canShowEarnings
    ? (earnings?.dates ?? []).filter(date => date >= rangeDates[0]! && date <= rangeDates.at(-1)!)
    : [];
  const scrubActive = scrubIndex !== null && scrubIndex >= 0 && scrubIndex < rangeCloses.length;
  const scrubReturn = scrubActive
    ? (rangeCloses[scrubIndex]! / rangeCloses[0]! - 1) * 100
    : rangeReturn;
  const scrubPrice = scrubActive ? rangeCloses[scrubIndex]! : null;
  const scrubDate = scrubActive ? rangeDates[scrubIndex]! : null;
  const scrubSignal = useMemo(() => scrubIndex !== null && scrubActive && scrubSignalInputs
    ? stockSignalAsOf(scrubSignalInputs, rangeStart + scrubIndex)
    : null, [scrubIndex, scrubActive, scrubSignalInputs, rangeStart]);

  return (
    <section className="panel stock-detail" data-fund={isFund || undefined} aria-label={ticker + (isFund ? " ETF details" : " stock details")}>
      <article className="stock-chart-panel">
        <header className="analysis-quote">
          <div>
            <h2 className="analysis-eyebrow">{ticker} / Closing price</h2>
            <div className={price === null ? "stock-snapshot-unavailable" : "stock-snapshot-price"}>
              {price === null ? graphDataLoading ? loadingPlaceholder : "Data unavailable" : <AnimatedPrice price={price} />}
            </div>
            {priceDate && <time className="stock-snapshot-date" dateTime={priceDate}>
              Close as of {CLOSE_DATE_FORMAT.format(new Date(priceDate + "T00:00:00Z"))}
            </time>}
          </div>
          <div className="stock-chart-menu">
            {range && <div className="stock-chart-controls">
              <div className="stock-chart-filters">
                <button type="button" className="stock-earnings-filter" aria-pressed={showTotalReturn}
                  title="Show the value of $100 with dividends reinvested, using adjusted closes"
                  onClick={() => {
                    setScrubIndex(null);
                    setTotalReturnTicker(showTotalReturn ? null : ticker);
                  }}>Total Return</button>
                {!isFund && canShowEarnings && <button type="button" className="stock-earnings-filter"
                  aria-label="Show earnings dates" aria-pressed={showEarnings && earningsInRange.length > 0}
                  disabled={earningsInRange.length === 0}
                  title={earnings ? (earningsInRange.length ? "Show or hide earnings dates" : "No earnings dates in this range") : "Loading earnings dates"}
                  onClick={() => setShowEarnings(visible => !visible)}>Earnings</button>}
              </div>
              <ChartRangeControl range={range} options={rangeOptions} onChange={(item) => {
                setScrubIndex(null);
                setSelection({ range: item, ticker });
                if (item === "5Y" || item === "10Y" || item === "MAX") loadOlder();
              }} />
            </div>}
            {pendingRange && loadingOlder && <span role="status" className="stock-scrub-hint">Loading older prices…</span>}
            <div className={"stock-chart-return" + (scrubActive ? " is-scrubbing" : "")}>
              {scrubActive && scrubPrice !== null && scrubDate ? (
                <>
                  <span className="stock-chart-return-label">
                    {CLOSE_DATE_FORMAT.format(new Date(scrubDate + "T00:00:00Z"))}
                    <span className={"stock-chart-scrub-return " + (scrubReturn >= 0 ? "stock-positive" : "stock-negative")}>
                      {" · "}{formatReturn(scrubReturn)}
                    </span>
                    {scrubSignal ? (
                      <span className={"stock-chart-scrub-signal " + (stockSignalClass(scrubSignal) ?? "")}>
                        {" · "}{scrubSignal}
                      </span>
                    ) : null}
                  </span>
                  <strong className="stock-chart-scrub-price">${fmt(scrubPrice, 2)}</strong>
                </>
              ) : (
                <>
                  {range && <span className="stock-chart-return-label">{showTotalReturn ? "Total return" : priceOnlyChart ? "Price return" : "Adjusted return"}</span>}
                  {rangeCloses.length > 1 ? <AnimatedReturn value={rangeReturn} /> : graphDataLoading ? loadingPlaceholder : <span className="stock-chart-return-label">Data unavailable</span>}
                </>
              )}
            </div>
          </div>
        </header>
        <div className="stock-chart-header">
        </div>
        {loading && !history ? (
          <div className="stock-chart-loading" role="status" aria-label="Loading closing prices">
            <span className="stock-chart-spinner" aria-hidden="true" />
          </div>
        ) : range && rangeCloses.length > 1 ? (
          <PriceChart
            key={ticker + ":" + range + ":" + showTotalReturn}
            ticker={ticker}
            range={range}
            seriesLabel={seriesLabel}
            quickReveal
            dates={rangeDates}
            hoverIndex={scrubIndex}
            hoverSignal={scrubSignal}
            lines={rangeLines}
            showShortSma={showShortSma}
            showLongSma={showLongSma}
            showEarnings={showEarnings}
            earningsDates={earningsInRange}
            onScrub={setScrubIndex}
          />
        ) : (
          <p className="stock-chart-status">Data unavailable. {error || "No price history available yet."}</p>
        )}
        <ul className="stock-legend" aria-label="Chart legend">
          <li className="stock-close">{showTotalReturn ? "Value of $100 · dividends reinvested" : seriesLabel}</li>
          {range && rangeCloses.length > 1 && <li className="stock-baseline-key">Baseline ${fmt(rangeCloses[0]!, 2)}</li>}
          <li className={"stock-sma-short" + (!showShortSma ? " is-hidden" : "")}>
            <button type="button" className="stock-legend-toggle" aria-pressed={showShortSma} onClick={() => setShowShortSma((visible) => !visible)}>50-day SMA</button>
          </li>
          <li className={"stock-sma-long" + (!showLongSma ? " is-hidden" : "")}>
            <button type="button" className="stock-legend-toggle" aria-pressed={showLongSma} onClick={() => setShowLongSma((visible) => !visible)}>200-day SMA</button>
          </li>
        </ul>
        {earningsInRange.length > 0 && <div className="stock-chart-earnings-list" data-visible={showEarnings} aria-hidden={!showEarnings}>
          <div className="stock-chart-earnings-list-clip">
            <p className="stock-chart-earnings-dates">
              <strong>Earnings dates</strong>
              {earningsInRange.map(date => <time key={date} dateTime={date}>{CLOSE_DATE_FORMAT.format(new Date(date))}</time>)}
            </p>
          </div>
        </div>}
      </article>
      {isFund && <EtfHoldingsPanel overview={etfOverview} />}
      <aside className="stock-snapshot" aria-label="Signal and market statistics">
        <dl>
          <div ref={signalHistoryRef}>
            <dt className="stock-current-signal-heading">
              <span>Current signal</span>
              {!signalLoading && isDisruptionTicker(ticker) && <DisruptionBadge ticker={ticker} results={disruptionResults} />}
            </dt>
            <dd
              aria-busy={signalLoading}
              className={[
                "stock-signal-row",
                signalLoading ? "is-loading" : "is-ready",
                !signalLoading ? stockSignalClass(signal) : undefined,
              ].filter(Boolean).join(" ")}
            >
              {signalLoading
                ? loadingPlaceholder
                : signal === "Buy" || signal === "Strong Buy"
                  ? <SnapshotGlow label={signal} />
                  : signal ?? "Data unavailable"}
              {!signalLoading && showSignalWarning && <SignalDataWarning />}
              {!signalLoading && history && history.closes.length > 1 && (
                <SignalHistoryMenu
                  changes={signalHistoryByTicker[ticker] ?? []}
                  open={historyOpen}
                  loading={historyOpen && !signalHistoryByTicker[ticker] && signalHistoryLoading}
                  onToggle={() => {
                    setTrendHistoryOpen(false);
                    if (!historyOpen && !signalHistoryByTicker[ticker]) loadOlder();
                    setHistoryOpen((open) => !open);
                  }}
                />
              )}
            </dd>
          </div>
          <div ref={trendHistoryRef} className="stock-market-trend">
            <dt>Market trend</dt>
            <dd className={["stock-trend-row", cross ? (cross.up ? "stock-positive" : "stock-negative") : undefined].filter(Boolean).join(" ")}>
              {graphDataLoading && !cross
                ? loadingPlaceholder
                : cross?.up
                  ? <SnapshotGlow label={cross.name} />
                  : (cross?.name ?? (chart.closes.length ? "No crossover yet" : "Data unavailable"))}
              {!graphDataLoading && chart.closes.length > 1 && (
                <TrendHistoryMenu
                  changes={trendChanges}
                  open={trendHistoryOpen}
                  loading={loadingOlder}
                  onToggle={() => {
                    setHistoryOpen(false);
                    if (!trendHistoryOpen) loadOlder();
                    setTrendHistoryOpen((open) => !open);
                  }}
                />
              )}
            </dd>
          </div>
          {isFund ? <>
            <div className="stock-etf-assets">
              <dt>Assets</dt>
              <dd className="stock-trend-row">{etfAssets ? (
                <span title={etfAssets.source}>
                  {new Intl.NumberFormat("en-US", { style: "currency", currency: etfAssets.currency,
                    currencyDisplay: "code", notation: "compact", maximumFractionDigits: 2 }).format(etfAssets.amount)}
                </span>
              ) : etfOverview?.facts !== undefined ? <span className="stock-stat-unavailable">Data unavailable</span> : loadingPlaceholder}</dd>
            </div>
            <div>
              <dt>Expense ratio</dt>
              <dd>{etfExpenseRatio ? (
                <span title={etfExpenseRatio.label + " · " + etfExpenseRatio.source}>
                  {etfExpenseRatio.percent.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}%
                </span>
              ) : etfOverview?.facts !== undefined ? <span className="stock-stat-unavailable">Data unavailable</span> : loadingPlaceholder}</dd>
            </div>
          </> : <>
            <div>
              <dt>Market cap</dt>
              <dd>
                {marketCapBillions == null && graphDataLoading ? loadingPlaceholder : marketCapBillions == null
                  ? <span className="stock-stat-unavailable">Data unavailable</span>
                  : marketCapBillions >= 1000
                    ? "$" + fmt(marketCapBillions / 1000, 2) + "T"
                    : "$" + fmt(marketCapBillions, 2) + "B"}
              </dd>
            </div>
            <div>
              <dt>Dividend Yield</dt>
              <dd className="stock-trend-row">
                {dividendYieldPercent == null ? graphDataLoading ? loadingPlaceholder : <span className="stock-stat-unavailable">Data unavailable</span> : fmt(dividendYieldPercent, 2) + "%"}
                {!snapshotLoading && (
                  <DividendHistoryMenu key={ticker} ticker={ticker} isFund={snapshot?.isFund ?? false}
                    allowDiscovery={dividendYieldPercent != null && dividendYieldPercent > 0} />
                )}
              </dd>
            </div>
            <div>
              <dt>Latest earnings</dt>
              <dd>{latestEarnings ? (
                <time dateTime={latestEarnings.date}>{CLOSE_DATE_FORMAT.format(new Date(latestEarnings.date))}</time>
              ) : latestEarnings === undefined ? loadingPlaceholder : (
                <span className="stock-stat-unavailable">Data unavailable</span>
              )}</dd>
            </div>
          </>}
          <div>
            <dt className="stock-range-heading">
              <span>52-Week Range</span>
              {gainToHigh !== null && <small title="Gain needed to reach the highest daily close in stored history">
                (<span className={gainToHigh > 15 ? "stock-positive" : undefined}>{fmt(gainToHigh, 1)}%</span> to all-time high)
              </small>}
            </dt>
            {low !== null && high !== null ? <dd className="stock-range">
              <div className="stock-range-track" aria-hidden="true">
                <span style={{ left: position + "%" }} />
              </div>
              <div className="stock-range-labels">
                <span>${fmt(low, 2)}</span>
                <span>${fmt(high, 2)}</span>
              </div>
            </dd> : <dd>{graphDataLoading ? loadingPlaceholder : "Data unavailable"}</dd>}
          </div>
        </dl>
      </aside>
    </section>
  );
}
