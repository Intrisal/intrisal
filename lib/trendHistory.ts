/**
 * Reconstruct 50/200 SMA market-trend flips from closing prices.
 * Same crossover rule as Graph Analysis "Market trend".
 */

export type MarketTrend = "Bullish" | "Bearish";

export type TrendChange = {
  date: string;
  from: MarketTrend;
  to: MarketTrend;
};

function regime(shortSma: number, longSma: number): MarketTrend {
  return shortSma >= longSma ? "Bullish" : "Bearish";
}

/**
 * Walk the SMA series once and return the most recent `limit` bullish/bearish turns.
 * `date` is the first trading day the new regime printed.
 * Newest first.
 */
export function recentTrendChanges(
  dates: string[],
  shortSma: number[],
  longSma: number[],
  limit = 5,
): TrendChange[] {
  const n = Math.min(dates.length, shortSma.length, longSma.length);
  if (n < 2 || limit <= 0) return [];

  const changes: TrendChange[] = [];
  let previous = regime(shortSma[0]!, longSma[0]!);

  for (let i = 1; i < n; i++) {
    const next = regime(shortSma[i]!, longSma[i]!);
    if (next !== previous) {
      changes.push({ date: dates[i]!, from: previous, to: next });
      previous = next;
    }
  }

  return changes.slice(-limit).reverse();
}

export function trendClass(trend: MarketTrend | null | undefined) {
  if (trend === "Bullish") return "stock-positive";
  if (trend === "Bearish") return "stock-negative";
  return undefined;
}
