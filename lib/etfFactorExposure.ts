import { unstable_cache } from "next/cache";
import { readRecentPriceHistory } from "@/lib/stockStore";
import type { EtfFactorExposure } from "@/lib/etfHoldingsTypes";

const factors = [
  { label: "US market · SPY", long: "SPY" },
  { label: "Small size · IWM minus SPY", long: "IWM", short: "SPY" },
  { label: "Value · IWD minus IWF", long: "IWD", short: "IWF" },
  { label: "Momentum · MTUM minus SPY", long: "MTUM", short: "SPY" },
  { label: "Quality · QUAL minus SPY", long: "QUAL", short: "SPY" },
];

function coefficients(observations: number[][]) {
  const width = factors.length + 1;
  const system = Array.from({ length: width }, (_, i) =>
    Array.from({ length: width + 1 }, (_, j) =>
      observations.reduce((sum, row) => sum + row[i] * row[j], 0)));
  for (let i = 0; i < width; i++) {
    let pivot = i;
    for (let j = i + 1; j < width; j++) if (Math.abs(system[j][i]) > Math.abs(system[pivot][i])) pivot = j;
    if (Math.abs(system[pivot][i]) < 1e-9) return null;
    [system[pivot], system[i]] = [system[i], system[pivot]];
    const scale = system[i][i];
    for (let j = i; j <= width; j++) system[i][j] /= scale;
    for (let j = 0; j < width; j++) {
      if (j === i) continue;
      const multiple = system[j][i];
      for (let k = i; k <= width; k++) system[j][k] -= multiple * system[i][k];
    }
  }
  return system.slice(1).map(row => row[width]);
}

const readFactorPrices = unstable_cache((ticker: string) => readRecentPriceHistory(ticker, 540),
  ["etf-factor-inputs-v1"], { revalidate: 86_400, tags: ["stock-prices"] });

export const readEtfFactors = unstable_cache(async (ticker: string): Promise<EtfFactorExposure | null> => {
  const symbols = [...new Set([ticker, ...factors.flatMap(({ long, short }) => short ? [long, short] : [long])])];
  const series = new Map(await Promise.all(symbols.map(async symbol => {
    const history = await readFactorPrices(symbol);
    const prices = history?.dates.map((date, i) => [date, history.closes[i]] as const) ?? [];
    return [symbol, new Map(prices)] as const;
  })));
  const dates = [...(series.get(ticker)?.keys() ?? [])].filter(date =>
    symbols.every(symbol => (series.get(symbol)?.get(date) ?? 0) > 0)).sort();
  // Use the last common close in each completed UTC trading week.
  const weeks = new Map<number, string>();
  const dayLength = 86_400_000;
  const currentWeek = Math.floor((Date.now() / dayLength + 3) / 7);
  for (const date of dates) {
    const week = Math.floor((Date.parse(date) / dayLength + 3) / 7);
    if (week < currentWeek) weeks.set(week, date);
  }
  const observations: number[][] = [];
  let through = "";
  for (const [week, date] of [...weeks].slice(-104)) {
    const prior = weeks.get(week - 1);
    if (!prior) continue;
    const weeklyReturn = (symbol: string) => {
      const values = series.get(symbol)!;
      return values.get(date)! / values.get(prior)! - 1;
    };
    const row = [1, ...factors.map(({ long, short }) => weeklyReturn(long) - (short ? weeklyReturn(short) : 0)), weeklyReturn(ticker)];
    if (!row.every(Number.isFinite)) continue;
    observations.push(row);
    through = date;
  }
  if (observations.length < 52) return null;
  const estimates = coefficients(observations);
  if (!estimates?.every(Number.isFinite)) return null;
  return {
    observations: observations.length, through,
    rows: factors.map(({ label }, i) => ({ label, coefficient: estimates[i] })),
  };
}, ["etf-factor-exposure-v1"], { revalidate: 86_400, tags: ["stock-prices"] });
