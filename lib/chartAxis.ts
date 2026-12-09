const NICE_STEP_MULTIPLIERS = [1, 2, 2.5, 5, 10];

/** Fit prices closely while keeping gridline labels at round values inside the plot. */
export function priceChartAxis(low: number, high: number, targetIntervals = 4) {
  const priceSpan = high - low;
  const span = Math.max(priceSpan, high * 0.04, 1e-9);
  const padding = (span - priceSpan) / 2 + span * 0.04;
  const paddedLow = Math.max(0, low - padding);
  const paddedHigh = high + padding;
  const roughStep = (paddedHigh - paddedLow) / targetIntervals;
  const magnitude = 10 ** Math.floor(Math.log10(roughStep));
  const candidates = NICE_STEP_MULTIPLIERS.map(multiplier => multiplier * magnitude);
  const step = candidates.reduce((closest, candidate) =>
    Math.abs(candidate - roughStep) < Math.abs(closest - roughStep) ? candidate : closest);
  // Round the plot edges on a finer grid so they enclose the data without adding a full tick of space.
  const edgeStep = step / 5;
  const min = Math.floor(paddedLow / edgeStep) * edgeStep;
  const max = Math.ceil(paddedHigh / edgeStep) * edgeStep;
  const firstTick = Math.ceil((min + step * 0.35) / step);
  const lastTick = Math.floor((max - step * 0.35) / step);
  const interior = Array.from({ length: lastTick - firstTick + 1 }, (_, index) => (firstTick + index) * step);
  return { min, max, edgeStep, ticks: [min, ...interior, max] };
}

/** Fit the chart domain to round, evenly spaced ticks. */
export function fittedChartAxis(low: number, high: number, maxIntervals = 6) {
  const floorHigh = Math.max(high, low, 1e-6);
  const floorLow = Math.min(low, floorHigh);
  const span = Math.max(floorHigh - floorLow, floorHigh * 0.04, 1e-6);
  // Long-horizon charts that start near $0 should keep a true zero baseline.
  const baseline = floorLow > 0 && floorLow <= span * 0.12 ? 0 : floorLow;

  let best: { min: number; max: number; step: number; score: number } | null = null;
  for (const tickCount of [3, 4, 5]) {
    const rough = (floorHigh - baseline) / tickCount;
    const magnitude = 10 ** Math.floor(Math.log10(Math.max(rough, 1e-9)));
    for (const factor of [-1, 0, 1]) {
      const base = magnitude * 10 ** factor;
      for (const mult of NICE_STEP_MULTIPLIERS) {
        const step = mult * base;
        if (step <= 0) continue;
        const min = baseline === 0 ? 0 : Math.floor(baseline / step) * step;
        let max = Math.ceil(floorHigh / step) * step;
        // Keep a hair of headroom when the series lands exactly on a grid line.
        if (max <= floorHigh) max += step;
        if (max <= min) continue;
        const ticks = Math.round((max - min) / step);
        if (ticks < 3 || ticks > maxIntervals) continue;
        const waste = (max - floorHigh) / (max - min);
        const score = waste * 12 + Math.abs(ticks - 4) * 0.1;
        if (!best || score < best.score) best = { min, max, step, score };
      }
    }
  }

  if (best) return { min: best.min, max: best.max, step: best.step };

  const fallbackStep = Math.max(1, 10 ** Math.floor(Math.log10(span)));
  const min = baseline === 0 ? 0 : Math.floor(baseline / fallbackStep) * fallbackStep;
  let max = Math.ceil(floorHigh / fallbackStep) * fallbackStep;
  if (max <= floorHigh) max += fallbackStep;
  return { min, max, step: fallbackStep };
}
