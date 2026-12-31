"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { businessRiskScore } from "@/lib/businessRiskScore";
import {
  businessModelRiskRubricVersion, businessRiskLabels, contextOverviewLimits, deteriorationLabels, disruptionRiskRubricVersion,
  type ContextOverviewField, type MuseTag,
} from "@/lib/museDisruption";

const checkNames: Record<MuseTag["deterioration_signals"][number], string> = {
  revenue_growth_decelerating: "Revenue growth",
  operating_margin_compressing: "Operating margin",
  fcf_conversion_low: "Free cash flow conversion",
  share_count_rising: "Share count",
};

const sensitivityLevels = { high: "High", med: "Moderate", low: "Low", "insufficient-data": "Unavailable" };
const cycle = {
  near_peak: "Operating income is near its historical high.",
  entering_downturn: "The company is entering a downturn in its business cycle.",
  mid: "Operating income is in the middle of its historical range.",
  near_trough: "Operating income is near its historical low.",
  unknown: null,
};

type ContextResponse = { sensitivityData?: { beta: number | null; benchmark: string }; tag: MuseTag | null; rubricVersion: string | null };
const panelTitle = "Risk Outlook";
const disruptionCache = new Map<string, ContextResponse & { expires: number }>();
const disruptionRequests = new Map<string, Promise<ContextResponse>>();

function readDisruption(ticker: string) {
  const entry = disruptionCache.get(ticker);
  return entry && entry.expires > Date.now() ? entry : undefined;
}

export function prefetchDisruption(ticker: string) {
  void loadDisruption(ticker).catch(() => {});
}

function loadDisruption(ticker: string) {
  const cached = readDisruption(ticker);
  if (cached) return Promise.resolve(cached);
  const pending = disruptionRequests.get(ticker);
  if (pending) return pending;
  const request = fetch("/api/signals/disruption?muse=" + encodeURIComponent(ticker), { cache: "no-store" })
    .then(response => response.ok ? response.json() as Promise<ContextResponse> : { tag: null, rubricVersion: null, sensitivityData: undefined })
    .catch(() => ({ tag: null, rubricVersion: null, sensitivityData: undefined }))
    .then(context => {
      if (context.tag || context.sensitivityData) disruptionCache.set(ticker, { ...context, expires: Date.now() + 60_000 });
      return context;
    })
    .finally(() => {
      disruptionRequests.delete(ticker);
    });
  disruptionRequests.set(ticker, request);
  return request;
}

const overviewHeadings: Record<ContextOverviewField, string> = {
  primary_risk_driver: "Primary risk driver",
  reason: "Why it has this rating",
  counterpoint: "What protects the business",
  escalation_trigger: "What would raise the risk",
  de_escalation_trigger: "What would lower the risk",
  cyclicality_reason: "Economic drivers",
};

const sentences = new Intl.Segmenter("en", { granularity: "sentence" });

const riskDriverLabels: Record<string, string> = {
  "1": "Technology or product substitution",
  "2": "Competitive pressure",
  "3": "Distribution or customer concentration",
  "4": "Management and execution",
};

function overviewText(field: ContextOverviewField, full: string, authored?: string) {
  const limit = contextOverviewLimits[field];
  if (authored && authored.length <= limit && !/(?:…|\.{3})/.test(authored) &&
    (field === "primary_risk_driver" || /[.!?]$/.test(authored))) return authored;
  if (field === "primary_risk_driver") {
    const categories = Array.from(full.matchAll(/\(([1-4])\)/g), ([, number]) => riskDriverLabels[number]);
    return categories.length ? [...new Set(categories)].slice(0, 2).join(" and ") : null;
  }
  const candidate = sentences.segment(full.trim()).containing(0)?.segment.trim()
    .replace(/^(?:very low|low|med(?:ium)?|high)\s*:\s*/i, "");
  // Older exports contain research shorthand. Only surface complete, readable prose in the overview.
  if (!candidate || candidate.length > limit || !/^[A-Z]/.test(candidate) ||
    !/[^.!?][.!?]$/.test(candidate) || /[;\/…]|\b(?:v[123]|rubric|calibration|YoY|TTM|ARR|RPO|OI|AOV|ASIC|MNO|FX|EBITDA|pp)\b/i.test(candidate) ||
    /\b(?:toward|back to|to) (?:med|low|high|very.low)\b|\b(?:borderline|disclosed share)\b/i.test(candidate) ||
    !/\b(?:is|are|was|were|has|have|had|can|could|may|might|will|would|fell|rose|grew|faces?|expects?|reported|depends?|continues?|remains?)\b/i.test(candidate)) return null;
  return candidate;
}

export type RiskFactorAvailability = { businessRisk: boolean; cyclicality: boolean };

export function riskFactorAvailability(tag: MuseTag | null | undefined): RiskFactorAvailability {
  const riskLevel = tag?.business_model_risk ?? tag?.exposure;
  return {
    businessRisk: !!riskLevel && riskLevel !== "insufficient-data",
    cyclicality: !!tag?.cyclicality && tag.cyclicality !== "insufficient-data",
  };
}

export function MuseDisruptionContext({ ticker, watchlist = false, showRiskLabel = false, infoTrigger = false, onRiskLevel, onRiskFactors, fallback = null }: {
  ticker: string;
  watchlist?: boolean;
  showRiskLabel?: boolean;
  /** Plain risk text with a separate info button. Holdings keeps the clickable pill. */
  infoTrigger?: boolean;
  fallback?: ReactNode;
  onRiskLevel?: (ticker: string, level: MuseTag["exposure"] | null) => void;
  onRiskFactors?: (ticker: string, factors: RiskFactorAvailability | null) => void;
}) {
  const cached = readDisruption(ticker);
  const [result, setResult] = useState<ContextResponse & { ticker: string } | undefined>(
    () => cached ? { ticker, ...cached } : undefined,
  );
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const warm = readDisruption(ticker);
    if (warm) setResult({ ticker, ...warm });
    void loadDisruption(ticker).then(context => {
      if (cancelled) return;
      setResult({ ticker, ...context });
      onRiskLevel?.(ticker, context.tag?.business_model_risk ?? context.tag?.exposure ?? null);
      onRiskFactors?.(ticker, context.tag ? riskFactorAvailability(context.tag) : { businessRisk: false, cyclicality: false });
    });
    return () => { cancelled = true; };
  }, [ticker, onRiskLevel, onRiskFactors]);

  if (result?.ticker !== ticker && fallback) return <span className="stock-stat-unavailable" aria-label="Loading Risk Outlook">—</span>;
  if (result?.ticker !== ticker) return watchlist ? <span aria-label="Business Model Risk unavailable">—</span> : fallback;
  const tag = result.tag;
  const isV3 = result.rubricVersion === businessModelRiskRubricVersion;
  const riskTitle = !result.rubricVersion || isV3 ? "Business Model Risk" : result.rubricVersion === disruptionRiskRubricVersion ? "Disruption risk" : "Disruption exposure";
  const riskLevel = tag?.business_model_risk ?? tag?.exposure ?? "insufficient-data";
  const beta = typeof result.sensitivityData?.beta === "number" ? result.sensitivityData.beta : null;
  const sensitivity = beta === null ? null : beta < .85 ? "low" : beta <= 1.1 ? "med" : "high";
  const score = isV3 && tag ? businessRiskScore(ticker, riskLevel, tag.tagged_date, tag.business_risk_score) : null;
  const exposureAvailable = !!tag && riskLevel !== "insufficient-data";
  const cycleAvailable = !!tag && tag.cyclicality !== "insufficient-data";
  // Watchlist and Holdings keep the business-risk pill. The stock page still opens Market Sensitivity.
  if (!exposureAvailable && !cycleAvailable && (watchlist || !infoTrigger)) {
    return watchlist ? <span aria-label="Business Model Risk unavailable">—</span> : fallback;
  }
  const earlyEvidence = tag?.early_pressure_evidence;
  const pressure = exposureAvailable && (isV3 ? !!earlyEvidence : tag?.source?.event === "early_pressure");
  const watch = !!tag && riskLevel === "high" && tag.flag === "watch" && (isV3 ? !!tag.primary_sources?.length : !!tag.source);
  const status = pressure ? "Early Pressure" : watch ? (isV3 ? "Business Risk Watch" : "Disruption Watch") : null;
  function close() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) dialog.current?.close();
    else setClosing(true);
  }
  const risk = businessRiskLabels[riskLevel];
  const buttonLabel = showRiskLabel ? (exposureAvailable ? `${risk} Risk` : "Risk unavailable") : watchlist ? risk : panelTitle;
  const cycleLevel = tag?.cyclicality ?? "insufficient-data";
  const cyclePosition = tag && (cycleLevel === "med" || cycleLevel === "high") ? cycle[tag.cycle_position] : null;
  const checks = tag?.deterioration_count ?? null;
  const showCycleExplanation = cycleAvailable || !!tag?.overview?.cyclicality_reason;
  const riskFields = tag ? (Object.keys(overviewHeadings) as ContextOverviewField[]).filter(field =>
    !!tag[field] && (field === "cyclicality_reason" ? showCycleExplanation : exposureAvailable),
  ) : [];
  const overview = riskFields.map(field => {
    const full = tag?.[field] ?? "";
    return { field, full, summary: overviewText(field, full, tag?.overview?.[field]) };
  });
  const riskSummaries = overview.filter(item => item.field !== "cyclicality_reason" && item.summary !== null);
  const hasBothTriggers = riskSummaries.some(item => item.field === "escalation_trigger") &&
    riskSummaries.some(item => item.field === "de_escalation_trigger");
  const economicDriver = overview.find(item => item.field === "cyclicality_reason");
  const expandedNotes = overview.filter(item => item.summary !== item.full);
  const cycleEvidence = tag?.cyclicality_evidence;
  return <>
    {infoTrigger && <span className="context-risk-label" data-risk={riskLevel} style={{ color: "var(--risk)" }}>{buttonLabel}</span>}
    <button type="button" className={infoTrigger ? "signal-history-toggle" : "context-trigger"} data-risk={riskLevel} aria-haspopup="dialog"
      data-tooltip={infoTrigger ? undefined : panelTitle + " · " + riskTitle + ": " + risk}
      aria-label={showRiskLabel ? `${ticker} ${buttonLabel}. Open Risk Outlook` : watchlist ? `${ticker} ${riskTitle}: ${risk}. Open Risk Outlook` : `${panelTitle}, ${riskTitle}: ${risk}`}
      onClick={() => dialog.current?.showModal()}>{infoTrigger ? <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 14.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 1 0 0 13 M8 7v4 M8 4.6v.1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg> : buttonLabel}</button>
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
          <div>
            <h2 id={heading}>{panelTitle} <span>{ticker}</span></h2>
            {status && <small className="context-status">{status}</small>}
          </div>
          <button type="button" aria-label="Close Risk Outlook" onClick={close}>×</button>
        </header>
        <div className="cmp-matchup" data-beta="true">
          <div>
            <small>{riskTitle}</small><b>{risk}</b>
            {score ? (
              <span className="context-score" role="meter" aria-label="Business Model Risk score"
                aria-valuemin={0} aria-valuemax={10} aria-valuenow={score.value}
                aria-valuetext={`${score.value} out of 10, ${businessRiskLabels[score.band]}`}>
                <span className="context-score-caption">
                  <span>Risk score{score.mismatch && " · " + businessRiskLabels[score.band]}</span>
                  <strong>{score.value}/10</strong>
                </span>
                <span className="context-score-track" aria-hidden="true">
                  <i style={{ left: score.value * 10 + "%" }} />
                </span>
              </span>
            ) : isV3 && tag && <small className="context-score">Score unavailable</small>}
          </div>
          <div>
            <small>Cyclicality</small>
            <b className="context-cycle-level" data-risk={cycleLevel}>{sensitivityLevels[cycleLevel]}</b>
            {cycleAvailable && (
              <span className="context-score context-cycle-scale" data-risk={cycleLevel} aria-hidden="true">
                <span className="context-score-caption"><span>Low</span><span>Med</span><span>High</span></span>
                <span className="context-score-track">
                  <i style={{ left: cycleLevel === "high" ? "100%" : cycleLevel === "med" ? "50%" : "0%" }} />
                </span>
              </span>
            )}
          </div>
          <div title="Weekly returns over three years">
            <small>Market Sensitivity</small>
            <b className="context-cycle-level" data-risk={sensitivity ?? "insufficient-data"}>{sensitivity ? (sensitivity === "med" ? "Average" : sensitivityLevels[sensitivity]) : "Unavailable"}</b>
            {sensitivity && beta !== null && (
              <span className="context-score context-cycle-scale" data-risk={sensitivity}>
                <span className="context-score-caption"><span>Beta vs {result.sensitivityData?.benchmark}</span><strong>{beta.toFixed(2)}</strong></span>
                <span className="context-score-track" aria-hidden="true">
                  <i style={{ left: sensitivity === "high" ? "100%" : sensitivity === "med" ? "50%" : "0%" }} />
                </span>
              </span>
            )}
          </div>
        </div>
        {riskSummaries.length > 0 && <section className="context-pair">
          {riskSummaries.map(({ field, summary }) => {
            const trigger = field === "escalation_trigger" || field === "de_escalation_trigger";
            return <div key={field} className={trigger ? "context-escalation" : field === "primary_risk_driver" ? "context-driver" : undefined}
              data-trigger={trigger ? field : undefined} data-paired={trigger ? hasBothTriggers : undefined}>
              <h3>{overviewHeadings[field]}</h3><p>{summary}</p>
            </div>;
          })}
        </section>}
        {pressure && earlyEvidence && <section>
          <h3>Early Pressure</h3>
          <p>{overviewText("reason", earlyEvidence.what_changed) ?? earlyEvidence.affected_product}</p>
        </section>}
        {(economicDriver?.summary || cyclePosition) && <section>
          <h3>{cycleAvailable ? "What drives the cycle" : "Why cyclicality is unavailable"}</h3>
          {economicDriver?.summary && <p>{economicDriver.summary}</p>}
          {cyclePosition && <p>{cyclePosition}</p>}
        </section>}
        {tag && <section>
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
          {tag.financial_period && <small>Recent quarter · <time dateTime={tag.financial_period}>{tag.financial_period}</time></small>}
        </section>}
        {tag && (exposureAvailable || cycleEvidence || expandedNotes.length > 0) && <details>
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
          {cycleEvidence && <div className="context-cycle-evidence">
            <h3>Cyclicality evidence</h3>
            <dl>
              <dt>Affected business</dt><dd>{cycleEvidence.segment}</dd>
              <dt>What moves with the cycle</dt><dd>{cycleEvidence.measure}</dd>
              <dt>What cushions the business</dt><dd>{cycleEvidence.cushion}</dd>
            </dl>
            <ul className="context-sources">{cycleEvidence.sources.map(source =>
              <li key={source.url}><a href={source.url} target="_blank" rel="noreferrer">{source.title} ↗</a>
                <small><time dateTime={source.date}>{source.date}</time></small>
              </li>,
            )}</ul>
          </div>}
        </details>}
      </div>
    </dialog>, document.body)}
  </>;
}








