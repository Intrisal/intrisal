/** Daily bars sorted oldest first. Keep the range in current quote units. */
export function annualRange(dates: string[], closes: number[], price: number, bars?: {high:number; low:number}[]) {
  const cutoff = Date.parse(dates.at(-1) ?? "") - 364 * 86400000;
  let high52 = price;
  let low52 = price;
  for (let i = closes.length - 1; i >= 0; i--) {
    if (Date.parse(dates[i]) < cutoff) break;
    const bar = bars?.[i];
    const high = bar && bar.high > 0 ? bar.high : closes[i];
    const low = bar && bar.low > 0 ? bar.low : closes[i];
    if (high > 0) high52 = Math.max(high52, high);
    if (low > 0) low52 = Math.min(low52, low);
  }
  return { high52, low52 };
}
