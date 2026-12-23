import type { StockSignal } from "@/lib/stockSignal";

/** Buy-and-hold portfolio simulation from stored EOD closes. */

export type SimPresetRange = "1Y" | "2Y" | "5Y" | "10Y";
export type SimRange = SimPresetRange | "Custom";
export type SimDateRange = { start: string; end: string };

export type SimDcaCadence = "weekly" | "biweekly" | "monthly";

export const SIM_DCA_CADENCES: SimDcaCadence[] = ["weekly", "biweekly", "monthly"];

export const SIM_DCA_LABELS: Record<SimDcaCadence, string> = {
  weekly: "/ wk",
  biweekly: "/ 2wk",
  monthly: "/ mo",
};

export type SimHolding = {
  ticker: string;
  /** Dollars of starting capital assigned to this ticker. */
  amount: number;
  /**
   * Optional buy date (YYYY-MM-DD). When set, that allocation stays cash until the
   * first session on or after this date, then buys the close. Omit for the normal
   * range-start buy-and-hold behavior.
   */
  entryDate?: string | null;
  /**
   * Optional sell date (YYYY-MM-DD). When set, the position sells at the first
   * session on or after this date and returns proceeds to cash (freeing capital
   * for other holdings from this date onwards).
   */
  exitDate?: string | null;
};

export const SIM_BENCHMARKS = ["SPY", "QQQ", "VOO", "VFV"] as const;
export type SimBenchmark = (typeof SIM_BENCHMARKS)[number];

// Both rates are quoted in Canadian dollars per US dollar.
export function benchmarkFxFactor(target: "USD" | "CAD", initial: number, final: number) {
  return target === "CAD" ? final / initial : initial / final;
}

export type SimState = {
  /** Total starting capital in dollars. Unassigned dollars stay in cash. */
  capital: number;
  holdings: SimHolding[];
  range: SimRange;
  customRange?: SimDateRange;
  benchmark?: SimBenchmark;
  followSignals?: boolean;
  signalRule?: SignalFollowRule;
  /** Optional recurring dollar-cost averaging contribution in dollars (0 = off). */
  dcaAmount?: number;
  /** Cadence for recurring DCA contributions. */
  dcaCadence?: SimDcaCadence;
};

export const SIM_RANGES: SimRange[] = ["1Y", "2Y", "5Y", "10Y", "Custom"];

export const SIM_RANGE_YEARS: Record<SimPresetRange, number> = {
  "1Y": 1,
  "2Y": 2,
  "5Y": 5,
  "10Y": 10,
};

export const SIM_DEFAULT: SimState = {
  capital: 10_000,
  holdings: [],
  range: "5Y",
};

/** Three named simulation slots the user can jump between. */
export const SIM_PRESET_COUNT = 3;
export type SimPresetIndex = 0 | 1 | 2;

export type SimPresetsState = {
  active: SimPresetIndex;
  slots: [SimState | null, SimState | null, SimState | null];
};

const SIM_PRESETS_KEY = "intrisal-simulation-presets";

function isSimRange(value: unknown): value is SimRange {
  return typeof value === "string" && (SIM_RANGES as string[]).includes(value);
}

function isSimDcaCadence(value: unknown): value is SimDcaCadence {
  return typeof value === "string" && (SIM_DCA_CADENCES as string[]).includes(value);
}

function isSimPresetIndex(value: unknown): value is SimPresetIndex {
  return value === 0 || value === 1 || value === 2;
}

/** Empty workspace: default capital/range, no holdings. */
export function emptySimWorkspace(): SimState {
  return {
    capital: SIM_DEFAULT.capital,
    holdings: [],
    range: SIM_DEFAULT.range,
  };
}

/**
 * Build a simulation from a live Holdings portfolio.
 * Stock market values become dollar allocations; cash stays unallocated capital.
 */
export function simStateFromHoldingsPortfolio(
  positions: { ticker: string; value: number }[],
  totalValue: number,
  options?: { range?: SimRange; benchmark?: SimBenchmark; customRange?: SimDateRange },
): SimState {
  const holdings = positions
    .filter((row) => row.ticker && Number.isFinite(row.value) && row.value > 0)
    .map((row) => ({
      ticker: row.ticker.trim().toUpperCase(),
      amount: Math.round(row.value * 100) / 100,
    }))
    .filter((row) => row.ticker && row.amount > 0);
  const capital = Number.isFinite(totalValue) && totalValue > 0
    ? Math.round(totalValue * 100) / 100
    : allocatedAmount(holdings);
  return {
    capital,
    holdings,
    range: options?.range && isSimRange(options.range) ? options.range : SIM_DEFAULT.range,
    ...(options?.customRange ? { customRange: { ...options.customRange } } : {}),
    benchmark: options?.benchmark,
  };
}

export function cloneSimState(state: SimState): SimState {
  const dcaAmount = typeof state.dcaAmount === "number" && Number.isFinite(state.dcaAmount) && state.dcaAmount > 0
    ? Math.round(state.dcaAmount * 100) / 100
    : 0;
  return {
    capital: state.capital,
    range: state.range,
    ...(state.customRange ? { customRange: { ...state.customRange } } : {}),
    benchmark: state.benchmark,
    ...(state.followSignals ? { followSignals: true } : {}),
    ...(state.signalRule ? { signalRule: { buyOn: [...state.signalRule.buyOn], sellOn: [...state.signalRule.sellOn] } } : {}),
    ...(dcaAmount > 0 ? { dcaAmount } : {}),
    ...(state.dcaCadence && state.dcaCadence !== "monthly" ? { dcaCadence: state.dcaCadence } : {}),
    holdings: state.holdings.map((row) => ({
      ticker: row.ticker,
      amount: row.amount,
      ...(row.entryDate ? { entryDate: row.entryDate } : {}),
      ...(row.exitDate ? { exitDate: row.exitDate } : {}),
    })),
  };
}

export function isSimEntryDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function validSimDateRange(range: SimDateRange | undefined): range is SimDateRange {
  const valid = (value: string) => isSimEntryDate(value) && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().slice(0, 10) === value;
  return !!range && valid(range.start) && valid(range.end) && range.start <= range.end;
}

export function simulationDateBounds(
  holdings: SimHolding[],
  series: Record<string, PriceSeries | null | undefined>,
): SimDateRange | null {
  let earliest: string | undefined;
  let latest: string | undefined;
  let commonClose: string | undefined;
  for (const holding of holdings) {
    if (holding.amount <= 0) continue;
    const dates = series[holding.ticker]?.dates;
    const first = dates?.[0];
    const last = dates?.at(-1);
    if (!first || !last) return null;
    if (!earliest || first < earliest) earliest = first;
    if (!latest || last > latest) latest = last;
    if ((!isSimEntryDate(holding.exitDate) || holding.exitDate > last) && (!commonClose || last < commonClose)) {
      commonClose = last;
    }
  }
  return earliest && latest ? { start: earliest, end: commonClose ?? latest } : null;
}

/** First session on or after `entryDate` that has a usable close. */
export function resolveEntrySession(
  series: PriceSeries | null | undefined,
  entryDate: string | null | undefined,
): string | null {
  if (!series?.dates.length || !isSimEntryDate(entryDate)) return null;
  for (let i = 0; i < series.dates.length; i++) {
    const date = series.dates[i]!;
    if (date < entryDate) continue;
    const close = series.closes[i];
    if (typeof close === "number" && Number.isFinite(close) && close > 0) return date;
  }
  return null;
}

/** First session on or after `exitDate` that has a usable close. */
export function resolveExitSession(
  series: PriceSeries | null | undefined,
  exitDate: string | null | undefined,
): string | null {
  return resolveEntrySession(series, exitDate);
}

/** Presets with no holdings are treated as empty slots. */
export function canSaveSimPreset(state: SimState) {
  return state.holdings.some((row) => row.amount > 0);
}

function parseSimHoldings(value: unknown): SimHolding[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((row) => {
      const ticker = typeof row?.ticker === "string" ? row.ticker.trim().toUpperCase() : "";
      const amount = Number(row?.amount);
      if (!/^[A-Z][A-Z0-9]{0,7}(?:[.-][A-Z0-9]{1,3})?$/.test(ticker)) return null;
      if (!Number.isFinite(amount) || amount < 0) return null;
      const entryDate = isSimEntryDate(row?.entryDate) ? row.entryDate : null;
      const rawExit = isSimEntryDate(row?.exitDate) ? row.exitDate : null;
      const exitDate = rawExit && (!entryDate || rawExit > entryDate) ? rawExit : null;
      return {
        ticker,
        amount: Math.round(amount * 100) / 100,
        ...(entryDate ? { entryDate } : {}),
        ...(exitDate ? { exitDate } : {}),
      };
    })
    .filter((row): row is SimHolding => row != null);
}

function parseSimState(value: unknown): SimState {
  const parsed = (value && typeof value === "object" ? value : {}) as Partial<SimState> & { showSpy?: boolean };
  const capital = Number(parsed.capital);
  const rawDca = Number(parsed.dcaAmount);
  const dcaAmount = Number.isFinite(rawDca) && rawDca > 0 ? Math.round(rawDca * 100) / 100 : 0;
  const dcaCadence = isSimDcaCadence(parsed.dcaCadence) ? parsed.dcaCadence : "monthly";
  const customRange = validSimDateRange(parsed.customRange) ? parsed.customRange : undefined;
  const signals: StockSignal[] = ["Strong Buy", "Buy", "Hold", "Sell"];
  const signalRule = parsed.signalRule;
  const buyOn = Array.isArray(signalRule?.buyOn) ? signals.filter(signal => signalRule.buyOn.includes(signal)) : null;
  const sellOn = Array.isArray(signalRule?.sellOn) ? signals.filter(signal => signalRule.sellOn.includes(signal) && !buyOn?.includes(signal)) : null;
  return {
    capital: Number.isFinite(capital) && capital >= 0 ? Math.round(capital * 100) / 100 : SIM_DEFAULT.capital,
    holdings: parseSimHoldings(parsed.holdings),
    range: isSimRange(parsed.range) ? parsed.range : SIM_DEFAULT.range,
    ...(customRange ? { customRange } : {}),
    benchmark: SIM_BENCHMARKS.find(symbol => symbol === parsed.benchmark) ?? (parsed.showSpy ? "SPY" : undefined),
    ...(parsed.followSignals === true ? { followSignals: true } : {}),
    ...(buyOn && sellOn ? { signalRule: { buyOn, sellOn } } : {}),
    ...(dcaAmount > 0 ? { dcaAmount } : {}),
    ...(dcaCadence !== "monthly" ? { dcaCadence } : {}),
  };
}

function emptyPresetSlots(): SimPresetsState["slots"] {
  return [null, null, null];
}

/** Saved simulation presets in this browser (localStorage). */
export function readSimPresets(ownerId?: string): SimPresetsState {
  if (typeof window === "undefined" || !ownerId) {
    return { active: 0, slots: emptyPresetSlots() };
  }
  try {
    const raw = localStorage.getItem(SIM_PRESETS_KEY + ":" + ownerId);
    if (!raw) return { active: 0, slots: emptyPresetSlots() };
    const parsed = JSON.parse(raw) as { active?: unknown; slots?: unknown };
    const rawSlots = Array.isArray(parsed.slots) ? parsed.slots : [];
    const slots = emptyPresetSlots();
    for (let i = 0; i < SIM_PRESET_COUNT; i++) {
      const entry = rawSlots[i];
      if (entry == null) continue;
      const state = parseSimState(entry);
      slots[i] = canSaveSimPreset(state) ? state : null;
    }
    return {
      active: isSimPresetIndex(parsed.active) ? parsed.active : 0,
      slots,
    };
  } catch {
    return { active: 0, slots: emptyPresetSlots() };
  }
}

export function writeSimPresets(state: SimPresetsState, ownerId?: string) {
  if (typeof window === "undefined" || !ownerId) return;
  try {
    localStorage.setItem(SIM_PRESETS_KEY + ":" + ownerId, JSON.stringify({
      active: state.active,
      slots: state.slots.map((slot) => (slot && canSaveSimPreset(slot) ? cloneSimState(slot) : null)),
    }));
  } catch {
    /* private mode / quota */
  }
}

/** Resolve a preset slot to the workspace state it should load. */
export function simStateFromPreset(slot: SimState | null): SimState {
  return slot && canSaveSimPreset(slot) ? cloneSimState(slot) : emptySimWorkspace();
}

const MS_PER_YEAR = 365.25 * 86_400_000;

/** Tickers eligible for simulation must have ~10Y of stored closes. */
export function hasTenYearPriceHistory(dates: string[]): boolean {
  if (dates.length < 2) return false;
  const first = Date.parse(dates[0]! + "T00:00:00Z");
  const last = Date.parse(dates.at(-1)! + "T00:00:00Z");
  if (!Number.isFinite(first) || !Number.isFinite(last) || last <= first) return false;
  return (last - first) / MS_PER_YEAR >= 9;
}

const SIM_END_SENTINEL = "9999-12-31";

function holdingWindow(row: Pick<SimHolding, "entryDate" | "exitDate">) {
  const start = isSimEntryDate(row.entryDate) ? row.entryDate : "";
  const end = isSimEntryDate(row.exitDate) && row.exitDate > start ? row.exitDate : SIM_END_SENTINEL;
  return { start, end };
}

export function allocatedAmount(holdings: SimHolding[]) {
  return holdings.reduce((sum, row) => sum + (Number.isFinite(row.amount) ? row.amount : 0), 0);
}

/**
 * Maximum concurrent allocation of `holdings` (excluding `excludeTicker`)
 * at any date in the half-open window `[windowStart, windowEnd)`.
 */
export function maxConcurrentOverWindow(
  holdings: SimHolding[],
  windowStart: string,
  windowEnd: string,
  excludeTicker?: string,
): number {
  if (windowEnd <= windowStart) return 0;
  const others = holdings.filter((row) => row.ticker !== excludeTicker && row.amount > 0);
  if (!others.length) return 0;

  const points = new Set<string>([windowStart]);
  for (const row of others) {
    const { start } = holdingWindow(row);
    if (start >= windowStart && start < windowEnd) points.add(start);
  }

  let peak = 0;
  for (const point of points) {
    let sum = 0;
    for (const row of others) {
      const { start, end } = holdingWindow(row);
      if (start <= point && point < end) sum += row.amount;
    }
    if (sum > peak) peak = sum;
  }
  return Math.round(peak * 100) / 100;
}

/** Peak concurrent capital allocated across all holdings at any point in time. */
export function peakConcurrentAllocation(holdings: SimHolding[]): number {
  return maxConcurrentOverWindow(holdings, "", SIM_END_SENTINEL);
}

/** Maximum capital available for a holding over its `[entryDate, exitDate)` window. */
export function maxAmountForHolding(
  capital: number,
  holdings: SimHolding[],
  ticker: string,
  entryDate?: string | null,
  exitDate?: string | null,
): number {
  const { start, end } = holdingWindow({ entryDate, exitDate });
  const used = maxConcurrentOverWindow(holdings, start, end, ticker);
  return Math.max(0, Math.round((capital - used) * 100) / 100);
}

/**
 * Earliest date (`null` = range start, or `YYYY-MM-DD`) where at least `requiredAmount`
 * of capital is free from that date through `exitDate` (or the end of the simulation).
 */
export function earliestAvailableEntry(
  capital: number,
  holdings: SimHolding[],
  requiredAmount = 0.01,
  excludeTicker?: string,
  exitDate?: string | null,
): { entryDate: string | null; available: number } | null {
  if (!(capital > 0)) return null;
  const end = isSimEntryDate(exitDate) ? exitDate : SIM_END_SENTINEL;
  const candidates = new Set<string>([""]);
  for (const row of holdings) {
    if (row.ticker === excludeTicker || !(row.amount > 0)) continue;
    if (isSimEntryDate(row.exitDate) && row.exitDate < end) {
      candidates.add(row.exitDate);
    }
  }
  const sorted = [...candidates].sort();
  for (const candidate of sorted) {
    if (candidate >= end) continue;
    const used = maxConcurrentOverWindow(holdings, candidate, end, excludeTicker);
    const available = Math.max(0, Math.round((capital - used) * 100) / 100);
    if (available >= requiredAmount) {
      return {
        entryDate: candidate === "" ? null : candidate,
        available,
      };
    }
  }
  return null;
}

export function cashAmount(capital: number, holdings: SimHolding[]) {
  return Math.max(0, Math.round((capital - peakConcurrentAllocation(holdings)) * 100) / 100);
}

export function holdingWeight(amount: number, capital: number) {
  if (!(capital > 0) || !(amount > 0)) return 0;
  return (amount / capital) * 100;
}

/** Split capital across n holdings in cents so the amounts sum exactly to capital. */
export function evenCapitalAmounts(capital: number, count: number): number[] {
  if (count <= 0) return [];
  const totalCents = Math.max(0, Math.round(capital * 100));
  const base = Math.floor(totalCents / count);
  const rem = totalCents - base * count;
  return Array.from({ length: count }, (_, i) => (base + (i < rem ? 1 : 0)) / 100);
}

export type PriceSeries = {
  ticker: string;
  dates: string[];
  closes: number[];
};

export type PortfolioPath = {
  dates: string[];
  /** Portfolio value path scaled to $100 starting capital. */
  values: number[];
  /** Ending value of $100 invested at the path start. */
  endValue: number;
  /** Absolute gain/loss vs $100. */
  difference: number;
  /** Annualized return over the actual path span. */
  cagr: number;
  /** Calendar years used for CAGR. */
  years: number;
  /** Total contributed capital in $100-scaled units (100 when no DCA). */
  contributed?: number;
  /** Number of recurring DCA contributions applied. */
  contributions?: number;
};

const MS_PER_DAY = 86_400_000;

/**
 * Trading dates on which a recurring DCA contribution fires.
 * Day 0 is the initial capital; subsequent contributions occur on the first
 * trading session of each new month (monthly) or >= 7 / 14 calendar days
 * after the previous contribution (weekly / biweekly).
 */
export function dcaContributionDates(dates: string[], cadence: SimDcaCadence): Set<string> {
  const out = new Set<string>();
  if (dates.length < 2) return out;
  if (cadence === "monthly") {
    let lastYm = dates[0]!.slice(0, 7);
    for (let i = 1; i < dates.length; i++) {
      const d = dates[i]!;
      const ym = d.slice(0, 7);
      if (ym !== lastYm) {
        out.add(d);
        lastYm = ym;
      }
    }
    return out;
  }
  const stepDays = cadence === "weekly" ? 7 : 14;
  let lastMs = Date.parse(dates[0]! + "T00:00:00Z");
  for (let i = 1; i < dates.length; i++) {
    const d = dates[i]!;
    const ms = Date.parse(d + "T00:00:00Z");
    if ((ms - lastMs) / MS_PER_DAY >= stepDays) {
      out.add(d);
      lastMs = ms;
    }
  }
  return out;
}

function cutoffDate(latest: string, years: number) {
  const d = new Date(latest + "T00:00:00Z");
  d.setUTCFullYear(d.getUTCFullYear() - years);
  return d.toISOString().slice(0, 10);
}

function forwardFillMap(dates: string[], closes: number[]) {
  const map = new Map<string, number>();
  for (let i = 0; i < dates.length; i++) {
    const close = closes[i];
    if (typeof close === "number" && Number.isFinite(close) && close > 0) {
      map.set(dates[i]!, close);
    }
  }
  return map;
}

/**
 * Align a benchmark series (e.g. SPY) onto portfolio dates as a $100 path.
 * Uses the last known close on or before each date.
 */
export function buildBenchmarkPath(
  series: PriceSeries | null | undefined,
  dates: string[],
  dcaScaled = 0,
  dcaCadence: SimDcaCadence = "monthly",
): number[] | null {
  if (!series?.dates.length || series.dates.length !== series.closes.length || dates.length < 2) {
    return null;
  }
  const start = dates[0]!;
  let cursor = 0;
  let last: number | null = null;
  while (cursor < series.dates.length && series.dates[cursor]! <= start) {
    const close = series.closes[cursor]!;
    if (typeof close === "number" && Number.isFinite(close) && close > 0) last = close;
    cursor++;
  }
  if (last == null) return null;
  const dcaDates = dcaScaled > 0 ? dcaContributionDates(dates, dcaCadence) : null;
  let shares = 100 / last;
  const values: number[] = [];
  for (const date of dates) {
    while (cursor < series.dates.length && series.dates[cursor]! <= date) {
      const close = series.closes[cursor]!;
      if (typeof close === "number" && Number.isFinite(close) && close > 0) last = close;
      cursor++;
    }
    if (last == null) return null;
    if (dcaDates && dcaDates.has(date)) {
      shares += dcaScaled / last;
    }
    values.push(shares * last);
  }
  return values;
}

/** Stats for a $100-scaled path aligned to the given dates. */
export function statsFromScaledPath(
  values: number[] | null | undefined,
  dates: string[] | null | undefined,
  contributedScaled = 100,
): Pick<PortfolioPath, "endValue" | "difference" | "cagr" | "years"> | null {
  if (!values || !dates || values.length < 2 || dates.length < 2 || values.length !== dates.length) {
    return null;
  }
  const endValue = values.at(-1)!;
  if (!Number.isFinite(endValue)) return null;
  const firstMs = Date.parse(dates[0]! + "T00:00:00Z");
  const lastMs = Date.parse(dates.at(-1)! + "T00:00:00Z");
  if (!Number.isFinite(firstMs) || !Number.isFinite(lastMs) || lastMs <= firstMs) return null;
  const years = Math.max((lastMs - firstMs) / MS_PER_YEAR, 1 / 365);
  const basis = contributedScaled > 0 ? contributedScaled : 100;
  const cagr = endValue > 0 ? Math.pow(endValue / basis, 1 / years) - 1 : -1;
  return {
    endValue,
    difference: endValue - basis,
    cagr,
    years,
  };
}

/**
 * Build a $100 buy-and-hold path. Unallocated capital stays in cash (0% return).
 *
 * Holdings without `entryDate` buy at the range window start (existing behavior).
 * Holdings with `entryDate` stay cash until the first session on/after that date,
 * then buy that close — so a Strong Buy date or yesterday's close can be the entry.
 */
export function buildPortfolioPath(
  capital: number,
  holdings: SimHolding[],
  seriesByTicker: Record<string, PriceSeries | null | undefined>,
  range: SimRange,
  dcaAmount = 0,
  dcaCadence: SimDcaCadence = "monthly",
  customRange?: SimDateRange,
): PortfolioPath | null {
  const total = capital > 0 ? capital : 0;
  const active = holdings.filter((row) => row.amount > 0);

  if (!active.length) {
    return {
      dates: [],
      values: [100],
      endValue: 100,
      difference: 0,
      cagr: 0,
      years: range === "Custom" ? 0 : SIM_RANGE_YEARS[range],
    };
  }

  type Prepared = {
    weight: number;
    map: Map<string, number>;
    dates: string[];
    buyDate: string;
    buyPrice: number;
    sellDate: string | null;
  };

  const prepared: Prepared[] = [];
  let latest = "";
  let commonClose: string | undefined;
  for (const row of active) {
    const series = seriesByTicker[row.ticker];
    if (!series?.dates.length || series.dates.length !== series.closes.length) return null;
    const last = series.dates.at(-1)!;
    if (last > latest) latest = last;
    // An exited position only needs history through its exit. For positions
    // still open, keep the final session within every ticker's stored history.
    if (!isSimEntryDate(row.exitDate) || row.exitDate > last) {
      if (!commonClose || last < commonClose) commonClose = last;
    }
  }
  latest = commonClose ?? latest;
  if (!latest) return null;

  let from: string;
  if (range === "Custom") {
    const bounds = simulationDateBounds(active, seriesByTicker);
    if (!bounds || !validSimDateRange(customRange) || customRange.start < bounds.start
      || customRange.end > bounds.end) return null;
    from = customRange.start;
    latest = customRange.end;
  } else {
    from = cutoffDate(latest, SIM_RANGE_YEARS[range]);
  }
  const allCustomEntries = active.every((row) => isSimEntryDate(row.entryDate));

  type Draft = {
    row: SimHolding;
    weight: number;
    map: Map<string, number>;
    dates: string[];
    customBuy: string | null;
    customSell: string | null;
    firstInRange: string;
  };
  const drafts: Draft[] = [];

  for (const row of active) {
    const series = seriesByTicker[row.ticker]!;
    const map = forwardFillMap(series.dates, series.closes);
    const inRange = series.dates.filter((date) => (range === "Custom" || date >= from) && map.has(date));
    if (!inRange.length) return null;

    let customBuy: string | null = null;
    if (isSimEntryDate(row.entryDate)) {
      customBuy = resolveEntrySession(series, row.entryDate);
      if (!customBuy) return null;
    }

    let customSell: string | null = null;
    if (isSimEntryDate(row.exitDate)) {
      customSell = resolveExitSession(series, row.exitDate);
    }

    drafts.push({
      row,
      weight: holdingWeight(row.amount, total),
      map,
      dates: series.dates.filter((date) => map.has(date)),
      customBuy,
      customSell,
      firstInRange: inRange[0]!,
    });
  }

  // Keep the selected range axis unless every holding uses a custom entry date —
  // then start at the earliest buy so a recent Strong Buy test is not years of cash.
  let start: string;
  if (range === "Custom") {
    start = from;
  } else if (allCustomEntries) {
    start = drafts.reduce((min, item) => {
      const buy = item.customBuy!;
      return buy < min ? buy : min;
    }, drafts[0]!.customBuy!);
  } else {
    start = from;
    for (const item of drafts) {
      if (item.customBuy) continue;
      if (item.firstInRange > start) start = item.firstInRange;
    }
  }

  for (const item of drafts) {
    const requestedBuy = item.customBuy ?? (range === "Custom" && item.firstInRange > start ? item.firstInRange : start);
    const buyDate = range === "Custom" && requestedBuy < start ? start : requestedBuy;
    const sellDate = item.customSell && (range === "Custom" || item.customSell > requestedBuy) ? item.customSell : null;
    // Forward-fill onto the buy session when the name skipped that exact calendar day.
    let buyPrice = item.map.get(buyDate) ?? null;
    if (buyPrice == null) {
      for (const date of item.dates) {
        if (date > buyDate) break;
        buyPrice = item.map.get(date) ?? buyPrice;
      }
    }
    if (buyPrice == null || !(buyPrice > 0)) return null;
    const keepFrom = [from, buyDate, start].sort()[0]!;
    prepared.push({
      weight: item.weight,
      map: item.map,
      dates: item.dates.filter((date) => date >= keepFrom),
      buyDate,
      buyPrice,
      sellDate,
    });
  }

  const dateSet = new Set<string>();
  for (const item of prepared) {
    for (const date of item.dates) {
      if (date >= start && date <= latest) dateSet.add(date);
    }
  }
  const dates = [...dateSet].sort();
  if (!dates.length) return null;

  // Latest-close entry: only one session exists after the buy. Keep a flat path so
  // presets/metrics still work; the chart explains that the next session adds a return.
  if (dates.length === 1) {
    return {
      dates,
      values: [100],
      endValue: 100,
      difference: 0,
      cagr: 0,
      years: 1 / 365,
    };
  }

  // Cash + positions ledger: sells settle into cash before same-day buys so
  // exiting a stock on day D frees capital for a new position entering on day D.
  const lastPrice = prepared.map((item) => item.buyPrice);
  const shares = prepared.map(() => 0);
  const bought = prepared.map(() => false);
  const sold = prepared.map(() => false);
  const dcaScaled = total > 0 && dcaAmount > 0 ? (dcaAmount / total) * 100 : 0;
  const dcaDates = dcaScaled > 0 ? dcaContributionDates(dates, dcaCadence) : null;
  let cashLedger = 100;
  let contributedScaled = 100;
  let contributions = 0;
  const values: number[] = [];

  for (const date of dates) {
    for (let i = 0; i < prepared.length; i++) {
      const px = prepared[i]!.map.get(date);
      if (px != null) lastPrice[i] = px;
    }

    // 1. Sells on or before this session settle into cash first.
    for (let i = 0; i < prepared.length; i++) {
      const item = prepared[i]!;
      if (bought[i] && !sold[i] && item.sellDate && date >= item.sellDate) {
        cashLedger += shares[i]! * lastPrice[i]!;
        shares[i] = 0;
        sold[i] = true;
      }
    }

    // 2. Buys deploy up to their target weight from available cash (no margin).
    for (let i = 0; i < prepared.length; i++) {
      const item = prepared[i]!;
      if (!bought[i] && date >= item.buyDate) {
        if (item.sellDate && date >= item.sellDate) {
          bought[i] = true;
          sold[i] = true;
          continue;
        }
        const px = lastPrice[i];
        if (!px || !(px > 0)) return null;
        const spend = Math.min(item.weight, Math.max(0, cashLedger));
        cashLedger -= spend;
        shares[i] = spend / px;
        bought[i] = true;
      }
    }

    // 2b. Recurring DCA contribution: add to cash, then buy open positions by weight.
    if (dcaDates && dcaDates.has(date)) {
      cashLedger += dcaScaled;
      contributedScaled += dcaScaled;
      contributions += 1;
      for (let i = 0; i < prepared.length; i++) {
        const item = prepared[i]!;
        if (bought[i] && !sold[i]) {
          const px = lastPrice[i];
          if (px && px > 0) {
            const spend = Math.min(dcaScaled * (item.weight / 100), Math.max(0, cashLedger));
            if (spend > 0) {
              cashLedger -= spend;
              shares[i] = shares[i]! + spend / px;
            }
          }
        }
      }
    }

    // 3. Mark to market.
    let totalValue = cashLedger;
    for (let i = 0; i < prepared.length; i++) {
      if (shares[i]! > 0) totalValue += shares[i]! * lastPrice[i]!;
    }
    values.push(totalValue);
  }

  const endValue = values.at(-1)!;
  const firstMs = Date.parse(dates[0]! + "T00:00:00Z");
  const lastMs = Date.parse(dates.at(-1)! + "T00:00:00Z");
  const years = Math.max((lastMs - firstMs) / MS_PER_YEAR, 1 / 365);
  const cagr = endValue > 0 && contributedScaled > 0 ? Math.pow(endValue / contributedScaled, 1 / years) - 1 : -1;

  return {
    dates,
    values,
    endValue,
    difference: endValue - contributedScaled,
    cagr,
    years,
    contributed: contributedScaled,
    contributions,
  };
}

export type SignalFollowRule = {
  buyOn: StockSignal[];
  sellOn: StockSignal[];
};

export const DEFAULT_SIGNAL_RULE: SignalFollowRule = {
  buyOn: ["Strong Buy", "Buy"],
  sellOn: ["Sell"],
};

export type SignalFollowResult = {
  values: number[];
  endValue: number;
  difference: number;
  cagr: number;
  years: number;
  buys: number;
  sells: number;
  trades: Array<{
    ticker: string;
    date: string;
    side: "buy" | "sell";
    close: number;
    signal: StockSignal | null;
    reason?: "Reallocated proceeds" | "Funded re-entry";
  }>;
};

/**
 * Simulate following Intrisal Graph Analysis signals over the aligned `dates` axis:
 * Trades at the close and temporarily invests available sale proceeds equally
 * across other buy-eligible holdings. The proceeds and any gains or losses
 * remain attributable to the original holding to fund its next entry.
 */
export function buildSignalFollowPath(
  capital: number,
  holdings: SimHolding[],
  seriesByTicker: Record<string, PriceSeries | null | undefined>,
  signalsByTicker: Record<string, { dates: string[]; signals: Array<StockSignal | null> } | null | undefined>,
  dates: string[],
  rule: SignalFollowRule = DEFAULT_SIGNAL_RULE,
  dcaAmount = 0,
  dcaCadence: SimDcaCadence = "monthly",
): SignalFollowResult | null {
  const total = capital > 0 ? capital : 0;
  const active = holdings.filter((row) => row.amount > 0);
  if (!active.length || dates.length < 2 || !(total > 0)) return null;

  type Sleeve = {
    ticker: string;
    weight: number;
    priceMap: Map<string, number>;
    signalMap: Map<string, StockSignal | null>;
    buyBound: string;
    sellBound: string | null;
    lastPrice: number;
    shares: number;
    budget: number;
    saleCash: number;
    reallocatedShares: Map<Sleeve, number>;
  };

  const start = dates[0]!;
  const sleeves: Sleeve[] = [];

  for (const row of active) {
    const series = seriesByTicker[row.ticker];
    const sigSeries = signalsByTicker[row.ticker];
    if (!series?.dates.length || !sigSeries?.dates.length) return null;

    const priceMap = forwardFillMap(series.dates, series.closes);
    const signalMap = new Map<string, StockSignal | null>();
    for (let i = 0; i < sigSeries.dates.length && i < sigSeries.signals.length; i++) {
      signalMap.set(sigSeries.dates[i]!, sigSeries.signals[i]!);
    }

    const buyBound = isSimEntryDate(row.entryDate)
      ? (resolveEntrySession(series, row.entryDate) ?? row.entryDate)
      : start;
    const sellBound = isSimEntryDate(row.exitDate)
      ? (resolveExitSession(series, row.exitDate) ?? row.exitDate)
      : null;

    // Seed last known close at or before start.
    let seedPrice = 0;
    for (let i = 0; i < series.dates.length; i++) {
      const d = series.dates[i]!;
      const c = series.closes[i]!;
      if (typeof c === "number" && Number.isFinite(c) && c > 0) {
        if (d <= start || seedPrice === 0) seedPrice = c;
        if (d > start) break;
      }
    }
    if (!(seedPrice > 0)) return null;

    const weight = holdingWeight(row.amount, total);
    sleeves.push({
      ticker: row.ticker,
      weight,
      priceMap,
      signalMap,
      buyBound,
      sellBound: sellBound && sellBound > buyBound ? sellBound : null,
      lastPrice: seedPrice,
      shares: 0,
      budget: weight,
      saleCash: 0,
      reallocatedShares: new Map(),
    });
  }

  const buySet = new Set<StockSignal>(rule.buyOn);
  const sellSet = new Set<StockSignal>(rule.sellOn);
  const dcaScaled = total > 0 && dcaAmount > 0 ? (dcaAmount / total) * 100 : 0;
  const dcaDates = dcaScaled > 0 ? dcaContributionDates(dates, dcaCadence) : null;
  let cashLedger = 100;
  let contributedScaled = 100;
  let buys = 0;
  let sells = 0;
  const trades: SignalFollowResult["trades"] = [];
  const values: number[] = [];

  function recordTrade(
    sleeve: Sleeve,
    date: string,
    side: "buy" | "sell",
    signal: StockSignal | null,
    reason?: SignalFollowResult["trades"][number]["reason"],
  ) {
    if (side === "buy") buys += 1;
    else sells += 1;
    trades.push({ ticker: sleeve.ticker, date, side, close: sleeve.lastPrice, signal, reason });
  }

  for (const date of dates) {
    for (const sleeve of sleeves) {
      const px = sleeve.priceMap.get(date);
      if (px != null) sleeve.lastPrice = px;
    }

    const eligible = new Map<Sleeve, StockSignal>();
    for (const sleeve of sleeves) {
      const sig = sleeve.signalMap.get(date);
      const hitExitBound = Boolean(sleeve.sellBound && date >= sleeve.sellBound);
      if (!hitExitBound && date >= sleeve.buyBound && sig != null && buySet.has(sig) && !sellSet.has(sig)) {
        eligible.set(sleeve, sig);
      }
      if (sleeve.shares <= 0 && !sleeve.reallocatedShares.size) continue;
      if (hitExitBound || (sig != null && sellSet.has(sig))) {
        const proceeds = sleeve.shares * sleeve.lastPrice;
        cashLedger += proceeds;
        sleeve.saleCash += proceeds;
        sleeve.shares = 0;
        for (const [owner, shares] of sleeve.reallocatedShares) {
          const returned = shares * sleeve.lastPrice;
          owner.saleCash += returned;
          cashLedger += returned;
        }
        sleeve.reallocatedShares.clear();
        recordTrade(sleeve, date, "sell", hitExitBound ? null : sig ?? null);
      }
    }

    // 1b. Recurring DCA contribution: add to cash and grow sleeve budgets;
    // sleeves currently holding shares deploy their slice immediately.
    if (dcaDates && dcaDates.has(date)) {
      cashLedger += dcaScaled;
      contributedScaled += dcaScaled;
      let remainingContribution = dcaScaled;
      for (const sleeve of sleeves) {
        const slice = Math.min(remainingContribution, dcaScaled * (sleeve.weight / 100));
        if (slice <= 0) continue;
        remainingContribution -= slice;
        if (sleeve.shares > 0 && sleeve.lastPrice > 0) {
          cashLedger -= slice;
          sleeve.shares += slice / sleeve.lastPrice;
        } else {
          sleeve.budget += slice;
        }
      }
    }

    // Reclaim only the shares bought with this holding's earlier sale proceeds.
    const reservedProceeds = sleeves.reduce((sum, sleeve) => sum + sleeve.saleCash, 0);
    let unreservedCash = Math.max(0, cashLedger - reservedProceeds);
    for (const [sleeve, signal] of eligible) {
      if (sleeve.shares > 0) continue;
      for (const recipient of sleeves) {
        const shares = recipient.reallocatedShares.get(sleeve);
        if (shares === undefined) continue;
        const returned = shares * recipient.lastPrice;
        recipient.reallocatedShares.delete(sleeve);
        sleeve.saleCash += returned;
        cashLedger += returned;
        recordTrade(recipient, date, "sell", null, "Funded re-entry");
      }
      const fromBudget = Math.min(sleeve.budget, unreservedCash);
      const spend = fromBudget + sleeve.saleCash;
      if (spend > 0) {
        unreservedCash -= fromBudget;
        cashLedger -= spend;
        sleeve.budget = 0;
        sleeve.saleCash = 0;
        sleeve.shares = spend / sleeve.lastPrice;
        recordTrade(sleeve, date, "buy", signal);
      }
    }

    // Sale proceeds with no eligible destination stay in cash.
    for (const owner of sleeves) {
      if (owner.saleCash <= 0) continue;
      const recipients = [...eligible].filter(([sleeve]) => sleeve !== owner && sleeve.ticker !== owner.ticker);
      if (!recipients.length) continue;
      const amount = owner.saleCash;
      const slice = amount / recipients.length;
      for (const [recipient, signal] of recipients) {
        const shares = (recipient.reallocatedShares.get(owner) ?? 0) + slice / recipient.lastPrice;
        recipient.reallocatedShares.set(owner, shares);
        recordTrade(recipient, date, "buy", signal, "Reallocated proceeds");
      }
      owner.saleCash = 0;
      cashLedger -= amount;
    }

    let totalValue = cashLedger;
    for (const sleeve of sleeves) {
      let shares = sleeve.shares;
      for (const reallocated of sleeve.reallocatedShares.values()) shares += reallocated;
      totalValue += shares * sleeve.lastPrice;
    }
    values.push(totalValue);
  }

  const stats = statsFromScaledPath(values, dates, contributedScaled);
  if (!stats) return null;

  return {
    values,
    ...stats,
    buys,
    sells,
    trades,
  };
}

/** Evenly spaced nice ticks between min and max (inclusive-ish). */
export function niceAxisTicks(min: number, max: number, count = 4): number[] {
  if (!(max > min)) return [min];
  const rough = (max - min) / Math.max(1, count - 1);
  const pow = Math.pow(10, Math.floor(Math.log10(Math.max(rough, Number.EPSILON))));
  const normalized = rough / pow;
  const step = (normalized <= 1.5 ? 1 : normalized <= 3 ? 2 : normalized <= 7 ? 5 : 10) * pow;
  const start = Math.floor(min / step) * step;
  const ticks: number[] = [];
  for (let value = start; value <= max + step * 0.01; value += step) {
    if (value >= min - step * 0.01) ticks.push(value);
  }
  return ticks.length ? ticks : [min, max];
}
