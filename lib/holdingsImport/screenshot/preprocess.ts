import { invertGray, screenshotLooksDark } from "./polarity";

function grayAt(data: Uint8ClampedArray, index: number) {
  return 0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2];
}

function percentile(sorted: number[], fraction: number) {
  if (!sorted.length) return 0;
  const index = Math.max(0, Math.min(sorted.length - 1, Math.round((sorted.length - 1) * fraction)));
  return sorted[index] ?? 0;
}

function drawScaled(bitmap: ImageBitmap, width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Could not prepare the screenshot for OCR.");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  // Step up in doubles so small table text keeps its digit shapes.
  let source: CanvasImageSource = bitmap;
  let sourceWidth = bitmap.width;
  let sourceHeight = bitmap.height;
  while (sourceWidth * 2 < width && sourceHeight * 2 < height) {
    const step = document.createElement("canvas");
    step.width = sourceWidth * 2;
    step.height = sourceHeight * 2;
    const stepCtx = step.getContext("2d");
    if (!stepCtx) break;
    stepCtx.imageSmoothingEnabled = true;
    stepCtx.imageSmoothingQuality = "high";
    stepCtx.drawImage(source, 0, 0, step.width, step.height);
    source = step;
    sourceWidth = step.width;
    sourceHeight = step.height;
  }
  ctx.drawImage(source, 0, 0, width, height);
  return canvas;
}

/** Upscale small holdings text, normalize light or dark screens, and keep decimals readable. Browser-only. */
export async function preprocessScreenshot(file: Blob, options?: { minWidth?: number }): Promise<HTMLCanvasElement> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Could not open that image. Save the screenshot as PNG or JPEG and try again.");
  }
  try {
    const longest = Math.max(bitmap.width, bitmap.height);
    let scale = bitmap.width < 1400 ? 2 : bitmap.width < 2200 ? 1.5 : 1;
    if (options?.minWidth && bitmap.width < options.minWidth) scale = Math.max(scale, options.minWidth / bitmap.width);
    if (longest * scale > 3200) scale = 3200 / longest;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = drawScaled(bitmap, width, height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Could not prepare the screenshot for OCR.");

    const image = ctx.getImageData(0, 0, width, height);
    const data = image.data;
    const samples: number[] = [];
    const step = Math.max(4, Math.floor(data.length / 4 / 4000) * 4);
    for (let i = 0; i < data.length; i += step) samples.push(grayAt(data, i));
    const dark = screenshotLooksDark(samples);

    const grays: number[] = [];
    for (let i = 0; i < data.length; i += 4) {
      let gray = grayAt(data, i);
      if (dark) gray = invertGray(gray);
      grays.push(gray);
    }
    const ordered = [...grays].sort((a, b) => a - b);
    const low = percentile(ordered, 0.01);
    const high = percentile(ordered, 0.99);
    const span = Math.max(1, high - low);

    for (let i = 0, pixel = 0; i < data.length; i += 4, pixel++) {
      const stretched = ((grays[pixel] - low) / span) * 255;
      const value = Math.max(0, Math.min(255, Math.round(stretched)));
      data[i] = data[i + 1] = data[i + 2] = value;
    }
    ctx.putImageData(image, 0, 0);
    return canvas;
  } finally {
    bitmap.close();
  }
}
