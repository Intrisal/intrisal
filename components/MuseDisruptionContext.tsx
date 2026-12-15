"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  businessModelRiskRubricVersion, contextOverviewLimits, deteriorationLabels, disruptionRiskRubricVersion,
  type ContextOverviewField, type MuseTag,
} from "@/lib/museDisruption";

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

type ContextResponse = { tag: MuseTag | null; rubricVersion: string | null; preview?: boolean };

const overviewHeadings: Record<ContextOverviewField, string> = {
  primary_risk_driver: "Primary risk driver",
  reason: "Why it has this rating",
  counterpoint: "What protects the business",
  escalation_trigger: "What would raise the risk",
  de_escalation_trigger: "What would lower the risk",
  cyclicality_reason: "Economic drivers",
};

const sentences = new Intl.Segmenter("en", { granularity: "sentence" });

function overviewText(text: string, limit: number) {
  const compact = text.replace(/\s+/g, " ").trim();
  if (compact.length <= limit) return compact;
  const firstSentence = sentences.segment(compact).containing(0)?.segment.trim();
  if (firstSentence && firstSentence.length >= 45 && firstSentence.length <= limit) return firstSentence;
  const excerpt = compact.slice(0, limit - 1).replace(/\s+\S*$/, "").replace(/[,:;\s]+$/, "");
  return excerpt + "…";
}

export function MuseDisruptionContext({ ticker, watchlist = false }: { ticker: string; watchlist?: boolean }) {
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

  if (result?.ticker !== ticker || !result.tag) return watchlist ? <span aria-label="Stock Context unavailable">—</span> : null;
  const tag = result.tag;
  const isV3 = result.rubricVersion === businessModelRiskRubricVersion;
  const riskTitle = isV3 ? "Business Model Risk" : result.rubricVersion === disruptionRiskRubricVersion ? "Disruption risk" : "Disruption exposure";
  const riskLevel = tag.business_model_risk ?? tag.exposure;
  const exposureAvailable = riskLevel !== "insufficient-data";
  const cycleAvailable = tag.cyclicality !== "insufficient-data";
  if (!exposureAvailable && !cycleAvailable) return watchlist ? <span aria-label="Stock Context unavailable">—</span> : null;
  const earlyEvidence = tag.early_pressure_evidence;
  const pressure = exposureAvailable && (isV3 ? !!earlyEvidence : tag.source?.event === "early_pressure");
  const watch = riskLevel === "high" && tag.flag === "watch" && (isV3 ? !!tag.primary_sources?.length : !!tag.source);
  const label = pressure ? "Early Pressure" : watch ? (isV3 ? "Business Risk Watch" : "Disruption Watch") : "Stock Context";
  const buttonLabel = watchlist ? "Stock Context" : label;
  function close() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) dialog.current?.close();
    else setClosing(true);
  }
  const risk = riskLevels[riskLevel];
  const cyclePosition = tag.cyclicality === "med" || tag.cyclicality === "high" ? cycle[tag.cycle_position] : null;
  const checks = tag.deterioration_count;
  const riskFields = (Object.keys(overviewHeadings) as ContextOverviewField[]).filter(field =>
    !!tag[field] && (field === "cyclicality_reason" ? cycleAvailable : exposureAvailable),
  );
  const overview = riskFields.map(field => {
    const full = tag[field] ?? "";
    const text = tag.overview?.[field] ?? full;
    const cleaned = field === "primary_risk_driver" ? text.replace(/\(\d+\)\s*/g, "")
      : field === "reason" ? text.replace(/^(?:very low|low|med(?:ium)?|high)(?:\s*\(borderline\))?\s*[:.,—-]\s*/i, "")
      : text;
    return { field, full, summary: overviewText(cleaned, contextOverviewLimits[field]) };
  });
  const economicDriver = overview.find(item => item.field === "cyclicality_reason");
  const expandedNotes = overview.filter(item => item.summary !== item.full);
  return <>
    <button type="button" className="context-trigger" data-risk={riskLevel} aria-haspopup="dialog"
      title={buttonLabel + " · " + riskTitle + ": " + risk} aria-label={buttonLabel + ", " + riskTitle + ": " + risk}
      onClick={() => dialog.current?.showModal()}>{buttonLabel}</button>
    {createPortal(<dialog ref={dialog} className="cmp stock-context" aria-labelledby={heading}
      data-risk={riskLevel} data-closing={closing}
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
          {overview.filter(item => item.field !== "cyclicality_reason").map(({ field, summary }) => {
            const trigger = field === "escalation_trigger" || field === "de_escalation_trigger";
            return <div key={field} className={trigger ? "context-escalation" : field === "primary_risk_driver" ? "context-driver" : undefined}
              data-paired={trigger ? !!tag.de_escalation_trigger : undefined}>
              <h3>{overviewHeadings[field]}</h3><p>{summary}</p>
            </div>;
          })}
        </section>}
        {pressure && earlyEvidence && <section>
          <h3>Early Pressure</h3>
          <p><strong>{earlyEvidence.affected_product}</strong> · {overviewText(earlyEvidence.what_changed, 155)}</p>
        </section>}
        {cycleAvailable && <section>
          <h3>Economic drivers</h3>
          <p>{economicDriver?.summary}</p>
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
        {(exposureAvailable || expandedNotes.length > 0) && <details>
          <summary>Full analysis and sources</summary>
          {expandedNotes.map(({ field, full }) => <p key={field}>
            <strong>{overviewHeadings[field]}</strong>{full}
          </p>)}
          {pressure && earlyEvidence && <p>
            <strong>{earlyEvidence.affected_product}</strong>{earlyEvidence.what_changed}<br />
            {earlyEvidence.why_it_matters}<br />{earlyEvidence.supporting_quote}<br />
            <a href={earlyEvidence.primary_source_url} target="_blank" rel="noreferrer">Source · {earlyEvidence.publication_date} ↗</a>
          </p>}
          {exposureAvailable && (tag.source ? <p><strong>{tag.source.product}</strong>{tag.source.quote}<br/>
            <a href={tag.source.url} target="_blank" rel="noreferrer">Source · {tag.source.date} ↗</a></p>
            : <p>{tag.evidence}</p>)}
          {tag.primary_sources?.length ? <ul className="context-sources">{tag.primary_sources.map(source =>
            <li key={source.url}><a href={source.url} target="_blank" rel="noreferrer">{source.title} ↗</a>
              <small><time dateTime={source.date}>{source.date}</time></small>
            </li>,
          )}</ul> : null}
        </details>}
        <small>{result.preview && "Local preview · "}Reviewed {tag.tagged_date}</small>
      </div>
    </dialog>, document.body)}
  </>;
}
