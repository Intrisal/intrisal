"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CurrentDisruptionBadge } from "@/components/DisruptionBadge";
import { deteriorationLabels, type MuseTag } from "@/lib/museDisruption";

const levels = { high: "High", med: "Medium", low: "Low", "insufficient-data": "Unavailable" };
const cycle = {
  near_peak: "Operating income is near its historical high.",
  mid: "Operating income is in the middle of its historical range.",
  near_trough: "Operating income is near its historical low.",
  unknown: "Cycle position is unavailable.",
};

export function MuseDisruptionContext({ ticker }: { ticker: string }) {
  const [result, setResult] = useState<{ ticker: string; tag: MuseTag | null }>();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/signals/disruption?muse=" + encodeURIComponent(ticker), { signal: controller.signal, cache: "no-store" })
      .then(response => response.ok ? response.json() as Promise<{ tag: MuseTag | null }> : { tag: null })
      .then(({ tag }) => { if (!controller.signal.aborted) setResult({ ticker, tag }); })
      .catch(() => { if (!controller.signal.aborted) setResult({ ticker, tag: null }); });
    return () => controller.abort();
  }, [ticker]);

  if (result?.ticker !== ticker) return null;
  if (!result.tag) return <CurrentDisruptionBadge ticker={ticker} />;
  const tag = result.tag;
  const exposureAvailable = tag.exposure !== "insufficient-data";
  const cycleAvailable = tag.cyclicality !== "insufficient-data";
  if (!exposureAvailable && !cycleAvailable) return null;
  const pressure = exposureAvailable && tag.source?.event === "early_pressure";
  const watch = tag.exposure === "high" && tag.flag === "watch" && !!tag.source;
  const label = pressure ? "Early Pressure" : watch ? "Disruption Watch" : "Stock Context";
  return <>
    <button type="button" className="disruption-badge" data-warning={pressure} aria-haspopup="dialog"
      onClick={() => dialog.current?.showModal()}>{label}</button>
    {createPortal(<dialog ref={dialog} className="disruption-dialog" aria-labelledby={heading}
      onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div className="disruption-window">
        <header className="disruption-header">
          <div><span className="disruption-ticker">{ticker}</span><h3 id={heading}>{label}</h3></div>
          <button className="disruption-close" type="button" aria-label="Close stock context" onClick={() => dialog.current?.close()}>×</button>
        </header>
        <div className="disruption-body">
          <div className="disruption-exposure">
            {exposureAvailable && <>
              <div><strong>Disruption exposure · {levels[tag.exposure]}</strong><p>{tag.reason}</p></div>
              <div><strong>Counterpoint</strong><p>{tag.counterpoint}</p></div>
              {tag.source ? <div><strong>{tag.source.product}</strong><p>{tag.source.quote}</p>
                <a href={tag.source.url} target="_blank" rel="noreferrer">Source · {tag.source.date}</a></div>
                : <div><strong>Evidence</strong><p>{tag.evidence}</p></div>}
            </>}
            {cycleAvailable && <div><strong>Cyclicality · {levels[tag.cyclicality]}</strong>
              <p>{tag.cyclicality_reason}</p><p>{cycle[tag.cycle_position]}</p>
            </div>}
            <div><strong>Financial deterioration checks</strong>
              {tag.deterioration_count === null ? <p>Unavailable for this snapshot.</p> : <>
                <p>{tag.deterioration_count} of 4 flagged{tag.financial_period && ` · Period ended ${tag.financial_period}`}</p>
                {tag.deterioration_signals.length > 0 && <p>{tag.deterioration_signals.map(check => deteriorationLabels[check]).join(" · ")}</p>}
              </>}
            </div>
          </div>
          <footer className="disruption-footer"><p>Reviewed {tag.tagged_date}</p></footer>
        </div>
      </div>
    </dialog>, document.body)}
  </>;
}
