/** Buy-and-hold portfolio simulation from stored EOD closes. */

export type SimRange = "1Y" | "2Y" | "5Y" | "10Y";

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
};

export type SimState = {
  /** Total starting capital in dollars. Unassigned dollars stay in cash. */
  capital: number;
  holdings: SimHolding[];
  range: SimRange;
  showSpy: boolean;
};

export const SIM_RANGES: SimRange[] = ["1Y", "2Y", "5Y", "10Y"];

export const SIM_RANGE_YEARS: Record<SimRange, number> = {
  "1Y": 1,
  "2Y": 2,
  "5Y": 5,
  "10Y": 10,
};

export const SIM_DEFAULT: SimState = {
  capital: 10_000,
  holdings: [],
  range: "5Y",
  showSpy: false,
};

/** Three named simulation slots the user can jump between. */
export const SIM_PRESET_COUNT = 3;
export type SimPresetIndex = 0 | 1 | 2;

export type SimPresetsState = {
  active: SimPresetIndex;
  slots: [SimState | null, SimState | null, SimState | null];
};

const SIM_STORAGE_KEY = "intrisal-simulation";
const SIM_PRESETS_KEY = "intrisal-simulation-presets";

function isSimRange(value: unknown): value is SimRange {
  return typeof value === "string" && (SIM_RANGES as string[]).includes(value);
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
    showSpy: false,
  };
}

export function cloneSimState(state: SimState): SimState {
  return {
    capital: state.capital,
    range: state.range,
    showSpy: state.showSpy,
    holdings: state.holdings.map((row) => ({
      ticker: row.ticker,
      amount: row.amount,
      ...(row.entryDate ? { entryDate: row.entryDate } : {}),
    })),
  };
}

export function isSimEntryDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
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
      return {
        ticker,
        amount: Math.round(amount * 100) / 100,
        ...(entryDate ? { entryDate } : {}),
      };
    })
    .filter((row): row is SimHolding => row != null);
}

function parseSimState(value: unknown): SimState {
  const parsed = (value && typeof value === "object" ? value : {}) as Partial<SimState>;
  const capital = Number(parsed.capital);
  return {
    capital: Number.isFinite(capital) && capital >= 0 ? Math.round(capital * 100) / 100 : SIM_DEFAULT.capital,
    holdings: parseSimHoldings(parsed.holdings),
    range: isSimRange(parsed.range) ? parsed.range : SIM_DEFAULT.range,
    showSpy: Boolean(parsed.showSpy),
  };
}

/** Restore a previously edited simulation from this browser tab, or fall back to defaults. */
export function readStoredSimState(): SimState {
  if (typeof window === "undefined") return emptySimWorkspace();
  try {
    const raw = sessionStorage.getItem(SIM_STORAGE_KEY);
    if (!raw) return emptySimWorkspace();
    return parseSimState(JSON.parse(raw));
  } catch {
    return emptySimWorkspace();
  }
}

export function writeStoredSimState(state: SimState) {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(SIM_STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* private mode / quota */
  }
}

function emptyPresetSlots(): SimPresetsState["slots"] {
  return [null, null, null];
}

/** Saved simulation presets in this browser (localStorage). */
export function readSimPresets(): SimPresetsState {
  if (typeof window === "undefined") {
    return { active: 0, slots: emptyPresetSlots() };
  }
  try {
    const raw = localStorage.getItem(SIM_PRESETS_KEY);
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

export function writeSimPresets(state: SimPresetsState) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(SIM_PRESETS_KEY, JSON.stringify({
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

export function allocatedAmount(holdings: SimHolding[]) {
  return holdings.reduce((sum, row) => sum + (Number.isFinite(row.amount) ? row.amount : 0), 0);
}

export function cashAmount(capital: number, holdings: SimHolding[]) {
  return Math.max(0, capital - allocatedAmount(holdings));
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
};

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
  const base = last;
  const values: number[] = [];
  for (const date of dates) {
    while (cursor < series.dates.length && series.dates[cursor]! <= date) {
      const close = series.closes[cursor]!;
      if (typeof close === "number" && Number.isFinite(close) && close > 0) last = close;
      cursor++;
    }
    if (last == null) return null;
    values.push(100 * (last / base));
  }
  return values;
}

/** Stats for a $100-scaled path aligned to the given dates. */
export function statsFromScaledPath(
  values: number[] | null | undefined,
  dates: string[] | null | undefined,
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
  const cagr = endValue > 0 ? Math.pow(endValue / 100, 1 / years) - 1 : -1;
  return {
    endValue,
    difference: endValue - 100,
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
): PortfolioPath | null {
  const total = capital > 0 ? capital : 0;
  const active = holdings.filter((row) => row.amount > 0);
  const cash = cashAmount(total, holdings);
  const cashWeight = total > 0 ? (cash / total) * 100 : 100;

  if (!active.length) {
    return {
      dates: [],
      values: [100],
      endValue: 100,
      difference: 0,
      cagr: 0,
      years: SIM_RANGE_YEARS[range],
    };
  }

  type Prepared = {
    weight: number;
    map: Map<string, number>;
    dates: string[];
    buyDate: string;
    buyPrice: number;
  };

  const prepared: Prepared[] = [];
  let latest = "";
  for (const row of active) {
    const series = seriesByTicker[row.ticker];
    if (!series?.dates.length || series.dates.length !== series.closes.length) return null;
    const last = series.dates.at(-1)!;
    if (last > latest) latest = last;
  }
  if (!latest) return null;

  const from = cutoffDate(latest, SIM_RANGE_YEARS[range]);
  const allCustomEntries = active.every((row) => isSimEntryDate(row.entryDate));

  type Draft = {
    row: SimHolding;
    weight: number;
    map: Map<string, number>;
    dates: string[];
    customBuy: string | null;
    firstInRange: string;
  };
  const drafts: Draft[] = [];

  for (const row of active) {
    const series = seriesByTicker[row.ticker]!;
    const map = forwardFillMap(series.dates, series.closes);
    const inRange = series.dates.filter((date) => date >= from && map.has(date));
    if (!inRange.length) return null;

    let customBuy: string | null = null;
    if (isSimEntryDate(row.entryDate)) {
      customBuy = resolveEntrySession(series, row.entryDate);
      if (!customBuy) return null;
    }

    drafts.push({
      row,
      weight: holdingWeight(row.amount, total),
      map,
      dates: series.dates.filter((date) => map.has(date)),
      customBuy,
      firstInRange: inRange[0]!,
    });
  }

  // Keep the selected range axis unless every holding uses a custom entry date —
  // then start at the earliest buy so a recent Strong Buy test is not years of cash.
  let start: string;
  if (allCustomEntries) {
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
    const buyDate = item.customBuy ?? start;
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
    });
  }

  const dateSet = new Set<string>();
  for (const item of prepared) {
    for (const date of item.dates) {
      if (date >= start) dateSet.add(date);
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

  // Seed each sleeve with the buy close so a shared range-start that is not that
  // ticker's session still has a usable mark.
  const lastPrice = prepared.map((item) => item.buyPrice);
  const values: number[] = [];
  for (const date of dates) {
    let totalValue = cashWeight;
    for (let i = 0; i < prepared.length; i++) {
      const item = prepared[i]!;
      const px = item.map.get(date);
      if (px != null) lastPrice[i] = px;
      if (date < item.buyDate) {
        // Not bought yet — this sleeve sits in cash.
        totalValue += item.weight;
        continue;
      }
      if (!item.buyPrice || !lastPrice[i]) return null;
      totalValue += item.weight * (lastPrice[i]! / item.buyPrice);
    }
    values.push(totalValue);
  }

  const endValue = values.at(-1)!;
  const firstMs = Date.parse(dates[0]! + "T00:00:00Z");
  const lastMs = Date.parse(dates.at(-1)! + "T00:00:00Z");
  const years = Math.max((lastMs - firstMs) / MS_PER_YEAR, 1 / 365);
  const cagr = endValue > 0 ? Math.pow(endValue / 100, 1 / years) - 1 : -1;

  return {
    dates,
    values,
    endValue,
    difference: endValue - 100,
    cagr,
    years,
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
