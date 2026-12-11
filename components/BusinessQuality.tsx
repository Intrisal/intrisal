"use client";

import { useEffect, useId, useRef, useState } from "react";
import { unavailableBusinessQuality, type BusinessQualityCheck } from "@/lib/businessQuality";

import type { QualitySummary } from "@/lib/fundamentalProjectionTypes";

export function BusinessQuality({ ticker }: { ticker: string }) {
  const [summary, setSummary] = useState<QualitySummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [checks, setChecks] = useState<BusinessQualityCheck[] | null | undefined>();
  const [requested, setRequested] = useState(false);
  const url = `/api/stock/${encodeURIComponent(ticker)}/business-quality`;
  useEffect(() => {
    const controller = new AbortController();
    fetch(url, { signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((data: QualitySummary | null) => { if (!controller.signal.aborted) setSummary(data); })
      .catch(() => undefined)
      .finally(() => { if (!controller.signal.aborted) setSummaryLoading(false); });
    return () => controller.abort();
  }, [url]);
  useEffect(() => {
    if (!requested) return;
    const controller = new AbortController();
    fetch(url + "?detail=1", { signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((data: BusinessQualityCheck[] | null) => { if (!controller.signal.aborted) setChecks(data); })
      .catch(() => { if (!controller.signal.aborted) setChecks(null); });
    return () => controller.abort();
  }, [requested, url]);
  const loading = requested && checks === undefined;
  const rows = checks ?? unavailableBusinessQuality(loading ? "Loading filing data…" : "Required filing data unavailable.");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const scored = summary?.scored ?? summary?.missing === 0;
  const title = summary?.kind === "bank" ? "Bank scorecard" : "Business Quality";
  const total = summary?.applicable ?? summary?.total ?? rows.length;
  const evaluated = summary?.evaluated ?? total - (summary?.missing ?? total);
  const passed = summary?.passed ?? 0;
  const groups = [...new Set(rows.map(({ group }) => group))];
  const badge = summaryLoading ? "Loading…" : scored ? passed + "/" + evaluated : "Limited data";
  return (
    <div className="business-quality" data-complete={scored}>
      <button type="button" className="business-quality-trigger" aria-haspopup="dialog"
        onClick={() => { setRequested(true); dialogRef.current?.showModal(); }}>
        <span>{title}</span>
        <strong>{badge}</strong>
        <span className="business-quality-chevron" aria-hidden="true" />
      </button>
      <dialog ref={dialogRef} className="business-quality-menu" aria-labelledby={titleId}
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}>
        <div className="business-quality-window">
          <header className="business-quality-header">
            <button type="button" className="business-quality-back" autoFocus onClick={() => dialogRef.current?.close()}>
              <span aria-hidden="true">←</span> Back
            </button>
            <h3 id={titleId}>{title}</h3>
            <p>{loading ? "Loading filing data…" : (scored ? passed + " of " + evaluated + " passed" : "Limited data") + " · " + evaluated + " of " + total + " checked"}</p>
          </header>
          <div className="business-quality-checklist">
            {groups.map((group) => (
              <section key={group}>
                <h4>{group}</h4>
                <ul>
                  {rows.filter((check) => check.group === group).map(({ label, passed: result, detail, notApplicable }) => (
                    <li key={label} data-result={result === null ? "missing" : result ? "pass" : "fail"}>
                      <span className="business-quality-mark" aria-hidden="true">{result === true ? "✓" : result === false || notApplicable ? "−" : "?"}</span>
                      <div><strong>{label}</strong><p>{detail}</p></div>
                      <span className="business-quality-status">{notApplicable ? "Not applicable" : result === null ? "Missing" : result ? "Pass" : "Missed"}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      </dialog>
    </div>
  );
}
