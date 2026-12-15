"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { disruptionExposure, isDisruptionTicker, type DisruptionResults, type DisruptionTicker } from "@/lib/disruptionWatch";
import type { DisruptionEvidence } from "@/lib/disruptionEvidenceTypes";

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

export function CurrentDisruptionBadge({ ticker }: { ticker: string }) {
  const reviewed = isDisruptionTicker(ticker);
  const results = useDisruptionResults(reviewed);
  return reviewed ? <DisruptionBadge ticker={ticker} results={results} /> : null;
}

function EvidenceDetails({ evidence }: { evidence: DisruptionEvidence }) {
  return <section className="disruption-exposure">
    <div>
      <strong>{evidence.product}</strong>
      <p>{evidence.reason}</p>
      <blockquote>{evidence.quote}</blockquote>
      <a href={evidence.source} target="_blank" rel="noreferrer">SEC filing · {evidence.filed_on} ↗</a>
    </div>
  </section>;
}

export function StockDisruptionBadge({ ticker }: { ticker: string }) {
  const results = useDisruptionResults(isDisruptionTicker(ticker));
  const [evidence, setEvidence] = useState<Record<string, DisruptionEvidence>>({});
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/signals/disruption?evidence=1", { signal: controller.signal })
      .then(response => response.ok ? response.json() : {})
      .then(data => { if (!controller.signal.aborted) setEvidence(data); })
      .catch(() => {});
    return () => controller.abort();
  }, [ticker]);
  const reading = evidence[ticker];
  if (isDisruptionTicker(ticker)) return <DisruptionBadge ticker={ticker} results={results} evidence={reading} />;
  if (!reading) return null;
  const label = reading.category === "pressure" ? "Early Pressure" : "Exposure Watch";
  return <>
    <button type="button" className="disruption-badge" aria-haspopup="dialog"
      onClick={() => dialog.current?.showModal()}>{label}</button>
    {createPortal(<dialog className="disruption-dialog" ref={dialog} aria-labelledby={id}
      onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div className="disruption-window">
        <header className="disruption-header">
          <h3 id={id}>{label}</h3>
          <button type="button" className="disruption-close" aria-label="Close disruption details"
            onClick={() => dialog.current?.close()}>×</button>
        </header>
        <div className="disruption-body"><EvidenceDetails evidence={reading} /></div>
      </div>
    </dialog>, document.body)}
  </>;
}

export function DisruptionBadge({ ticker, results, compact = false, evidence }: {
  ticker: DisruptionTicker; results: DisruptionResults; compact?: boolean;
  evidence?: DisruptionEvidence;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const id = useId();
  const exposure = disruptionExposure[ticker];
  const reading = results[ticker];
  const warning = reading?.warning === true;
  const label = warning ? "Disruption Warning" : evidence?.category === "pressure" ? "Early Pressure" : "Disruption Watch";
  const style = { className: "disruption-badge", "data-warning": warning };
  if (compact) return <span {...style} title={exposure.reason}>{label}</span>;
  return <>
    <button {...style} type="button" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>{label}</button>
    {mounted && createPortal(<dialog ref={dialog} className="disruption-dialog" aria-labelledby={id}
      onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div className="disruption-window">
        <header className="disruption-header">
          <div>
            <span className="disruption-ticker">{ticker}</span>
            <h3 id={id}>{label}</h3>
          </div>
          <button type="button" className="disruption-close" aria-label="Close disruption details"
            onClick={() => dialog.current?.close()}>×</button>
        </header>
        <div className="disruption-body">
          {evidence && <EvidenceDetails evidence={evidence} />}
          <div className="disruption-exposure">
            <div><strong>Exposure</strong><p>{exposure.reason}</p></div>
            <div><strong>Counterpoint</strong><p>{exposure.counterpoint}</p></div>
          </div>
          <div className="disruption-checks-heading">
            <h4>Financial checks</h4>
            {reading && <time dateTime={reading.end}>{reading.end}</time>}
          </div>
          {reading ? <ul>{reading.checks.map(check => <li key={check.label}>
            <div>
              <strong>{check.label}</strong>
              <p>{check.value === null || check.comparison === null ? "Comparison unavailable."
                : check.value.toFixed(1) + "% vs. " + check.comparison.toFixed(1) + "% " + check.benchmark + "."}</p>
              <p className="disruption-threshold">{check.threshold} pp decline for two consecutive quarters</p>
            </div>
            <span className="disruption-check-status" data-deteriorating={check.deteriorating === true}>
              {check.deteriorating === null ? "Missing data" : check.deteriorating ? "Deteriorating" : "Not triggered"}
            </span>
          </li>)}</ul> : <p role="status">{reading === undefined ? "Loading financial checks…" : "Financial checks unavailable."}</p>}
          <footer className="disruption-footer">
            <p>Signal unchanged during the pilot.</p>
            <a href={exposure.source} target="_blank" rel="noreferrer">Form 10-K ↗</a>
          </footer>
        </div>
      </div>
    </dialog>, document.body)}
  </>;
}
