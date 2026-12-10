"use client";

import { useEffect, useState } from "react";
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

export function useValuationHistories(ticker: string): ValuationHistories {
  const [daily, setDaily] = useState<{ ticker: string; history: DailyValuationHistory | null }>();
  const [adjustedPe, setAdjustedPe] = useState<{ ticker: string; history: AdjustedPeHistory | null }>();

  useEffect(() => {
    if (!ticker) return;
    const controller = new AbortController();
    const { signal } = controller;
    const path = "/api/stock/" + encodeURIComponent(ticker);
    void fetchHistory<DailyValuationHistory>(path + "/valuation-daily?details=1", signal).then((history) => {
      if (!signal.aborted) setDaily({ ticker, history });
    });
    void fetchHistory<AdjustedPeHistory>(path + "/adjusted-pe?details=1", signal).then((history) => {
      if (!signal.aborted) setAdjustedPe({ ticker, history });
    });
    return () => controller.abort();
  }, [ticker]);

  return {
    daily: daily?.ticker === ticker ? daily.history : undefined,
    adjustedPe: adjustedPe?.ticker === ticker ? adjustedPe.history : undefined,
  };
}
