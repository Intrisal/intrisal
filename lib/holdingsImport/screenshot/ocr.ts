import { createWorker, PSM, type Worker } from "tesseract.js";
import { detectScreenshotBroker } from "../brokerLayouts";
import { isCoveredHoldingTicker } from "../coveredTickers";
import { preprocessScreenshot } from "./preprocess";
import { bandsFromCanvas, labeledShareMentions, type HoldingBand } from "./regions";
import { extractHoldingsFromOcrText, type OcrExtractedRow } from "./extractRows";
import { averageCostSupported, holdingNumbersAgree, holdingsNumbersIn } from "./reconcile";
import { matchCoveredTicker } from "./matchTicker";
import { matchCoveredCompanyName } from "./names";
import {
  extractHoldingsFromAlignedOcrText,
  extractHoldingsFromColumnOcrText,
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

function readRows(words: OcrWord[], text: string, defaultAccount?: string) {
  return mergeOcrRows(
    mergeOcrRows(
      extractHoldingsFromOcrLayout(words, { defaultAccount }),
      extractHoldingsFromAlignedOcrText(text, { defaultAccount }),
    ),
    mergeOcrRows(
      extractHoldingsFromColumnOcrText(text, { defaultAccount }),
      extractHoldingsFromOcrText(text, { defaultAccount }),
    ),
  ).filter(row => isCoveredHoldingTicker(row.ticker)
    && !/Option rows|Short positions/.test(row.warnings.join(" ")))
    .map(row => {
      if (row.avgCost === null || row.warnings.some(warning => warning.includes("calculated from labeled book"))) return row;
      if (averageCostSupported(row.avgCost, row.ocrSource)) return row;
      return { ...row, avgCost: null };
    });
}

function tickersMentioned(text: string) {
  const found = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const name = matchCoveredCompanyName(line);
    if (name) found.add(name.ticker);
    for (const token of line.split(/\s+/)) {
      const match = matchCoveredTicker(token);
      if (match) found.add(match.ticker);
    }
  }
  return found;
}

function coveredRow(row: OcrExtractedRow) {
  return isCoveredHoldingTicker(row.ticker)
    && !/Option rows|Short positions/.test(row.warnings.join(" "));
}

function sharesSupported(row: OcrExtractedRow) {
  if (!(row.shares > 0)) return false;
  return holdingsNumbersIn(row.ocrSource).some(value => {
    if (Math.abs(value - row.shares) < 0.001) return true;
    // A dropped decimal can turn 12.5 into 125. Do not treat 30 as 0.3 shares.
    if (row.shares < 1) return false;
    return Math.abs(value / 10 - row.shares) < 0.001
      || Math.abs(value / 100 - row.shares) < 0.001
      || Math.abs(value / 1000 - row.shares) < 0.001;
  });
}

function rowScore(row: OcrExtractedRow) {
  const sharesAreValue = Boolean(row.marketValue && row.shares > 0 && Math.abs(row.shares - row.marketValue) / row.marketValue < 0.02);
  return (row.confidence === "high" ? 3 : row.confidence === "medium" ? 2 : 1)
    + (row.shares > 0 ? 4 : 0)
    + (row.avgCost !== null ? 6 : 0)
    + (holdingNumbersAgree(row) ? 8 : 0)
    + (sharesSupported(row) ? 10 : 0)
    + (/\b\d[\d,]*(?:\.\d+)?\s*shares?\b/i.test(row.ocrSource) ? 8 : 0)
    - (sharesAreValue ? 20 : 0);
}

/** Keep the reading whose quantity and average cost agree with the rest of the row. */
function voteRows(current: OcrExtractedRow[], incoming: OcrExtractedRow[]) {
  const next = current.filter(coveredRow);
  for (const row of incoming.filter(coveredRow)) {
    const index = next.findIndex(item => item.ticker === row.ticker && item.account === row.account);
    if (index < 0) next.push(row);
    else if (sharesSupported(next[index]) && !sharesSupported(row) && next[index].shares >= 1 && row.shares < 1) continue;
    else if (rowScore(row) > rowScore(next[index])) next[index] = row;
    else if (rowScore(row) === rowScore(next[index]) && next[index].avgCost === null && row.avgCost !== null) {
      next[index] = { ...next[index], avgCost: row.avgCost };
    }
  }
  return next;
}

function screenshotShowsAverage(text: string) {
  return /\b(avg|average|cost\s*\/\s*unit|book value)\b/i.test(text);
}

function rowLooksWeak(row: OcrExtractedRow, text = "") {
  if (row.shares <= 0) return true;
  if (row.marketValue && Math.abs(row.shares - row.marketValue) / row.marketValue < 0.02) return true;
  if (row.marketPrice && row.marketValue && !holdingNumbersAgree(row)) return true;
  if (row.avgCost === null && screenshotShowsAverage(text || row.ocrSource)) return true;
  return false;
}

function missingCoveredHoldings(rows: OcrExtractedRow[], text: string, shareMentions: number) {
  const have = new Set(rows.filter(row => row.shares > 0).map(row => row.ticker));
  for (const ticker of tickersMentioned(text)) {
    if (!have.has(ticker)) return true;
  }
  if (shareMentions > have.size) return true;
  return rows.length < 1 || rows.some(row => rowLooksWeak(row, text));
}

function usableRows(rows: OcrExtractedRow[]) {
  return rows.filter(row => {
    if (row.shares > 0) return true;
    if (row.ticker.length === 1) return false;
    if (/\b(qty|quantity|mkt value|avg price|symbol|positions)\b/i.test(row.ocrSource)) return false;
    const lead = row.ocrSource.trim().split(/\s+/)[0] ?? "";
    return lead === row.ticker;
  });
}

function bandContainsTicker(words: OcrWord[], band: HoldingBand) {
  return words.some(word => {
    const y = (word.y0 + word.y1) / 2;
    return y >= band.y0 - 4 && y <= band.y1 + 4 && Boolean(matchCoveredTicker(word.text) || matchCoveredCompanyName(word.text));
  });
}

function bandNeedsReread(words: OcrWord[], band: HoldingBand, rows: OcrExtractedRow[]) {
  if (!bandContainsTicker(words, band)) return true;
  const tickers = new Set<string>();
  for (const word of words) {
    const y = (word.y0 + word.y1) / 2;
    if (y < band.y0 - 4 || y > band.y1 + 4) continue;
    const match = matchCoveredTicker(word.text);
    if (match) tickers.add(match.ticker);
  }
  return rows.some(row => tickers.has(row.ticker) && rowLooksWeak(row, row.ocrSource));
}

async function recognizeCanvas(
  worker: Worker,
  canvas: HTMLCanvasElement,
  modes: PSM[],
  defaultAccount: string | undefined,
  onProgress: ((update: ScreenshotOcrProgress) => void) | undefined,
  progressBase: number,
) {
  const output = { text: true, blocks: true };
  let words: OcrWord[] = [];
  let text = "";
  let rows: OcrExtractedRow[] = [];
  let shareMentions = 0;
  for (let index = 0; index < modes.length; index++) {
    await worker.setParameters({
      tessedit_pageseg_mode: modes[index],
      preserve_interword_spaces: "1",
      user_defined_dpi: "300",
    });
    const page = await worker.recognize(canvas, undefined, output);
    const pageText = page.data.text.trim();
    const pageWords = collectWords(page.data);
    const pageRows = readRows(pageWords, pageText, defaultAccount);
    text = [text, pageText].filter(Boolean).join("\n");
    if (!words.length) words = pageWords;
    rows = voteRows(rows, pageRows);
    shareMentions = Math.max(shareMentions, labeledShareMentions(pageText));
    onProgress?.({ status: "Reading holdings", progress: progressBase + index * 0.08 });
    if (!missingCoveredHoldings(rows, text, shareMentions)) break;
  }
  return { words, text, rows, shareMentions };
}

function cropBand(canvas: HTMLCanvasElement, band: HoldingBand) {
  const pad = 12;
  const top = Math.max(0, band.y0 - pad);
  const height = Math.min(canvas.height - top, band.y1 - band.y0 + 1 + pad * 2);
  const scale = height < 90 ? 2 : 1;
  const crop = document.createElement("canvas");
  crop.width = Math.max(1, Math.round(canvas.width * scale));
  crop.height = Math.max(1, Math.round(height * scale));
  const ctx = crop.getContext("2d");
  if (!ctx) return canvas;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(canvas, 0, top, canvas.width, height, 0, 0, crop.width, crop.height);
  return crop;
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
  const output = { text: true, blocks: true };
  const modes = [PSM.SINGLE_BLOCK, PSM.SPARSE_TEXT, PSM.AUTO, PSM.SINGLE_COLUMN];
  let reading = await recognizeCanvas(worker, canvas, modes, options?.defaultAccount, options?.onProgress, 0.22);
  let words = reading.words;
  let text = reading.text;
  let rows = reading.rows;
  let shareMentions = reading.shareMentions;

  // A compressed table can lose a leading digit at the first scale. Re-read a wider copy and keep the better row.
  if (missingCoveredHoldings(rows, text, shareMentions)) {
    const sharper = await preprocessScreenshot(file, { minWidth: 2400 });
    if (sharper.width > canvas.width * 1.2) {
      const extra = await recognizeCanvas(worker, sharper, [PSM.SINGLE_BLOCK, PSM.SPARSE_TEXT], options?.defaultAccount, options?.onProgress, 0.52);
      text = [text, extra.text].filter(Boolean).join("\n");
      rows = voteRows(rows, extra.rows);
      shareMentions = Math.max(shareMentions, extra.shareMentions);
      if (extra.words.length) {
        canvas.width = sharper.width;
        canvas.height = sharper.height;
        const ctx = canvas.getContext("2d");
        ctx?.drawImage(sharper, 0, 0);
        words = extra.words;
      }
    }
  }

  const bands = bandsFromCanvas(canvas).filter(band => bandNeedsReread(words, band, rows)).slice(0, 40);
  for (let index = 0; index < bands.length; index++) {
    const crop = cropBand(canvas, bands[index]);
    for (const mode of [PSM.SINGLE_BLOCK, PSM.SPARSE_TEXT]) {
      await worker.setParameters({
        tessedit_pageseg_mode: mode,
        preserve_interword_spaces: "1",
        user_defined_dpi: "300",
      });
      const page = await worker.recognize(crop, undefined, output);
      const pageText = page.data.text.trim();
      if (!pageText) continue;
      text = [text, pageText].filter(Boolean).join("\n");
      const before = rows.map(row => `${row.ticker}:${row.shares}:${row.avgCost}`).join("|");
      rows = voteRows(rows, readRows(collectWords(page.data), pageText, options?.defaultAccount));
      shareMentions = Math.max(shareMentions, labeledShareMentions(pageText));
      const after = rows.map(row => `${row.ticker}:${row.shares}:${row.avgCost}`).join("|");
      if (after !== before || tickersMentioned(pageText).size > 0) break;
    }
    options?.onProgress?.({ status: "Reading holdings", progress: 0.72 + (index + 1) / Math.max(bands.length, 1) * 0.24 });
  }

  if (!text.trim()) {
    throw new Error("No text could be read from that screenshot. Try a sharper, full-width crop.");
  }
  if (!rows.length) {
    throw new Error("No covered tickers were found in that screenshot. Check the crop or use a CSV export.");
  }

  const kept = usableRows(rows);
  if (!kept.length) {
    throw new Error("No covered tickers were found in that screenshot. Check the crop or use a CSV export.");
  }

  const broker = detectScreenshotBroker(text);
  options?.onProgress?.({ status: "Done", progress: 1 });
  return { text, rows: kept, brokerId: broker.id, brokerName: broker.name };
}
