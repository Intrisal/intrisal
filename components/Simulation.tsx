"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { BrandLogo } from "@/components/BrandLogo";
import { ChartReveal } from "@/components/ChartReveal";
import { SimShareReceiptModal, type SimReceiptData } from "@/components/SimShareReceipt";
import { DAY_MS } from "@/lib/fiscalQuarter";
import { headline, sans } from "./landing/publicFonts";
import setup from "./OnboardingModal.module.css";
import { SimulationDatePicker } from "@/components/SimulationDatePicker";
import { useHoldingsSession } from "@/components/HoldingsSession";
import { cashCurrency } from "@/lib/holdingsWeights";
import Link from "next/link";
import {
  DEFAULT_SIGNAL_RULE,
  SIM_PRESET_COUNT,
  SIM_BENCHMARKS,
  SIM_RANGES,
  allocatedAmount,
  buildBenchmarkPath,
  buildPortfolioPath,
  buildSignalFollowPath,
  canSaveSimPreset,
  cashAmount,
  cloneSimState,
  earliestAvailableEntry,
  evenCapitalAmounts,
  hasTenYearPriceHistory,
  isSimEntryDate,
  maxAmountForHolding,
  niceAxisTicks,
  peakConcurrentAllocation,
  readSimPresets,
  resolveEntrySession,
  resolveExitSession,
  simStateFromPreset,
  simulationDateBounds,
  statsFromScaledPath,
  SIM_DCA_CADENCES,
  SIM_DCA_LABELS,
  writeSimPresets,
  type PriceSeries,
  type SimDcaCadence,
  benchmarkFxFactor,
  type SimHolding,
  type SimPresetIndex,
  type SimPresetsState,
  type SimRange,
  type SimState,
} from "@/lib/portfolioSim";
import type { AdjustedPeDay } from "@/lib/adjustedPe";
import type { CompanySnapshot } from "@/lib/companyData";
import { displayCompanyName, fmt, normalizeTicker } from "@/lib/market";
import { rankStockSearch, useStockSearchDirectory } from "@/lib/useStockSearchDirectory";
import {
  recentSignalChangesFromSeries,
  stockSignalAsOf,
  stockSignalSeries,
  type SignalChange,
  type SignalHistoryInputs,
} from "@/lib/signalHistory";
import { stockSignalClass, type StockSignal } from "@/lib/stockSignal";
import type { StockHistory } from "@/lib/useMarketData";
import type { DailyValuation } from "@/lib/valuationReview";

const PRESET_LABELS = ["I", "II", "III"] as const;
const ALL_SIGNALS: StockSignal[] = ["Strong Buy", "Buy", "Hold", "Sell"];

function sessionIndexOnOrBefore(dates: string[], date: string) {
  if (!dates.length) return -1;
  let lo = 0;
  let hi = dates.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const value = dates[mid]!;
    if (value === date) return mid;
    if (value < date) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

function sanitizeSeries(history: Pick<StockHistory, "ticker" | "dates" | "closes">): PriceSeries {
  const dates: string[] = [];
  const closes: number[] = [];
  for (let i = 0; i < history.closes.length; i++) {
    const close = history.closes[i];
    if (typeof close !== "number" || !Number.isFinite(close) || close <= 0) continue;
    dates.push(history.dates[i] ?? "");
    closes.push(close);
  }
  return { ticker: history.ticker, dates, closes };
}

const recentSimulationPrices = new Map<string, { data: PriceSeries; storedAt: number }>();
const simulationPriceTtl = 60_000;
const simulationBatchSize = 12;

type PriceLoad = { ticker: string; data: PriceSeries | null; error: string | null };

async function loadSimulationPrices(tickers: string[], signal?: AbortSignal): Promise<PriceLoad[]> {
  const loaded: PriceLoad[] = [];
  const missing = tickers.filter(ticker => {
    const cached = recentSimulationPrices.get(ticker);
    if (!cached || Date.now() - cached.storedAt >= simulationPriceTtl) return true;
    loaded.push({ ticker, data: cached.data, error: null });
    return false;
  });
  // Bound concurrency for large portfolios. Missing symbols are distinct from a failed batch.
  for (let i = 0; i < missing.length && !signal?.aborted; i += simulationBatchSize) {
    const batch = missing.slice(i, i + simulationBatchSize);
    try {
      const res = await fetch("/api/market/simulation-history?symbols=" + encodeURIComponent(batch.join(",")), {
        cache: "no-store", signal,
      });
      if (!res.ok) throw new Error(res.status === 429 ? "Price request limit reached. Try again shortly." : "Could not load simulation prices");
      const histories = await res.json() as Record<string, PriceSeries>;
      for (const ticker of batch) {
        const history = histories[ticker];
        const data = history ? sanitizeSeries(history) : null;
        if (!data?.dates.length) {
          loaded.push({ ticker, data: null, error: null });
          continue;
        }
        recentSimulationPrices.delete(ticker);
        recentSimulationPrices.set(ticker, { data, storedAt: Date.now() });
        if (recentSimulationPrices.size > 40) {
          const oldest = recentSimulationPrices.keys().next().value;
          if (oldest !== undefined) recentSimulationPrices.delete(oldest);
        }
        loaded.push({ ticker, data, error: null });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not load simulation prices";
      loaded.push(...batch.map(ticker => ({ ticker, data: null, error: message })));
    }
  }
  return loaded;
}

function usePriceSeries(tickers: string[]) {
  const key = tickers.slice().sort().join(",");
  const [series, setSeries] = useState<Record<string, PriceSeries | null>>({});
  const [loading, setLoading] = useState(Boolean(key));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [attempt, retry] = useState(0);

  useEffect(() => {
    let cancelled = false;
    if (!key) {
      setSeries({});
      setErrors({});
      setLoading(false);
      return;
    }
    const list = key.split(",");
    const controller = new AbortController();
    const cached = Object.fromEntries(list.flatMap(ticker => {
      const history = recentSimulationPrices.get(ticker);
      return history ? [[ticker, history.data]] : [];
    }));
    setSeries(cached);
    setLoading(list.some(ticker => !cached[ticker]));
    void loadSimulationPrices(list, controller.signal).then(rows => {
      if (cancelled) return;
      const next: Record<string, PriceSeries | null> = {};
      const nextErrors: Record<string, string> = {};
      for (const row of rows) {
        next[row.ticker] = row.data ?? cached[row.ticker] ?? null;
        if (!row.data) nextErrors[row.ticker] = row.error || "No stored prices";
      }
      setSeries(next);
      setErrors(nextErrors);
      setLoading(false);
    });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [key, attempt]);

  return { series, loading, errors, retry: () => retry(value => value + 1) };
}

type EntryGraphSignalBundle = {
  inputs: SignalHistoryInputs;
  changes: SignalChange[];
  signals: Array<StockSignal | null>;
};

/** Session cache keyed by ticker + price tip so reopen is instant and stays aligned with Graph Analysis. */
const entryGraphSignalCache = new Map<string, EntryGraphSignalBundle>();
/** Deduplicate concurrent fetches so background prefetch + toggles share one request. */
const entryGraphSignalInflight = new Map<string, Promise<EntryGraphSignalBundle | null>>();

function entryGraphSignalCacheKey(ticker: string, series: PriceSeries) {
  return ticker + ":" + series.dates.length + ":" + (series.dates.at(-1) ?? "");
}

function fetchEntryGraphSignalBundle(
  ticker: string,
  priceSeries: PriceSeries,
): Promise<EntryGraphSignalBundle | null> {
  const cacheKey = entryGraphSignalCacheKey(ticker, priceSeries);
  const cached = entryGraphSignalCache.get(cacheKey);
  if (cached) return Promise.resolve(cached);

  const existing = entryGraphSignalInflight.get(cacheKey);
  if (existing) return existing;

  const encoded = encodeURIComponent(ticker);
  const promise = (async (): Promise<EntryGraphSignalBundle | null> => {
    const [snapRes, valuationRes] = await Promise.all([
      fetch(`/api/stock/${encoded}?view=overview`),
      fetch(`/api/stock/${encoded}/valuation`).catch(() => null),
    ]);

    if (!snapRes.ok) return null;
    const snapshot = await snapRes.json() as CompanySnapshot;
    const isStock = Boolean(snapshot && !snapshot.isFund);
    const canLoadEv = Boolean(isStock && snapshot?.valuationReview === true);

    if (isStock && !valuationRes?.ok) return null;
    const valuation = valuationRes?.ok ? await valuationRes.json() as {
      daily?: { daily?: DailyValuation[]; basis?: unknown };
      adjustedPe?: { daily?: AdjustedPeDay[] };
    } : null;
    // Foreign-filer multiples are display-only and never enter signals.
    const dailyEv = canLoadEv && !valuation?.daily?.basis ? valuation?.daily?.daily ?? [] : [];
    const peDays = isStock ? valuation?.adjustedPe?.daily ?? [] : [];

    const revenueEnds = isStock ? (snapshot!.filingDates?.revenue ?? []) : [];
    const revenueValues = isStock ? snapshot!.revenueHistory : [];
    const inputs: SignalHistoryInputs = {
      isFund: snapshot?.isFund,
      dates: priceSeries.dates,
      closes: priceSeries.closes,
      revenueValues,
      revenueEnds,
      revenueAvailable: snapshot?.signalRevenueAvailable,
      roicHistory: snapshot?.signalRoicHistory,
      businessRiskHistory: snapshot?.businessRiskHistory,
      peDays,
      dailyEv: dailyEv.map(({ date, point }) => ({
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
    const signals = stockSignalSeries(inputs);
    const next: EntryGraphSignalBundle = {
      inputs,
      changes: recentSignalChangesFromSeries(inputs.dates, signals, 5),
      signals,
    };
    entryGraphSignalCache.set(cacheKey, next);
    return next;
  })().finally(() => {
    entryGraphSignalInflight.delete(cacheKey);
  });

  entryGraphSignalInflight.set(cacheKey, promise);
  return promise;
}

/**
 * Same inputs + stockSignalAsOf path as Graph Analysis scrub signal.
 * Loads only while the entry/exit menu is open.
 */
function useEntryGraphSignal(
  ticker: string,
  series: PriceSeries | null | undefined,
  enabled: boolean,
) {
  const cacheKey = series && series.dates.length >= 2
    ? entryGraphSignalCacheKey(ticker, series)
    : "";
  const [bundle, setBundle] = useState<EntryGraphSignalBundle | null>(() => (
    cacheKey ? entryGraphSignalCache.get(cacheKey) ?? null : null
  ));
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!enabled || !series || series.dates.length < 2 || !cacheKey) {
      if (!enabled) return;
      setBundle(null);
      setLoading(false);
      return;
    }
    const priceSeries = series;
    const cached = entryGraphSignalCache.get(cacheKey);
    if (cached) {
      setBundle(cached);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    void fetchEntryGraphSignalBundle(ticker, priceSeries)
      .then((next) => {
        if (!cancelled) setBundle(next);
      })
      .catch(() => {
        if (!cancelled) setBundle(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, ticker, series, cacheKey]);

  return { bundle, loading };
}

/** Load Graph Analysis signal series for every active holding when Auto-Follow is enabled. */
function usePortfolioGraphSignals(
  tickers: string[],
  seriesByTicker: Record<string, PriceSeries | null>,
  enabled: boolean,
) {
  const readyKey = enabled
    ? tickers
      .slice()
      .sort()
      .map((tk) => {
        const s = seriesByTicker[tk];
        return s && s.dates.length >= 2 ? entryGraphSignalCacheKey(tk, s) : "";
      })
      .filter(Boolean)
      .join("|")
    : "";

  const [bundles, setBundles] = useState<Record<string, EntryGraphSignalBundle | null>>({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!enabled || !readyKey) {
      setLoading(false);
      return;
    }
    const targets = tickers
      .map((tk) => ({ tk, s: seriesByTicker[tk] }))
      .filter((item): item is { tk: string; s: PriceSeries } => Boolean(item.s && item.s.dates.length >= 2));

    if (!targets.length) {
      setLoading(false);
      return;
    }

    let cancelled = false;

    const warm: Record<string, EntryGraphSignalBundle | null> = {};
    const missing: { tk: string; s: PriceSeries }[] = [];
    for (const item of targets) {
      const cached = entryGraphSignalCache.get(entryGraphSignalCacheKey(item.tk, item.s));
      if (cached) warm[item.tk] = cached;
      else missing.push(item);
    }

    if (Object.keys(warm).length) setBundles((prev) => ({ ...prev, ...warm }));
    if (!missing.length) {
      setLoading(false);
      return;
    }

    setLoading(true);
    void Promise.all(
      missing.map(async ({ tk, s }) => {
        try {
          const data = await fetchEntryGraphSignalBundle(tk, s);
          return { tk, data };
        } catch {
          return { tk, data: null as EntryGraphSignalBundle | null };
        }
      }),
    ).then((rows) => {
      if (cancelled) return;
      const patch: Record<string, EntryGraphSignalBundle | null> = { ...warm };
      for (const row of rows) patch[row.tk] = row.data;
      setBundles((prev) => ({ ...prev, ...patch }));
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, readyKey]);

  return { bundles, loading };
}

const MONTH_YEAR = new Intl.DateTimeFormat("en-US", { month: "short", year: "2-digit", timeZone: "UTC" });
const MONTH_DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const YEAR_ONLY = new Intl.DateTimeFormat("en-US", { year: "numeric", timeZone: "UTC" });
const CLOSE_DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

function formatAxisMoney(value: number) {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return "$" + fmt(value / 1_000_000, 1) + "M";
  if (abs >= 10_000) return "$" + fmt(value / 1000, abs >= 100_000 ? 0 : 1) + "k";
  return "$" + fmt(value, value >= 100 ? 0 : 2);
}

function formatAxisDate(iso: string, range: SimRange, spanDays: number) {
  const date = new Date(iso + "T00:00:00Z");
  if (range === "Custom" && spanDays <= 180) return MONTH_DAY.format(date);
  if (range === "Custom" && spanDays > 3 * 365) return YEAR_ONLY.format(date);
  return range === "10Y" || range === "5Y" ? YEAR_ONLY.format(date) : MONTH_YEAR.format(date);
}

function dateTickIndexes(length: number, count: number) {
  if (length <= 1) return [0];
  const ticks = Math.min(count, length);
  const indexes: number[] = [];
  for (let i = 0; i < ticks; i++) {
    indexes.push(Math.round((i * (length - 1)) / (ticks - 1)));
  }
  return [...new Set(indexes)];
}

function PortfolioChart({
  values,
  dates,
  range,
  capital,
  benchmarkValues,
  benchmark,
  signalValues,
  showSignals,
  revealKey,
}: {
  values: number[];
  dates: string[];
  range: SimRange;
  capital: number;
  benchmarkValues?: number[] | null;
  benchmark?: SimState["benchmark"];
  signalValues?: number[] | null;
  showSignals?: boolean;
  revealKey: string;
}) {
  const plotRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [{ width: w, height: h }, setPlotSize] = useState({ width: 480, height: 300 });
  const hasPlot = values.length >= 2 && dates.length >= 2;
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const prevRevealKey = useRef(revealKey);
  const previousKey = prevRevealKey.current;
  const quickReveal = previousKey !== revealKey
    && previousKey.split("|").slice(1).join("|") === revealKey.split("|").slice(1).join("|");

  useEffect(() => {
    prevRevealKey.current = revealKey;
    setHoverIndex(null);
  }, [revealKey]);

  useLayoutEffect(() => {
    const el = plotRef.current;
    if (!hasPlot || !el) return;
    const sync = () => {
      const width = el.clientWidth;
      const height = el.clientHeight;
      if (width <= 0 || height <= 0) return;
      setPlotSize(previous => previous.width === width && previous.height === height
        ? previous : { width, height });
    };
    sync();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", sync);
      return () => window.removeEventListener("resize", sync);
    }
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasPlot]);

  const plotLeft = Math.min(52, w * .22);
  const plotRight = w - 23;
  const plotTop = 10;
  const plotBottom = h - 27;
  const benchmarkActive = Boolean(
    benchmark && benchmarkValues && values.length >= 2 && benchmarkValues.length === values.length,
  );
  const signalActive = Boolean(
    showSignals && signalValues && values.length >= 2 && signalValues.length === values.length,
  );

  if (!hasPlot) {
    return (
      <div className="sim-chart-wrap">
        <div className="sim-chart-empty">
          <p>
            {dates.length === 1
              ? `Entry is the latest close (${CLOSE_DATE_FORMAT.format(new Date(dates[0]! + "T00:00:00Z"))}). Returns appear after the next session.`
              : "Add tickers and capital below to simulate a portfolio."}
          </p>
        </div>
      </div>
    );
  }

  const scale = capital / 100;
  const dollarValues = values.map((v) => v * scale);
  const benchmarkDollars = benchmarkValues?.map((v) => v * scale) ?? null;
  const signalDollars = signalValues?.map((v) => v * scale) ?? null;
  const compared = [
    ...dollarValues,
    ...(signalActive && signalDollars ? signalDollars : []),
    ...(benchmarkActive && benchmarkDollars ? benchmarkDollars : []),
  ];

  const min0 = Math.min(...compared, capital);
  const max0 = Math.max(...compared, capital);
  let span = max0 - min0 || 1;
  const min = min0 - span * 0.03;
  const max = max0 + span * 0.035;
  span = max - min;
  const yTicks = niceAxisTicks(min, max, 5);
  const xIndexes = dateTickIndexes(dates.length, Math.min(w < 400 ? 4 : 6, range === "1Y" || range === "2Y" ? 5 : 6));
  const spanDays = (Date.parse(dates.at(-1) ?? "") - Date.parse(dates[0] ?? "")) / 86_400_000;

  function xAt(index: number) {
    return plotLeft + ((plotRight - plotLeft) * index) / (dollarValues.length - 1);
  }
  function yAt(value: number) {
    return plotTop + (plotBottom - plotTop) * (1 - (value - min) / span);
  }

  function pathFor(data: number[]) {
    return data
      .map((v, i) => {
        const x = xAt(i);
        const y = yAt(v);
        return (i === 0 ? "M" : "L") + x.toFixed(1) + " " + y.toFixed(1);
      })
      .join(" ");
  }

  function indexFromClientX(clientX: number) {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return null;
    const x = ((clientX - rect.left) / rect.width) * w;
    if (x < plotLeft || x > plotRight) return null;
    const ratio = (x - plotLeft) / (plotRight - plotLeft);
    return Math.max(0, Math.min(dollarValues.length - 1, Math.round(ratio * (dollarValues.length - 1))));
  }

  function onPointerMove(ev: ReactPointerEvent<SVGSVGElement>) {
    const index = indexFromClientX(ev.clientX);
    if (index !== null) setHoverIndex(index);
  }

  const d = pathFor(dollarValues);
  const lastX = xAt(dollarValues.length - 1);
  const lastY = yAt(dollarValues.at(-1)!);
  const baseY = yAt(capital);
  const area = d + " L" + lastX.toFixed(1) + " " + plotBottom + " L" + plotLeft.toFixed(1) + " " + plotBottom + " Z";
  const signalD = signalActive && signalDollars ? pathFor(signalDollars) : null;
  const signalArea = signalD
    ? signalD + " L" + lastX.toFixed(1) + " " + plotBottom + " L" + plotLeft.toFixed(1) + " " + plotBottom + " Z"
    : null;
  const scrub = hoverIndex !== null && hoverIndex < dates.length && hoverIndex < dollarValues.length ? {
    index: hoverIndex,
    x: xAt(hoverIndex),
    y: yAt(dollarValues[hoverIndex]!),
    value: dollarValues[hoverIndex]!,
    signalValue: signalActive && signalDollars ? signalDollars[hoverIndex]! : null,
    benchmarkValue: benchmarkActive && benchmarkDollars ? benchmarkDollars[hoverIndex]! : null,
    date: dates[hoverIndex]!,
  } : null;
  const tipLeft = scrub ? (scrub.x / w) * 100 + "%" : "0%";

  return (
    <div className={"stock-chart-wrap sim-chart-wrap" + (scrub ? " is-scrubbing" : "")}>
      <div className="sim-chart-plot" ref={plotRef}>
        <svg
          ref={svgRef}
          className="sim-chart-svg"
          viewBox={"0 0 " + w + " " + h}
          preserveAspectRatio="none"
          role="img"
          aria-label={
            signalActive && benchmarkActive
              ? `Portfolio, follow signals, and ${benchmark} benchmark over time. Hover or drag to read values.`
              : signalActive
                ? "Portfolio and follow signals over time. Hover or drag to read values."
                : benchmarkActive
                  ? `Portfolio and ${benchmark} benchmark over time. Hover or drag to read values.`
                  : "Portfolio value over time. Hover or drag to read a value."
          }
          onPointerMove={onPointerMove}
          onPointerDown={onPointerMove}
          onPointerLeave={() => setHoverIndex(null)}
        >
          {yTicks.map((tick) => {
            const y = yAt(tick);
            return (
              <g key={"y-" + tick}>
                <line x1={plotLeft} x2={plotRight} y1={y} y2={y} className="sim-chart-grid" />
                <text x={plotLeft - 6} y={y + 3.5} textAnchor="end" className="sim-chart-label">
                  {formatAxisMoney(tick)}
                </text>
              </g>
            );
          })}
          {xIndexes.map((index) => {
            const x = xAt(index);
            return (
              <text key={"x-" + index} x={x} y={h - 12} textAnchor="middle" className="sim-chart-label">
                {formatAxisDate(dates[index]!, range, spanDays)}
              </text>
            );
          })}
          <line x1={plotLeft} x2={plotRight} y1={baseY} y2={baseY} className="sim-chart-base" />
          <ChartReveal
            key={revealKey}
            left={plotLeft}
            right={plotRight}
            top={plotTop}
            bottom={plotBottom}
            quick={quickReveal}
          >
            <path d={signalActive && signalArea ? signalArea : area} className={"sim-chart-fill" + (signalActive ? " sim-chart-fill-signal" : "")} />
            <path
              className="sim-chart-portfolio"
              d={d}
              fill="none"
              stroke="var(--ink)"
              strokeWidth={signalActive ? "1.45" : "1.7"}
              strokeOpacity={signalActive ? 0.72 : 1}
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
            {signalActive && signalD ? (
              <path
                className="sim-chart-signal"
                d={signalD}
                fill="none"
                stroke="var(--stock-green)"
                strokeWidth="2.1"
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            ) : null}
            {benchmarkActive && benchmarkDollars ? (
              <path
                className="sim-chart-spy"
                d={pathFor(benchmarkDollars)}
                fill="none"
                stroke="var(--ink-3)"
                strokeWidth="1.35"
                strokeOpacity={signalActive ? 0.65 : 1}
                strokeDasharray="4 4"
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            ) : null}
            <circle cx={lastX} cy={lastY} r="3" fill="var(--ink)" opacity={signalActive ? 0.72 : 1} />
            {signalActive && signalDollars ? (
              <circle
                cx={xAt(signalDollars.length - 1)}
                cy={yAt(signalDollars.at(-1)!)}
                r="3.4"
                fill="var(--stock-green)"
              />
            ) : null}
            {benchmarkActive && benchmarkDollars ? (
              <circle
                cx={xAt(benchmarkDollars.length - 1)}
                cy={yAt(benchmarkDollars.at(-1)!)}
                r="2.75"
                fill="var(--panel)"
                stroke="var(--ink-3)"
                strokeWidth="1.4"
              />
            ) : null}
          </ChartReveal>
          <rect
            className="stock-chart-hit"
            x={plotLeft}
            y={plotTop}
            width={plotRight - plotLeft}
            height={plotBottom - plotTop}
            fill="transparent"
          />
          {scrub ? (
            <g className="stock-chart-scrub" aria-hidden="true">
              <line className="stock-chart-crosshair" x1={scrub.x} x2={scrub.x} y1={plotTop} y2={plotBottom} />
              <circle className="stock-chart-dot sim-chart-dot" cx={scrub.x} cy={scrub.y} r="4.25" />
              {scrub.signalValue != null ? (
                <circle
                  className="sim-chart-signal-dot"
                  cx={scrub.x}
                  cy={yAt(scrub.signalValue)}
                  r="4"
                />
              ) : null}
              {scrub.benchmarkValue != null ? (
                <circle
                  className="sim-chart-spy-dot"
                  cx={scrub.x}
                  cy={yAt(scrub.benchmarkValue)}
                  r="3.5"
                />
              ) : null}
            </g>
          ) : null}
        </svg>
        {scrub ? (
          <div
            className={"stock-chart-tip" + (scrub.x > (plotLeft + plotRight) / 2 ? " is-left" : "")}
            style={{ left: tipLeft }}
          >
            <strong>Portfolio ${fmt(scrub.value, 2)}</strong>
            {scrub.signalValue != null ? <span className="sim-tip-signal">Follow signals ${fmt(scrub.signalValue, 2)}</span> : null}
            {scrub.benchmarkValue != null ? <span className="sim-tip-spy">{benchmark} ${fmt(scrub.benchmarkValue, 2)}</span> : null}
            <span>{CLOSE_DATE_FORMAT.format(new Date(scrub.date + "T00:00:00Z"))}</span>
          </div>
        ) : null}
      </div>
      <ul className="sim-chart-legend" aria-label="Chart legend">
        <li className={"sim-legend-portfolio" + (signalActive ? " is-muted" : "")}>Portfolio</li>
        {signalActive ? <li className="sim-legend-signal">Follow signals</li> : null}
        {benchmarkActive ? <li className="sim-legend-spy">{benchmark}</li> : null}
      </ul>
    </div>
  );
}

function clampAmount(value: number, max: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(max, Math.round(value * 100) / 100));
}

function clampCapital(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.round(value * 100) / 100);
}

function parseCapitalInput(raw: string) {
  const cleaned = raw.replace(/,/g, "").trim();
  if (!cleaned) return 0;
  return clampCapital(parseFloat(cleaned));
}

/** Keep commas while typing; preserve a trailing decimal while editing. */
function formatCapitalInput(raw: string) {
  const cleaned = raw.replace(/[^\d.]/g, "");
  if (!cleaned) return "";
  const negativeBlocked = cleaned.replace(/-/g, "");
  const firstDot = negativeBlocked.indexOf(".");
  const wholeRaw = firstDot === -1 ? negativeBlocked : negativeBlocked.slice(0, firstDot);
  const fraction = firstDot === -1 ? null : negativeBlocked.slice(firstDot + 1).replace(/\./g, "").slice(0, 2);
  const whole = wholeRaw.replace(/^0+(?=\d)/, "") || (fraction != null ? "0" : "");
  const withCommas = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  if (fraction != null) return withCommas + "." + fraction;
  if (negativeBlocked.endsWith(".")) return withCommas + ".";
  return withCommas;
}

function formatCapitalValue(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "0";
  return value.toLocaleString("en-US", {
    maximumFractionDigits: 2,
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
  });
}

const FREQUENCY_NAMES: Record<SimDcaCadence, string> = {
  weekly: "Weekly",
  biweekly: "Every two weeks",
  monthly: "Monthly",
};

function SimulationPicker<T extends string>({ label, value, options, onChange, triggerLabel, benchmark = false }: {
  label: string;
  value: T;
  options: readonly { value: T; label: string; detail?: string }[];
  onChange: (value: T) => void;
  triggerLabel?: string;
  benchmark?: boolean;
}) {
  const selected = options.find(option => option.value === value);
  const id = useId();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismissOutside);
    return () => document.removeEventListener("pointerdown", dismissOutside);
  }, [open]);

  function closeAndFocus() {
    setOpen(false);
    trigger.current?.focus();
  }

  return <div className={"sim-frequency" + (benchmark ? " sim-benchmark-picker" : "")} ref={root} data-open={open}
    onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}
    onKeyDown={event => {
      if (open && event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeAndFocus();
      }
    }}>
    <button type="button" className={"sim-dca-cadence" + (benchmark ? " sim-benchmark-select" : "")} ref={trigger}
      aria-label={label + ": " + selected?.label}
      aria-expanded={open} aria-controls={id} onClick={() => setOpen(previous => !previous)}>
      {benchmark ? <><span>Benchmark</span><strong>{selected?.label}</strong></> : triggerLabel}
      <svg width="12" height="8" viewBox="0 0 12 8" aria-hidden="true" fill="none">
        <path d="m2 2 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
    <div className="sim-frequency-menu" id={id} role="group" aria-label={label} inert={!open}>
      {options.map(option => (
        <button type="button" key={option.value} aria-pressed={option.value === value} onClick={() => {
          closeAndFocus();
          onChange(option.value);
        }}>
          <span>{option.label}{option.detail && <small>{option.detail}</small>}</span>
          {option.value === value && <span aria-hidden="true">{"\u2713"}</span>}
        </button>
      ))}
    </div>
  </div>;
}

function ContributionFrequency({ value, onChange }: {
  value: SimDcaCadence;
  onChange: (value: SimDcaCadence) => void;
}) {
  return <SimulationPicker label="Recurring contribution frequency" value={value} triggerLabel={SIM_DCA_LABELS[value]}
    options={SIM_DCA_CADENCES.map(cadence => ({ value: cadence, label: FREQUENCY_NAMES[cadence] }))}
    onChange={onChange} />;
}

const BENCHMARK_DETAILS = {
  SPY: "SPDR S&P 500 ETF",
  VFV: "Vanguard S&P 500 ETF · CAD",
  VOO: "Vanguard S&P 500 ETF",
  QQQ: "Invesco Nasdaq-100 ETF",
};

const BENCHMARK_OPTIONS = [
  { value: "", label: "Off", detail: "Portfolio only" },
  ...SIM_BENCHMARKS.map(symbol => ({ value: symbol, label: symbol, detail: BENCHMARK_DETAILS[symbol] })),
] as const;

function MarketComparison() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [closing, setClosing] = useState(false);
  const [open, setOpen] = useState(false);
  const [symbol, setSymbol] = useState<typeof SIM_BENCHMARKS[number]>("SPY");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const [step, setStep] = useState(0);
  const [currency, setCurrency] = useState<"USD" | "CAD">("USD");
  const [factor, setFactor] = useState(1);
  const [fxError, setFxError] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const native = symbol === "VFV" ? "CAD" : "USD";
  const results = step === 2;
  const { series, errors, retry } = usePriceSeries(open ? [symbol] : []);
  const prices = series[symbol];
  const first = prices?.dates[0];
  const end = prices?.dates.at(-1);
  const index = prices && date ? prices.dates.findIndex(day => day >= date) : -1;
  const start = prices?.dates[index];
  const valid = first && end && start && date >= first && start < end &&
    (Date.parse(start) - Date.parse(date)) / DAY_MS <= 7;
  const personal = Number(amount);
  // A single ETF with no external cash flows has a cumulative TWR equal to its adjusted price return.
  const market = valid && prices ? (prices.closes.at(-1)! / prices.closes[index] * factor - 1) * 100 : null;
  const gap = market === null ? 0 : personal - market;
  const display = (n: number) => (n > 0 ? "+" : "") + fmt(n, 2) + "%";
  const formatDay = (day: string) => new Date(day).toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  });
  const error = errors[symbol] || (open && prices === null ? "Prices unavailable." : "");
  const ready = market !== null && amount.trim() !== "" && Number.isFinite(personal) && personal >= -100;
  function resetRequest() {
    pending.current?.abort();
    setBusy(false);
    setFxError(false);
  }
  async function compare() {
    if (!ready || !start || !end || busy) return;
    resetRequest();
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    try {
      let conversion = 1;
      if (currency !== native) {
        const [initial, final] = await Promise.all([start, end].map(async day => {
          const response = await fetch("/api/market/usd-cad?date=" + day, { signal: controller.signal });
          if (!response.ok) throw Error();
          const { cadPerUsd } = await response.json();
          if (!Number.isFinite(cadPerUsd) || cadPerUsd <= 0) throw Error();
          return cadPerUsd as number;
        }));
        conversion = benchmarkFxFactor(currency, initial, final);
      }
      if (!controller.signal.aborted) {
        setFactor(conversion);
        setStep(2);
      }
    } catch {
      if (!controller.signal.aborted) setFxError(true);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  function closeMenu() {
    pending.current?.abort();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      dialog.current?.close();
    } else {
      setClosing(true);
    }
  }
  return <>
    <button type="button" className="sim-market-trigger" aria-haspopup="dialog" onClick={() => {
      setStep(0);
      setOpen(true);
      dialog.current?.showModal();
    }}>Are you beating the market?</button>
    <dialog ref={dialog} className={`${setup.setup} ${headline.variable} ${sans.variable} sim-check`}
      data-quick-setup={open ? document.documentElement.dataset.theme : undefined}
      data-closing={closing || undefined}
      aria-labelledby="market-check-title"
      onCancel={event => { event.preventDefault(); closeMenu(); }}
      onAnimationEnd={event => {
        if (event.target === event.currentTarget && event.animationName === "sim-check-exit") dialog.current?.close();
      }}
      onClose={() => { resetRequest(); setOpen(false); setClosing(false); }}
      onClick={event => { if (event.target === event.currentTarget) closeMenu(); }}>
      <form className={setup.panel} onSubmit={event => { event.preventDefault(); if (step === 1) void compare(); }}>
        <button type="button" className="sim-check-close" aria-label="Close" onClick={closeMenu}>&times;</button>
        <div className={setup.brand}>Intrisal</div>
        <div key={step} className="sim-check-card">
        <h2 id="market-check-title" aria-live="polite">{["Are you beating the market?", "Your investment history", "Your comparison"][step]}</h2>
        {step === 0 ? <>
          <p>Step 1 of 2 &middot; Choose your benchmark</p>
          <div className="sim-check-funds" role="group" aria-label="Comparison ETF">
            {SIM_BENCHMARKS.map(item => <button type="button" key={item} aria-pressed={item === symbol}
              onClick={() => setSymbol(item)}>{item}</button>)}
          </div>
          <p key={symbol}>{BENCHMARK_DETAILS[symbol]}{symbol === "SPY" && " (recommended)"}</p>
          <h3>What currency is your return in?</h3>
          <div className="sim-check-funds" role="group" aria-label="Return currency">
            {(["USD","CAD"] as const).map(unit => <button type="button" key={unit} aria-pressed={unit === currency}
              onClick={() => { if (unit !== currency) setAmount(""); setCurrency(unit); }}>{unit}</button>)}
          </div>
          <button type="button" className={setup.start} onClick={() => setStep(1)}>Continue &rarr;</button>
        </> : <>
        <p>{!results && "Step 2 of 2 / "}{symbol} in {currency}</p>
        <div aria-live="polite">
          {error ? <button type="button" className={setup.start} onClick={retry}>Retry loading {symbol}</button>
            : !end || !first ? <p role="status">Loading {symbol} prices…</p>
            : results && ready && start ? <div className="sim-check-result" key={symbol}>
              <strong>{Math.abs(gap) < .005 ? "You matched " + symbol : `You’re ${fmt(Math.abs(gap), 2)} percentage points ${gap > 0 ? "ahead of" : "behind"} ${symbol}`}</strong>
              <div className="sim-check-pair">
                <div>Your return<b>{display(personal)}</b></div>
                <div>{symbol}<b>{display(market)}</b></div>
              </div>
              <small>{formatDay(start)} – {formatDay(end)} · {currency}</small>
              <small>Based on adjusted closes.{currency !== native && " Converted using USD/CAD rates at both dates (prior published rate on holidays)."} Compare your cumulative return for these same dates and currency.</small>
            </div> : null}
        </div>
        {(!results || (prices && !ready)) && <>
          <div className="sim-check-fields">
            <label>Time-weighted return (%, {currency})
              <input type="number" step="any" required min="-100" placeholder="e.g. 24.5" value={amount}
                onChange={event => { resetRequest(); setAmount(event.target.value); }} />
            </label>
            <div>When did you start investing?
              <SimulationDatePicker label="Investment start date" value={date} min={first} max={end}
                disabled={!end} onChange={day => { setDate(day); resetRequest(); }} />
            </div>
          </div>
          {first && end && <small>{date && !valid ? `Choose a start date from ${formatDay(first)} with at least two trading closes through ${formatDay(end)}.` :
            `Use your cumulative time-weighted return through ${formatDay(end)} in ${currency}. Convert annualized figures to cumulative returns first.`}</small>}
          {valid && start !== date && <small>The first available close is {formatDay(start)}.</small>}
          {fxError && <p role="alert">Exchange rates unavailable for these dates. Try again or choose {native}.</p>}
          <button className={setup.start} disabled={!ready || busy}>{busy ? "Converting..." : "Compare returns"}</button>
        </>}
        <button type="button" className="sim-check-back" onClick={() => { resetRequest(); setStep(step - 1); }}>
          &larr; {results ? "Edit details" : "Benchmark & currency"}
        </button>
        </>}
        </div>
      </form>
    </dialog>
  </>;
}

function SimulationTickerSearch({ value, onChange, onAdd, adding, disabled, holdingTickers }: {
  value: string;
  onChange: (value: string) => void;
  onAdd: (ticker: string) => void;
  adding: boolean;
  disabled: boolean;
  holdingTickers: ReadonlySet<string>;
}) {
  const directory = useStockSearchDirectory();
  const listId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [remote, setRemote] = useState<{ term: string; rows: [string, string][]; failed?: boolean }>();
  const term = value.trim();
  const expanded = open && Boolean(term) && !adding;
  const resolved = remote?.term === term ? remote : undefined;
  const matches = useMemo(() => rankStockSearch(term, directory, resolved?.rows ?? []), [term, directory, resolved]);
  const active = activeIndex >= 0 && activeIndex < matches.length ? activeIndex : -1;

  useEffect(() => {
    if (!expanded || term.length < 2 || term.length > 80) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/stock/search?q=" + encodeURIComponent(term), { signal: controller.signal });
        if (!response.ok) throw new Error("Stock search unavailable");
        const rows = await response.json() as [string, string][];
        if (!controller.signal.aborted) setRemote({ term, rows });
      } catch {
        if (!controller.signal.aborted) setRemote({ term, rows: [], failed: true });
      }
    }, 200);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [expanded, term]);

  useEffect(() => {
    if (!expanded) return;
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !formRef.current?.contains(event.target)) {
        setOpen(false);
        setActiveIndex(-1);
      }
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [expanded]);

  function close() {
    setOpen(false);
    setActiveIndex(-1);
  }

  function select(ticker: string) {
    if (disabled || adding) return;
    close();
    onAdd(ticker);
  }

  function submit() {
    const exact = matches.find(([ticker]) => ticker === normalizeTicker(term));
    select(expanded && active !== -1 ? matches[active][0] : exact?.[0] ?? (expanded ? matches[0]?.[0] : undefined) ?? term);
  }

  return (
    <form ref={formRef} className="sim-add-row" onSubmit={event => { event.preventDefault(); submit(); }}
      onBlur={event => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close();
      }}>
      <label className="sr-only" htmlFor="simTicker">Search stocks and ETFs by name or ticker</label>
      <input
        id="simTicker"
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={expanded ? listId : undefined}
        aria-activedescendant={expanded && active !== -1 ? listId + "-" + active : undefined}
        autoComplete="off"
        spellCheck={false}
        disabled={adding}
        placeholder="Name or ticker"
        value={value}
        onFocus={() => setOpen(true)}
        onChange={event => {
          onChange(event.target.value);
          setOpen(true);
          setActiveIndex(-1);
        }}
        onKeyDown={event => {
          if (event.key === "Escape") {
            if (expanded) event.preventDefault();
            close();
          } else if ((event.key === "ArrowDown" || event.key === "ArrowUp") && matches.length) {
            event.preventDefault();
            setOpen(true);
            const index = active === -1 ? (event.key === "ArrowDown" ? 0 : matches.length - 1)
              : (active + (event.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length;
            setActiveIndex(index);
            document.getElementById(listId + "-" + index)?.scrollIntoView({ block: "nearest" });
          }
        }}
      />
      <button type="submit" disabled={disabled || adding || !term}>{adding ? "…" : "Add"}</button>
      {expanded && (
        <div className="sim-ticker-results">
          <div id={listId} role="listbox" aria-label="Matching investments">
            {matches.map(([ticker, name], index) => (
              <button type="button" role="option" tabIndex={-1} key={ticker} id={listId + "-" + index}
                aria-selected={index === active} aria-disabled={disabled}
                onMouseDown={event => event.preventDefault()} onClick={() => select(ticker)}>
                <span className="sim-holding-logo" aria-hidden="true"><BrandLogo tk={ticker} /></span>
                <span className="sim-ticker-result-name">
                  <strong>{ticker}</strong>
                  <small>{displayCompanyName(ticker, name)}</small>
                </span>
                {holdingTickers.has(ticker) && <small className="sim-ticker-in-portfolio">Added</small>}
              </button>
            ))}
          </div>
          {!matches.length && <p role="status">{term.length < 2 ? "Type another character to search."
            : !resolved && term.length <= 80 ? "Searching…"
            : resolved?.failed ? "Search unavailable. Try again." : "No matching investments."}</p>}
        </div>
      )}
    </form>
  );
}

export function SimulationPanels({
  sim,
  onSim,
  watchlist,
  onOpenTicker,
  ownerId,
  sandbox = false,
}: {
  sim: SimState;
  onSim: (next: SimState) => void;
  watchlist: string[];
  onOpenTicker?: (tk: string) => void;
  ownerId?: string;
  sandbox?: boolean;
}) {
  const [draftTicker, setDraftTicker] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [addNote, setAddNote] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const addMenuId = useId();
  const { portfolio } = useHoldingsSession();
  const unlockedHoldings = !sandbox && ownerId && portfolio?.ownerId === ownerId ? portfolio : null;
  const importRequest = useRef<AbortController | null>(null);
  useEffect(() => () => importRequest.current?.abort(), []);
  const latestImportState = useRef({ sim, unlockedHoldings });
  useLayoutEffect(() => {
    latestImportState.current = { sim, unlockedHoldings };
  }, [sim, unlockedHoldings]);
  const dcaAmount = sim.dcaAmount && sim.dcaAmount > 0 ? sim.dcaAmount : 0;
  const dcaCadence: SimDcaCadence = sim.dcaCadence ?? "monthly";
  const [capitalDraft, setCapitalDraft] = useState(formatCapitalValue(sim.capital));
  const [dcaDraft, setDcaDraft] = useState(dcaAmount > 0 ? formatCapitalValue(dcaAmount) : "");
  const [presets, setPresets] = useState<SimPresetsState>({ active: 0, slots: [null, null, null] });
  const [presetsReady, setPresetsReady] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveFlash, setSaveFlash] = useState<SimPresetIndex | null>(null);
  const followSignals = sim.followSignals ?? false;
  const signalRule = sim.signalRule ?? DEFAULT_SIGNAL_RULE;
  const [receiptOpen, setReceiptOpen] = useState(false);

  function toggleRuleSignal(side: "buyOn" | "sellOn", sig: StockSignal) {
    const other: "buyOn" | "sellOn" = side === "buyOn" ? "sellOn" : "buyOn";
    const prev = signalRule;
    const has = prev[side].includes(sig);
    const nextSide = has
      ? prev[side].filter((s) => s !== sig)
      : ALL_SIGNALS.filter((s) => prev[side].includes(s) || s === sig);
    const nextOther = has ? prev[other] : prev[other].filter((s) => s !== sig);
    onSim({ ...sim, signalRule: { ...prev, [side]: nextSide, [other]: nextOther } });
  }

  useEffect(() => {
    setCapitalDraft(formatCapitalValue(sim.capital));
  }, [sim.capital]);

  useEffect(() => {
    setDcaDraft(dcaAmount > 0 ? formatCapitalValue(dcaAmount) : "");
  }, [dcaAmount]);

  useEffect(() => {
    if (sandbox) {
      setPresets({ active: 0, slots: [null, null, null] });
      setPresetsReady(true);
      return;
    }
    const stored = readSimPresets(ownerId);
    setPresets(stored);
    setPresetsReady(true);
  }, [sandbox]);

  useEffect(() => {
    if (!presetsReady || sandbox) return;
    writeSimPresets(presets, ownerId);
  }, [presets, presetsReady, sandbox, ownerId]);

  useEffect(() => {
    if (saveFlash == null) return;
    const timer = window.setTimeout(() => setSaveFlash(null), 1600);
    return () => window.clearTimeout(timer);
  }, [saveFlash]);

  useEffect(() => {
    if (!saveOpen) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(".sim-presets")) return;
      setSaveOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setSaveOpen(false);
    }
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [saveOpen]);

  function selectPreset(index: SimPresetIndex) {
    setSaveOpen(false);
    setAddError(null);
    setAddNote(null);
    setDraftTicker("");
    setPresets((prev) => ({ ...prev, active: index }));
    onSim(simStateFromPreset(presets.slots[index]));
  }

  function saveToPreset(index: SimPresetIndex) {
    if (!canSaveSimPreset(sim)) {
      setAddError("Add holdings before saving a preset.");
      setSaveOpen(false);
      return;
    }
    const snapshot = cloneSimState(sim);
    setPresets((prev) => {
      const slots = [...prev.slots] as SimPresetsState["slots"];
      slots[index] = snapshot;
      return { active: index, slots };
    });
    setSaveOpen(false);
    setSaveFlash(index);
    setAddError(null);
    setAddNote(null);
  }

  const tickers = sim.holdings.map((row) => row.ticker);
  const activeTickers = sim.holdings.filter((row) => row.amount > 0).map((row) => row.ticker);
  const { series, loading, errors, retry: retryPrices } = usePriceSeries(tickers);
  const delayedTickers = activeTickers.filter(ticker => errors[ticker]);
  const customBounds = useMemo(() => simulationDateBounds(sim.holdings, series), [sim.holdings, series]);
  const customDates = useMemo(() => {
    if (!customBounds) return undefined;
    const clamp = (date: string) => date < customBounds.start ? customBounds.start
      : date > customBounds.end ? customBounds.end : date;
    return sim.customRange ? {
      start: sim.customRange.start ? clamp(sim.customRange.start) : "",
      end: sim.customRange.end ? clamp(sim.customRange.end) : "",
    } : customBounds;
  }, [customBounds, sim.customRange]);
  const path = useMemo(
    () => buildPortfolioPath(sim.capital, sim.holdings, series, sim.range, dcaAmount, dcaCadence, customDates),
    [sim.capital, sim.holdings, series, sim.range, dcaAmount, dcaCadence, customDates],
  );
  const dcaScaled = sim.capital > 0 && dcaAmount > 0 ? (dcaAmount / sim.capital) * 100 : 0;
  const contributedScaled = path?.contributed ?? 100;
  const dcaContributions = path?.contributions ?? 0;
  // Prefetch Graph Analysis signal series in the background as soon as prices load
  // so clicking "Follow Intrisal signals" renders immediately without waiting.
  const { bundles: portfolioSignalBundles, loading: followSignalsLoading } = usePortfolioGraphSignals(
    activeTickers,
    series,
    activeTickers.length > 0,
  );
  const signalFollow = useMemo(() => {
    if (!followSignals || !path?.dates.length || path.dates.length < 2) return null;
    const signalsByTicker: Record<string, { dates: string[]; signals: Array<StockSignal | null> } | null> = {};
    for (const tk of activeTickers) {
      const b = portfolioSignalBundles[tk];
      if (!b) return null;
      signalsByTicker[tk] = { dates: b.inputs.dates, signals: b.signals };
    }
    return buildSignalFollowPath(
      sim.capital,
      sim.holdings,
      series,
      signalsByTicker,
      path.dates,
      signalRule,
      dcaAmount,
      dcaCadence,
    );
  }, [followSignals, path?.dates, activeTickers, portfolioSignalBundles, sim.capital, sim.holdings, series, signalRule, dcaAmount, dcaCadence]);
  const benchmark = sim.benchmark;
  const { series: benchmarkSeries, loading: benchmarkLoading, errors: benchmarkErrors } = usePriceSeries(
    benchmark && path?.dates.length ? [benchmark] : [],
  );
  const selectedBenchmarkSeries = benchmark ? benchmarkSeries[benchmark] : undefined;
  const benchmarkValues = useMemo(() => {
    if (!path?.dates.length) return null;
    return buildBenchmarkPath(selectedBenchmarkSeries, path.dates, dcaScaled, dcaCadence);
  }, [path?.dates, selectedBenchmarkSeries, dcaScaled, dcaCadence]);
  const benchmarkStats = useMemo(
    () => statsFromScaledPath(benchmarkValues, path?.dates, contributedScaled),
    [benchmarkValues, path?.dates, contributedScaled],
  );

  const invested = peakConcurrentAllocation(sim.holdings);
  const cash = cashAmount(sim.capital, sim.holdings);
  const hasExits = sim.holdings.some((row) => isSimEntryDate(row.exitDate));
  const nextSlot = useMemo(
    () => earliestAvailableEntry(sim.capital, sim.holdings),
    [sim.capital, sim.holdings],
  );
  const investedPct = sim.capital > 0 ? Math.min(100, (invested / sim.capital) * 100) : 0;
  const cashPct = sim.capital > 0 ? Math.max(0, (cash / sim.capital) * 100) : 100;
  const watchlistTickers = useMemo(
    () => [...new Set(watchlist.map(normalizeTicker).filter(Boolean))],
    [watchlist],
  );
  const holdingTickers = useMemo(
    () => new Set(sim.holdings.map((row) => row.ticker)),
    [sim.holdings],
  );
  const missingWatchlistTickers = useMemo(
    () => watchlistTickers.filter((ticker) => !holdingTickers.has(ticker)),
    [watchlistTickers, holdingTickers],
  );
  const watchlistAdded = watchlistTickers.length > 0 && missingWatchlistTickers.length === 0;
  const holdingsTargets = new Map<string, number>();
  for (const position of unlockedHoldings?.positions ?? []) {
    if (cashCurrency(position.ticker) || !(position.shares > 0 || position.target > 0)) continue;
    const ticker = normalizeTicker(position.ticker);
    holdingsTargets.set(ticker, (holdingsTargets.get(ticker) ?? 0) + position.target);
  }
  const holdingsTickers = [...holdingsTargets.keys()];

  async function addTicker(symbol: string) {
    const ticker = normalizeTicker(symbol);
    setDraftTicker(ticker);
    setAddError(null);
    setAddNote(null);
    if (!/^[A-Z][A-Z0-9]{0,7}(?:[.-][A-Z0-9]{1,3})?$/.test(ticker)) {
      setAddError("Enter a valid ticker.");
      return;
    }
    if (sim.holdings.some((row) => row.ticker === ticker)) {
      setAddError(ticker + " is already in the portfolio.");
      return;
    }
    if (!nextSlot || nextSlot.available <= 0) {
      setAddError("No capital left. Exit a position, raise total capital, or free some allocation.");
      return;
    }
    setAdding(true);
    try {
      const res = await fetch("/api/market/history?symbol=" + encodeURIComponent(ticker), { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) {
        setAddError(body.error || "No stored prices for " + ticker);
        return;
      }
      const cleaned = sanitizeSeries(body as StockHistory);
      if (!hasTenYearPriceHistory(cleaned.dates)) {
        setAddError(ticker + " needs ~10Y of stored price data.");
        return;
      }
      const amount = Math.min(Math.max(100, Math.round(sim.capital * 0.1)), nextSlot.available);
      const nextHolding: SimHolding = {
        ticker,
        amount,
        ...(nextSlot.entryDate ? { entryDate: nextSlot.entryDate } : {}),
      };
      onSim({
        ...sim,
        holdings: [...sim.holdings, nextHolding],
      });
      if (nextSlot.entryDate) {
        setAddNote(
          "Added " + ticker + " starting "
          + CLOSE_DATE_FORMAT.format(new Date(nextSlot.entryDate + "T00:00:00Z"))
          + " (when capital frees up).",
        );
      }
      setDraftTicker("");
    } catch {
      setAddError("Could not verify prices for " + ticker);
    } finally {
      setAdding(false);
    }
  }

  function updateAmount(ticker: string, nextAmount: number) {
    const target = sim.holdings.find((row) => row.ticker === ticker);
    const max = maxAmountForHolding(
      sim.capital,
      sim.holdings,
      ticker,
      target?.entryDate,
      target?.exitDate,
    );
    const amount = clampAmount(nextAmount, max);
    onSim({
      ...sim,
      holdings: sim.holdings.map((row) => (row.ticker === ticker ? { ...row, amount } : row)),
    });
  }

  function updateEntryDate(ticker: string, entryDate: string | null) {
    setAddError(null);
    setAddNote(null);
    const target = sim.holdings.find((row) => row.ticker === ticker);
    if (!target) return;
    const nextExit = target.exitDate && (!entryDate || target.exitDate > entryDate)
      ? target.exitDate
      : null;
    const max = maxAmountForHolding(sim.capital, sim.holdings, ticker, entryDate, nextExit);
    if (target.amount > 0 && max <= 0) {
      const slot = earliestAvailableEntry(sim.capital, sim.holdings, 0.01, ticker, nextExit);
      setAddError(
        slot?.entryDate
          ? "Capital is 100% allocated before "
            + CLOSE_DATE_FORMAT.format(new Date(slot.entryDate + "T00:00:00Z")) + "."
          : "Capital is 100% allocated during that window.",
      );
      return;
    }
    const amount = Math.min(target.amount, max);
    onSim({
      ...sim,
      holdings: sim.holdings.map((row) => {
        if (row.ticker !== ticker) return row;
        return {
          ticker: row.ticker,
          amount,
          ...(entryDate ? { entryDate } : {}),
          ...(nextExit ? { exitDate: nextExit } : {}),
        };
      }),
    });
  }

  function updateExitDate(ticker: string, exitDate: string | null) {
    setAddError(null);
    setAddNote(null);
    const target = sim.holdings.find((row) => row.ticker === ticker);
    if (!target) return;
    if (exitDate && target.entryDate && exitDate <= target.entryDate) {
      setAddError("Exit date must be after entry date.");
      return;
    }
    const max = maxAmountForHolding(sim.capital, sim.holdings, ticker, target.entryDate, exitDate);
    if (target.amount > max) {
      setAddError("Another holding uses this capital during that window. Lower its allocation or move its entry first.");
      return;
    }
    onSim({
      ...sim,
      holdings: sim.holdings.map((row) => {
        if (row.ticker !== ticker) return row;
        return {
          ticker: row.ticker,
          amount: row.amount,
          ...(row.entryDate ? { entryDate: row.entryDate } : {}),
          ...(exitDate ? { exitDate } : {}),
        };
      }),
    });
  }

  function removeHolding(ticker: string) {
    onSim({ ...sim, holdings: sim.holdings.filter((row) => row.ticker !== ticker) });
  }

  function removeAllHoldings() {
    if (!sim.holdings.length) return;
    setAddError(null);
    setAddNote(null);
    onSim({ ...sim, holdings: [] });
  }

  function evenOutHoldings() {
    if (sim.holdings.length < 2 || sim.capital <= 0) return;
    setAddError(null);
    setAddNote(null);
    const amounts = evenCapitalAmounts(sim.capital, sim.holdings.length);
    onSim({
      ...sim,
      holdings: sim.holdings.map((row, index) => ({
        ...row,
        amount: amounts[index] ?? 0,
      })),
    });
  }

  async function importTickers(source: "watchlist" | "holdings") {
    if (importRequest.current) return;
    setImportError(null);
    setAddNote(null);
    const fromWatchlist = source === "watchlist";
    const toImport = fromWatchlist ? missingWatchlistTickers : holdingsTickers.filter(ticker => !holdingTickers.has(ticker));
    if (!(sim.capital > 0)) {
      setImportError("Set starting capital first.");
      return;
    }
    if (fromWatchlist && !(cashAmount(sim.capital, sim.holdings) > 0)) {
      setImportError("No capital left. Raise total capital or free some allocation.");
      return;
    }

    const request = new AbortController();
    importRequest.current = request;
    setImporting(true);
    try {
      const results = await loadSimulationPrices(toImport, request.signal);
      if (request.signal.aborted) return;
      if (!fromWatchlist && latestImportState.current.unlockedHoldings !== unlockedHoldings) {
        setImportError("Holdings changed while importing. Try Add Holdings again.");
        return;
      }
      const failedTickers = results.filter(row => row.error).map(row => row.ticker);
      if (failedTickers.length) {
        setImportError("Could not verify prices for " + failedTickers.join(", ") + ". Try again shortly.");
        return;
      }
      const priced = results.filter(({ data }) => data && (fromWatchlist ? hasTenYearPriceHistory(data.dates) : data.dates.length >= 2));
      const current = latestImportState.current.sim;
      const existing = new Set(current.holdings.map(row => row.ticker));
      const eligible = priced.map(row => row.ticker).filter(ticker => !existing.has(ticker));
      const skipped = results.length - priced.length;
      if (!eligible.length) {
        setImportError(priced.length ? "These tickers are already in the simulation."
          : fromWatchlist ? "No remaining watchlist tickers have ~10Y stored prices yet."
          : "No remaining holdings have enough price history to simulate.");
        return;
      }
      const availableCash = cashAmount(current.capital, current.holdings);
      // Targets are percentages of total capital. Round down to cents to avoid overspending.
      const amounts = fromWatchlist
        ? evenCapitalAmounts(availableCash, eligible.length)
        : eligible.map(ticker => Math.floor(current.capital * (holdingsTargets.get(ticker) ?? 0) + 1e-8) / 100);
      const added = eligible.map((ticker, i) => ({
        ticker,
        amount: amounts[i] ?? 0,
      })).filter(row => !fromWatchlist || row.amount > 0);
      if (!added.length) {
        setImportError("No capital left. Raise total capital or free some allocation.");
        return;
      }
      if (!fromWatchlist && Math.round(allocatedAmount(added) * 100) > Math.round(availableCash * 100)) {
        setImportError("The saved target weights exceed the remaining allocation. Free some allocation and try again.");
        return;
      }
      onSim({ ...current, holdings: [...current.holdings, ...added] });
      setAddNote((fromWatchlist ? `Added ${added.length} from remaining cash.`
        : `Added ${added.length} using saved target weights.`) +
        (skipped ? ` Skipped ${skipped} without enough price history.` : ""));
    } finally {
      importRequest.current = null;
      if (!request.signal.aborted) setImporting(false);
    }
  }

  function commitCapital(raw: string) {
    const nextCapital = parseCapitalInput(raw);
    const scale = sim.capital > 0 ? nextCapital / sim.capital : 0;
    const holdings = nextCapital <= 0
      ? sim.holdings.map((row) => ({ ...row, amount: 0 }))
      : sim.capital > 0
        ? sim.holdings.map((row) => ({ ...row, amount: clampAmount(row.amount * scale, nextCapital) }))
        : sim.holdings;
    // If scaling drifts over capital from rounding, trim from the end.
    let adjusted = holdings;
    if (peakConcurrentAllocation(adjusted) > nextCapital && adjusted.length) {
      adjusted = adjusted.map((row) => ({ ...row }));
      for (let i = adjusted.length - 1; i >= 0 && peakConcurrentAllocation(adjusted) > nextCapital; i--) {
        const overflow = peakConcurrentAllocation(adjusted) - nextCapital;
        const cut = Math.min(adjusted[i]!.amount, overflow);
        adjusted[i]!.amount = clampAmount(adjusted[i]!.amount - cut, nextCapital);
      }
    }
    onSim({ ...sim, capital: nextCapital, holdings: adjusted });
    setCapitalDraft(formatCapitalValue(nextCapital));
  }

  function commitDca(raw: string) {
    const nextDca = parseCapitalInput(raw);
    onSim({
      ...sim,
      ...(nextDca > 0 ? { dcaAmount: nextDca } : { dcaAmount: 0 }),
    });
    setDcaDraft(nextDca > 0 ? formatCapitalValue(nextDca) : "");
  }

  function setDcaCadence(nextCadence: SimDcaCadence) {
    onSim({ ...sim, dcaCadence: nextCadence });
  }

  function setRange(range: SimRange) {
    if (range !== sim.range) onSim({ ...sim, range });
  }

  const endScaled = path?.endValue ?? 100;
  const endPer100 = contributedScaled > 0 ? (endScaled / contributedScaled) * 100 : 100;
  const endPortfolio = (endScaled / 100) * sim.capital;
  const totalContributed = (contributedScaled / 100) * sim.capital;
  const diffPortfolio = endPortfolio - totalContributed;
  const diffTone = diffPortfolio > 0 ? "stock-positive" : diffPortfolio < 0 ? "stock-negative" : "";
  const cagr = path?.cagr ?? 0;
  const cagrTone = path ? (cagr > 0 ? "stock-positive" : cagr < 0 ? "stock-negative" : "") : "";
  const showBenchmark = Boolean(benchmark);
  const benchmarkReady = Boolean(benchmarkStats);
  const benchmarkEndScaled = benchmarkStats?.endValue ?? contributedScaled;
  const benchmarkEndPer100 = contributedScaled > 0 ? (benchmarkEndScaled / contributedScaled) * 100 : 100;
  const benchmarkCapital = sim.capital > 0 ? sim.capital : 100;
  const benchmarkEndPortfolio = (benchmarkEndScaled / 100) * benchmarkCapital;
  const benchmarkContributed = (contributedScaled / 100) * benchmarkCapital;
  const benchmarkDiffPortfolio = benchmarkEndPortfolio - benchmarkContributed;
  const benchmarkDiffTone = benchmarkDiffPortfolio > 0 ? "stock-positive" : benchmarkDiffPortfolio < 0 ? "stock-negative" : "";
  const benchmarkCagr = benchmarkStats?.cagr ?? 0;
  const benchmarkCagrTone = benchmarkStats
    ? benchmarkCagr > 0
      ? "stock-positive"
      : benchmarkCagr < 0
        ? "stock-negative"
        : ""
    : "";
  const signalEndPortfolio = signalFollow ? (signalFollow.endValue / 100) * sim.capital : null;
  const signalEndPer100 = signalFollow && contributedScaled > 0 ? (signalFollow.endValue / contributedScaled) * 100 : null;
  const signalDiffPortfolio = signalEndPortfolio == null ? null : signalEndPortfolio - totalContributed;
  const signalDiffTone = signalDiffPortfolio == null ? "" : signalDiffPortfolio > 0 ? "stock-positive" : signalDiffPortfolio < 0 ? "stock-negative" : "";
  const signalCagr = signalFollow?.cagr ?? 0;
  const signalCagrTone = signalFollow ? (signalCagr > 0 ? "stock-positive" : signalCagr < 0 ? "stock-negative" : "") : "";
  const signalVsHold = signalEndPortfolio == null ? null : signalEndPortfolio - endPortfolio;
  const signalVsHoldTone = signalVsHold == null ? "" : signalVsHold > 0 ? "stock-positive" : signalVsHold < 0 ? "stock-negative" : "";
  const strategyEndPortfolio = signalEndPortfolio ?? endPortfolio;
  const strategyCagr = signalFollow ? signalCagr : cagr;
  const vsBenchmarkAlpha = strategyEndPortfolio - benchmarkEndPortfolio;
  const vsBenchmarkCagrPts = path ? (strategyCagr - benchmarkCagr) * 100 : 0;
  const vsBenchmarkTone = vsBenchmarkAlpha > 0 ? "stock-positive" : vsBenchmarkAlpha < 0 ? "stock-negative" : "";
  const vsBarMax = Math.max(strategyEndPortfolio, benchmarkEndPortfolio, 1);
  const showSignalCompare = Boolean(signalFollow && signalEndPortfolio != null);
  const chartRevealKey = [
    sim.range,
    sim.range === "Custom" ? `${customDates?.start}:${customDates?.end}` : "",
    String(sim.capital),
    String(dcaAmount),
    dcaCadence,
    sim.holdings.map((row) => row.ticker + ":" + row.amount + ":" + (row.entryDate ?? "") + ":" + (row.exitDate ?? "")).join(","),
  ].join("|");

  const canSave = canSaveSimPreset(sim);
  const signalResultsPending = followSignals && (path?.dates.length ?? 0) >= 2 && !signalFollow;
  const canShare = Boolean(path && path.dates.length >= 2 && activeTickers.length > 0 && !signalResultsPending);
  const receiptData: SimReceiptData | null = canShare && path
    ? {
      capital: sim.capital,
      dcaAmount,
      dcaCadence,
      totalContributed,
      range: sim.range,
      holdings: sim.holdings,
      path,
      benchmark,
      benchmarkValues,
      benchmarkStats,
      followSignals,
      signalFollow,
      signalRule,
    }
    : null;

  return (
    <article className="panel sim sim-workspace">
      <header className="sim-top">
        <div className="sim-title-group">
            <h2 className="workspace-title">Simulation</h2>
          <div className="sim-presets" data-save-open={saveOpen || undefined}>
            <div className="sim-preset-cluster" role="group" aria-label="Simulation presets">
              <div className="sim-preset-row">
                {Array.from({ length: SIM_PRESET_COUNT }, (_, index) => {
                  const slot = index as SimPresetIndex;
                  const filled = presets.slots[slot] != null;
                  const active = presets.active === slot;
                  const holdings = presets.slots[slot]?.holdings ?? [];
                  const preview = holdings.length
                    ? holdings.slice(0, 3).map((row) => row.ticker).join(" · ")
                      + (holdings.length > 3 ? " +" + (holdings.length - 3) : "")
                    : "Empty (no holdings)";
                  return (
                      <button
                        key={slot}
                        type="button"
                        className="sim-preset"
                        data-filled={filled || undefined}
                        data-flash={saveFlash === slot || undefined}
                        aria-pressed={active}
                        aria-label={"Preset " + PRESET_LABELS[slot]}
                        data-tooltip={preview}
                        onClick={() => selectPreset(slot)}
                      >
                        <span className="sim-preset-mark" aria-hidden="true">{PRESET_LABELS[slot]}</span>
                        <span className="sim-preset-dot" aria-hidden="true" />
                      </button>
                  );
                })}
              </div>
              <span className="sim-preset-divider" aria-hidden="true" />
              <div className="sim-preset-save-wrap">
                <button
                  type="button"
                  className="sim-preset-save"
                  aria-expanded={saveOpen}
                  aria-controls="sim-preset-save-menu"
                  disabled={!canSave}
                  data-tooltip={!saveOpen ? canSave ? "Save current holdings into I, II, or III" : "Add holdings to save a preset" : undefined}
                  onClick={() => setSaveOpen((open) => !open)}
                >
                  Save
                </button>
                {saveOpen ? (
                  <div id="sim-preset-save-menu" className="sim-preset-save-menu" role="menu" aria-label="Choose preset slot">
                    <p className="sim-preset-save-hint">Save into</p>
                    <div className="sim-preset-save-options">
                      {Array.from({ length: SIM_PRESET_COUNT }, (_, index) => {
                        const slot = index as SimPresetIndex;
                        const filled = presets.slots[slot] != null;
                        return (
                          <button
                            key={slot}
                            type="button"
                            role="menuitem"
                            className="sim-preset-save-option"
                            data-filled={filled || undefined}
                            onClick={() => saveToPreset(slot)}
                          >
                            <strong>{PRESET_LABELS[slot]}</strong>
                            <small>{filled ? "Replace" : "Empty"}</small>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </div>
        <MarketComparison />
        <div className="sim-top-tools">
          <div className="range-row sim-ranges" data-range={sim.range} role="group" aria-label="Simulation range">
            {SIM_RANGES.map((item) => (
              <button key={item} type="button" aria-pressed={item === sim.range} onClick={() => setRange(item)}>
                {item}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="sim-share-btn"
            disabled={!canShare}
            aria-label="Share simulation"
            data-tooltip={canShare ? "Share simulation" : "Add holdings to share"}
            onClick={() => setReceiptOpen(true)}
          >
            <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M10 3.5v9" />
              <path d="m6.5 7 3.5-3.5L13.5 7" />
              <path d="M4.5 11.5v3.5a1.5 1.5 0 0 0 1.5 1.5h8a1.5 1.5 0 0 0 1.5-1.5v-3.5" />
            </svg>
          </button>
        </div>
        {sim.range === "Custom" && <div className="sim-custom-dates" role="group" aria-label="Custom simulation dates">
          <div className="sim-date-field">Start date
            <SimulationDatePicker label="Start date" value={customDates?.start ?? ""} min={customBounds?.start} clearable
              max={customDates?.end || customBounds?.end} disabled={!customDates}
              onChange={start => {
                if (customDates) onSim({ ...sim, customRange: { ...customDates, start } });
              }} />
          </div>
          <div className="sim-date-field">End date
            <SimulationDatePicker label="End date" value={customDates?.end ?? ""} min={customDates?.start || customBounds?.start} clearable
              max={customBounds?.end} disabled={!customDates}
              onChange={end => {
                if (customDates) onSim({ ...sim, customRange: { ...customDates, end } });
              }} />
          </div>
          {!customBounds && <p>{loading ? "Loading available dates…" : "Add a holding with price history to choose dates."}</p>}
          {customBounds && !path && <p role="status">Choose a valid date range with at least one trading session.</p>}
        </div>}
      </header>

      <div className="sim-body">
        <div className="sim-stage">
          <section className="sim-main" aria-label="Portfolio chart">
            {delayedTickers.length > 0 && <div className="sim-note" role="status">
              {path ? "Using last available prices for " : "Could not load required prices for "}{delayedTickers.join(", ")}.{" "}
              <button type="button" onClick={retryPrices}>Retry prices</button>
            </div>}
            <div className="sim-chart-box">
              {loading && sim.holdings.length > 0 ? (
                <div className="sim-chart-empty"><p>Loading prices…</p></div>
              ) : signalResultsPending ? (
                <div className="sim-chart-empty"><p>Calculating signal results…</p></div>
              ) : (
                <PortfolioChart
                  values={path?.values?.length ? path.values : [100]}
                  dates={path?.dates?.length ? path.dates : []}
                  range={sim.range}
                  capital={sim.capital > 0 ? sim.capital : 100}
                  benchmark={benchmark}
                  benchmarkValues={benchmarkValues}
                  showSignals={followSignals}
                  signalValues={signalFollow?.values ?? null}
                  revealKey={chartRevealKey + (benchmark ? "|" + benchmark : "") + (followSignals ? "|sig" : "")}
                />
              )}
            </div>
            {showBenchmark && !benchmarkLoading && !benchmarkValues && path?.dates.length ? (
              <div className="sim-note" role="status">
                {(benchmark && benchmarkErrors[benchmark]) || `${benchmark} prices don’t cover this simulation period.`}
              </div>
            ) : null}

            <div className="sim-chart-controls">
              <div className="sim-chart-toggles">
                <SimulationPicker benchmark label="Benchmark" value={benchmark ?? ""}
                  options={BENCHMARK_OPTIONS}
                  onChange={value => onSim({ ...sim, benchmark: value || undefined })} />

                <label className="sim-benchmark sim-signal-toggle">
                  <input
                    type="checkbox"
                    checked={followSignals}
                    disabled={activeTickers.length === 0}
                    onChange={(e) => onSim({ ...sim, followSignals: e.target.checked })}
                  />
                  <span>Follow Intrisal signals</span>
                </label>

                <button
                  type="button"
                  className="stock-watchlist-button sim-watchlist-button"
                  data-added="false"
                  popoverTarget={addMenuId}
                >
                  <span>Add</span>
                  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8"
                    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m5 8 5 5 5-5" />
                  </svg>
                </button>
                <div id={addMenuId} className="signal-option-popover sim-add-options" popover="auto" role="group" aria-label="Add to simulation">
                  <button type="button" popoverTarget={addMenuId} popoverTargetAction="hide"
                    disabled={importing || watchlistAdded || !watchlistTickers.length} onClick={() => void importTickers("watchlist")}
                    data-add-watchlist>
                    Add Watchlist
                    {watchlistAdded && <small>Already added</small>}
                    {!watchlistTickers.length && <small>Your watchlist is empty</small>}
                  </button>
                  {unlockedHoldings ? (
                    <button type="button" popoverTarget={addMenuId} popoverTargetAction="hide"
                      disabled={importing || !holdingsTickers.some(ticker => !holdingTickers.has(ticker))} onClick={() => void importTickers("holdings")}>
                      Add Holdings
                      <small>{!holdingsTickers.length ? "No holdings with shares or targets" : holdingsTickers.every(ticker => holdingTickers.has(ticker))
                        ? "Already added" : "Use saved target weights"}</small>
                    </button>
                  ) : (
                    <Link href="/mystocks/holdings">Add Holdings<small>Open Holdings to add positions</small></Link>
                  )}
                </div>
              </div>
              {importing || addNote ? <div className="sim-note" role="status">{importing ? "Adding tickers…" : addNote}</div> : null}
              {importError ? <div className="sim-error" role="alert">{importError}</div> : null}

              {followSignals && activeTickers.length > 0 ? (
                <div className="sim-signal-card sim-signal-card-wide" aria-live="polite">
                  {followSignalsLoading || !signalFollow || signalEndPortfolio == null ? (
                    <p className="sim-signal-loading">Calculating Graph Analysis signals…</p>
                  ) : (
                    <>
                      <div className="sim-signal-summary">
                        <div className="sim-signal-head">
                          <span className="k">Follow Signals</span>
                          <span className="sim-signal-trades">
                            {signalFollow.buys} {signalFollow.buys === 1 ? "buy" : "buys"} · {signalFollow.sells} {signalFollow.sells === 1 ? "sell" : "sells"}
                          </span>
                        </div>
                        <div className="sim-signal-row">
                          <strong>${fmt(signalEndPortfolio, 2)}</strong>
                        </div>
                        <p className="sim-signal-compare">
                          <span>Portfolio ${fmt(endPortfolio, 2)}</span>
                          <span className={signalVsHoldTone}>
                            {signalVsHold != null && signalVsHold >= 0 ? "+" : "−"}${fmt(Math.abs(signalVsHold ?? 0), 2)}
                          </span>
                        </p>
                        <p className="sim-signal-rule">
                          CAGR {(signalFollow.cagr >= 0 ? "+" : "") + fmt(signalFollow.cagr * 100, 2)}%
                        </p>
                      </div>
                      <div className="sim-signal-picker">
                        <div className="sim-signal-picker-row">
                          <span className="sim-signal-picker-label">Buy</span>
                          <div className="sim-signal-pills" role="group" aria-label="Signals to buy on">
                            {ALL_SIGNALS.map((sig) => {
                              const active = signalRule.buyOn.includes(sig);
                              return (
                                <button
                                  key={"buy-" + sig}
                                  type="button"
                                  className={"sim-signal-pill" + (active ? " is-active " + (stockSignalClass(sig) ?? "") : "")}
                                  aria-pressed={active}
                                  onClick={() => toggleRuleSignal("buyOn", sig)}
                                >
                                  {sig}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        <div className="sim-signal-picker-row">
                          <span className="sim-signal-picker-label">Sell</span>
                          <div className="sim-signal-pills" role="group" aria-label="Signals to sell on">
                            {ALL_SIGNALS.map((sig) => {
                              const active = signalRule.sellOn.includes(sig);
                              return (
                                <button
                                  key={"sell-" + sig}
                                  type="button"
                                  className={"sim-signal-pill" + (active ? " is-active " + (stockSignalClass(sig) ?? "") : "")}
                                  aria-pressed={active}
                                  onClick={() => toggleRuleSignal("sellOn", sig)}
                                >
                                  {sig}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              ) : null}
            </div>
          </section>

          <aside className="sim-side" aria-label="Portfolio results">
            {!signalResultsPending && <>
            <div className="sim-metrics-shell">
              <div
                className={"sim-metrics sim-metrics-solo" + (!showBenchmark && !showSignalCompare ? " is-active" : "")}
                aria-hidden={showBenchmark || showSignalCompare}
                aria-label="Portfolio results"
              >
                <div className="sim-metric">
                  <span className="k">Portfolio</span>
                  <strong>${fmt(endPortfolio, 2)}</strong>
                </div>
                {dcaContributions > 0 ? (
                  <div className="sim-metric">
                    <span className="k">Contributed</span>
                    <strong className="sim-metric-secondary">${fmt(totalContributed, 0)}</strong>
                  </div>
                ) : null}
                <div className="sim-metric">
                  <span className="k">Difference</span>
                  <strong className={"sim-metric-secondary" + (diffTone ? " " + diffTone : "")}>
                    {diffPortfolio >= 0 ? "+" : "−"}${fmt(Math.abs(diffPortfolio), 2)}
                  </strong>
                </div>
                <div className="sim-metric">
                  <span className="k">Per $100</span>
                  <strong className="sim-metric-secondary">${fmt(endPer100, 2)}</strong>
                </div>
                <div className="sim-metric">
                  <span className="k">CAGR</span>
                  <strong className={"sim-metric-secondary" + (cagrTone ? " " + cagrTone : "")}>
                    {path ? (cagr > 0 ? "+" : "") + fmt(cagr * 100, 2) + "%" : "—"}
                  </strong>
                </div>
              </div>

              <div
                className={"sim-metrics sim-metrics-compare" + (showBenchmark && !showSignalCompare ? " is-active" : "")}
                aria-hidden={!showBenchmark || showSignalCompare}
                aria-label={`Portfolio versus ${benchmark ?? "benchmark"}`}
              >
                <div className="sim-compare-head" aria-hidden="true">
                  <span />
                  <span>You</span>
                  <span>{benchmark}</span>
                </div>
                <div className="sim-metric">
                  <span className="k">Portfolio</span>
                  <strong>${fmt(endPortfolio, 2)}</strong>
                  <strong className={"sim-metric-spy" + (!benchmarkReady ? " is-pending" : "")}>
                    {benchmarkReady ? "$" + fmt(benchmarkEndPortfolio, 2) : "…"}
                  </strong>
                </div>
                {dcaContributions > 0 ? (
                  <div className="sim-metric">
                    <span className="k">Contributed</span>
                    <strong className="sim-metric-secondary">${fmt(totalContributed, 0)}</strong>
                    <strong className={"sim-metric-spy sim-metric-secondary" + (!benchmarkReady ? " is-pending" : "")}>
                      {benchmarkReady ? "$" + fmt(benchmarkContributed, 0) : "…"}
                    </strong>
                  </div>
                ) : null}
                <div className="sim-metric">
                  <span className="k">Difference</span>
                  <strong className={"sim-metric-secondary" + (diffTone ? " " + diffTone : "")}>
                    {diffPortfolio >= 0 ? "+" : "−"}${fmt(Math.abs(diffPortfolio), 2)}
                  </strong>
                  <strong
                    className={
                      "sim-metric-spy sim-metric-secondary" +
                      (!benchmarkReady ? " is-pending" : benchmarkDiffTone ? " " + benchmarkDiffTone : "")
                    }
                  >
                    {benchmarkReady
                      ? (benchmarkDiffPortfolio >= 0 ? "+" : "−") + "$" + fmt(Math.abs(benchmarkDiffPortfolio), 2)
                      : "…"}
                  </strong>
                </div>
                <div className="sim-metric">
                  <span className="k">Per $100</span>
                  <strong className="sim-metric-secondary">${fmt(endPer100, 2)}</strong>
                  <strong className={"sim-metric-spy sim-metric-secondary" + (!benchmarkReady ? " is-pending" : "")}>
                    {benchmarkReady ? "$" + fmt(benchmarkEndPer100, 2) : "…"}
                  </strong>
                </div>
                <div className="sim-metric">
                  <span className="k">CAGR</span>
                  <strong className={"sim-metric-secondary" + (cagrTone ? " " + cagrTone : "")}>
                    {path ? (cagr > 0 ? "+" : "") + fmt(cagr * 100, 2) + "%" : "—"}
                  </strong>
                  <strong
                    className={
                      "sim-metric-spy sim-metric-secondary" +
                      (!benchmarkReady ? " is-pending" : benchmarkCagrTone ? " " + benchmarkCagrTone : "")
                    }
                  >
                    {benchmarkReady ? (benchmarkCagr > 0 ? "+" : "") + fmt(benchmarkCagr * 100, 2) + "%" : "…"}
                  </strong>
                </div>
              </div>

              <div
                className={"sim-metrics sim-metrics-compare" + (showSignalCompare ? " is-active" : "")}
                aria-hidden={!showSignalCompare}
                aria-label="Portfolio versus follow signals"
              >
                <div className="sim-compare-head" aria-hidden="true">
                  <span />
                  <span>Portfolio</span>
                  <span>Signals</span>
                </div>
                <div className="sim-metric">
                  <span className="k">Ending</span>
                  <strong>${fmt(endPortfolio, 2)}</strong>
                  <strong className="sim-metric-signal">${signalEndPortfolio == null ? "—" : fmt(signalEndPortfolio, 2)}</strong>
                </div>
                {dcaContributions > 0 ? (
                  <div className="sim-metric">
                    <span className="k">Contributed</span>
                    <strong className="sim-metric-secondary">${fmt(totalContributed, 0)}</strong>
                    <strong className="sim-metric-signal sim-metric-secondary">${fmt(totalContributed, 0)}</strong>
                  </div>
                ) : null}
                <div className="sim-metric">
                  <span className="k">Difference</span>
                  <strong className={"sim-metric-secondary" + (diffTone ? " " + diffTone : "")}>
                    {diffPortfolio >= 0 ? "+" : "−"}${fmt(Math.abs(diffPortfolio), 2)}
                  </strong>
                  <strong className={"sim-metric-signal sim-metric-secondary" + (signalDiffTone ? " " + signalDiffTone : "")}>
                    {signalDiffPortfolio == null ? "—" : (signalDiffPortfolio >= 0 ? "+" : "−") + "$" + fmt(Math.abs(signalDiffPortfolio), 2)}
                  </strong>
                </div>
                <div className="sim-metric">
                  <span className="k">Per $100</span>
                  <strong className="sim-metric-secondary">${fmt(endPer100, 2)}</strong>
                  <strong className="sim-metric-signal sim-metric-secondary">
                    {signalEndPer100 == null ? "—" : "$" + fmt(signalEndPer100, 2)}
                  </strong>
                </div>
                <div className="sim-metric">
                  <span className="k">CAGR</span>
                  <strong className={"sim-metric-secondary" + (cagrTone ? " " + cagrTone : "")}>
                    {path ? (cagr > 0 ? "+" : "") + fmt(cagr * 100, 2) + "%" : "—"}
                  </strong>
                  <strong className={"sim-metric-signal sim-metric-secondary" + (signalCagrTone ? " " + signalCagrTone : "")}>
                    {signalFollow ? (signalCagr > 0 ? "+" : "") + fmt(signalCagr * 100, 2) + "%" : "—"}
                  </strong>
                </div>
              </div>
            </div>

            <div className={"sim-side-fill" + (showBenchmark && benchmarkReady ? " is-spy-on" : "")}>
              <div className="sim-vs-spy" aria-hidden={!showBenchmark || !benchmarkReady} aria-label={`Result versus ${benchmark ?? "benchmark"}`}>
                <span className="k">vs {benchmark}</span>
                <strong className={vsBenchmarkTone}>
                  {vsBenchmarkAlpha >= 0 ? "+" : "−"}${fmt(Math.abs(vsBenchmarkAlpha), 2)}
                </strong>
                <span className={"sim-vs-cagr" + (vsBenchmarkTone ? " " + vsBenchmarkTone : "")}>
                  {vsBenchmarkCagrPts >= 0 ? "+" : "−"}{fmt(Math.abs(vsBenchmarkCagrPts), 2)} pts CAGR
                </span>
                <div className="sim-vs-bars">
                  <div className="sim-vs-row">
                    <span>{showSignalCompare ? "Signals" : "You"}</span>
                    <div className="sim-vs-track">
                      <span style={{ width: Math.max(4, (strategyEndPortfolio / vsBarMax) * 100) + "%" }} />
                    </div>
                  </div>
                  <div className="sim-vs-row">
                    <span>{benchmark}</span>
                    <div className="sim-vs-track is-spy">
                      <span style={{ width: Math.max(4, (benchmarkEndPortfolio / vsBarMax) * 100) + "%" }} />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <p className="sim-side-note">
              {showBenchmark && benchmarkReady
                ? `${benchmark} uses the same starting capital and contribution schedule. ${benchmark === "VFV" ? "VFV returns are in CAD. " : ""}Cash earns 0%. Not advice.`
                : showBenchmark && benchmarkLoading
                  ? `Loading ${benchmark}…`
                  : "Entry dates buy at that close. Cash earns 0%. Not advice."}
            </p>
            </>}
          </aside>
        </div>

        <div className="sim-builder">
          <div className="sim-builder-controls">
            <div className="sim-capital-block">
              <label className="sim-capital-label" htmlFor="simCapital">Capital</label>
              <div className="sim-capital-row">
                <span aria-hidden="true">$</span>
                <input
                  id="simCapital"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  spellCheck={false}
                  value={capitalDraft}
                  onChange={(e) => setCapitalDraft(formatCapitalInput(e.target.value))}
                  onBlur={() => commitCapital(capitalDraft)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                />
              </div>
            </div>

            <div className="sim-capital-block sim-dca-block">
              <label className="sim-capital-label" htmlFor="simDca">Recurring (DCA)</label>
              <div className="sim-capital-row sim-dca-row">
                <span aria-hidden="true">$</span>
                <input
                  id="simDca"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="0"
                  aria-label="Recurring contribution amount"
                  value={dcaDraft}
                  onChange={(e) => setDcaDraft(formatCapitalInput(e.target.value))}
                  onBlur={() => commitDca(dcaDraft)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                />
                <ContributionFrequency value={dcaCadence} onChange={setDcaCadence} />
              </div>
            </div>

            <SimulationTickerSearch value={draftTicker} holdingTickers={holdingTickers} adding={adding}
              disabled={!nextSlot || nextSlot.available <= 0}
              onAdd={(ticker) => { void addTicker(ticker); }}
              onChange={(value) => {
                setDraftTicker(value);
                setAddError(null);
                setAddNote(null);
              }} />

            <div className="sim-alloc-chip" data-tooltip={hasExits ? "Peak concurrent allocation vs minimum cash" : "Invested vs cash"}>
              <span>{hasExits ? "Peak $" + fmt(invested, 0) + " in" : "$" + fmt(invested, 0) + " in"}</span>
              <span className="sim-alloc-sep">·</span>
              <span>${fmt(cash, 0)} {hasExits ? "min cash" : "cash"}</span>
            </div>
          </div>
          {addError ? <div className="sim-error" role="alert">{addError}</div> : null}

          <div className="sim-alloc-meter" aria-hidden="true">
            <span className="sim-alloc-invested" style={{ width: investedPct + "%" }} />
          </div>

          <div className="sim-holdings-head">
            <span className="sim-holdings-label">Holdings</span>
            <div className="sim-holdings-actions">
              <button
                type="button"
                className="sim-remove-all"
                disabled={sim.holdings.length < 2 || sim.capital <= 0}
                data-tooltip="Split capital evenly across all holdings"
                onClick={evenOutHoldings}
              >
                Even weights
              </button>
              <button
                type="button"
                className="sim-remove-all"
                disabled={sim.holdings.length === 0}
                onClick={removeAllHoldings}
              >
                Remove all
              </button>
            </div>
          </div>

          <ul className="sim-holdings">
            {sim.holdings.length === 0 ? (
              <li className="sim-holdings-empty">Add a ticker, set its capital, and optionally pick entry or exit dates. Leftover stays cash.</li>
            ) : (
              sim.holdings.map((row) => (
                <HoldingRow
                  key={row.ticker}
                  row={row}
                  holdings={sim.holdings}
                  max={maxAmountForHolding(sim.capital, sim.holdings, row.ticker, row.entryDate, row.exitDate)}
                  capital={sim.capital}
                  series={series[row.ticker]}
                  range={sim.range}
                  error={errors[row.ticker]}
                  onAmount={(amount) => updateAmount(row.ticker, amount)}
                  onEntryDate={(entryDate) => updateEntryDate(row.ticker, entryDate)}
                  onExitDate={(exitDate) => updateExitDate(row.ticker, exitDate)}
                  onRemove={() => removeHolding(row.ticker)}
                  onOpenTicker={onOpenTicker}
                />
              ))
            )}
            <li className="sim-holding sim-holding-cash" aria-label={hasExits ? "Minimum cash allocation" : "Cash allocation"}>
              <span className="sim-holding-identity">
                <span className="sim-holding-logo sim-holding-logo-cash" aria-hidden="true">$</span>
                <span className="sim-holding-ticker">{hasExits ? "Min cash" : "Cash"}</span>
              </span>
              <span className="sim-holding-slider-spacer" aria-hidden="true" />
              <span className="sim-holding-cash-pct">{fmt(cashPct, 1)}%</span>
              <span className="sim-holding-capital">${fmt(cash, 0)}</span>
              <span className="sim-holding-spacer" aria-hidden="true" />
            </li>
          </ul>
        </div>
      </div>
      <SimShareReceiptModal
        open={receiptOpen}
        data={receiptData}
        onClose={() => setReceiptOpen(false)}
      />
    </article>
  );
}

function HoldingRow({
  row,
  holdings,
  max,
  capital,
  series,
  range,
  error,
  onAmount,
  onEntryDate,
  onExitDate,
  onRemove,
  onOpenTicker,
}: {
  row: SimHolding;
  holdings: SimHolding[];
  max: number;
  capital: number;
  series?: PriceSeries | null;
  range: SimRange;
  error?: string;
  onAmount: (amount: number) => void;
  onEntryDate: (entryDate: string | null) => void;
  onExitDate: (exitDate: string | null) => void;
  onRemove: () => void;
  onOpenTicker?: (tk: string) => void;
}) {
  const amount = Number.isFinite(row.amount) ? row.amount : 0;
  const pct = capital > 0 ? (amount / capital) * 100 : 0;
  // Room left for this row = its current % + unallocated cash % during its active window.
  const maxPct = capital > 0 ? (Math.max(0, max) / capital) * 100 : 0;
  const shownPct = Math.round(Math.min(Math.max(pct, 0), 100) * 10) / 10;
  const [pickerMode, setPickerMode] = useState<"entry" | "exit" | null>(null);
  const [browseDate, setBrowseDate] = useState("");
  const entryWrapRef = useRef<HTMLDivElement>(null);
  const { bundle: graphSignal, loading: signalsLoading } = useEntryGraphSignal(
    row.ticker,
    series,
    pickerMode !== null,
  );
  const signals = graphSignal?.changes ?? null;
  const sessionDates = series?.dates ?? [];

  const latestClose = series?.dates.at(-1) ?? null;
  const resolvedEntry = resolveEntrySession(series, row.entryDate);
  const entryLabel = resolvedEntry
    ? CLOSE_DATE_FORMAT.format(new Date(resolvedEntry + "T00:00:00Z"))
    : null;
  const resolvedExit = resolveExitSession(series, row.exitDate);
  const exitLabel = resolvedExit
    ? CLOSE_DATE_FORMAT.format(new Date(resolvedExit + "T00:00:00Z"))
    : null;
  const earliest = series?.dates[0] ?? undefined;

  // Earliest date this holding can start without exceeding 100% capital allocation.
  const minEntrySlot = useMemo(
    () => earliestAvailableEntry(capital, holdings, amount > 0 ? amount : 0.01, row.ticker, row.exitDate),
    [capital, holdings, amount, row.ticker, row.exitDate],
  );
  const minEntryDate = minEntrySlot?.entryDate ?? null;
  const canUseRangeStart = maxAmountForHolding(capital, holdings, row.ticker, null, row.exitDate) > 0;
  const canHoldToEnd = maxAmountForHolding(capital, holdings, row.ticker, row.entryDate, null) >= amount;

  const pickerMinDate = pickerMode === "exit"
    ? (resolvedEntry
      ? (() => {
        const idx = sessionIndexOnOrBefore(sessionDates, resolvedEntry);
        return idx >= 0 && idx + 1 < sessionDates.length ? sessionDates[idx + 1] : resolvedEntry;
      })()
      : earliest)
    : (minEntryDate && (!earliest || minEntryDate > earliest) ? minEntryDate : earliest);

  const browseSession = resolveEntrySession(
    series,
    isSimEntryDate(browseDate) ? browseDate : null,
  ) ?? (isSimEntryDate(browseDate) ? browseDate : "");
  const browseIndex = browseSession ? sessionIndexOnOrBefore(sessionDates, browseSession) : -1;
  const browseSignal = graphSignal && browseIndex >= 1
    ? stockSignalAsOf(graphSignal.inputs, browseIndex)
    : null;
  const browseInvalid = !browseSession
    || (pickerMode === "entry" && minEntryDate !== null && browseSession < minEntryDate)
    || (pickerMode === "exit" && resolvedEntry !== null && browseSession <= resolvedEntry);

  useEffect(() => {
    if (!pickerMode) return;
    const initial = pickerMode === "exit"
      ? (row.exitDate && isSimEntryDate(row.exitDate) ? row.exitDate : (latestClose ?? earliest ?? ""))
      : (row.entryDate && isSimEntryDate(row.entryDate) ? row.entryDate : (minEntryDate ?? latestClose ?? earliest ?? ""));
    setBrowseDate(initial);
    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !entryWrapRef.current?.contains(event.target)) {
        setPickerMode(null);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !entryWrapRef.current?.querySelector(".sim-date-calendar:popover-open")) setPickerMode(null);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [pickerMode, row.entryDate, row.exitDate, minEntryDate, latestClose, earliest]);

  function setPercent(nextPct: number) {
    if (!(capital > 0)) {
      onAmount(0);
      return;
    }
    const clamped = Math.max(0, Math.min(maxPct, Number.isFinite(nextPct) ? nextPct : 0));
    onAmount(clampAmount((clamped / 100) * capital, max));
  }

  function chooseEntry(next: string | null) {
    onEntryDate(next);
    setPickerMode(null);
  }

  function chooseExit(next: string | null) {
    onExitDate(next);
    setPickerMode(null);
  }

  function stepBrowse(delta: number) {
    if (!sessionDates.length) return;
    const current = browseSession || latestClose || sessionDates.at(-1)!;
    let index = sessionIndexOnOrBefore(sessionDates, current);
    if (index < 0) index = 0;
    if (sessionDates[index] !== current) {
      // Landed on prior session; stepping forward should go to the next one.
      if (delta > 0) index += 1;
    } else {
      index += delta;
    }
    index = Math.max(0, Math.min(sessionDates.length - 1, index));
    setBrowseDate(sessionDates[index]!);
  }

  return (
    <li className={"sim-holding" + (row.entryDate ? " has-entry" : "")}>
      {onOpenTicker ? (
        <button
          type="button"
          className="sim-holding-identity sim-holding-open"
          onClick={() => onOpenTicker(row.ticker)}
          aria-label={"Open " + row.ticker + " graph analysis"}
          data-tooltip={"Open " + row.ticker}
        >
          <span className="sim-holding-logo" aria-hidden="true">
            <BrandLogo tk={row.ticker} />
          </span>
          <span className="sim-holding-ticker mono">{row.ticker}</span>
        </button>
      ) : (
        <span className="sim-holding-identity">
          <span className="sim-holding-logo" aria-hidden="true">
            <BrandLogo tk={row.ticker} />
          </span>
          <span className="sim-holding-ticker mono">{row.ticker}</span>
        </span>
      )}
      <div className="sim-holding-slider-wrap">
        <input
          className="sim-holding-slider"
          type="range"
          min={0}
          max={100}
          step={0.5}
          value={Math.min(shownPct, 100)}
          onChange={(e) => setPercent(parseFloat(e.target.value) || 0)}
          aria-valuemin={0}
          aria-valuemax={Math.round(maxPct * 10) / 10}
          aria-label={row.ticker + " allocation percent"}
        />
        <span
          className="sim-holding-slider-limit"
          style={{ width: Math.max(0, 100 - maxPct) + "%" }}
          data-tooltip="Already allocated elsewhere"
          aria-hidden="true"
        />
      </div>
      <div className="sim-amount-input sim-pct-input">
        <input
          type="number"
          min={0}
          max={Math.round(maxPct * 10) / 10}
          step={0.5}
          value={shownPct}
          onChange={(e) => {
            const next = e.target.value === "" ? 0 : parseFloat(e.target.value);
            setPercent(Number.isFinite(next) ? next : 0);
          }}
          aria-label={row.ticker + " allocation percent"}
        />
        <span>%</span>
      </div>
      <span className="sim-holding-capital">${fmt(amount, 0)}</span>
      <button type="button" className="sim-remove" onClick={onRemove} aria-label={"Remove " + row.ticker}>
        ×
      </button>

      <div className="sim-holding-entry" ref={entryWrapRef}>
        <button
          type="button"
          className={"sim-entry-toggle" + (row.entryDate ? " is-set" : "")}
          aria-expanded={pickerMode === "entry"}
          aria-controls={"sim-entry-" + row.ticker}
          onClick={() => setPickerMode((mode) => (mode === "entry" ? null : "entry"))}
        >
          {entryLabel ? "Entry " + entryLabel : "Entry date (optional)"}
        </button>
        {row.entryDate ? (
          <button
            type="button"
            className="sim-entry-clear"
            aria-label={"Clear entry date for " + row.ticker}
            disabled={!canUseRangeStart}
            data-tooltip={canUseRangeStart ? "Reset to range start" : "Capital is 100% allocated before this entry"}
            onClick={() => chooseEntry(null)}
          >
            Clear
          </button>
        ) : null}

        <span className="sim-entry-sep" aria-hidden="true">·</span>

        <button
          type="button"
          className={"sim-entry-toggle" + (row.exitDate ? " is-set" : "")}
          aria-expanded={pickerMode === "exit"}
          aria-controls={"sim-exit-" + row.ticker}
          onClick={() => setPickerMode((mode) => (mode === "exit" ? null : "exit"))}
        >
          {exitLabel ? "Exit " + exitLabel : "Exit date (optional)"}
        </button>
        {row.exitDate ? (
          <button
            type="button"
            className="sim-entry-clear"
            aria-label={"Clear exit date for " + row.ticker}
            disabled={!canHoldToEnd}
            data-tooltip={canHoldToEnd ? "Hold to end" : "Another holding uses this capital after this exit"}
            onClick={() => chooseExit(null)}
          >
            Clear
          </button>
        ) : null}

        {pickerMode ? (
          <div
            className="sim-entry-menu"
            id={(pickerMode === "exit" ? "sim-exit-" : "sim-entry-") + row.ticker}
            role="dialog"
            aria-label={row.ticker + (pickerMode === "exit" ? " exit date" : " entry date")}
          >
            <p className="sim-entry-hint">
              {pickerMode === "exit"
                ? "Leave unset to hold through the end. Or sell at a close to free capital for other holdings."
                : minEntryDate
                  ? "Capital frees up on "
                    + CLOSE_DATE_FORMAT.format(new Date(minEntryDate + "T00:00:00Z"))
                    + ". Pick a buy close from that date onwards."
                  : `Leave unset to buy at the ${range} start. Or buy on a signal date / close.`}
            </p>
            {pickerMode === "entry" ? (
              <button
                type="button"
                className="sim-entry-option"
                disabled={!canUseRangeStart}
                onClick={() => chooseEntry(null)}
              >
                <strong>Range start</strong>
                <small>
                  {canUseRangeStart
                    ? `Normal ${range} buy-and-hold`
                    : "Capital is 100% allocated at range start"}
                </small>
              </button>
            ) : (
              <button
                type="button"
                className="sim-entry-option"
                disabled={!canHoldToEnd}
                onClick={() => chooseExit(null)}
              >
                <strong>Hold to end</strong>
                <small>
                  {canHoldToEnd
                    ? "Stay invested through the latest close"
                    : "Another holding uses this capital after exit"}
                </small>
              </button>
            )}
            <div className="sim-entry-custom">
              <span className="sim-entry-custom-label">Custom close</span>
              <div className="sim-entry-browse">
                <button
                  type="button"
                  className="sim-entry-step"
                  aria-label="Previous session"
                  disabled={browseIndex <= 0}
                  onClick={() => stepBrowse(-1)}
                >
                  ‹
                </button>
                <SimulationDatePicker
                  value={isSimEntryDate(browseDate) ? browseDate : ""}
                  min={pickerMinDate ?? undefined}
                  max={latestClose ?? undefined}
                  onChange={setBrowseDate}
                  label={row.ticker + (pickerMode === "exit" ? " custom exit date" : " custom entry date")}
                />
                <button
                  type="button"
                  className="sim-entry-step"
                  aria-label="Next session"
                  disabled={browseIndex < 0 || browseIndex >= sessionDates.length - 1}
                  onClick={() => stepBrowse(1)}
                >
                  ›
                </button>
              </div>
              <div className="sim-entry-browse-meta" aria-live="polite">
                <span className="sim-entry-browse-date">
                  {browseSession
                    ? CLOSE_DATE_FORMAT.format(new Date(browseSession + "T00:00:00Z"))
                    : "Pick a close"}
                </span>
                {browseSignal ? (
                  <span className={"sim-entry-browse-signal " + (stockSignalClass(browseSignal) ?? "")}>
                    {browseSignal}
                  </span>
                ) : (
                  <span className="sim-entry-browse-signal is-unknown">
                    {signalsLoading ? "Loading…" : "Signal n/a"}
                  </span>
                )}
              </div>
              <button
                type="button"
                className="sim-entry-use"
                disabled={browseInvalid}
                onClick={() => {
                  if (!browseSession || browseInvalid) return;
                  if (pickerMode === "exit") chooseExit(browseSession);
                  else chooseEntry(browseSession);
                }}
              >
                {pickerMode === "exit" ? "Exit on this close" : "Use this close"}
              </button>
            </div>
            <div className="sim-entry-signals">
              <span className="sim-entry-signals-label">Recent graph signal flips</span>
              {signalsLoading && !signals?.length ? <p className="sim-entry-muted">Loading signals…</p> : null}
              {!signalsLoading && signals && !signals.length ? (
                <p className="sim-entry-muted">No signal flips in this history.</p>
              ) : null}
              {signals?.map((change) => {
                const disabled = pickerMode === "exit"
                  ? Boolean(resolvedEntry && change.date <= resolvedEntry)
                  : Boolean(minEntryDate && change.date < minEntryDate);
                return (
                  <button
                    key={change.date + change.from + change.to}
                    type="button"
                    className="sim-entry-option"
                    disabled={disabled}
                    onClick={() => {
                      if (pickerMode === "exit") chooseExit(change.date);
                      else chooseEntry(change.date);
                    }}
                  >
                    <strong className={stockSignalClass(change.to) ?? undefined}>{change.to}</strong>
                    <small>
                      {CLOSE_DATE_FORMAT.format(new Date(change.date + "T00:00:00Z"))}
                      {" · from "}
                      <span className={stockSignalClass(change.from) ?? undefined}>{change.from}</span>
                    </small>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>

      {error ? <div className="sim-error sim-holding-error" role="alert">{error}</div> : null}
      {row.entryDate && series && !resolvedEntry ? (
        <div className="sim-error sim-holding-error" role="alert">
          No close on or after that entry date.
        </div>
      ) : null}
    </li>
  );
}
