"use client";

import { useEffect, useState } from "react";
import type { AdjustedPeHistory } from "@/lib/adjustedPe";
import type { DailyValuationHistory } from "@/lib/dailyValuation";

export type ValuationHistories = {
  daily?: DailyValuationHistory | null;
  adjustedPe?: AdjustedPeHistory | null;
};

const cachedHistories = new Map<string, { result: ValuationHistories; expiresAt: number }>();
const pending = new Map<string, Promise<ValuationHistories>>();

function loadHistory(ticker: string, key: string) {
  const saved = cachedHistories.get(key);
  if (saved && saved.expiresAt > Date.now()) return Promise.resolve(saved.result);
  const existing = pending.get(key);
  if (existing) return existing;
  const request = fetch("/api/stock/" + encodeURIComponent(ticker) + "/valuation", {
    signal: AbortSignal.timeout(25_000),
  }).then(async response => {
    if (!response.ok) throw new Error("Valuation unavailable");
    const result = await response.json() as ValuationHistories;
    cachedHistories.set(key, { result, expiresAt: Date.now() + 120_000 });
    if (cachedHistories.size > 24) {
      const oldest = cachedHistories.keys().next().value;
      if (oldest !== undefined) cachedHistories.delete(oldest);
    }
    return result;
  }).finally(() => pending.delete(key));
  pending.set(key, request);
  return request;
}

export function useValuationHistories(ticker: string, sourceVersion?: string): ValuationHistories {
  const key = ticker ? ticker + ":" + (sourceVersion ?? "") : "";
  const [result, setResult] = useState<{ key: string; histories: ValuationHistories }>();
  useEffect(() => {
    if (!ticker) return;
    let active = true;
    void loadHistory(ticker, key).then(histories => {
      if (active) setResult({ key, histories });
    }).catch(() => {
      if (active) setResult(previous => previous?.key === key ? previous
        : { key, histories: { daily: null, adjustedPe: null } });
    });
    return () => { active = false; };
  }, [ticker, key]);
  if (!key) return {};
  return result?.key === key ? result.histories : cachedHistories.get(key)?.result ?? {};
}
