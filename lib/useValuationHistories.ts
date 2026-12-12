"use client";

import { useEffect, useRef, useState } from "react";
import type { AdjustedPeHistory } from "@/lib/adjustedPe";
import type { DailyValuationHistory } from "@/lib/dailyValuation";

export type ValuationHistories = {
  daily?: DailyValuationHistory | null;
  adjustedPe?: AdjustedPeHistory | null;
};

async function fetchHistory<T>(url: string, signal: AbortSignal): Promise<T | null> {
  try {
    const response = await fetch(url, { signal });
    return response.ok ? await response.json() as T : null;
  } catch {
    return null;
  }
}

export function useValuationHistories(ticker: string, sourceVersion?: string): ValuationHistories {
  const [result, setResult] = useState<{ ticker: string; histories: ValuationHistories }>();
  const observedVersion = useRef<{ ticker: string; sourceVersion: string } | undefined>(undefined);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!ticker || !sourceVersion) return;
    const previous = observedVersion.current;
    if (previous?.ticker === ticker && previous.sourceVersion !== sourceVersion) setRefresh(count => count + 1);
    observedVersion.current = { ticker, sourceVersion };
  }, [ticker, sourceVersion]);
  useEffect(() => {
    if (!ticker) return;
    const controller = new AbortController();
    const { signal } = controller;
    const path = "/api/stock/" + encodeURIComponent(ticker) + "/valuation";
    void fetchHistory<ValuationHistories>(path, signal).then((histories) => {
      if (!signal.aborted) setResult({ ticker, histories: histories ?? { daily: null, adjustedPe: null } });
    });
    return () => controller.abort();
  }, [ticker, refresh]);
  return result?.ticker === ticker ? result.histories : {};
}
