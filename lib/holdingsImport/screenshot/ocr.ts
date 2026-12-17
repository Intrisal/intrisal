import { createWorker, PSM, type Worker } from "tesseract.js";
import { preprocessScreenshot } from "./preprocess";
import { extractHoldingsFromOcrText, type OcrExtractedRow } from "./extractRows";

export type ScreenshotOcrProgress = {
  status: string;
  progress: number;
};

export type ScreenshotOcrResult = {
  text: string;
  rows: OcrExtractedRow[];
};

let workerPromise: Promise<Worker> | null = null;

async function getWorker(onProgress?: (update: ScreenshotOcrProgress) => void) {
  if (!workerPromise) {
    workerPromise = createWorker("eng", 1, {
      logger: message => {
        if (!onProgress) return;
        if (message.status === "recognizing text") {
          onProgress({ status: "Reading text", progress: message.progress ?? 0 });
        } else {
          onProgress({ status: message.status, progress: message.progress ?? 0 });
        }
      },
    });
  }
  return workerPromise;
}

/** Run client-side OCR on a holdings screenshot. Never uploads the image. */
export async function recognizeHoldingsScreenshot(
  file: Blob,
  options?: {
    defaultAccount?: string;
    onProgress?: (update: ScreenshotOcrProgress) => void;
  },
): Promise<ScreenshotOcrResult> {
  options?.onProgress?.({ status: "Preparing image", progress: 0.05 });
  const canvas = await preprocessScreenshot(file);
  options?.onProgress?.({ status: "Starting OCR", progress: 0.12 });

  const worker = await getWorker(options?.onProgress);
  // Sparse text + assume a block of text — run once with auto page segmentation.
  await worker.setParameters({
    tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
    preserve_interword_spaces: "1",
  });
  const primary = await worker.recognize(canvas);

  // Second pass with sparse text helps some broker layouts.
  await worker.setParameters({
    tessedit_pageseg_mode: PSM.SPARSE_TEXT,
    preserve_interword_spaces: "1",
  });
  const sparse = await worker.recognize(canvas);

  const text = [primary.data.text, sparse.data.text]
    .map(t => t.trim())
    .filter(Boolean)
    .join("\n");

  if (!text.trim()) {
    throw new Error("No text could be read from that screenshot. Try a sharper, full-width crop.");
  }

  const rows = extractHoldingsFromOcrText(text, { defaultAccount: options?.defaultAccount });
  if (!rows.length) {
    throw new Error("No covered tickers were found in that screenshot. Check the crop or use a CSV export.");
  }

  options?.onProgress?.({ status: "Done", progress: 1 });
  return { text, rows };
}
