"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CurrentDisruptionBadge } from "@/components/DisruptionBadge";
import { deteriorationLabels, disruptionRiskRubricVersion, type MuseTag } from "@/lib/museDisruption";

const checkNames: Record<MuseTag["deterioration_signals"][number], string> = {
  revenue_growth_decelerating: "Revenue growth",
  operating_margin_compressing: "Operating margin",
  fcf_conversion_low: "Free cash flow conversion",
  share_count_rising: "Share count",
};

const riskLevels = { high: "High", med: "Medium", low: "Low", "very-low": "Very Low", "insufficient-data": "Unavailable" };
const sensitivityLevels = { high: "High", med: "Moderate", low: "Low", "insufficient-data": "Unavailable" };
const cycle = {
  near_peak: "Operating income is near its historical high.",
  mid: "Operating income is in the middle of its historical range.",
  near_trough: "Operating income is near its historical low.",
  unknown: null,
};

type ContextResponse = { tag: MuseTag | null; rubricVersion: string | null };

export function MuseDisruptionContext({ ticker }: { ticker: string }) {
  const [result, setResult] = useState<ContextResponse & { ticker: string }>();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/signals/disruption?muse=" + encodeURIComponent(ticker), { signal: controller.signal, cache: "no-store" })
      .then(response => response.ok ? response.json() as Promise<ContextResponse> : { tag: null, rubricVersion: null })
      .then(context => { if (!controller.signal.aborted) setResult({ ticker, ...context }); })
      .catch(() => { if (!controller.signal.aborted) setResult({ ticker, tag: null, rubricVersion: null }); });
    return () => controller.abort();
  }, [ticker]);

  if (result?.ticker !== ticker) return null;
  if (!result.tag) return <CurrentDisruptionBadge ticker={ticker} />;
  const tag = result.tag;
  const riskTitle = result.rubricVersion === disruptionRiskRubricVersion ? "Disruption risk" : "Disruption exposure";
  const exposureAvailable = tag.exposure !== "insufficient-data";
  const cycleAvailable = tag.cyclicality !== "insufficient-data";
  if (!exposureAvailable && !cycleAvailable) return null;
  const pressure = exposureAvailable && tag.source?.event === "early_pressure";
  const watch = tag.exposure === "high" && tag.flag === "watch" && !!tag.source;
  const label = pressure ? "Early Pressure" : watch ? "Disruption Watch" : "Stock Context";
  function close() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) dialog.current?.close();
    else setClosing(true);
  }
  const risk = riskLevels[tag.exposure];
  const cyclePosition = tag.cyclicality === "med" || tag.cyclicality === "high" ? cycle[tag.cycle_position] : null;
  const checks = tag.deterioration_count;
  return <>
    <button type="button" className="context-trigger" data-risk={tag.exposure} aria-haspopup="dialog"
      title={label + " · " + riskTitle + ": " + risk} aria-label={label + ", " + riskTitle + ": " + risk}
      onClick={() => dialog.current?.showModal()}>{label}</button>
    {createPortal(<dialog ref={dialog} className="cmp stock-context" aria-labelledby={heading}
      data-risk={tag.exposure} data-closing={closing}
      onCancel={event => { event.preventDefault(); close(); }}
      onClose={() => setClosing(false)}
      onAnimationEnd={event => {
        if (closing && event.target === event.currentTarget && event.animationName === "cmp-exit") dialog.current?.close();
      }}
      onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <div className="cmp-shell">
        <header className="cmp-top">
          <h2 id={heading}>{label} <span>{ticker}</span></h2>
          <button type="button" aria-label="Close stock context" onClick={close}>×</button>
        </header>
        <div className="cmp-matchup">
          <div><small>{riskTitle}</small><b>{risk}</b></div>
          <div><small>Economic sensitivity</small><b>{sensitivityLevels[tag.cyclicality]}</b></div>
        </div>
        {exposureAvailable && <section className="context-pair">
          <div><h3>Why it has this rating</h3><p>{tag.reason}</p></div>
          <div><h3>What protects the business</h3><p>{tag.counterpoint}</p></div>
          {tag.escalation_trigger && <div className="context-escalation">
            <h3>What would raise the risk</h3><p>{tag.escalation_trigger}</p>
          </div>}
        </section>}
        {cycleAvailable && <section>
          <h3>Economic drivers</h3>
          <p>{tag.cyclicality_reason}</p>
          {cyclePosition && <p>{cyclePosition}</p>}
        </section>}
        <section>
          <div className="context-row"><h3>Financial checks</h3>
            <strong>{checks === null ? "Unavailable" : checks + " of 4 flagged"}</strong>
          </div>
          {checks !== null && <div className="context-checks">
            {Object.entries(checkNames).map(([key, name]) => {
              const flag = tag.deterioration_signals.find(signal => signal === key);
              return <div key={key} data-flagged={!!flag}>
                <span aria-label={flag ? "Flagged" : "Not flagged"} role="img">{flag ? "!" : "✓"}</span>{flag ? deteriorationLabels[flag] : name}
              </div>;
            })}
          </div>}
          {tag.financial_period && <small>Period ended {tag.financial_period}</small>}
        </section>
        {exposureAvailable && <details>
          <summary>Review notes</summary>
          {tag.source ? <p><strong>{tag.source.product}</strong>{tag.source.quote}<br/>
            <a href={tag.source.url} target="_blank" rel="noreferrer">Source · {tag.source.date} ↗</a></p>
            : <p>{tag.evidence}</p>}
        </details>}
        <small>Reviewed {tag.tagged_date}</small>
      </div>
    </dialog>, document.body)}
  </>;
}
