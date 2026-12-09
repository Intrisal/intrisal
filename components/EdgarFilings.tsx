"use client";

import { useEffect, useState } from "react";
import { filingFilters, type EarningsInfo, type Filing, type FilingFeed, type FilingFilter, type FilingSummaries } from "@/lib/filingTypes";
import "./edgar-filings.css";

const formNames: Record<string, string> = {
  "10-K": "Annual report",
  "10-Q": "Quarterly report",
  "8-K": "Current report",
  "20-F": "Foreign issuer annual report",
  "40-F": "Canadian issuer annual report",
  "6-K": "Foreign issuer update",
  "4": "Insider ownership change",
  "3": "Initial insider ownership",
  "5": "Annual insider ownership report",
  "144": "Notice of proposed sale",
  "DEF 14A": "Proxy statement",
  "S-1": "Registration statement",
  "S-3": "Shelf registration",
  "13G": "Beneficial ownership report",
  "SC 13G": "Beneficial ownership report",
  "13D": "Beneficial ownership report",
  "SC 13D": "Beneficial ownership report",
};

function filingTitle({ form, earningsRelease }: Filing) {
  const base = form.replace(/\/A$/, "");
  const name = earningsRelease ? "Earnings release" : formNames[base] ?? "SEC filing";
  return base === form ? name : `${name} amendment`;
}

const filedDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const checkedTime = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZoneName: "short" });

export function EdgarFilings({ ticker, onEarnings }: {
  ticker: string;
  onEarnings: (result: EarningsInfo & { ticker: string }) => void;
}) {
  const [feed, setFeed] = useState<FilingFeed | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<FilingFilter>("all");
  const [summaries, setSummaries] = useState<FilingSummaries>({});
  const [checkingSummaries, setCheckingSummaries] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const endpoint = `/api/stock/${encodeURIComponent(ticker)}/filings`;
    let refreshing = false;
    let loaded = false;
    let summaryKey = "";
    let retrySummariesAt = 0;
    async function refreshSummaries() {
      setCheckingSummaries(true);
      try {
        const response = await fetch(`${endpoint}?summaries=1`, { cache: "no-store", signal: controller.signal });
        if (!response.ok) return false;
        const result: { summaries: FilingSummaries } = await response.json();
        if (!controller.signal.aborted) {
          setSummaries(previous => Object.fromEntries(Object.entries(result.summaries)
            .map(([accession, summary]) => [accession, summary ?? previous[accession] ?? null])));
        }
        return Object.values(result.summaries).every((summary) => summary !== null);
      } catch {
        // Keep the filings and any summaries already shown when EDGAR is temporarily unavailable.
        return false;
      } finally {
        if (!controller.signal.aborted) setCheckingSummaries(false);
      }
    }
    async function refresh() {
      if (refreshing || document.hidden) return;
      refreshing = true;
      try {
        const response = await fetch(endpoint, {
          cache: "no-store", signal: controller.signal,
        });
        if (!response.ok) throw new Error("SEC filings unavailable");
        const next: FilingFeed = await response.json();
        if (!controller.signal.aborted) {
          loaded = true;
          setFeed(next);
          setFailed(false);
          onEarnings({ ticker, latest: next.latestEarnings ?? null, dates: next.earningsDates ?? [] });
          if (next.categories) {
            const accessions = new Set([...next.categories.earnings, ...next.categories.insider,
              ...next.categories.updates.filter(({ earningsRelease }) => earningsRelease)].map(({ accession }) => accession));
            const key = [...accessions].sort().join(",");
            if (key && (key !== summaryKey || Date.now() >= retrySummariesAt)) {
              summaryKey = key;
              retrySummariesAt = await refreshSummaries() ? Infinity : Date.now() + 300_000;
            }
          }
        }
      } catch {
        if (!controller.signal.aborted) {
          setFailed(true);
          if (!loaded) onEarnings({ ticker, latest: null, dates: [] });
        }
      } finally {
        refreshing = false;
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
  }, [ticker, onEarnings]);

  const stale = failed || feed?.stale;
  const status = stale ? (feed?.checkedAt ? "Refresh unavailable · showing last check" : "Temporarily unavailable")
    : feed?.checkedAt ? `Checked ${checkedTime.format(new Date(feed.checkedAt))}` : feed ? "" : "Checking EDGAR…";
  const filings = filter === "all" ? feed?.filings : feed?.categories?.[filter];
  const summarized = new Set([
    ...(feed?.categories?.earnings ?? []),
    ...(feed?.categories?.insider ?? []),
    ...(feed?.categories?.updates.filter(filing => filing.earningsRelease) ?? []),
  ].map(filing => filing.accession));

  return <section className="panel edgar-feed" aria-label="Recent SEC filings">
    <header className="edgar-feed-header">
      <div><p>SEC EDGAR</p><h2>Recent filings</h2></div>
      {status && <span className="edgar-feed-status" data-stale={!!stale} role="status">
        {feed?.checkedAt && <span aria-hidden="true" />}{status}
      </span>}
    </header>
    {!feed?.noIssuer && <div className="edgar-feed-filters" role="group" aria-label="Filing type">
      {(Object.keys(filingFilters) as FilingFilter[]).map(option => <button type="button" key={option}
        aria-pressed={filter === option} onClick={() => setFilter(option)}>{filingFilters[option]}</button>)}
    </div>}
    {filings?.length ? <ul aria-label={filingFilters[filter]}>
      {filings.map(filing => <li key={filing.accession}>
        <a href={filing.url} target="_blank" rel="noopener noreferrer"
          aria-label={`Open ${filing.form}, ${filingTitle(filing)}, filed ${filing.date} on SEC.gov (new tab)`}
          aria-describedby={summarized.has(filing.accession) ? `summary-${filing.accession}` : undefined}>
          <span className="edgar-feed-form">{filing.form}</span>
          <span>
            <span className="edgar-feed-title">{filingTitle(filing)}</span>
            {summarized.has(filing.accession) && <span className="edgar-feed-summary" id={`summary-${filing.accession}`}>
              {summaries[filing.accession] ?? (checkingSummaries && summaries[filing.accession] === undefined
                ? "Preparing summary…" : "Summary unavailable")}
            </span>}
          </span>
          <time dateTime={filing.date}>{filedDate.format(new Date(filing.date))}</time>
          <span className="edgar-feed-arrow" aria-hidden="true">↗</span>
        </a>
      </li>)}
    </ul> : feed && <p className="edgar-feed-empty" role="status">
      {feed.noIssuer ? "No SEC issuer is mapped to this ticker." : "No recent filings match this filter."}
    </p>}
  </section>;
}
