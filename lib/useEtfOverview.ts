"use client";

import { useEffect, useState } from "react";
import snapshots from "@/data/etf-overview-snapshots.json";
import type { EtfOverview } from "@/lib/etfHoldingsTypes";

const saved = snapshots as Partial<Record<string, EtfOverview>>;
const visited = new Map<string, { overview: EtfOverview; time: number }>();
const RECENT_MS = 5 * 60_000;

function initialOverview(ticker: string) {
  const seed = saved[ticker];
  if (!seed?.data) return null;
  const age = Date.now() - Date.parse(seed.data.asOf);
  return age < 100 * 86_400_000 ? seed : null;
}

export function useEtfOverview(ticker: string | null): Partial<EtfOverview> | null {
  const [visible, setVisible] = useState<{ ticker: string; overview: Partial<EtfOverview> } | null>(null);

  useEffect(() => {
    if (!ticker) return;
    const cached = visited.get(ticker);
    if (cached && Date.now() - cached.time < RECENT_MS) return;
    const controller = new AbortController();
    const id = ticker;
    let overview: Partial<EtfOverview> = cached?.overview ?? initialOverview(id) ?? {};

    function publish(update: Partial<EtfOverview>) {
      if (controller.signal.aborted) return;
      const prior = overview.data;
      const data = update.data;
      if (prior && (!data || data.asOf < prior.asOf)) {
        if ("data" in update) update = { ...update, data: prior, holdingsError: false };
      }
      overview = { ...overview, ...update };
      setVisible({ ticker: id, overview });
    }

    async function load() {
      try {
        const response = await fetch(`/api/stock/${encodeURIComponent(id)}/etf-holdings`, {
          headers: { Accept: "application/x-ndjson" },
          signal: controller.signal,
        });
        if (!response.ok || !response.body) throw new Error("ETF overview unavailable");

        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffered = "";
        try {
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            buffered += value;
            const lines = buffered.split("\n");
            buffered = lines.pop() ?? "";
            for (const line of lines) if (line) publish(JSON.parse(line) as Partial<EtfOverview>);
          }
        } finally {
          reader.releaseLock();
        }
        const { data, facts, holdingsError } = overview;
        if (data === undefined || facts === undefined || holdingsError === undefined) throw new Error("Incomplete ETF overview");
        if (!controller.signal.aborted && !holdingsError) {
          visited.delete(id);
          visited.set(id, { time: Date.now(), overview: { data, facts, holdingsError } });
          if (visited.size > 40) visited.delete(visited.keys().next().value!);
        }
      } catch {
        publish({ data: null, facts: overview.facts ?? null, holdingsError: true });
      }
    }

    void load();
    return () => controller.abort();
  }, [ticker]);

  if (!ticker) return null;
  return visible?.ticker === ticker ? visible.overview : visited.get(ticker)?.overview ?? initialOverview(ticker);
}
