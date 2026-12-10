"use client";

import { useEffect, useState } from "react";
import type { PreliminaryEarnings } from "@/lib/preliminaryEarningsTypes";

export function usePreliminaryEarnings(ticker: string, currency: string, storedPeriod: string) {
  const url = ticker ? "/api/stock/" + encodeURIComponent(ticker) + "/preliminary-earnings?"
    + new URLSearchParams({ currency, storedPeriod }) : null;
  const [result, setResult] = useState<{ url: string; release: PreliminaryEarnings | null } | null>(null);

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    let pending = false;
    async function refresh() {
      if (pending || document.visibilityState !== "visible") return;
      pending = true;
      try {
        const response = await fetch(url!, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) return;
        const release = await response.json() as PreliminaryEarnings | null;
        if (!controller.signal.aborted) setResult({ url: url!, release });
      } catch {
        // Keep the last verified release during a temporary fetch failure.
      } finally {
        pending = false;
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [url]);

  return result?.url === url && result.release && result.release.periodEnd > storedPeriod ? result.release : null;
}
