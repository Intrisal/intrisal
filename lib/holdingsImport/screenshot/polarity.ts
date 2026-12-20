/** Pure screenshot polarity helpers. Safe to unit-test without a canvas. */

export function median(values: number[]) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/** True when a holdings screenshot is dark-mode: light text on a dark page. */
export function screenshotLooksDark(samples: number[]) {
  if (!samples.length) return false;
  const mid = median(samples);
  const dark = samples.filter(value => value < 128).length;
  return mid < 118 || dark / samples.length > 0.55;
}

/** Invert an 8-bit grayscale sample. */
export function invertGray(value: number) {
  return 255 - Math.max(0, Math.min(255, value));
}

/** Otsu threshold for a 256-bin grayscale histogram. */
export function otsuThreshold(histogram: number[]) {
  const total = histogram.reduce((sum, count) => sum + count, 0);
  if (!total) return 128;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * (histogram[i] ?? 0);
  let sumB = 0;
  let weightB = 0;
  let best = 0;
  let threshold = 128;
  for (let i = 0; i < 256; i++) {
    weightB += histogram[i] ?? 0;
    if (!weightB) continue;
    const weightF = total - weightB;
    if (!weightF) break;
    sumB += i * (histogram[i] ?? 0);
    const meanB = sumB / weightB;
    const meanF = (sum - sumB) / weightF;
    const between = weightB * weightF * (meanB - meanF) ** 2;
    if (between > best) {
      best = between;
      threshold = i;
    }
  }
  return threshold;
}
