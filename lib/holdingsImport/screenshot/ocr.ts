import { createWorker, PSM, type Worker } from "tesseract.js";
import { detectScreenshotBroker } from "../brokerLayouts";
import { holdingSymbol, isReviewOnlyHolding, UNRECOGNIZABLE_HOLDING } from "../availability";
import { isCoveredHoldingTicker } from "../coveredTickers";
import { preprocessScreenshot } from "./preprocess";
import { bandsFromCanvas, labeledShareMentions, type HoldingBand } from "./regions";
import { accountFromHoldingsText, extractHoldingsFromOcrText, joinBrokenHoldingLines, positionFromBrokerLine, type OcrExtractedRow } from "./extractRows";
import { averageCostFromAllTimeReturn, averageCostFromMarketAndReturn, averageCostSupported, bestAllTimeReturn, holdingNumbersAgree, holdingsNumbersIn, marketValueBeforeAllTimeReturn, recoverSharesFromPriceValue, screenshotShowsAllTimeReturn } from "./reconcile";
import { matchCoveredTicker, matchHoldingSymbol, matchOcrHoldingSymbol } from "./matchTicker";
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
  ).filter(row => reviewableRow(row)
    && !/Option rows|Short positions/.test(row.warnings.join(" "))
    && !shortPositionInText(row.ticker, text))
    .map(row => {
      const quoteCopiedAsValue = Boolean(row.marketPrice && row.marketValue && row.shares > 1.05
        && Math.abs(row.marketValue - row.marketPrice) / row.marketPrice < 0.03);
      const marketValue = quoteCopiedAsValue ? null : row.marketValue;
      const shares = row.marketPrice && marketValue
        ? recoverSharesFromPriceValue(row.shares, row.marketPrice, marketValue) ?? row.shares
        : row.shares;
      const calculated = row.warnings.some(warning => warning.includes("calculated from labeled book") || warning.includes("calculated from total value and all-time return"));
      const labeledCost = /\b(avg|average|cost|book)\b/i.test(`${text} ${row.ocrSource}`);
      const keptAverage = row.avgCost !== null && (calculated || (labeledCost && averageCostSupported(row.avgCost, row.ocrSource)))
        ? row.avgCost
        : null;
      const lineValue = screenshotShowsAllTimeReturn(text)
        ? holdingLinesForReturn(row.ticker, row.account, shares, text, marketValue).map(marketValueBeforeAllTimeReturn).find(value => value && (!marketValue || Math.abs(value - marketValue) / Math.max(value, 1) > 0.08))
        : null;
      const repairedValue = lineValue ?? marketValue;
      const avgCost = keptAverage ?? averageFromScreenshotReturn(row.ticker, row.account, shares, row.marketPrice, repairedValue, text);
      return { ...row, shares, avgCost, marketValue: repairedValue };
    });
}

function tickersMentioned(text: string) {
  const found = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const name = matchCoveredCompanyName(line);
    if (name) found.add(name.ticker);
    for (const token of line.split(/\s+/)) {
    const match = matchOcrHoldingSymbol(token, line);
    if (match) found.add(match.ticker);
    }
  }
  return found;
}

/** Fill average price from the holding line's total value and all-time return. */
function holdingLinesForReturn(ticker: string, account: string, shares: number, text: string, marketValue: number | null = null) {
  const lines = joinBrokenHoldingLines(text).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  return lines.filter(line => {
    const named = tickerOnLine(line) === ticker || matchCoveredCompanyName(line)?.ticker === ticker;
    if (!named) return false;
    const lineAccount = accountFromHoldingsText(line);
    if (lineAccount) return account === "Default" || lineAccount === account;
    const sameShares = holdingsNumbersIn(line).some(value => Math.abs(value - shares) / Math.max(shares, 1e-6) < 0.02) || line.includes(String(shares));
    const lineValue = marketValueBeforeAllTimeReturn(line);
    const sameValue = Boolean(marketValue && marketValue > 0 && lineValue && Math.abs(lineValue - marketValue) / marketValue < 0.02);
    return sameShares || sameValue;
  });
}

function averageFromScreenshotReturn(
  ticker: string,
  account: string,
  shares: number,
  marketPrice: number | null,
  marketValue: number | null,
  text: string,
  loss = false,
) {
  if (!screenshotShowsAllTimeReturn(text) || !(shares > 0)) return null;
  const lines = holdingLinesForReturn(ticker, account, shares, text, marketValue);
  if (!lines.length) return null;
  const lineValue = lines.map(marketValueBeforeAllTimeReturn).find(value => value && value > 0) ?? null;
  const value = lineValue ?? marketValue;
  if (!value) return null;
  const parsed = bestAllTimeReturn(lines, value);
  const amount = parsed.amount === null ? null : (loss ? -Math.abs(parsed.amount) : parsed.amount);
  const percent = parsed.percent === null ? null : (loss ? -Math.abs(parsed.percent) : parsed.percent);
  if (amount === null && percent === null) return averageCostFromAllTimeReturn(shares, marketPrice, value, lines[0]);
  return averageCostFromMarketAndReturn(shares, value, amount, percent, null);
}

/** Losses on a holdings table are red. OCR often drops the minus, so the row color keeps the sign. */
async function allTimeLossRows(file: Blob, rows: OcrExtractedRow[], words: OcrWord[], canvas: HTMLCanvasElement) {
  const losses = new Set<string>();
  if (!rows.length || !words.length || !canvas.height) return losses;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return losses;
  }
  try {
    const color = document.createElement("canvas");
    color.width = bitmap.width;
    color.height = bitmap.height;
    const ctx = color.getContext("2d", { willReadFrequently: true });
    if (!ctx) return losses;
    ctx.drawImage(bitmap, 0, 0);
    const image = ctx.getImageData(0, 0, color.width, color.height).data;
    for (const row of rows) {
      const tickerWords = words.filter(word => matchCoveredTicker(word.text)?.ticker === row.ticker || matchCoveredCompanyName(word.text)?.ticker === row.ticker);
      const word = tickerWords.find(item => {
        const y = (item.y0 + item.y1) / 2;
        return words.some(other => {
          const otherY = (other.y0 + other.y1) / 2;
          return Math.abs(otherY - y) < 18 && accountFromHoldingsText(other.text) === row.account;
        });
      }) ?? tickerWords[0];
      if (!word) continue;
      const yRatio = ((word.y0 + word.y1) / 2) / canvas.height;
      const y = Math.round(yRatio * color.height);
      const band = Math.max(3, Math.round(color.height * 0.012));
      let red = 0;
      let green = 0;
      const x0 = Math.round(color.width * 0.86);
      for (let py = Math.max(0, y - band); py <= Math.min(color.height - 1, y + band); py++) {
        for (let px = x0; px < color.width; px++) {
          const i = (py * color.width + px) * 4;
          const r = image[i];
          const g = image[i + 1];
          const b = image[i + 2];
          if (r > g + 25 && r > b + 15 && r > 80) red += 1;
          else if (g > r + 25 && g > b + 10 && g > 80) green += 1;
        }
      }
      if (red > green * 1.4 && red > 8) losses.add(`${row.ticker}::${row.account}`);
    }
    return losses;
  } finally {
    bitmap.close();
  }
}

function sharesFromScreenshotText(ticker: string, account: string, text: string, expectedShares = 0) {
  const lines = joinBrokenHoldingLines(text).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  let fallback: number | null = null;
  let agreed: number | null = null;
  const positionVotes = new Map<number, number>();
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (tickerOnLine(line) !== ticker) continue;
    const lineAccount = accountFromHoldingsText(line);
    if (account !== "Default" && lineAccount && lineAccount !== account) continue;
    const position = positionFromBrokerLine(line);
    if (position && position > 0) {
      positionVotes.set(position, (positionVotes.get(position) ?? 0) + 1);
      continue;
    }
    const labeled = `${line} ${lines[index + 1] ?? ""}`.replace(/(\d),\.(?=\d{3}(?:\D|$))/g, "$1,").match(/(\d[\d,]*(?:\.\d+)?)\s*shares?\b/i);
    if (labeled) {
      const shares = Number(labeled[1].replace(/,/g, ""));
      if (!(expectedShares > 0) || Math.abs(shares - expectedShares) / Math.max(expectedShares, 1e-6) <= 0.08) return shares;
      continue;
    }
      const beforePrice = line.match(/(\d[\d,]*(?:\.\d+)?)\s+\$?\s*\d/);
    if (beforePrice) {
      const raw = Number(beforePrice[1].replace(/,/g, ""));
      const dollarMarked = [...line.matchAll(/\$\s*(\d[\d,]*(?:\.\d+)?)/g)].map(match => Number(match[1].replace(/,/g, "")));
      const dollars = dollarMarked.length ? dollarMarked : [...line.matchAll(/(\d[\d,]*\.\d+)/g)].map(match => Number(match[1].replace(/,/g, "")));
      const price = dollars.find(amount => amount > 1 && amount < 10000 && Math.abs(amount - raw) > 0.0001) ?? null;
      const value = dollars
        .filter(amount => price && amount > price * 1.2)
        .sort((a, b) => Math.abs(raw * (price ?? 0) - a) - Math.abs(raw * (price ?? 0) - b))[0] ?? null;
      const sameTickerPrice = [...text.matchAll(new RegExp(`\\b${ticker}\\b[^\\n]*`, "g"))]
        .flatMap(match => [...match[0].matchAll(/(\d+\.\d+)/g)].map(item => Number(item[1])))
        .find(candidate => value && candidate > 1 && Math.abs(raw * candidate - value) / value <= 0.02);
      const recovered = sameTickerPrice ? raw : (price && value ? recoverSharesFromPriceValue(raw, price, value) : raw);
      const looksLikePrice = Boolean(price && recovered && Math.abs(recovered - price) / price < 0.02);
      const agrees = Boolean(recovered && !looksLikePrice && ((price && value && Math.abs(recovered * price - value) / value <= 0.04) || sameTickerPrice));
      if (recovered && recovered > 0 && !looksLikePrice && (agrees || !price || !value)) {
        if (agrees && lineAccount && lineAccount === account) agreed = recovered;
        if (lineAccount && lineAccount === account && agreed === null) fallback = recovered;
        else if (account === "Default" && (!fallback || agrees)) fallback = recovered;
      }
    }
  }
  if (positionVotes.size) {
    return [...positionVotes.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
  }
  return agreed ?? fallback;
}

function tickerOnLine(line: string) {
  const tokens = line.trim().split(/\s+/).filter(token => /[A-Za-z0-9]/.test(token)).slice(0, 4);
  for (const token of tokens) {
    const match = matchOcrHoldingSymbol(token, line);
    if (match && match.ticker.length > 1) return match.ticker;
  }
  return null;
}

function rowSupportedByAccountLine(row: OcrExtractedRow, text: string) {
  if (row.account === "Default") return true;
  const lines = text.split(/\r?\n/);
  const accountLines = lines.filter(line => {
    return tickerOnLine(line) === row.ticker && accountFromHoldingsText(line) === row.account;
  });
  if (accountLines.length) return true;
  return !lines.some(line => {
    const account = accountFromHoldingsText(line);
    return tickerOnLine(line) === row.ticker && Boolean(account) && account !== row.account;
  });
}

function tickerLeadsALine(ticker: string, text: string) {
  return text.split(/\r?\n/).some(line => {
    const tokens = line.trim().split(/\s+/).filter(token => /[A-Za-z0-9]/.test(token));
    if (ticker.length === 1) {
      const lead = tokens.find(token => matchCoveredTicker(token) || /^[A-Za-z]$/.test(token));
      const laterTicker = tokens.slice(tokens.indexOf(lead ?? "") + 1, 4).some(token => (matchOcrHoldingSymbol(token, line)?.ticker.length ?? 0) > 1);
      return lead?.toUpperCase() === ticker && !laterTicker;
    }
    if (/\bshares?\b/i.test(line) && !/\$/.test(line)) return false;
    if (tokens.slice(0, 3).some(token => matchOcrHoldingSymbol(token, line)?.ticker === ticker || token.toUpperCase() === ticker)) return true;
    return matchCoveredCompanyName(line)?.ticker === ticker;
  });
}

function shortPositionInText(ticker: string, text: string) {
  return text.split(/\r?\n/).some(line => {
    if (tickerOnLine(line) !== ticker) return false;
    const position = positionFromBrokerLine(line);
    return position !== null && position < 0;
  });
}

function reviewableRow(row: OcrExtractedRow) {
  return (isCoveredHoldingTicker(row.ticker) || isReviewOnlyHolding(row) || Boolean(holdingSymbol(row.ticker)) || row.warnings.includes(UNRECOGNIZABLE_HOLDING))
    && !/Option rows|Short positions/.test(row.warnings.join(" "));
}

function coveredRow(row: OcrExtractedRow) {
  return reviewableRow(row);
}

function shareTokenValue(token: string) {
  const cleaned = token.replace(/[,$]/g, "");
  if (!/^[+-]?\d[\d.]*(?:[KMB])?$/i.test(cleaned)) return null;
  const quantity = cleaned.replace(/[KMB]/i, "");
  const suffix = cleaned.slice(quantity.length).toUpperCase();
  const value = Number(quantity);
  if (!Number.isFinite(value)) return null;
  const scale = suffix === "K" ? 1000 : suffix === "M" ? 1_000_000 : suffix === "B" ? 1_000_000_000 : 1;
  return value * scale;
}

function sharesSupported(row: OcrExtractedRow) {
  if (!(row.shares > 0)) return false;
  return row.ocrSource.split(/\s+/).some(token => {
    const value = shareTokenValue(token);
    if (value === null) return false;
    if (Math.abs(value - row.shares) < 0.001) return true;
    // A dropped decimal can turn 12.5 into 125. Do not treat 30 as 0.3 shares.
    if (row.shares < 1) return false;
    return Math.abs(value / 10 - row.shares) < 0.001
      || Math.abs(value / 100 - row.shares) < 0.001
      || Math.abs(value / 1000 - row.shares) < 0.001;
  });
}

function valueLooksLikeQuote(row: OcrExtractedRow) {
  return Boolean(row.marketPrice && row.marketValue && row.shares > 1.05
    && Math.abs(row.marketValue - row.marketPrice) / row.marketPrice < 0.03);
}

function rowScore(row: OcrExtractedRow) {
  const sharesAreValue = Boolean(row.marketValue && row.shares > 0 && Math.abs(row.shares - row.marketValue) / row.marketValue < 0.02);
  const quoteValue = valueLooksLikeQuote(row);
  const marketValue = quoteValue ? null : row.marketValue;
  return (row.confidence === "high" ? 3 : row.confidence === "medium" ? 2 : 1)
    + (row.shares > 0 ? 4 : 0)
    + (row.avgCost !== null && (/\b(avg|average|cost|book)\b/i.test(row.ocrSource) || row.warnings.some(warning => warning.includes("calculated from"))) ? 6 : 0)
    + (!quoteValue && holdingNumbersAgree(row) ? 8 : 0)
    + (sharesSupported(row) ? 10 : 0)
    + (row.marketPrice && marketValue && Math.abs(row.shares * row.marketPrice - marketValue) / marketValue <= 0.03 ? 12 : 0)
    - (row.marketPrice && marketValue && Math.abs(row.shares * row.marketPrice - marketValue) / marketValue > 0.08 ? 14 : 0)
    + (/\b\d[\d,]*(?:\.\d+)?\s*shares?\b/i.test(row.ocrSource) ? 8 : 0)
    - (sharesAreValue ? 20 : 0);
}

/** Keep the reading whose quantity and average cost agree with the rest of the row. */
function voteRows(current: OcrExtractedRow[], incoming: OcrExtractedRow[]) {
  const next = current.filter(coveredRow);
  for (const row of incoming.filter(coveredRow)) {
    const index = next.findIndex(item => item.ticker === row.ticker && item.account === row.account
      && (item.ticker || item.line === row.line)
      && !(item.account === "Default" && item.shares > 0 && row.shares > 0
        && Math.abs(item.shares - row.shares) / Math.max(item.shares, row.shares) > 0.02));
    if (index < 0) next.push(row);
    else if (sharesSupported(next[index]) && !sharesSupported(row) && next[index].shares >= 1 && row.shares < 1) continue;
    else if (rowScore(row) > rowScore(next[index])) {
      next[index] = next[index].avgCost !== null && row.avgCost === null && Math.abs(next[index].shares - row.shares) / Math.max(row.shares, 1e-6) < 0.02
        ? { ...row, avgCost: next[index].avgCost, warnings: [...row.warnings, ...next[index].warnings.filter(warning => warning.includes("calculated from"))] }
        : row;
    }
    else if (next[index].avgCost === null && row.avgCost !== null && Math.abs(next[index].shares - row.shares) / Math.max(row.shares, 1e-6) < 0.02) {
      next[index] = { ...next[index], avgCost: row.avgCost, warnings: [...next[index].warnings, ...row.warnings.filter(warning => warning.includes("calculated from"))] };
    }
  }
  const accounted = new Set(next.filter(row => row.account !== "Default").map(row => row.ticker));
  const labeled = new Set(next.filter(row => /\b\d[\d,]*(?:\.\d+)?\s*shares?\b/i.test(row.ocrSource)).map(row => row.ticker));
  return next.filter(row => {
    if (row.account === "Default" && accounted.has(row.ticker)) return false;
    if (labeled.has(row.ticker) && !/\b\d[\d,]*(?:\.\d+)?\s*shares?\b/i.test(row.ocrSource) && row.shares >= 1) {
      const otherLot = next.some(other => other !== row && other.ticker === row.ticker
        && /\b\d[\d,]*(?:\.\d+)?\s*shares?\b/i.test(other.ocrSource)
        && Math.abs(other.shares - row.shares) / Math.max(row.shares, 1e-6) > 0.02);
      if (!otherLot) return false;
    }
    return true;
  });
}

function screenshotShowsAverage(text: string) {
  return /\b(avg|average|cost\s*\/\s*unit|book value)\b/i.test(text) || screenshotShowsAllTimeReturn(text);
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

function labeledShareCountsForTicker(ticker: string, text: string) {
  const lines = joinBrokenHoldingLines(text).split(/\r?\n/);
  const counts: number[] = [];
  for (let index = 0; index < lines.length; index++) {
    if (tickerOnLine(lines[index]) !== ticker && matchCoveredCompanyName(lines[index])?.ticker !== ticker) continue;
    const labeled = `${lines[index]} ${lines[index + 1] ?? ""}`
      .replace(/(\d),\.(?=\d{3}(?:\D|$))/g, "$1,")
      .replace(/\b(\d{1,3}),(\d{4,})\b/g, "$1.$2")
      .match(/(\d[\d,]*(?:\.\d+)?)\s*shares?\b/i);
    if (labeled) counts.push(Number(labeled[1].replace(/,/g, "")));
  }
  return counts;
}

function preferredLabeledShares(counts: number[]) {
  if (!counts.length) return null;
  const tally = new Map<number, number>();
  for (const count of counts) tally.set(count, (tally.get(count) ?? 0) + 1);
  return [...tally.entries()].sort((left, right) => right[1] - left[1] || right[0] - left[0])[0][0];
}

function sharesMatchLabeledText(row: OcrExtractedRow, text: string) {
  const counts = labeledShareCountsForTicker(row.ticker, text);
  if (!counts.length) return isCoveredHoldingTicker(row.ticker);
  return counts.some(count => Math.abs(count - row.shares) / Math.max(count, 1e-6) <= 0.02);
}

/** Two readings of one position share a market value. Keep the share count that was not truncated. */
function collapseSameValueLots(rows: OcrExtractedRow[]) {
  const kept: OcrExtractedRow[] = [];
  for (const row of rows) {
    const index = kept.findIndex(item => item.ticker === row.ticker
      && item.marketValue && row.marketValue
      && Math.abs(item.marketValue - row.marketValue) / Math.max(item.marketValue, row.marketValue) <= 0.01);
    if (index < 0) {
      kept.push(row);
      continue;
    }
    const current = kept[index];
    const fuller = String(Math.max(current.shares, row.shares)).endsWith(String(Math.min(current.shares, row.shares)))
      ? (current.shares >= row.shares ? current : row)
      : (current.avgCost !== null ? current : row);
    kept[index] = fuller;
  }
  return kept;
}

function usableRows(rows: OcrExtractedRow[]) {
  return rows.filter(row => {
    if (row.shares > 0) return true;
    if (row.warnings.includes(UNRECOGNIZABLE_HOLDING) && /\$\s*\d/.test(row.ocrSource)) return true;
    if (row.ticker.length === 1) return false;
    if (/\b(qty|quantity|mkt value|avg price|symbol|positions)\b/i.test(row.ocrSource)) return false;
    const lead = row.ocrSource.trim().split(/\s+/)[0] ?? "";
    return lead === row.ticker;
  });
}

function bandContainsTicker(words: OcrWord[], band: HoldingBand) {
  return words.some(word => {
    const y = (word.y0 + word.y1) / 2;
    return y >= band.y0 - 4 && y <= band.y1 + 4 && Boolean(matchCoveredTicker(word.text) || matchHoldingSymbol(word.text) || matchCoveredCompanyName(word.text) || /^[a-z]{3,6}$/.test(word.text.trim()));
  });
}

function bandNeedsReread(words: OcrWord[], band: HoldingBand, rows: OcrExtractedRow[]) {
  if (!bandContainsTicker(words, band)) return true;
  const tickers = new Set<string>();
  for (const word of words) {
    const y = (word.y0 + word.y1) / 2;
    if (y < band.y0 - 4 || y > band.y1 + 4) continue;
    const match = matchCoveredTicker(word.text) ?? matchHoldingSymbol(word.text) ?? matchOcrHoldingSymbol(word.text.toUpperCase());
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
  const scale = height < 180 ? 3 : 1;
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

  if (canvas.width > canvas.height * 1.8) {
    const plain = await preprocessScreenshot(file, { sharpen: false });
    const extra = await recognizeCanvas(worker, plain, [PSM.SINGLE_BLOCK, PSM.SPARSE_TEXT], options?.defaultAccount, options?.onProgress, 0.48);
    text = [text, extra.text].filter(Boolean).join("\n");
    rows = voteRows(rows, extra.rows);
    shareMentions = Math.max(shareMentions, extra.shareMentions);
  }

  if (rows.some(row => row.marketPrice && row.marketValue && Math.abs(row.shares * row.marketPrice - row.marketValue) / row.marketValue > 0.04)) {
    const binary = await preprocessScreenshot(file, { minWidth: 2400, binary: true });
    const extra = await recognizeCanvas(worker, binary, [PSM.SINGLE_BLOCK, PSM.SPARSE_TEXT], options?.defaultAccount, options?.onProgress, 0.62);
    text = [text, extra.text].filter(Boolean).join("\n");
    rows = voteRows(rows, extra.rows);
    shareMentions = Math.max(shareMentions, extra.shareMentions);
  }

  const bands = bandsFromCanvas(canvas).filter(band => bandNeedsReread(words, band, rows)).slice(0, 40);
  for (let index = 0; index < bands.length; index++) {
    const crop = cropBand(canvas, bands[index]);
    for (const mode of [PSM.SINGLE_LINE, PSM.SINGLE_BLOCK, PSM.SPARSE_TEXT]) {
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
    throw new Error("No holdings were found in that screenshot. Check the crop or use a CSV export.");
  }

  const lossRows = await allTimeLossRows(file, usableRows(rows), words, canvas);
  const corrected = usableRows(rows).map(row => {
    const matchedLine = holdingLinesForReturn(row.ticker, row.account, row.shares, text, row.marketValue)[0] ?? "";
    const labeledOnLine = matchedLine.replace(/(\d),\.(?=\d{3}(?:\D|$))/g, "$1,").match(/(\d[\d,]*(?:\.\d+)?)\s*shares?\b/i);
    const labeledShares = labeledOnLine ? Number(labeledOnLine[1].replace(/,/g, "")) : null;
    const nearbyLabeled = preferredLabeledShares(labeledShareCountsForTicker(row.ticker, text));
    const fromText = labeledShares && labeledShares > 0
      ? labeledShares
      : nearbyLabeled && nearbyLabeled > 0
        ? nearbyLabeled
        : sharesFromScreenshotText(row.ticker, row.account, text, row.shares);
    const shares = fromText && fromText > 0 ? fromText : row.shares;
    const lineValue = holdingLinesForReturn(row.ticker, row.account, shares, text, row.marketValue).map(marketValueBeforeAllTimeReturn).find(value => value && value > 0) ?? row.marketValue;
    const valueIsTotal = Boolean(row.marketPrice && lineValue && lineValue > row.marketPrice * 1.2);
    const repaired = valueIsTotal
      ? recoverSharesFromPriceValue(shares, row.marketPrice, lineValue) ?? shares
      : shares;
    const impliedPrice = repaired > 0 && lineValue ? Math.round((lineValue / repaired) * 10000) / 10000 : null;
    const marketPrice = impliedPrice && (!row.marketPrice || Math.abs(repaired * row.marketPrice - lineValue!) / lineValue! > 0.03)
      ? impliedPrice
      : row.marketPrice;
    const labeledPrinted = row.avgCost !== null
      && averageCostSupported(row.avgCost, `${row.ocrSource} ${text}`)
      && /\b(avg|average|cost|book)\b/i.test(text);
    const loss = lossRows.has(`${row.ticker}::${row.account}`);
    const derived = labeledPrinted ? null : averageFromScreenshotReturn(row.ticker, row.account, repaired, row.marketPrice, lineValue, text, loss);
    return { ...row, shares: repaired, marketPrice, marketValue: lineValue, avgCost: labeledPrinted ? row.avgCost : (derived ?? row.avgCost) };
  });
  const kept = collapseSameValueLots(corrected.filter(row => {
    if (shortPositionInText(row.ticker, text)) return false;
    if (row.warnings.includes(UNRECOGNIZABLE_HOLDING)) {
      const claimed = corrected.some(other => other !== row && other.ticker && (
        (other.shares > 0 && row.shares > 0 && Math.abs(other.shares - row.shares) / Math.max(other.shares, row.shares) <= 0.02)
        || (other.marketValue && row.marketValue && Math.abs(other.marketValue - row.marketValue) / Math.max(other.marketValue, row.marketValue) <= 0.02)
      ));
      return !claimed && row.shares > 0 && /\$\s*\d/.test(row.ocrSource) && /\bshares?\b/i.test(row.ocrSource)
        && !/^\s*\d[\d,]*(?:\.\d+)?\s*shares?\b/i.test(row.ocrSource);
    }
    if (!isCoveredHoldingTicker(row.ticker)) {
      return Boolean(holdingSymbol(row.ticker))
        && tickerLeadsALine(row.ticker, text)
        && labeledShareCountsForTicker(row.ticker, text).length > 0
        && sharesMatchLabeledText(row, text);
    }
    return tickerLeadsALine(row.ticker, text) && rowSupportedByAccountLine(row, text) && sharesMatchLabeledText(row, text);
  }));
  if (!kept.length) {
    throw new Error("No holdings were found in that screenshot. Check the crop or use a CSV export.");
  }

  const broker = detectScreenshotBroker([
    text,
    ...kept.map(row => `${row.ocrSource ?? ""} ${row.warnings.join(" ")}`),
  ].join("\n"));
  options?.onProgress?.({ status: "Done", progress: 1 });
  return { text, rows: kept, brokerId: broker.id, brokerName: broker.name };
}
