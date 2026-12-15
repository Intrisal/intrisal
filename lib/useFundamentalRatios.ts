"use client";

import { useEffect, useState } from "react";
import type { FundamentalCharts } from "@/lib/fundamentalProjectionTypes";

export type FundamentalRatioState = { data: FundamentalCharts | null; loading: boolean; unavailable?: boolean };

export function useFundamentalRatios(ticker: string, enabled: boolean, quarterlyCurrency?: string, formalPeriod?: string): FundamentalRatioState {
  const params = new URLSearchParams();
  if (quarterlyCurrency) {
    params.set("period", "quarterly");
    params.set("currency", quarterlyCurrency);
  }
  if (formalPeriod) params.set("asOf", formalPeriod);
  const ratiosUrl = ticker && enabled ? `/api/stock/${encodeURIComponent(ticker)}/fundamental-ratios?${params}` : null;
  const [ratioResult, setRatioResult] = useState<{ url: string; data: FundamentalCharts | null; unavailable?: boolean } | null>(null);
  const ratiosLoaded = ratiosUrl === null || ratioResult?.url === ratiosUrl;
  useEffect(() => {
    if (!ratiosUrl) return;
    const url = ratiosUrl;
    const controller = new AbortController();
    let inFlight = false;
    async function load() {
      if (inFlight) return;
      inFlight = true;
      try {
        const response = await fetch(url, { cache: "no-store", signal: controller.signal });
        if (response.status === 404) {
          if (!controller.signal.aborted) setRatioResult(previous => previous?.url === url && previous.data
            ? previous : { url, data: null, unavailable: true });
          return;
        }
        if (!response.ok) throw new Error("Filing data unavailable");
        const data = await response.json() as FundamentalCharts;
        if (!controller.signal.aborted) setRatioResult({ url, data });
      } catch {
        if (!controller.signal.aborted) setRatioResult(previous => previous?.url === url ? previous : { url, data: null });
      } finally {
        inFlight = false;
      }
    }
    function refreshWhileVisible() {
      if (document.visibilityState === "visible") void load();
    }
    void load();
    const timer = window.setInterval(refreshWhileVisible, 5 * 60_000);
    document.addEventListener("visibilitychange", refreshWhileVisible);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshWhileVisible);
    };
  }, [ratiosUrl]);

  return {
    data: ratiosLoaded && ratiosUrl ? ratioResult?.data ?? null : null,
    loading: enabled && !ratiosLoaded,
    unavailable: !!ratiosUrl && ratiosLoaded && ratioResult?.unavailable === true,
  };
}
