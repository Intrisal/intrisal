"use client";

import { useEffect, useState } from "react";
import { disruptionExposure, isDisruptionTicker, type DisruptionResults, type DisruptionTicker } from "@/lib/disruptionWatch";

const unavailable = Object.fromEntries(Object.keys(disruptionExposure).map(ticker => [ticker, null])) as DisruptionResults;
let cached: { data: DisruptionResults; until: number } | undefined;
let pending: Promise<DisruptionResults> | undefined;

function fetchDisruptionResults() {
  if (cached && cached.until > Date.now()) return Promise.resolve(cached.data);
  pending ??= fetch("/api/signals/disruption")
    .then(async response => {
      if (!response.ok) return unavailable;
      const data: DisruptionResults = { ...unavailable, ...await response.json() };
      cached = { data, until: Date.now() + 300_000 };
      return data;
    })
    .catch(() => unavailable)
    .finally(() => { pending = undefined; });
  return pending;
}

export function useDisruptionResults(enabled: boolean) {
  const [results, setResults] = useState<DisruptionResults>({});
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void fetchDisruptionResults().then(data => { if (active) setResults(data); });
    return () => { active = false; };
  }, [enabled]);
  return results;
}

export function DisruptionBadge({ ticker, results }: { ticker: DisruptionTicker; results: DisruptionResults }) {
  const warning = results[ticker]?.warning === true;
  return <span className="disruption-badge" data-warning={warning} data-tooltip={disruptionExposure[ticker].reason}>
    {warning ? "Disruption Warning" : "Disruption Watch"}
  </span>;
}
