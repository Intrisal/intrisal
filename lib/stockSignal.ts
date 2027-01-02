import { annualRange } from "@/lib/annualRange";
import type { ValuationOverallSide } from "@/lib/valuationSignal";

export type StockSignal = "Sell" | "Hold" | "Buy" | "Strong Buy";
export type SignalInputs = Parameters<typeof signalFromAverages>;

export type SignalFactorAvailability = {
  averages?: boolean;
  valuation?: boolean;
  roic?: boolean;
  revenue?: boolean;
  businessRisk?: boolean;
  cyclicality?: boolean;
};

export type RiskSignalRule = "force-sell" | "cap-at-buy";

export function riskSignalRule(tag: { business_model_risk?: string | null; cyclicality?: string | null; cycle_position?: string | null }): RiskSignalRule | undefined {
  if (tag.business_model_risk === "high") return "force-sell";
  if (tag.cyclicality === "high" && (tag.cycle_position === "near_peak" || tag.cycle_position === "entering_downturn")) {
    return "cap-at-buy";
  }
}

export function signalWithRiskOutlook<T extends StockSignal | null | undefined>(signal: T, rule?: RiskSignalRule) {
  if (rule === "force-sell") return "Sell" as const;
  if (rule === "cap-at-buy" && signal === "Strong Buy") return "Buy" as const;
  return signal;
}

export function applyRiskOutlookSignal<T extends { signal?: StockSignal | null; isFund?: boolean }>(rating: T, rule?: RiskSignalRule) {
  if (rating.isFund) return rating;
  const signal = signalWithRiskOutlook(rating.signal, rule);
  if (rule === "force-sell") return { ...rating, signal, signalRiskOverride: true as const };
  if (signal !== rating.signal) return { ...rating, signal, signalCycleCap: true as const };
  return rating;
}

export function capSignalWithoutValuation<T extends StockSignal | null>(signal: T, hasValuation: boolean): T | "Buy" {
  return signal === "Strong Buy" && !hasValuation ? "Buy" : signal;
}

/** Strong Buy → Buy → Hold → Sell (lower = more bullish). Missing signals sort last. */
export function stockSignalRank(signal: StockSignal | null | undefined) {
  if (signal === "Strong Buy") return 0;
  if (signal === "Buy") return 1;
  if (signal === "Hold") return 2;
  if (signal === "Sell") return 3;
  return null;
}

export function movingAverage(prices: number[], end: number, days: number) {
  const start = Math.max(0, end - days + 1);
  const slice = prices.slice(start, end + 1);
  return slice.reduce((sum, price) => sum + price, 0) / slice.length;
}

export function movingAverageSeries(prices: number[], days: number) {
  let sum = 0;
  return prices.map((price, index) => {
    sum += price;
    if (index >= days) sum -= prices[index - days];
    return sum / Math.min(index + 1, days);
  });
}

/** Funds use price relative to the 50- and 200-session averages. */
export function fundSignalAt(closes: number[], end = closes.length - 1): StockSignal | null {
  const close = closes[end];
  if (end < 1 || !Number.isFinite(close) || close <= 0) return null;
  if (end >= 199 && close < movingAverage(closes, end, 200)) return "Strong Buy";
  return end >= 49 && close < movingAverage(closes, end, 50) ? "Buy" : "Hold";
}

/**
 * Trend + valuation signal for Graph Analysis and Watchlist.
 * ROIC caps bullish signals and qualifies the sub-5% growth rule.
 * When overall valuation is missing, the moving-average fallback can reach Buy.
 */
export function stockSignal(
  revenueGrowth: number | null,
  history: { price: number; closes: number[] } | null,
  valuation: ValuationOverallSide | null = null,
  roic: number | null = null,
): StockSignal | null {
  const inputs = stockSignalInputs(revenueGrowth, history, valuation, roic);
  return inputs ? signalFromAverages(...inputs) : null;
}

export function stockSignalInputs(
  revenueGrowth: number | null,
  history: { price: number; closes: number[] } | null,
  valuation: ValuationOverallSide | null = null,
  roic: number | null = null,
): SignalInputs | null {
  if (!history || history.closes.length < 2) return null;
  const { price, closes } = history;
  const end = closes.length - 1;
  // Require a full window before treating the average as crossed — partial
  // averages on 17–50 session stubs were producing false Strong Buys.
  const below50 = closes.length >= 50 && price < movingAverage(closes, end, 50);
  const below200 = closes.length >= 200 && price < movingAverage(closes, end, 200);

  return [revenueGrowth, below50, below200, valuation, roic];
}

export function signalFromAverages(
  revenueGrowth: number | null, below50: boolean, below200: boolean,
  valuation: ValuationOverallSide | null, roic: number | null = null,
): StockSignal {
  const growth = revenueGrowth === null ? null : Number(revenueGrowth.toFixed(10));
  const quality = roic !== null && Number.isFinite(roic) ? roic : null;
  if (growth !== null && growth < 5) return quality !== null && quality >= 15 ? "Hold" : "Sell";

  let signal: StockSignal;
  if (valuation === null) {
    signal = below50 ? "Buy" : "Hold";
  } else if (below50) {
    signal = valuation === "above" ? "Hold"
      : below200 && valuation === "below" && growth !== null && growth >= 5 ? "Strong Buy" : "Buy";
  } else {
    signal = valuation === "below" && growth !== null && growth >= 5 ? "Buy" : "Hold";
  }

  if (quality !== null && quality < 8) return "Hold";
  if (quality !== null && quality < 15 && signal === "Strong Buy") return "Buy";
  return signal;
}

export function stockSignalClass(signal: StockSignal | null | undefined) {
  if (!signal) return undefined;
  return signal === "Sell" ? "stock-negative" : signal === "Hold" ? "stock-neutral" : "stock-positive";
}

/** Drop invalid chart closes and recalculate the price summary if any were removed. */
export function sanitizeHistory<T extends {
  dates: string[]; closes: number[]; rawCloses?: (number | null)[]; volumes?: (number | null)[];
  rawHighs?: (number | null)[]; rawLows?: (number | null)[];
  price: number; change: number; high52: number; low52: number;
}>(history: T): T {
  const dates: string[] = [];
  const closes: number[] = [];
  const rawCloses: (number | null)[] = [];
  const volumes: (number | null)[] = [];
  const rawHighs: (number | null)[] = [];
  const rawLows: (number | null)[] = [];
  for (let index = 0; index < history.closes.length; index++) {
    const close = history.closes[index];
    if (!Number.isFinite(close) || close <= 0) continue;
    dates.push(history.dates[index] ?? "");
    closes.push(close);
    if (history.rawCloses) rawCloses.push(history.rawCloses[index] ?? null);
    if (history.volumes) volumes.push(history.volumes[index] ?? null);
    if (history.rawHighs) rawHighs.push(history.rawHighs[index] ?? null);
    if (history.rawLows) rawLows.push(history.rawLows[index] ?? null);
  }
  if (closes.length === history.closes.length || closes.length < 2) return history;
  const price = closes[closes.length - 1];
  const previous = closes[closes.length - 2];
  return { ...history, dates, closes, ...(history.rawCloses ? { rawCloses } : {}), ...(history.volumes ? { volumes } : {}),
    ...(history.rawHighs ? { rawHighs } : {}), ...(history.rawLows ? { rawLows } : {}), price, change: (price / previous - 1) * 100,
    ...annualRange(dates, closes, price) };
}


export function roicAsOf(
  points: readonly { end: string; available: string; value: number | null }[] | undefined,
  date: string,
  revenueEnd?: string,
) {
  if (!points) return null;
  for (let i = points.length - 1; i >= 0; i--) {
    const point = points[i];
    if (point.available < date) {
      // A newer published report supersedes the old ROIC even when inputs are missing.
      if (revenueEnd && point.end < revenueEnd) return null;
      const age = Date.parse(date) - Date.parse(point.end);
      return age <= 550 * 86_400_000 ? point.value : null;
    }
  }
  return null;
}
