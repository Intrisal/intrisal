import { CATALOG, displayCompanyName, normalizeTicker } from "@/lib/market";
import { coveredHoldingTickers, isCoveredHoldingTicker } from "../coveredTickers";
import type { TickerMatch } from "./matchTicker";

let nameIndex: Map<string, string | null> | null = null;

function foldName(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function remember(index: Map<string, string | null>, name: string, ticker: string) {
  const key = foldName(name);
  if (key.length < 4 || key === foldName(ticker)) return;
  const previous = index.get(key);
  if (previous === undefined) index.set(key, ticker);
  else if (previous !== ticker) index.set(key, null);
}

function names() {
  if (nameIndex) return nameIndex;
  const index = new Map<string, string | null>();
  for (const [ticker, name] of CATALOG) {
    if (!isCoveredHoldingTicker(ticker)) continue;
    remember(index, name, normalizeTicker(ticker));
    remember(index, displayCompanyName(ticker), normalizeTicker(ticker));
  }
  for (const ticker of coveredHoldingTickers()) {
    const id = normalizeTicker(ticker);
    remember(index, displayCompanyName(id), id);
  }
  nameIndex = index;
  return index;
}

/** Match a unique Intrisal company name. Shared names such as Google stay unmatched. */
export function matchCoveredCompanyName(text: string): TickerMatch | null {
  const folded = foldName(text);
  if (!folded) return null;
  let best: { ticker: string; name: string } | null = null;
  for (const [name, ticker] of names()) {
    if (!ticker) continue;
    if (folded === name || folded.startsWith(`${name} `) || folded.endsWith(` ${name}`) || folded.includes(` ${name} `)) {
      if (!best || name.length > best.name.length) best = { ticker, name };
    }
  }
  if (!best) return null;
  return { ticker: best.ticker, exact: false, from: best.name };
}
