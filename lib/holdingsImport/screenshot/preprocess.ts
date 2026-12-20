import { invertGray, otsuThreshold, screenshotLooksDark } from "./polarity";

function grayAt(data: Uint8ClampedArray, index: number) {
  return 0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2];
}

/** Upscale, normalize light or dark screenshots, and stretch contrast for OCR. Browser-only. */
export async function preprocessScreenshot(file: Blob): Promise<HTMLCanvasElement> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Could not open that image. Save the screenshot as PNG or JPEG and try again.");
  }
  try {
    const longest = Math.max(bitmap.width, bitmap.height);
    let scale = bitmap.width < 1400 ? 2 : bitmap.width < 2200 ? 1.5 : 1;
    if (longest * scale > 2800) scale = 2800 / longest;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Could not prepare the screenshot for OCR.");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, width, height);

    const image = ctx.getImageData(0, 0, width, height);
    const data = image.data;
    const samples: number[] = [];
    const step = Math.max(4, Math.floor(data.length / 4 / 4000) * 4);
    for (let i = 0; i < data.length; i += step) samples.push(grayAt(data, i));
    const dark = screenshotLooksDark(samples);

    let min = 255;
    let max = 0;
    const histogram = Array.from({ length: 256 }, () => 0);
    for (let i = 0; i < data.length; i += 4) {
      let gray = grayAt(data, i);
      if (dark) gray = invertGray(gray);
      if (gray < min) min = gray;
      if (gray > max) max = gray;
      histogram[Math.max(0, Math.min(255, Math.round(gray)))] += 1;
    }
    const span = Math.max(1, max - min);
    const threshold = otsuThreshold(histogram);
    const lowContrast = span < 90;

    for (let i = 0; i < data.length; i += 4) {
      let gray = grayAt(data, i);
      if (dark) gray = invertGray(gray);
      let value = ((gray - min) / span) * 255;
      value = value < 140 ? value * 0.85 : Math.min(255, value * 1.08);
      if (lowContrast) value = value < threshold ? Math.max(0, value * 0.72) : Math.min(255, value * 1.05);
      const v = Math.max(0, Math.min(255, Math.round(value)));
      data[i] = data[i + 1] = data[i + 2] = v;
    }
    ctx.putImageData(image, 0, 0);
    return canvas;
  } finally {
    bitmap.close();
  }
}
