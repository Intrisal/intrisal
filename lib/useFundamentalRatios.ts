"use client";

import { useEffect, useState } from "react";
import type { FundamentalCharts } from "@/lib/fundamentalProjectionTypes";

export type FundamentalRatioState = { data: FundamentalCharts | null; loading: boolean };

export function useFundamentalRatios(ticker: string, enabled: boolean, quarterlyCurrency?: string, formalPeriod?: string): FundamentalRatioState {
  const params = new URLSearchParams();
  if (quarterlyCurrency) {
    params.set("period", "quarterly");
    params.set("currency", quarterlyCurrency);
  }
  if (formalPeriod) params.set("asOf", formalPeriod);
  const ratiosUrl = ticker && enabled ? `/api/stock/${encodeURIComponent(ticker)}/fundamental-ratios?${params}` : null;
  const [ratioResult, setRatioResult] = useState<{ url: string; data: FundamentalCharts | null } | null>(null);
  const ratiosLoaded = ratiosUrl === null || ratioResult?.url === ratiosUrl;
  useEffect(() => {
    if (!enabled || !ratiosUrl || ratiosLoaded) return;
    const controller = new AbortController();
    async function load(url: string) {
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error("Filing data unavailable");
        const data = await response.json() as FundamentalCharts;
        if (!controller.signal.aborted) setRatioResult({ url, data });
      } catch {
        if (!controller.signal.aborted) setRatioResult({ url, data: null });
      }
    }
    void load(ratiosUrl);
    return () => controller.abort();
  }, [enabled, ratiosUrl, ratiosLoaded]);

  return { data: ratiosLoaded && ratiosUrl ? ratioResult?.data ?? null : null, loading: enabled && !ratiosLoaded };
}
