/** Split a holdings screenshot into text bands so a missed ticker can be read again. */

export type HoldingBand = {
  y0: number;
  y1: number;
};

function median(values: number[]) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/** Group ink rows into holding cards or table rows. */
export function bandsFromInk(ink: number[], minInk = 6): HoldingBand[] {
  const runs: HoldingBand[] = [];
  let start = -1;
  for (let y = 0; y < ink.length; y++) {
    const on = (ink[y] ?? 0) >= minInk;
    if (on && start < 0) start = y;
    if ((!on || y === ink.length - 1) && start >= 0) {
      const end = on && y === ink.length - 1 ? y : y - 1;
      if (end >= start) runs.push({ y0: start, y1: end });
      start = -1;
    }
  }
  if (!runs.length) return [];

  const mergeGap = Math.max(16, Math.round(median(runs.map(run => run.y1 - run.y0 + 1)) * 1.35));
  const bands: HoldingBand[] = [];
  for (const run of runs) {
    const prev = bands[bands.length - 1];
    if (prev && run.y0 - prev.y1 - 1 <= mergeGap) prev.y1 = run.y1;
    else bands.push({ ...run });
  }
  return bands.filter(band => band.y1 - band.y0 + 1 >= 8);
}

/** Labeled share counts visible in OCR text. Count each line once. */
export function labeledShareMentions(text: string) {
  let count = 0;
  for (const line of text.split(/\r?\n/)) {
    if (/\b\d[\d,]*(?:\.\d+)?\s*(?:shares?|shs|units)\b/i.test(line) || /\b(?:shares?|qty|quantity|units)\s*[:\-]?\s*\d/i.test(line)) {
      count += 1;
    }
  }
  return count;
}

/** Read ink bands from a preprocessed holdings canvas. Browser-only. */
export function bandsFromCanvas(canvas: HTMLCanvasElement): HoldingBand[] {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return [];
  const { width, height } = canvas;
  const data = ctx.getImageData(0, 0, width, height).data;
  const ink = new Array<number>(height).fill(0);
  for (let y = 0; y < height; y++) {
    let count = 0;
    const row = y * width * 4;
    for (let x = 0; x < width; x++) {
      if (data[row + x * 4] < 190) count += 1;
    }
    ink[y] = count;
  }
  return bandsFromInk(ink, Math.max(6, Math.round(width * 0.004)));
}
