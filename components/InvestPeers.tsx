"use client";

import { useEffect, useState, type ReactNode } from "react";
import { BrandLogo } from "./BrandLogo";
import { useHoldingsSession, type HoldingPosition } from "./HoldingsSession";
import { cashCurrency, holdingValuation, holdingsStorageKey, listingCurrency, readLocalHoldings } from "@/lib/holdingsWeights";
import { displayCompanyName, normalizeTicker } from "@/lib/market";
import { matchPeers, portfolioWeights, riskLabels, type PeerManager } from "@/lib/investPeerMatch";
import type { StockQuote } from "@/lib/useMarketData";

async function read<T>(url: string, signal: AbortSignal): Promise<T> {
  const result = await fetch(url, { signal, cache: "no-store" });
  if (!result.ok) throw new Error("Data unavailable");
  return result.json();
}

async function currentWeights(ownerId: string, positions: HoldingPosition[] | undefined, signal: AbortSignal) {
  if (!positions) {
    const key = holdingsStorageKey(ownerId);
    const mode = localStorage.getItem(key + ".mode");
    if (mode === "encrypted" || (mode !== "local" && (await read<{ vault: unknown }>("/api/holdings/vault", signal)).vault)) {
      return { message: "Unlock Holdings to compare your investments.", weights: new Map<string, number>() };
    }
    positions = readLocalHoldings(key);
  }
  const securities = positions.filter(item => !cashCurrency(item.ticker) && item.shares > 0);
  if (!securities.length) return { message: "Add positions in Holdings to see overlap.", weights: new Map<string, number>() };
  // Fetch the same full price catalog as Holdings. No portfolio symbols go in a request.
  const currency = listingCurrency(securities[0].ticker);
  const mixed = securities.some(item => listingCurrency(item.ticker) !== currency);
  const [{ quotes }, rate] = await Promise.all([
    read<{ quotes: Record<string, StockQuote> }>("/api/market/holdings-quotes", signal),
    mixed ? read<{ cadPerUsd: number }>("/api/market/usd-cad", signal) : null,
  ]);
  const weights = portfolioWeights(securities.map(position => ({
    ticker: normalizeTicker(position.ticker),
    value: holdingValuation(position, quotes[position.ticker], currency, rate?.cadPerUsd).value,
  })));
  if (!weights) throw new Error("Missing prices");
  return { message: "", weights };
}

const colors = ["#477ee5", "#17a68e", "#a578dd", "#e69439", "#e2667d", "#8393aa"];
const percent = (n: number) => n > 0 && n < .005 ? "<0.01%" : `${Number(n.toFixed(2))}%`;

function PeerDetail({ match, mine, onOpen, addButton, tier, bands }: Pick<Props, "onOpen" | "addButton" | "tier" | "bands"> & {
  match: ReturnType<typeof matchPeers>[number]; mine: ReadonlyMap<string, number>;
}) {
  const [visible, setVisible] = useState(20);
  const { manager, covered, overlap, inBand } = match;
  const rows = [...manager.holdings].sort((a, b) => b.weight - a.weight);
  const slices = rows.slice(0, 5).map(row => ({ label: row.ticker ?? row.name, weight: row.weight }));
  if (rows.length > 5) slices.push({ label: "Other", weight: rows.slice(5).reduce((sum, r) => sum + r.weight, 0) });
  let cursor = 0;
  const gradient = slices.map(({ weight }, i) => {
    const from = cursor;
    cursor += weight;
    return `${colors[i]} ${from}% ${cursor}%`;
  });
  return <details className="invest-peer">
    <summary>
      <span><strong>{manager.name}</strong>
        <small>As of {manager.periodEnd} · Filed {manager.filedAt.slice(0, 10)}</small>
        <small>{percent(inBand)} in {riskLabels[tier - 1]}{mine.size > 0 && ` · ${percent(overlap)} overlap with you`}</small>
      </span>
      <span className="invest-pie" aria-hidden="true" style={{ background: `conic-gradient(${gradient.join(",")})` }} />
    </summary>
    <div className="invest-split">
      <div className="invest-pie" aria-hidden="true" style={{ background: `conic-gradient(${gradient.join(",")})` }} />
      <ul>{slices.map(({ label, weight }, i) => <li key={i}>
        <i style={{ background: colors[i] }} /><span>{label}</span><strong>{percent(weight)}</strong>
      </li>)}</ul>
    </div>
    <p><a className="invest-link" href={manager.url} target="_blank" rel="noopener noreferrer">View SEC filing</a>
      {" · "}{rows.length} disclosed positions. Risk ratings cover {percent(covered)} by weight. These holdings are not filtered by your risk level.</p>
    <ul className="invest-peer-list">{rows.slice(0, visible).map(({ ticker, name, weight }, i) => {
      const userWeight = ticker && mine.get(ticker);
      return <li key={`${ticker}-${i}`}>
        {ticker ? <button className="invest-stock" type="button" onClick={() => onOpen(ticker)}>
          <span className="invest-logo" aria-hidden="true"><BrandLogo tk={ticker} /></span>
          <span><strong>{ticker}</strong> {displayCompanyName(ticker, name)}
            <small>{riskLabels[bands[ticker] - 1] ?? "Not rated"}{userWeight ? ` · You hold ${percent(userWeight)}` : ""}</small></span>
        </button> : <span>{name}<small>Listing not verified</small></span>}
        <strong>{percent(weight)}</strong>{ticker && addButton(ticker)}
      </li>;
    })}</ul>
    {visible < rows.length && <button type="button" className="invest-link" onClick={() => setVisible(visible + 20)}>
      Show more holdings
    </button>}
  </details>;
}

type Props = {
  ownerId: string; tier: number; bands: Record<string, number>;
  onOpen: (ticker: string) => void; addButton: (ticker: string) => ReactNode; onHoldings: () => void;
};

export function InvestPeers({ ownerId, tier, bands, onHoldings, ...props }: Props) {
  const { portfolio } = useHoldingsSession();
  const unlocked = portfolio?.ownerId === ownerId ? portfolio.positions : undefined;
  const [book, setBook] = useState<Awaited<ReturnType<typeof currentWeights>>>();
  const [managers, setManagers] = useState<PeerManager[] | null>();
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setManagers(undefined);
    read<{ managers: PeerManager[] }>("/api/invest/peer-portfolios", signal)
      .then(data => { if (!signal.aborted) setManagers(data.managers ?? null); })
      .catch(() => { if (!signal.aborted) setManagers(null); });
    return () => controller.abort();
  }, [retry]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setBook(undefined);
    currentWeights(ownerId, unlocked, signal)
      .then(result => { if (!signal.aborted) setBook(result); })
      .catch(() => {
        if (!signal.aborted) setBook({ message: "Could not value every position.", weights: new Map() });
      });
    return () => controller.abort();
  }, [ownerId, unlocked, retry]);

  if (managers === null) return <p role="status">SEC portfolios are unavailable.{" "}
    <button className="invest-link" type="button" onClick={() => setRetry(x => x + 1)}>Retry</button></p>;
  if (!managers || !book) return <p role="status">Comparing disclosed portfolios…</p>;
  const matches = matchPeers(managers, bands, tier, book.weights);
  return <>
    <p>{book.message ? <>Matched by {riskLabels[tier - 1]} risk only. {book.message}{" "}
      <button type="button" className="invest-link" onClick={onHoldings}>Holdings</button></> :
      `Matched on this device by ${riskLabels[tier - 1]} risk (65%) and shared portfolio weight excluding cash (35%).`}</p>
    <p>Quarterly 13F disclosures can lag by 45 days or more. Percentages cover reported long equities, not the manager’s entire portfolio or live trades.</p>
    {matches.length < 4 && <p role="status">{matches.length ? "Fewer than four managers qualify." : "No qualifying filings yet."} Only recent filings with at least 60% risk coverage qualify.</p>}
    {matches.map(match => <PeerDetail {...props} key={match.manager.cik} match={match} mine={book.weights}
      tier={tier} bands={bands} />)}
  </>;
}
