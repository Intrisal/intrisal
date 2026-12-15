"use client";

import { useEffect, useState } from "react";
import { displayCompanyName, searchCatalog, searchMatchScore } from "@/lib/market";

type Entry = [string, string];
let cached: { rows: Entry[]; expires: number } | undefined;
let pending: Promise<Entry[]> | undefined;

function loadDirectory() {
  if (cached && cached.expires > Date.now()) return Promise.resolve(cached.rows);
  pending ??= fetch("/api/stock/search?directory=1")
    .then(async response => {
      if (!response.ok) throw new Error("Stock directory unavailable");
      const rows = (await response.json() as Entry[])
        .map(([ticker, name]): Entry => [ticker, displayCompanyName(ticker, name)]);
      cached = { rows, expires: Date.now() + 300_000 };
      return rows;
    })
    .finally(() => { pending = undefined; });
  return pending;
}

export function useStockSearchDirectory() {
  const [directory, setDirectory] = useState(() => cached?.rows ?? []);
  useEffect(() => {
    let active = true;
    void loadDirectory().then(rows => { if (active) setDirectory(rows); }).catch(() => {});
    return () => { active = false; };
  }, []);

  return directory;
}

export function rankStockSearch(query: string, ...sources: (readonly Entry[])[]): Entry[] {
  if (!query.trim()) return [];
  const entries = new Map<string, string>(searchCatalog(query).map(([ticker, name]) => [ticker, name]));
  for (const source of sources) {
    for (const [ticker, name] of source) if (!entries.has(ticker)) entries.set(ticker, name);
  }
  const includeDerivatives = query.includes("-");
  return [...entries]
    .filter(([ticker]) => includeDerivatives || !/-(?:P[A-Z0-9]*|W[A-Z0-9]*|UN?|RT?)$/i.test(ticker))
    .map(([ticker, name]) => ({ ticker, name, score: searchMatchScore(query, ticker, name) }))
    .filter(({ score }) => Number.isFinite(score))
    .sort((a, b) => a.score - b.score || a.ticker.localeCompare(b.ticker))
    .slice(0, 8)
    .map(({ ticker, name }) => [ticker, name]);
}
