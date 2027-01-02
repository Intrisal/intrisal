"use client";

import { useCallback, useId, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, animate, motion } from "motion/react";
import { MotionSettings, prefersReducedMotion } from "@/components/MotionSettings";
import { AnimatedPrice, AnimatedReturn, formatReturn } from "@/components/AnimatedPrice";
import { ChartOptionsMenu, type ChartOption } from "@/components/ChartOptionsMenu";
import { ChartDetails, ChartLayer, ChartSpinner, LoadingDots, MENU_MOTION, StockChartReveal } from "@/components/StockChartMotion";
import { EtfHoldingsPanel } from "@/components/EtfHoldingsPanel";
import { MuseDisruptionContext, type RiskFactorAvailability } from "@/components/MuseDisruptionContext";
import { SignalExplanation } from "@/components/SignalExplanation";
import { SignalDataWarning } from "@/components/SignalDataWarning";
import { graphRanges, ChartRangeControl, monthsBefore, RANGE_MONTHS, STOCK_RANGE_OPTIONS, type ChartRange } from "@/components/ChartRangeControl";
import { fmt, isCanadianFund } from "@/lib/market";
import { priceChartAxis } from "@/lib/chartAxis";
import { volumeBars, type VolumeBars } from "@/lib/volumeBars";
import { volumeProfile, type VolumeProfile } from "@/lib/volumeProfile";
import { ProfileBars, VolumeProfilePanel, type ProfileBar } from "@/components/VolumeProfilePanel";
import { baselineBands } from "@/lib/baselineBands";
import type { GraphOverview } from "@/lib/companyData";
import { DAY_MS } from "@/lib/fiscalQuarter";
import { movingAverageSeries, stockSignalClass, type SignalFactorAvailability } from "@/lib/stockSignal";
import { momentumOf, rsi14 } from "@/lib/rsi";
import { graphHoverSignal, recentSignalChanges, type SignalChange } from "@/lib/signalHistory";
import { recentTrendChanges, trendClass, type TrendChange } from "@/lib/trendHistory";
import type { HistoryState } from "@/lib/useMarketData";
import { priceSplits } from "@/lib/valuationReview";
import type { ValuationHistories } from "@/lib/useValuationHistories";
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
    <motion.svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" initial={false} animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.18 }}>
      <path
        d="M4.4 6.3 8 9.9l3.6-3.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </motion.svg>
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
      const bottom = dockRect && dockRect.width > dockRect.height && dockRect.top > 0
        ? dockRect.top : window.innerHeight;
      const below = bottom - anchor.bottom - 22;
      const top = window.innerWidth <= 700 ? Math.max(0,
        document.querySelector(".stock-analysis-switch")?.getBoundingClientRect().bottom ?? 0,
        document.querySelector(".stock-holding-badge")?.getBoundingClientRect().bottom ?? 0,
      ) : 0;
      const above = anchor.top - top - 24;
      const openAbove = menu.scrollHeight > below && above > below;
      menu.style.maxHeight = Math.max(100, Math.min(440, openAbove ? above : below)) + "px";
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
      <AnimatePresence>
      {open ? (
        <motion.div key="menu" {...MENU_MOTION} ref={menuRef} className={`signal-history-menu ${placement}`} id={menuId} role="region" aria-label="Signal history">
          <p className="signal-history-heading">Signal history</p>
          {loading ? (
            <p className="signal-history-empty" role="status" aria-label="Loading signal history">
              <span className="stock-detail-loading"><LoadingDots /></span>
            </p>
          ) : changes.length ? (
            <ul>
              {changes.map((change) => (
                <li key={`${change.date}-${change.from}-${change.to}`}>
                  <span className="signal-history-transition" data-tooltip={change.reasons?.join(" ")}>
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
        </motion.div>
      ) : null}
      </AnimatePresence>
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
      <AnimatePresence>
      {open ? (
        <motion.div key="menu" {...MENU_MOTION} ref={menuRef} className={`signal-history-menu ${placement}`} id={menuId} role="region" aria-label="Market trend history">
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
        </motion.div>
      ) : null}
      </AnimatePresence>
    </div>
  );
}

function DividendHistoryMenu({ ticker, isFund, allowDiscovery, payments, onPayments }: {
  ticker: string;
  isFund: boolean;
  allowDiscovery: boolean;
  payments: DividendPayment[];
  onPayments: (rows: DividendPayment[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState(false);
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
    const query = open ? "?refresh=1" : "?storedOnly=1";
    if (open) setChecking(true);
    void fetch(`/api/stock/${encodeURIComponent(ticker)}/dividends${query}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Dividend history unavailable");
        return (await response.json() as { payments: DividendPayment[] }).payments;
      })
      .then((rows) => { if (!controller.signal.aborted) onPayments(rows); })
      .catch(() => undefined)
      .finally(() => { if (!controller.signal.aborted) setChecking(false); });
    return () => controller.abort();
  }, [ticker, open, onPayments]);

  if (!payments.length && !allowDiscovery) return null;

  return (
    <div className="signal-history" ref={root}>
      <button ref={toggle} type="button" className="signal-history-toggle" aria-expanded={open}
        aria-controls={menuId} aria-label={heading} onClick={() => setOpen((value) => !value)}>
        <SignalHistoryChevron open={open} />
      </button>
      <AnimatePresence>
      {open && (
        <motion.div key="menu" {...MENU_MOTION} ref={menuRef} className={`signal-history-menu ${placement}`} id={menuId} role="region" aria-label={heading}>
          <p className="signal-history-heading">{payments[0]?.exDate ? "Ex-dividend dates" : heading}</p>
          {payments.length ? <ul>
            {payments.slice(0, 5).map(({ date, amount, currency }) => (
              <li key={`${date}-${amount}-${currency}`}>
                <span className="signal-history-transition">
                  {new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 6 }).format(amount)}
                  {" per "}{isFund ? "unit" : "share"}
                </span>
                <time dateTime={date}>{CLOSE_DATE_FORMAT.format(new Date(date + "T00:00:00Z"))}</time>
              </li>
            ))}
          </ul> : <p className="signal-history-empty" role="status">
            {checking ? "Checking payment history…" : "No verified payments available."}
          </p>}
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
}

const VOLUME_FORMAT = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const PRICE_CHART_WIDTH = 720;
const PRICE_CHART_HEIGHT = 378;

function usePriceChartHeight(hasEarningsDates: boolean) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(PRICE_CHART_HEIGHT);
  const [targetIntervals, setTargetIntervals] = useState(4);
  // Where the chart sits inside the card, so the volume profile can line up with it.
  const [box, setBox] = useState({ top: 0, height: 0 });

  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    const panel = wrap?.closest<HTMLElement>(".stock-chart-panel");
    if (!wrap || !panel) return;

    const desktop = window.matchMedia("(min-width: 901px)");
    const header = panel.querySelector(".analysis-quote");
    const footer = [...panel.querySelectorAll<HTMLElement>(".stock-legend, .stock-chart-earnings-list")];

    function fit() {
      if (!wrap || !panel) return;
      // Read the layout itself, not the on-screen box, which Motion may be moving.
      const card = wrap.closest<HTMLElement>(".stock-detail");
      const zoom = wrap.currentCSSZoom ?? 1;
      const cardTop = card ? card.getBoundingClientRect().top + card.clientTop * zoom : 0;
      let offsetTop = 0;
      for (let node: HTMLElement | null = wrap; node && node !== card; node = node.offsetParent as HTMLElement | null) {
        offsetTop += node.offsetTop + (node === wrap ? 0 : node.clientTop);
      }
      if (desktop.matches) {
        const top = cardTop + offsetTop * zoom + window.scrollY;
        const belowChart = footer.reduce((sum, element) => {
          const style = getComputedStyle(element);
          return sum + element.offsetHeight + parseFloat(style.marginTop) + parseFloat(style.marginBottom);
        }, parseFloat(getComputedStyle(panel).paddingBottom));
        const room = Math.max(220, Math.floor(window.innerHeight - top - belowChart - 16));
        wrap.style.setProperty("--stock-chart-height-limit", `${room}px`);
      } else {
        wrap.style.removeProperty("--stock-chart-height-limit");
      }
      const size = getComputedStyle(wrap);
      const nextWidth = parseFloat(size.width);
      const nextHeight = parseFloat(size.height);
      if (!(nextWidth > 0 && nextHeight > 0)) return;
      setBox(box => Math.abs(box.top - offsetTop) < 0.1 && Math.abs(box.height - nextHeight) < 0.1 ? box : { top: offsetTop, height: nextHeight });
      setHeight(desktop.matches ? PRICE_CHART_WIDTH * nextHeight / nextWidth : PRICE_CHART_HEIGHT);
      setTargetIntervals(nextHeight * zoom < 210 ? 2 : nextHeight * zoom < 300 ? 3 : 4);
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

  return { wrapRef, height, targetIntervals, box };
}

/** Slides from 0 to 1, by default in the same 230ms as the earnings dates. */
function useSlide(open: boolean, duration = 230, initial = open ? 1 : 0) {
  const target = open ? 1 : 0;
  const [shown, setShown] = useState(initial);
  const current = useRef(initial);

  useEffect(() => {
    const from = current.current;
    if (from === target) return;
    const show = (next: number) => {
      current.current = next;
      setShown(next);
    };
    if (prefersReducedMotion()) {
      show(target);
      return;
    }
    const slide = animate(from, target, { duration: duration / 1000, ease: "easeInOut", onUpdate: show });
    return () => slide.stop();
  }, [target, duration]);

  return shown;
}

// The window needs the same room as the ETF holdings window.
const PROFILE_WINDOW = "(min-width: 1290px)";
// Up to here, the open window leaves no room for the chart options label.
const PROFILE_TIGHT = "(min-width: 1290px) and (max-width: 1439px)";
function useMediaQuery(media: string) {
  const subscribe = useCallback((onChange: () => void) => {
    const query = window.matchMedia(media);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, [media]);
  return useSyncExternalStore(subscribe, () => window.matchMedia(media).matches, () => false);
}

/** Bar sizes by vertical position, kept so a new range can reshape from the last one. */
type ProfileShape = { from: number; to: number; size: number }[];

function PriceChart({
  ticker,
  lines,
  range,
  seriesLabel,
  slowReveal,
  dates,
  hoverIndex,
  hoverSignal,
  showShortSma,
  showLongSma,
  showEarnings,
  earningsDates,
  showVolume,
  volume,
  volumes,
  profile,
  showProfile,
  profileHost,
  profileShape,
  onScrub,
}: {
  ticker: string;
  lines: number[][];
  range: ChartRange;
  seriesLabel: string;
  slowReveal: boolean;
  dates: string[];
  hoverIndex: number | null;
  hoverSignal: ReturnType<typeof graphHoverSignal>;
  showShortSma: boolean;
  showLongSma: boolean;
  showEarnings: boolean;
  earningsDates: string[];
  showVolume: boolean;
  volume: VolumeBars | null;
  volumes: (number | null)[] | undefined;
  profile: VolumeProfile | null;
  showProfile: boolean;
  profileHost: HTMLElement | null;
  profileShape: RefObject<ProfileShape | null>;
  onScrub?: (index: number | null) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ pointerId: number; start: number; clientX: number } | null>(null);
  const [comparison, setComparison] = useState<{ start: number; end: number; complete: boolean } | null>(null);
  const { wrapRef, height, targetIntervals, box } = usePriceChartHeight(earningsDates.length > 0);
  const right = 704;
  const top = 14;
  const plotBottom = height - 34;
  // Volume sits in its own strip so bars never cover the price line.
  const volumeSlide = useSlide(showVolume && volume !== null);
  const volumeHeight = (plotBottom - top) * 0.17 * volumeSlide;
  const bottom = plotBottom - volumeHeight - 12 * volumeSlide;
  const profileOpen = showProfile && profile !== null;
  const profileSlide = useSlide(profileOpen, 320);
  const profileGrow = useSlide(profileOpen, 700, 0);
  const profileBeside = useMediaQuery(PROFILE_WINDOW);
  const [profileRow, setProfileRow] = useState<number | null>(null);
  const previousShape = useRef(profileShape.current);
  // Ignore non-positive glitch values so a bad close cannot pin the axis at $0.
  const closes = lines[0] ?? [];
  const visibleSeries = useMemo(() => lines
    .map((line, index) => ({ line, index }))
    .filter(({ index }) => index === 0 || (index === 1 ? showShortSma : showLongSma)), [lines, showShortSma, showLongSma]);
  const axes = useMemo(() => {
    const values = visibleSeries.flatMap(({ line }) => line).filter((value) => Number.isFinite(value) && value > 0);
    const low = values.length ? Math.min(...values) : 0;
    const high = values.length ? Math.max(...values) : 1;
    const closed = priceChartAxis(low, high, targetIntervals);
    // Daily highs and lows can reach past the closing prices.
    return { closed, open: profile ? priceChartAxis(Math.min(low, profile.low), Math.max(high, profile.high), targetIntervals) : closed };
  }, [visibleSeries, targetIntervals, profile]);
  const { edgeStep, ticks } = profileOpen ? axes.open : axes.closed;
  const min = axes.closed.min + (axes.open.min - axes.closed.min) * profileSlide;
  const max = axes.closed.max + (axes.open.max - axes.closed.max) * profileSlide;
  const priceTicks = ticks.filter(value => value >= min - edgeStep / 100 && value <= max + edgeStep / 100);
  const priceDecimals = edgeStep.toFixed(12).replace(/0+$/, "").split(".")[1]?.length ?? 0;
  const left = Math.max(34, fmt(ticks.at(-1)!, priceDecimals).length * 11 + 19);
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
  const linePoints = useMemo(() => visibleSeries.map(({ line }) => line
    .map((value, i) => `${xAt(timestamps[i]!).toFixed(2)},${yAt(value).toFixed(2)}`)
    .join(" ")), [visibleSeries, timestamps, xAt, yAt]);
  const closeBands = useMemo(() => baselineBands(
    closes,
    timestamps.map(time => xAt(time)),
    closes.map(value => yAt(value)),
    baselinePrice,
    baselineY,
  ), [baselinePrice, baselineY, closes, timestamps, xAt, yAt]);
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
    volume: showVolume && volume ? volumes?.[hoverIndex] : null,
  } : null;
  const tipLeft = scrub ? `${(scrub.x / PRICE_CHART_WIDTH) * 100}%` : "0%";
  const startPrice = comparison ? closes[comparison.start] : undefined;
  const endPrice = comparison ? closes[comparison.end] : undefined;
  const selectedReturn = startPrice != null && endPrice != null && startPrice > 0 && endPrice > 0
    && Number.isFinite(startPrice) && Number.isFinite(endPrice) ? (endPrice / startPrice - 1) * 100 : null;
  const formatComparisonDate = (index: number) => CLOSE_DATE_FORMAT.format(new Date(timestamps[index]!));
  const profileBars: ProfileBar[] = profile && profileSlide > 0 ? profile.rows.map((row, index) => {
    const y = yAt(row.high);
    const middle = ((y + yAt(row.low)) / 2 - top) / (bottom - top);
    const before = previousShape.current?.find(bar => middle >= bar.from && middle < bar.to)?.size ?? 0;
    // Bars start one after another from the lowest price up.
    const progress = Math.min(1, Math.max(0, profileGrow * 1.7 - 0.7 * index / profile.rows.length));
    const grown = 1 - (1 - progress) ** 3;
    const volume = row.up + row.down;
    return {
      y: y + 0.5, height: Math.max(0.5, yAt(row.low) - y - 1), level: row.level,
      size: before + (volume / profile.max - before) * grown, upShare: volume ? row.up / volume : 0,
    };
  }) : [];
  useEffect(() => {
    if (!profileOpen) {
      previousShape.current = null;
      profileShape.current = null;
    } else if (profileGrow === 1) {
      profileShape.current = profileBars.map(bar => ({
        from: (bar.y - 0.5 - top) / (bottom - top), to: (bar.y + bar.height + 0.5 - top) / (bottom - top), size: bar.size,
      }));
    }
  // Record the settled shape only.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileOpen, profileGrow === 1, profile]);
  const scrubRow = scrub && profile ? profile.rows.findIndex(row => scrub.price >= row.low && scrub.price < row.high) : -1;
  const activeRow = !profileOpen ? null : profileRow !== null && profileRow < (profile?.rows.length ?? 0) ? profileRow : scrubRow >= 0 ? scrubRow : null;
  const volumeBarWidth = volume ? Math.min(14, (right - left) * DAY_MS / span * volume.days * 0.78) : 0;
  const earningsMarkers = earningsDates.map(date => ({
    date,
    x: xAt(Date.parse(date)),
    label: CLOSE_DATE_FORMAT.format(new Date(date)),
  }));

  return (
    <motion.div ref={wrapRef} className={"stock-chart-wrap" + (scrub ? " is-scrubbing" : "")}
      initial={{ opacity: 0.45 }} animate={{ opacity: 1 }} transition={{ duration: 0.26, ease: "easeOut" }}>
      <svg
        ref={svgRef}
        className="stock-chart"
        viewBox={`0 0 ${PRICE_CHART_WIDTH} ${height}`}
        role="img"
        aria-label={`${ticker} ${seriesLabel.toLowerCase()} against a starting value of $${fmt(baselinePrice, 2)}${showShortSma ? " with 50-day moving average" : ""}${showLongSma ? " with 200-day moving average" : ""}${showVolume && volume ? ", with trading volume below" : ""}. Hover for details, or drag between dates to measure the return.`}
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onLostPointerCapture={onPointerCancel}
      >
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
        {profile && profileSlide > 0 && <g opacity={profileGrow} aria-hidden="true">
          {profile.zones.map(zone => (
            <rect key={zone.low} className="volume-profile-zone" data-level={zone.level}
              x={left} width={right - left} y={yAt(zone.high)} height={yAt(zone.low) - yAt(zone.high)} />
          ))}
          <line className="volume-profile-peak" x1={left} x2={right}
            y1={yAt((profile.rows[profile.peak]!.low + profile.rows[profile.peak]!.high) / 2)}
            y2={yAt((profile.rows[profile.peak]!.low + profile.rows[profile.peak]!.high) / 2)} />
          {profileRow !== null && profileBars[profileRow] && <rect className="volume-profile-hover"
            x={left} width={right - left} y={profileBars[profileRow].y} height={profileBars[profileRow].height} />}
          {!profileBeside && <g className="volume-profile-overlay">
            <ProfileBars bars={profileBars} x={left} width={(right - left) * 0.3} active={activeRow} />
          </g>}
        </g>}
        <StockChartReveal left={left} right={right} top={top} bottom={plotBottom}
          duration={slowReveal ? 0.68 : 0.28} ease={slowReveal ? [0.22, 0.61, 0.36, 1] : [0.25, 0.46, 0.45, 0.94]}>
          {volume && volumeSlide > 0 && <g opacity={volumeSlide}>{volume.bars.map((bar) => {
            const barHeight = Math.max(volumeSlide, bar.value / volume.max * volumeHeight);
            return (
              <rect key={bar.start} className="stock-chart-volume"
                data-active={scrub && scrub.index >= bar.start && scrub.index <= bar.end || undefined}
                x={xAt(bar.time) - volumeBarWidth / 2} y={plotBottom - barHeight} width={volumeBarWidth} height={barHeight} />
            );
          })}</g>}
          {closeBands.map((band, index) => (
            <polygon key={`fill-${index}`} className="stock-chart-band" data-side={band.side} points={band.fill} opacity={1 - profileSlide} />
          ))}
          <line className="stock-chart-baseline" x1={left} x2={right} y1={baselineY} y2={baselineY} />
          {closeBands.map((band, index) => (
            <polyline key={`close-${index}`} className="stock-close" data-side={band.side} points={band.line} />
          ))}
          {linePoints.map((points, index) => visibleSeries[index]!.index === 0 ? null : (
            <polyline
              key={visibleSeries[index]!.index}
              className={["stock-close", "stock-sma-short", "stock-sma-long"][visibleSeries[index]!.index]}
              points={points}
            />
          ))}
        </StockChartReveal>
        {profile && profileSlide > 0 && <g opacity={profileGrow} aria-hidden="true">
          {profile.zones.filter(zone => yAt(zone.low) - yAt(zone.high) >= (profileBeside ? 15 : 20)).map(zone => (
            <text key={zone.low} className="volume-profile-label" data-level={zone.level} x={right - 6}
              y={(yAt(zone.low) + yAt(zone.high)) / 2} textAnchor="end" dominantBaseline="central">
              {zone.level === "high" ? "High volume" : "Low volume"}
            </text>
          ))}
        </g>}
        <ChartLayer show={showEarnings && earningsMarkers.length > 0} className="stock-chart-earnings-layer">
          {earningsMarkers.map(({ date, x }) => (
            <line key={date} className="stock-chart-earnings-guide" x1={x} x2={x} y1={top} y2={plotBottom} />
          ))}
        </ChartLayer>
        {comparison && timestamps[comparison.start] != null && timestamps[comparison.end] != null && (
          <rect
            className="stock-chart-selection"
            x={Math.min(xAt(timestamps[comparison.start]!), xAt(timestamps[comparison.end]!))}
            y={top}
            width={Math.abs(xAt(timestamps[comparison.end]!) - xAt(timestamps[comparison.start]!))}
            height={plotBottom - top}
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
                <line className="stock-chart-crosshair" x1={x} x2={x} y1={top} y2={plotBottom} />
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
          height={plotBottom - top}
          fill="transparent"
        />
        {scrub ? (
          <g className="stock-chart-scrub" aria-hidden="true">
            <line className="stock-chart-crosshair" x1={scrub.x} x2={scrub.x} y1={top} y2={plotBottom} />
            <circle className="stock-chart-dot" cx={scrub.x} cy={scrub.y} r="5.5" />
          </g>
        ) : null}
        <ChartLayer show={showEarnings && earningsMarkers.length > 0} className="stock-chart-earnings-layer">
          {earningsMarkers.map(({ date, x, label }) => (
            <g key={date} className="stock-chart-earnings-marker" transform={`translate(${x} ${top + 11})`}
              data-tooltip={`Earnings · ${label}`}>
              <circle r="9" />
              <text textAnchor="middle" dominantBaseline="central">E</text>
            </g>
          ))}
        </ChartLayer>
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
          {scrub.volume ? <span>Volume {VOLUME_FORMAT.format(scrub.volume)}</span> : null}
          {scrub.signal ? (
            <span className={"stock-chart-tip-signal " + (stockSignalClass(scrub.signal.value) ?? "")} data-tooltip={scrub.signal.title}>
              {scrub.signal.label}
            </span>
          ) : null}
        </div>
      ) : null}
      {profile && profileSlide > 0 && profileBeside && profileHost && createPortal(
        <VolumeProfilePanel ticker={ticker} range={range} profile={profile} bars={profileBars}
          plot={{ top: box.top, height: box.height, units: height }} active={activeRow} onHover={setProfileRow} />,
        profileHost,
      )}
    </motion.div>
  );
}

export function StockDetail({ defaultRange = "1Y", ticker, snapshot, snapshotLoading, priceHistory, earnings, valuationHistories, onRequestValuation, isFund, etfOverview }: {
  defaultRange?: ChartRange;
  ticker: string;
  etfOverview: Partial<EtfOverview> | null;
  isFund: boolean; snapshot: Omit<GraphOverview, "view" | "format"> | null; snapshotLoading: boolean;
  priceHistory: HistoryState;
  earnings: EarningsInfo | undefined;
  valuationHistories: ValuationHistories;
  onRequestValuation?: () => void;
}) {

  const [showEarnings, setShowEarnings] = useState(false);
  const [totalReturnTicker, setTotalReturnTicker] = useState<string | null>(null);
  const [selection, setSelection] = useState<{ range: ChartRange; ticker: string } | null>(null);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const [showShortSma, setShowShortSma] = useState(true);
  const [showLongSma, setShowLongSma] = useState(true);
  const [showVolume, setShowVolume] = useState(true);
  const [showProfile, setShowProfile] = useState(false);
  const [profileHost, setProfileHost] = useState<HTMLElement | null>(null);
  const profileShape = useRef<ProfileShape | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [trendHistoryOpen, setTrendHistoryOpen] = useState(false);
  const [timeline, setTimeline] = useState<{ ticker: string; snapshot: typeof snapshot; changes: SignalChange[] } | null>(null);
  const activeHistory = timeline?.ticker === ticker && timeline.snapshot === snapshot ? timeline.changes : undefined;
  const pendingHistory = useRef<{ ticker: string; snapshot: typeof snapshot; request: Promise<SignalChange[] | null> } | null>(null);
  const [signalHistoryLoading, setSignalHistoryLoading] = useState(false);
  const [riskFactors, setRiskFactors] = useState<RiskFactorAvailability | null>(null);
  const signalHistoryRef = useRef<HTMLDivElement | null>(null);
  const trendHistoryRef = useRef<HTMLDivElement | null>(null);
  const { history, loading, error, loadOlder, loadingOlder } = priceHistory;

  useEffect(() => {
    setHistoryOpen(false);
    setTrendHistoryOpen(false);
    setSignalHistoryLoading(false);
    setRiskFactors(null);
  }, [ticker]);

  const onRiskFactors = useCallback((id: string, factors: RiskFactorAvailability | null) => {
    if (id === ticker) setRiskFactors(factors);
  }, [ticker]);

  const signalFactorAvailability = useMemo((): SignalFactorAvailability | undefined => {
    const base = snapshot?.signalFactors;
    if (!base && !riskFactors) return undefined;
    return {
      ...base,
      ...(riskFactors ?? {}),
    };
  }, [snapshot?.signalFactors, riskFactors]);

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

  const { daily, adjustedPe } = valuationHistories;
  const valuationReady = Boolean(isFund || (daily !== undefined && adjustedPe !== undefined));

  const chart = useMemo(() => {
    const closes = history?.closes ?? [];
    const dates = history?.dates ?? [];
    if (closes.length < 2) {
      return { closes: [] as number[], shortSma: [] as number[], longSma: [] as number[], dates: [] as string[] };
    }

    // Warm-up window for SMAs when history is short (free plans ≈ 1y).
    const shortSma = movingAverageSeries(closes, 50);
    const longSma = movingAverageSeries(closes, 200);
    return { closes, shortSma, longSma, dates };
  }, [history]);

  // Prepare inputs when data arrives. Calculate the signal for the hovered day only.
  const scrubSignalInputs = useMemo(() => {
    if (!history || history.closes.length < 2 || !valuationReady) {
      return null;
    }
    const revenueEnds = snapshot && !snapshot.isFund ? (snapshot.filingDates?.revenue ?? []) : [];
    const revenueValues = snapshot && !snapshot.isFund ? snapshot.revenueHistory : [];
    return {
      isFund,
      dates: history.dates,
      closes: history.closes,
      revenueValues,
      revenueEnds,
      revenueAvailable: snapshot?.signalRevenueAvailable,
      roicHistory: snapshot?.signalRoicHistory,
      businessRiskHistory: snapshot?.businessRiskHistory,
      peDays: adjustedPe?.daily ?? [],
      dailyEv: (daily?.daily ?? []).map(({ date, point }) => ({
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
  }, [history, snapshot, ticker, isFund, valuationReady, daily, adjustedPe]);

  const quote = snapshot?.sources.prices === "marketstack" && snapshot.price != null ? snapshot : null;
  const newerQuote = quote && (!history || (quote.priceAsOf ?? "") > (history.asOf ?? "")) ? quote : null;
  const price = newerQuote?.price ?? history?.price ?? null;
  const priceDate = newerQuote?.priceAsOf ?? history?.asOf;
  const hasFilings = snapshot?.sources.fundamentals === "edgar";
  // Never substitute sample placeholders for filing-backed fields — show N/A instead of a fake number.
  const currentCap = hasFilings ? snapshot.marketCapBillions : null;
  const [dividends, setDividends] = useState<{ ticker: string; rows: DividendPayment[] }>();
  const onPayments = useCallback((rows: DividendPayment[]) => setDividends({ ticker, rows }), [ticker]);
  const payments = dividends?.ticker === ticker ? dividends.rows : [];
  const cutoff = priceDate ? monthsBefore(new Date(priceDate), 12).toISOString().slice(0, 10) : "";
  const recent = payments.filter(p => p.date > cutoff && p.date <= (priceDate ?? "") && p.amount > 0);
  const currency = (isCanadianFund(ticker) && !ticker.endsWith(".U")) || ticker.endsWith(".TO") ? "CAD" : "USD";
  // A five-payment feed may cover only a few months. Require an older
  // observation before summing the trailing year in the listing currency.
  const currentCoverage = !payments[0]?.exDate || payments[0].coverageThrough === priceDate;
  const fullYear = currentCoverage && payments.some(p => p.date <= cutoff) && recent.length > 0
    && recent.every(p => p.currency === currency) && new Set(recent.map(p => p.date)).size === recent.length;
  const cashYield = fullYear && price && price > 0 ? recent.reduce((total, p) => total + p.amount, 0) / price * 100 : null;
  const filingYield = hasFilings ? snapshot.dividendYieldPercent : null;
  const dividendYieldPercent = filingYield && filingYield > 0 ? filingYield : cashYield ?? (recent.length ? null : filingYield);
  const latestLabel = recent[0]?.exDate ? "Latest dividend" : "Latest payment";
  const signal = snapshot?.signal ?? null;
  const signalLoading = snapshotLoading;
  const showSignalWarning = !isFund && signal !== null && snapshot?.signalCaution;
  // A refreshed snapshot can include a round trip back to the same rating.
  useEffect(() => {
    if (!historyOpen) return;
    if (activeHistory) {
      setSignalHistoryLoading(false);
      return;
    }
    let cancelled = false;
    setSignalHistoryLoading(true);

    async function loadHistory() {
      // Price and valuation requests can finish while the menu is open.
      // Share one history read across those renders.
      if (pendingHistory.current?.ticker !== ticker || pendingHistory.current.snapshot !== snapshot) {
        const request = fetch(`/api/stock/${encodeURIComponent(ticker)}/signal-history`, { cache: "no-cache" })
          .then(async response => {
            if (!response.ok) return null;
            const body = await response.json() as { changes?: SignalChange[] };
            return Array.isArray(body.changes) ? body.changes : null;
          }).catch(() => null);
        pendingHistory.current = { ticker, snapshot, request };
      }
      const saved = await pendingHistory.current.request;
      if (cancelled) return;
      pendingHistory.current = null;
      // A timeline ending on an older rating must not contradict the card.
      // Use the existing local replay when the server has stale inputs.
      if (saved && (!saved.length || !signal || saved[0].to === signal)) {
        setTimeline({ ticker, snapshot, changes: saved.slice(0, 5) });
        setSignalHistoryLoading(false);
        return;
      }
      if (!history || history.closes.length < 2 || !valuationReady || (history.hasOlder && !error)) {
        setSignalHistoryLoading(true);
        return;
      }
      const revenueEnds = snapshot && !snapshot.isFund ? (snapshot.filingDates?.revenue ?? []) : [];
      const revenueValues = snapshot && !snapshot.isFund ? snapshot.revenueHistory : [];
      const changes = recentSignalChanges({
        isFund,
        dates: history.dates,
        closes: history.closes,
        revenueValues,
        revenueEnds,
        revenueAvailable: snapshot?.signalRevenueAvailable,
        roicHistory: snapshot?.signalRoicHistory,
        businessRiskHistory: snapshot?.businessRiskHistory,
        peDays: adjustedPe?.daily ?? [],
        dailyEv: (daily?.daily ?? []).map(({ date, point }) => ({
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
      setTimeline({ ticker, snapshot, changes });
      setSignalHistoryLoading(false);
    }

    void loadHistory();
    return () => {
      cancelled = true;
    };
  }, [historyOpen, history, snapshot, ticker, signal, isFund, valuationReady, daily, adjustedPe, activeHistory, error]);

  const graphDataLoading = loading || snapshotLoading;
  const etfAssets = etfOverview?.facts?.assets;
  const etfExpenseRatio = etfOverview?.facts?.expenseRatio;
  const loadingPlaceholder = <span className="stock-detail-loading" role="status" aria-label="Loading data"><LoadingDots /></span>;

  const year = chart.closes.slice(-252).filter((value) => value > 0 && Number.isFinite(value));
  const lowCandidate = history?.low52 && history.low52 > 0 ? history.low52 : null;
  const highCandidate = history?.high52 && history.high52 > 0 ? history.high52 : null;
  const historicalLow = lowCandidate ?? (year.length ? Math.min(...year) : null);
  const historicalHigh = highCandidate ?? (year.length ? Math.max(...year) : null);
  const low = price && historicalLow ? Math.min(price, historicalLow) : historicalLow;
  const high = price && historicalHigh ? Math.max(price, historicalHigh) : historicalHigh;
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
    return recentTrendChanges(chart.dates.slice(start), chart.shortSma.slice(start), chart.longSma.slice(start), Infinity);
  }, [chart, history?.hasOlder]);


  const { ranges, options: rangeOptions } = graphRanges(chart.dates, STOCK_RANGE_OPTIONS, !isFund,
    history?.hasOlder ? history.earliestDate : undefined);
  const preferredRange = selection?.ticker === ticker ? selection.range : defaultRange;
  const pendingRange = history?.hasOlder && (preferredRange === "5Y" || preferredRange === "10Y" || preferredRange === "MAX");
  const requestedHistory = useRef("");
  useEffect(() => {
    if (!pendingRange || loadingOlder || error || requestedHistory.current === ticker) return;
    requestedHistory.current = ticker;
    loadOlder();
  }, [pendingRange, loadingOlder, error, loadOlder, ticker]);
  const visibleRange = ranges.find(({ range }) => range === (pendingRange ? "1Y" : preferredRange)) ?? ranges.at(-1);
  const range = visibleRange?.range;
  const rangeStart = visibleRange?.start ?? 0;
  useEffect(() => {
    setScrubIndex(null);
  }, [ticker, range]);
  const paysDividend = recent.length > 0 || (dividendYieldPercent != null && dividendYieldPercent > 0);
  const showTotalReturn = paysDividend && totalReturnTicker === ticker;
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
      shortSma: movingAverageSeries(prices, 50),
      longSma: movingAverageSeries(prices, 200),
    };
  }, [chart, history]);
  // ETFs already use the left window for holdings.
  const hasProfile = !isFund && Boolean(history?.rawHighs?.some(high => high != null));
  // Older, cheaper prices traded far more shares and would swamp a long range.
  const profileRange = range !== undefined && range !== "5Y" && range !== "10Y" && range !== "MAX" && !showTotalReturn;
  const profile = useMemo(() => {
    const raw = history?.rawCloses;
    if (!hasProfile || !profileRange || !history || !raw) return null;
    const closes = priceOnlyChart?.closes ?? chart.closes;
    return volumeProfile(closes.slice(rangeStart).map((close, offset) => {
      const index = rangeStart + offset;
      // Put the day's range on the same split-adjusted scale as the charted close.
      const scale = raw[index] ? close / raw[index]! : null;
      const high = history.rawHighs?.[index];
      const low = history.rawLows?.[index];
      return {
        close, volume: history.volumes?.[index] ?? null, up: index === 0 || close >= closes[index - 1]!,
        high: high != null && scale ? high * scale : null, low: low != null && scale ? low * scale : null,
      };
    }));
  }, [history, hasProfile, profileRange, priceOnlyChart, chart.closes, rangeStart]);
  const profileOpen = showProfile && profile !== null;
  const seriesLabel = showTotalReturn ? "Reinvested value" : priceOnlyChart ? "Closing price" : "Adjusted close";
  const { rangeVolumes, volume } = useMemo(() => {
    const rangeVolumes = history?.volumes?.slice(rangeStart);
    return { rangeVolumes, volume: volumeBars(chart.dates.slice(rangeStart), rangeVolumes) };
  }, [history, chart.dates, rangeStart]);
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
  const [showRsi, setShowRsi] = useState(false);
  const previewRsi = !isFund;
  const momentum = useMemo(() => previewRsi ? rsi14(chart.closes) : [], [previewRsi, chart.closes]);
  const scrubActive = scrubIndex !== null && scrubIndex >= 0 && scrubIndex < rangeCloses.length;
  const trendIndex = scrubActive ? rangeStart + scrubIndex : chart.closes.length - 1;
  const trendDate = chart.dates[trendIndex];
  const visibleChanges = trendChanges.filter(change => trendDate && change.date <= trendDate).slice(0, 3);
  const short = chart.shortSma[trendIndex];
  const long = chart.longSma[trendIndex];
  const trendAvailable = trendIndex >= (history?.hasOlder ? 199 : 0) &&
    short !== undefined && long !== undefined && (history?.hasOlder || visibleChanges.length > 0);
  const cross = trendAvailable
    ? { name: short >= long ? "Bullish Trend" : "Bearish Trend", up: short >= long }
    : undefined;
  const scrubReturn = scrubActive
    ? (rangeCloses[scrubIndex]! / rangeCloses[0]! - 1) * 100
    : rangeReturn;
  const rsi = scrubActive ? momentum[rangeStart + scrubIndex] : momentum.at(-1);
  const scrubPrice = scrubActive ? rangeCloses[scrubIndex]! : null;
  // Estimate with current shares and split-adjusted prices, excluding reinvested dividends.
  const historicalPrice = scrubActive ? priceOnlyChart?.closes[rangeStart + scrubIndex] : null;
  const marketCapBillions = !scrubActive ? currentCap
    : currentCap && historicalPrice && quote?.price && quote.price > 0
      ? currentCap * historicalPrice / quote.price : null;
  const scrubDate = scrubActive ? rangeDates[scrubIndex]! : null;
  const historicalDate = scrubDate && scrubDate < chart.dates.at(-1)! ? scrubDate : null;
  const historicalStamp = historicalDate && <time className="historical-date" dateTime={historicalDate}>{CLOSE_DATE_FORMAT.format(new Date(historicalDate + "T00:00:00Z"))}</time>;
  const historicalClass = historicalDate ? "historical-value" : undefined;
  const scrubSignal = useMemo(() => {
    if (scrubIndex === null || !scrubActive) return null;
    const index = rangeStart + scrubIndex;
    return graphHoverSignal(scrubSignalInputs, index, chart.dates[index],
      isFund ? undefined : snapshot?.businessRiskHistory,
      { date: priceDate, signal: signalLoading ? null : signal });
  }, [scrubIndex, scrubActive, scrubSignalInputs, rangeStart, chart.dates, priceDate, signal, signalLoading, isFund, snapshot?.businessRiskHistory]);

  const profileBeside = useMediaQuery(PROFILE_WINDOW);
  const profileTight = useMediaQuery(PROFILE_TIGHT);
  const cardRef = useRef<HTMLElement>(null);
  const [heldHeight, setHeldHeight] = useState<number | null>(null);
  useEffect(() => {
    if (heldHeight === null) return;
    const release = () => setHeldHeight(null);
    window.addEventListener("resize", release);
    return () => window.removeEventListener("resize", release);
  }, [heldHeight]);
  // Only the volume profile window moves these parts.
  const moves = { layout: "position", layoutDependency: profileOpen } as const;
  const shortRangeOnly = "Available for ranges up to 1 year";
  const chartOptions: ChartOption[] = [
    ...(paysDividend ? [{
      id: "total-return", label: "Total Return", detail: "Value of $100 with dividends reinvested", on: showTotalReturn,
      onToggle: () => {
        setScrubIndex(null);
        setTotalReturnTicker(showTotalReturn ? null : ticker);
      },
    }] : []),
    ...(!isFund ? [{
      id: "earnings", label: "Earnings", on: showEarnings, disabled: earningsInRange.length === 0,
      detail: !canShowEarnings ? shortRangeOnly : !earnings ? "Loading earnings dates…"
        : earningsInRange.length ? "Marks report dates" : "No earnings dates in this range",
      onToggle: () => setShowEarnings(visible => !visible),
    }] : []),
    ...(volume ? [{
      id: "volume", label: "Volume", detail: "Shares traded over time", on: showVolume,
      onToggle: () => setShowVolume(visible => !visible),
    }] : []),
    ...(hasProfile ? [{
      id: "volume-profile", label: "Volume Profile", on: showProfile, disabled: !profile,
      detail: profile ? "Shares traded at each price" : showTotalReturn ? "Not available with Total Return" : shortRangeOnly,
      onToggle: () => {
        // Hold the card's height so the page below doesn't move when the chart gets smaller.
        setHeldHeight(!showProfile && profileBeside ? cardRef.current?.offsetHeight ?? null : null);
        setShowProfile(visible => !visible);
      },
    }] : []),
  ];

  return (
    <MotionSettings>
    <section ref={cardRef} style={heldHeight !== null && profileOpen ? { minHeight: heldHeight } : undefined} className="panel stock-detail" data-fund={isFund || undefined} data-profile={hasProfile ? profileOpen ? "open" : "closed" : undefined} aria-label={ticker + (isFund ? " ETF details" : " stock details")}>
      <article className="stock-chart-panel" data-total-return={showTotalReturn || undefined}>
        <header className="analysis-quote">
          <motion.span layout layoutDependency={profileOpen} className="analysis-quote-rule" aria-hidden="true" />
          <motion.div {...moves} className="analysis-quote-price">
            <h2 className="analysis-eyebrow">{ticker} / Closing price</h2>
            <div className={price === null ? "stock-snapshot-unavailable" : "stock-snapshot-price"}>
              {price === null ? graphDataLoading ? loadingPlaceholder : "Data unavailable" : <AnimatedPrice price={price} />}
            </div>
            {priceDate && <time className="stock-snapshot-date" dateTime={priceDate}>
              Close as of {CLOSE_DATE_FORMAT.format(new Date(priceDate + "T00:00:00Z"))}
            </time>}
          </motion.div>
          <div className="stock-chart-menu">
            {range && <div className="stock-chart-controls">
              <ChartOptionsMenu key={ticker} options={chartOptions} compact={profileOpen && profileTight} />
              <div className="stock-range-slot">
                {pendingRange && loadingOlder && <span role="status" className="stock-older-status">Loading older prices…</span>}
                <ChartRangeControl range={range} options={rangeOptions} thumb={<motion.span className="stock-range-thumb" aria-hidden="true"
                  initial={false} animate={{ x: `${rangeOptions.indexOf(range) * 100}%` }} transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }} />} onChange={(item) => {
                  setScrubIndex(null);
                  setSelection({ range: item, ticker });
                  if (item === "5Y" || item === "10Y" || item === "MAX") loadOlder();
                }} />
              </div>
            </div>}
            <div className={"stock-chart-return" + (scrubActive ? " is-scrubbing" : "")}>
              {scrubActive && scrubPrice !== null && scrubDate ? (
                <>
                  <span className="stock-chart-return-label">
                    {CLOSE_DATE_FORMAT.format(new Date(scrubDate + "T00:00:00Z"))}
                    <span className={"stock-chart-scrub-return " + (scrubReturn >= 0 ? "stock-positive" : "stock-negative")}>
                      {" · "}{formatReturn(scrubReturn)}
                    </span>
                    {scrubSignal ? (
                      <span className={"stock-chart-scrub-signal " + (stockSignalClass(scrubSignal.value) ?? "")} data-tooltip={scrubSignal.title}>
                        {" · "}{scrubSignal.label}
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
            <ChartSpinner />
          </div>
        ) : range && rangeCloses.length > 1 ? (
          <motion.div layout layoutDependency={profileOpen}>
          <PriceChart
            key={ticker + ":" + range + ":" + showTotalReturn}
            ticker={ticker}
            range={range}
            seriesLabel={seriesLabel}
            slowReveal={showTotalReturn}
            dates={rangeDates}
            hoverIndex={scrubIndex}
            hoverSignal={scrubSignal}
            lines={rangeLines}
            showShortSma={showShortSma}
            showLongSma={showLongSma}
            showEarnings={showEarnings}
            earningsDates={earningsInRange}
            showVolume={showVolume}
            volume={volume}
            volumes={rangeVolumes}
            profile={profile}
            showProfile={showProfile}
            profileHost={profileHost}
            profileShape={profileShape}
            onScrub={index => {
              if (index !== null && !isFund && !valuationReady) onRequestValuation?.();
              setScrubIndex(index);
            }}
          />
          </motion.div>
        ) : (
          <p className="stock-chart-status">Data unavailable. {error || "No price history available yet."}</p>
        )}
        <ul className="stock-legend" aria-label="Chart legend">
          <motion.li {...moves} className="stock-close">{showTotalReturn ? "Value of $100 · dividends reinvested" : seriesLabel}</motion.li>
          {range && rangeCloses.length > 1 && <motion.li {...moves} className="stock-baseline-key">Baseline ${fmt(rangeCloses[0]!, 2)}</motion.li>}
          <motion.li {...moves} className={"stock-sma-short" + (!showShortSma ? " is-hidden" : "")}>
            <button type="button" className="stock-legend-toggle" aria-pressed={showShortSma} onClick={() => setShowShortSma((visible) => !visible)}>50-day SMA</button>
          </motion.li>
          <motion.li {...moves} className={"stock-sma-long" + (!showLongSma ? " is-hidden" : "")}>
            <button type="button" className="stock-legend-toggle" aria-pressed={showLongSma} onClick={() => setShowLongSma((visible) => !visible)}>200-day SMA</button>
          </motion.li>
          {volume && <motion.li {...moves} initial={false} animate={{ opacity: showVolume ? 1 : 0 }} transition={{ duration: 0.23 }} className="stock-volume-key" aria-hidden={!showVolume}>
            {volume.days === 1 ? "Volume" : volume.days === 7 ? "Volume · weekly average" : "Volume · monthly average"}
          </motion.li>}
          <AnimatePresence initial={false}>
            {profileOpen && <motion.li key="profile" className="volume-profile-legend" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              Volume by price · up and down days, estimated
            </motion.li>}
          </AnimatePresence>
        </ul>
        {earningsInRange.length > 0 && <motion.div {...moves} className="stock-chart-earnings-list">
          <ChartDetails show={showEarnings}>
            <p className="stock-chart-earnings-dates">
              <strong>Earnings dates</strong>
              {earningsInRange.map(date => <time key={date} dateTime={date}>{CLOSE_DATE_FORMAT.format(new Date(date))}</time>)}
            </p>
          </ChartDetails>
        </motion.div>}
      </article>
      {isFund && <EtfHoldingsPanel overview={etfOverview} />}
      {hasProfile && <aside className="volume-profile-panel" aria-label="Volume profile" aria-hidden={!profileOpen}>
        <AnimatePresence initial={false}>
          {profileOpen && <motion.div key="profile" ref={setProfileHost} className="volume-profile-window"
            initial={{ opacity: 0, x: -32 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -32, transition: { duration: 0.2, ease: "easeIn" } }} />}
        </AnimatePresence>
      </aside>}
      <aside className="stock-snapshot" aria-label="Signal and market statistics">

        <dl>
          <div ref={signalHistoryRef}>
            <dt className="stock-signal-heading">
              <span>Current signal</span>
              <SignalExplanation key={ticker} ticker={ticker} isFund={isFund} signal={signal}
                availability={signalFactorAvailability} riskOverride={snapshot?.signalRiskOverride}
                cycleCap={snapshot?.signalCycleCap} loading={signalLoading} />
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
                : snapshot?.signalCycleCap
                  ? <span data-tooltip="High cyclicality near a peak or entering a downturn" aria-label="Buy capped due to high cyclicality and cycle position">{signal}</span>
                  : signal === "Buy" || signal === "Strong Buy"
                  ? <SnapshotGlow label={signal} />
                  : snapshot?.signalRiskOverride
                    ? <span data-tooltip="High Business Model Risk" aria-label="Sell due to High Business Model Risk">{signal}</span>
                    : signal ?? "Data unavailable"}
              {!signalLoading && showSignalWarning && <SignalDataWarning />}
              {!signalLoading && history && history.closes.length > 1 && (
                <SignalHistoryMenu
                  changes={activeHistory ?? []}
                  open={historyOpen}
                  loading={historyOpen && !activeHistory && signalHistoryLoading}
                  onToggle={() => {
                    setTrendHistoryOpen(false);
                    if (!historyOpen && !activeHistory) {
                      if (!isFund && !valuationReady) onRequestValuation?.();
                      loadOlder();
                    }
                    setHistoryOpen((open) => !open);
                  }}
                />
              )}
            </dd>
          </div>
          {!isFund && <div className="stock-risk-outlook">
            <dt>Risk Outlook</dt>
            <dd className="stock-trend-row">
              <MuseDisruptionContext ticker={ticker} showRiskLabel infoTrigger onRiskFactors={onRiskFactors}
                fallback={<span className="stock-stat-unavailable">Data unavailable</span>} />
            </dd>
          </div>}
          <div ref={trendHistoryRef} className="stock-market-trend">
            <dt>Market trend{historicalStamp}</dt>
            <dd className={["stock-trend-row", cross ? (cross.up ? "stock-positive" : "stock-negative") : undefined].filter(Boolean).join(" ")}>
              {historicalDate && cross ? <span className={historicalClass}>{cross.name}</span> : graphDataLoading && !cross
                ? loadingPlaceholder
                : cross?.up
                  ? <SnapshotGlow label={cross.name} />
                  : (cross?.name ?? (chart.closes.length ? "No crossover yet" : "Data unavailable"))}
              {!graphDataLoading && chart.closes.length > 1 && (
                <TrendHistoryMenu
                  changes={visibleChanges}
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
          {previewRsi && <div className="stock-momentum">
            <dt>{showRsi ? "RSI (14)" : "Momentum"}{historicalStamp}</dt>
            <dd>
              <span className="stock-trend-row">
                <span className={historicalClass} style={{ color: rsi != null && (rsi > 70 || rsi < 30) ? "var(--stock-red)" : "inherit" }}>
                  {rsi == null ? "—" : showRsi ? rsi.toFixed(1) : ({ oversold: "Oversold", balanced: "Balanced", overbought: "Overbought" })[momentumOf(rsi)!]}
                </span>
                <button type="button" className="signal-history-toggle" aria-expanded={showRsi}
                  aria-label={showRsi ? "Show momentum rating" : "Show RSI details"} onClick={() => setShowRsi(value => !value)}>
                  <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path d={showRsi ? "M2 4h12 M2 8h12 M2 12h7" : "M2 13V3 M2 13h12 M4 9l3-4 3 3 4-5"} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </span>
              {showRsi && <>
              <span style={{display:"block", position:"relative", margin:"6px 5px", height:4, borderRadius:4, background:"var(--line)"}}>
                {[30, 70].map(mark => <small key={mark} style={{position:"absolute", left:mark+"%", top:5, transform:"translateX(-50%)", fontSize:10}}>{mark}</small>)}
                {rsi != null && <span style={{position:"absolute", left:rsi+"%", top:-2, transform:"translateX(-50%)", width:8, height:8, borderRadius:"50%", background:"currentColor"}} />}
              </span>
              </>}
            </dd>
          </div>}
          {isFund ? <>
            <div className="stock-etf-assets">
              <dt>Assets</dt>
              <dd className="stock-trend-row">{etfAssets ? (
                <span data-tooltip={etfAssets.source}>
                  {new Intl.NumberFormat("en-US", { style: "currency", currency: etfAssets.currency,
                    currencyDisplay: "code", notation: "compact", maximumFractionDigits: 2 }).format(etfAssets.amount)}
                </span>
              ) : etfOverview?.facts !== undefined ? <span className="stock-stat-unavailable">Data unavailable</span> : loadingPlaceholder}</dd>
            </div>
            <div>
              <dt>Expense ratio</dt>
              <dd>{etfExpenseRatio ? (
                <span data-tooltip={etfExpenseRatio.label + " · " + etfExpenseRatio.source}>
                  {etfExpenseRatio.percent.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}%
                </span>
              ) : etfOverview?.facts !== undefined ? <span className="stock-stat-unavailable">Data unavailable</span> : loadingPlaceholder}</dd>
            </div>
          </> : <>
            <div>
              <dt title="Historical values use the current share count and split-adjusted closing prices.">Market cap{historicalStamp}</dt>
              <dd><span className={historicalClass}>
                {marketCapBillions == null && graphDataLoading ? loadingPlaceholder : marketCapBillions == null
                  ? <span className="stock-stat-unavailable">Data unavailable</span>
                  : marketCapBillions >= 1000
                    ? "$" + fmt(marketCapBillions / 1000, 2) + "T"
                    : "$" + fmt(marketCapBillions, 2) + "B"}</span>
              </dd>
            </div>
          </>}
          <div>
            <dt>{dividendYieldPercent == null && recent.length ? latestLabel : "Dividend Yield"}</dt>
            <dd className="stock-trend-row">
              {dividendYieldPercent != null ? (
                <span className={dividendYieldPercent > 2 ? "stock-positive" : undefined}>{fmt(dividendYieldPercent, 2)}%</span>
              ) : recent.length ? (
                <span>{recent[0].currency} {fmt(recent[0].amount, 4)}</span>
              ) : graphDataLoading ? loadingPlaceholder : <span className="stock-stat-unavailable">Data unavailable</span>}
              {!snapshotLoading && (
                <DividendHistoryMenu key={ticker} ticker={ticker} isFund={isFund}
                  payments={payments} onPayments={onPayments} allowDiscovery={paysDividend} />
              )}
            </dd>
          </div>
          <div>
            <dt className="stock-range-heading">
              <span>52-Week Range</span>
              {gainToHigh !== null && <small data-tooltip="Gain needed to reach the highest daily close in stored history">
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
    </MotionSettings>
  );
}




















