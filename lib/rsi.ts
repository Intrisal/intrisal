/** Wilder smoothing over daily adjusted closes. */
export function rsi14(closes: number[]) {
  let gain = 0;
  let loss = 0;
  return closes.map((close, i) => {
    if (!i) return null;
    const delta = close - closes[i - 1];
    gain = gain * (i <= 14 ? 1 : 13 / 14) + Math.max(delta, 0) / 14;
    loss = loss * (i <= 14 ? 1 : 13 / 14) + Math.max(-delta, 0) / 14;
    if (i < 14) return null;
    return gain + loss ? 100 * gain / (gain + loss) : 50;
  });
}

export type Momentum = "oversold" | "balanced" | "overbought";

export function momentumOf(rsi: number | null | undefined): Momentum | null {
  return rsi == null ? null : rsi > 70 ? "overbought" : rsi < 30 ? "oversold" : "balanced";
}
