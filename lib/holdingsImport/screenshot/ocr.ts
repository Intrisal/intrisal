import { createWorker, PSM, type Worker } from "tesseract.js";
import { detectScreenshotBroker } from "../brokerLayouts";
import { preprocessScreenshot } from "./preprocess";
import { extractHoldingsFromOcrText, type OcrExtractedRow } from "./extractRows";
import {
  extractHoldingsFromAlignedOcrText,
  extractHoldingsFromOcrLayout,
  mergeOcrRows,
  type OcrWord,
} from "./layout";

export type ScreenshotOcrProgress = {
  status: string;
  progress: number;
};

export type ScreenshotOcrResult = {
  text: string;
  rows: OcrExtractedRow[];
  brokerId: string;
  brokerName: string;
};

let workerPromise: Promise<Worker> | null = null;
let progressSink: ((update: ScreenshotOcrProgress) => void) | null = null;

async function getWorker(onProgress?: (update: ScreenshotOcrProgress) => void) {
  progressSink = onProgress ?? null;
  if (!workerPromise) {
    workerPromise = createWorker("eng", 1, {
      logger: message => {
        if (!progressSink) return;
        if (message.status === "recognizing text") {
          progressSink({ status: "Reading text", progress: message.progress ?? 0 });
        } else {
          progressSink({ status: message.status, progress: message.progress ?? 0 });
        }
      },
    });
  }
  return workerPromise;
}

/** Load the on-device OCR worker before the user picks a screenshot. */
export function warmHoldingsOcr() {
  void getWorker().catch(() => {
    workerPromise = null;
  });
}

function collectWords(page: { blocks?: Array<{
  paragraphs?: Array<{
    lines?: Array<{
      words?: Array<{ text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } }>;
    }>;
  }>;
}> | null }): OcrWord[] {
  const words: OcrWord[] = [];
  for (const block of page.blocks ?? []) {
    for (const paragraph of block.paragraphs ?? []) {
      for (const line of paragraph.lines ?? []) {
        for (const word of line.words ?? []) {
          const text = word.text?.trim();
          if (!text) continue;
          words.push({
            text,
            confidence: word.confidence ?? 0,
            x0: word.bbox.x0,
            y0: word.bbox.y0,
            x1: word.bbox.x1,
            y1: word.bbox.y1,
          });
        }
      }
    }
  }
  return words;
}

/** Run client-side OCR on a holdings screenshot. Never uploads the image. */
export async function recognizeHoldingsScreenshot(
  file: Blob,
  options?: {
    defaultAccount?: string;
    onProgress?: (update: ScreenshotOcrProgress) => void;
  },
): Promise<ScreenshotOcrResult> {
  if (file.size > 15 * 1024 * 1024) {
    throw new Error("That image is too large. Use a screenshot under 15 MB.");
  }
  options?.onProgress?.({ status: "Preparing image", progress: 0.05 });
  const canvas = await preprocessScreenshot(file);
  options?.onProgress?.({ status: "Starting OCR", progress: 0.12 });

  const worker = await getWorker(options?.onProgress);
  await worker.setParameters({
    tessedit_pageseg_mode: PSM.AUTO,
    preserve_interword_spaces: "1",
  });
  const output = { text: true, blocks: true };
  const primary = await worker.recognize(canvas, undefined, output);
  let words = collectWords(primary.data);
  let text = primary.data.text.trim();

  const readRows = (nextWords: OcrWord[], nextText: string) => mergeOcrRows(
    mergeOcrRows(
      extractHoldingsFromOcrLayout(nextWords, { defaultAccount: options?.defaultAccount }),
      extractHoldingsFromAlignedOcrText(nextText, { defaultAccount: options?.defaultAccount }),
    ),
    extractHoldingsFromOcrText(nextText, { defaultAccount: options?.defaultAccount }),
  );

  let rows = readRows(words, text);

  if (rows.filter(row => row.shares > 0 && row.avgCost !== null).length < 1) {
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.SPARSE_TEXT,
      preserve_interword_spaces: "1",
    });
    const sparse = await worker.recognize(canvas, undefined, output);
    const sparseText = sparse.data.text.trim();
    text = [text, sparseText].filter(Boolean).join("\n");
    words = [...words, ...collectWords(sparse.data)];
    rows = readRows(words, text);
  }

  if (!text.trim()) {
    throw new Error("No text could be read from that screenshot. Try a sharper, full-width crop.");
  }
  if (!rows.length) {
    throw new Error("No covered tickers were found in that screenshot. Check the crop or use a CSV export.");
  }

  const broker = detectScreenshotBroker(text);
  options?.onProgress?.({ status: "Done", progress: 1 });
  return { text, rows, brokerId: broker.id, brokerName: broker.name };
}
