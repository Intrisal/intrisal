"use client";

import { useEffect, useState } from "react";

import { BrandLogo } from "@/components/BrandLogo";
import type { EtfAllocation, EtfExposure, EtfOverview } from "@/lib/etfHoldingsTypes";
import { exchangeOf, isKnownFund, isSearchableTicker, normalizeTicker } from "@/lib/market";
import universe from "@/lib/marketstackUniverse.json";

const coveredTickers = new Set([...universe.stocks, ...universe.etfs].map(normalizeTicker));

const cachedExposure = new Map<string, { data: EtfExposure; expires: number }>();
const percent = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
const formatDate = (value: string) => date.format(new Date(value + "T00:00:00Z"));


const views = ["Sector", "Geography", "Market cap", "Factors"] as const;
const colors = ["#518dfa", "#53cdb3", "#b098ef", "#f1b767", "#eb868b", "#64c4ed", "#aaca70", "#e59fd3"];
function color(i: number) { return colors[i] ?? `hsl(${(i * 137.508) % 360} 62% 65%)`; }

function holdingTicker(symbol: string | null) {
  if (!symbol?.trim()) return "";
  return normalizeTicker(symbol.trim().replace("/", "."));
}

function logoTicker(symbol: string | null) {
  const ticker = holdingTicker(symbol);
  return /^[A-Z][A-Z0-9.]{0,10}$/.test(ticker) ? ticker : "";
}

function canOpenHolding(ticker: string) {
  return Boolean(ticker)
    && /^[A-Z][A-Z0-9]{0,7}(?:[.-][A-Z0-9]{1,3})?$/.test(ticker)
    && isSearchableTicker(ticker)
    && (coveredTickers.has(ticker) || Boolean(exchangeOf(ticker)) || isKnownFund(ticker));
}

function HoldingMark({ symbol, name }: { symbol: string | null; name: string }) {
  const ticker = logoTicker(symbol);
  return <span className="fund-holding-logo" aria-hidden="true">
    {ticker ? <BrandLogo tk={ticker} /> : (name.trim().charAt(0).toUpperCase() || "•")}
  </span>;
}

function Allocation({ allocation }: { allocation: EtfAllocation }) {
  const [selected, select] = useState(0);
  const rows = allocation.rows;
  const active = rows[selected] ?? rows[0];
  const total = Math.max(100, rows.reduce((sum, row) => sum + Math.max(row.weight, 0), 0));
  const ends = rows.map((row, i) => rows.slice(0, i).reduce((sum, item) => sum + Math.max(item.weight, 0), 0));
  return <>
    <div className="fund-wheel">
      <svg viewBox="0 0 220 220" aria-hidden="true">
        <circle cx="110" cy="110" r="94" stroke="var(--line)" />
        {rows.map(({ label, weight }, i) => {
          const length = Math.max(0, weight * 100 / total);
          const gap = length === 100 ? 0 : Math.min(.36, length / 6);
          return <circle key={label} cx="110" cy="110" r="94" pathLength="100"
            transform="rotate(-90 110 110)" stroke={color(i)}
            strokeDasharray={length - gap + " 100"} strokeDashoffset={-ends[i] * 100 / total}
            onPointerEnter={() => select(i)} onClick={() => select(i)}
            className={i === selected ? "chosen" : ""} />;
        })}
      </svg>
      <div><strong>{percent.format(active.weight)}%</strong><span>{active.label}</span></div>
    </div>
    <div className="fund-key">
      {rows.map(({ label, weight }, i) => <button type="button" key={label} aria-pressed={selected === i}
        onPointerEnter={() => select(i)} onFocus={() => select(i)} onClick={() => select(i)}>
        <i style={{ background: color(i) }} />{label}<b>{percent.format(weight)}%</b>
      </button>)}
    </div>
    <footer><a href={allocation.source} target="_blank" rel="noreferrer">{allocation.sourceLabel} ↗</a>
      {allocation.asOf && formatDate(allocation.asOf)}</footer>
  </>;
}

export function EtfAdvanced({ ticker, overview, onOpenTicker }: {
  ticker: string;
  overview: Partial<EtfOverview> | null;
  onOpenTicker?: (ticker: string) => void;
}) {
  const [result, setResult] = useState<{ data?: EtfExposure; failed?: boolean } | null>(
    () => {
      const cached = cachedExposure.get(ticker);
      return cached && cached.expires > Date.now() ? { data: cached.data } : null;
    },
  );
  useEffect(() => {
    const cached = cachedExposure.get(ticker);
    if (cached && cached.expires > Date.now()) return;
    const controller = new AbortController();
    fetch(`/api/stock/${encodeURIComponent(ticker)}/etf-holdings?exposure=1`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("ETF exposure unavailable");
        const data: EtfExposure = await response.json();
        if (controller.signal.aborted) return;
        cachedExposure.set(ticker, { data, expires: Date.now() + 300_000 });
        setResult({ data });
      })
      .catch(() => { if (!controller.signal.aborted) setResult({ failed: true }); });
    return () => controller.abort();
  }, [ticker]);

  const exposure = result?.data;
  const top = overview?.data?.holdings;
  const weighted = !overview?.data?.grossWeights && top?.length && top.every(row => row.weight !== null && row.ounces === undefined) ? top : null;
  const largest = weighted ? Math.max(...weighted.map(row => row.weight!)) : null;
  const topFive = weighted && weighted.length >= 5
    ? weighted.map(row => row.weight!).sort((a, b) => b - a).slice(0, 5).reduce((sum, weight) => sum + weight, 0)
    : null;

  const combined = weighted?.reduce((sum, row) => sum + row.weight!, 0);
  const [view, setView] = useState<number>(0);
  const allocation = [exposure?.sector, exposure?.country, exposure?.marketCap][view];
  const median = exposure?.medianMarketCap;
  const factors = exposure?.factors;
  const noMarketCap = view === 2 && ["AGG", "BND", "SGOV", "GLD"].includes(ticker);
  const unavailable = noMarketCap ? "Stock market capitalization does not apply to this fund."
    : view === 3 && ticker === "DRAM" ? "Factor estimates require 52 weeks of trading history."
    : views[view] + " breakdown unavailable for " + ticker + ".";
  const extent = Math.max(1, ...factors?.rows.map(row => Math.abs(row.coefficient)) ?? []);
  const data = overview?.data;
  const showQuantity = top?.some(row => row.ounces !== undefined);
  return <div className="etf-advanced panel">
    <section>
      <header><h2>Top holdings</h2>{top?.length ? <span>{ticker} · Top {top.length}{combined !== undefined && ` · ${percent.format(combined)}% of assets`}</span> : null}</header>
      {largest !== null && <div className="fund-summary">
        <div>Largest position<strong>{percent.format(largest)}%</strong></div>
        {topFive !== null && <div>Top five combined<strong>{percent.format(topFive)}%</strong></div>}
        <div className="fund-rail" aria-hidden="true">
          {weighted?.map(({weight}, i) => <i key={i} style={{ width: weight + "%", background: color(i) }} />)}
        </div>
      </div>}
      {data && top?.length ? <>
        <div className="fund-table">
          <table>
            <thead><tr><th>Holding</th>{!showQuantity && <th>Symbol</th>}<th>{showQuantity ? "Troy ounces" : "Weight"}</th></tr></thead>
            <tbody>{top.map(({name, symbol, weight, ounces}, i) => {
              const openTicker = holdingTicker(symbol);
              const openHolding = canOpenHolding(openTicker) && onOpenTicker ? () => onOpenTicker(openTicker) : undefined;
              return <tr key={i} data-open={openHolding ? "true" : undefined} onClick={openHolding}>
                <th scope="row">{openHolding
                  ? <button type="button" className="fund-holding-open" aria-label={"View " + name + " (" + openTicker + ")"}
                    onClick={event => { event.stopPropagation(); openHolding(); }}>
                    <HoldingMark symbol={symbol} name={name} />{name}
                  </button>
                  : <><HoldingMark symbol={symbol} name={name} />{name}</>}</th>
                {!showQuantity && <td>{symbol ?? "—"}</td>}
                <td>{ounces !== undefined ? ounces.toLocaleString("en-US") : weight === null ? "—" : weight.toFixed(2) + "%"}</td>
              </tr>;
            })}</tbody>
          </table>
        </div>
        {data.grossWeights && <p>Reported position weights include swaps and collateral. Gross weights can exceed 100%.</p>}
        <footer>
          {data.sourceLabel !== "Marketstack" && <a href={data.source} target="_blank" rel="noreferrer">{data.sourceLabel} ↗</a>}
          {formatDate(data.asOf)}
        </footer>
      </> : <p role="status">{data === undefined ? "Loading holdings…" : overview?.holdingsError ? "Holdings couldn’t be loaded." : "Holdings unavailable for this ETF."}</p>}
    </section>
    <section aria-busy={!result}>
      <header><h2>Exposure</h2></header>
      <div className="fund-switch" role="group" aria-label="Exposure breakdown">
        <i style={{transform: "translateX(" + view * 100 + "%)"}} />
        {views.map((name, i) => <button type="button" key={name} aria-pressed={i === view} onClick={() => setView(i)}>{name}</button>)}
      </div>
      <div key={view} className="fund-detail">
        {view === 2 && median && <a className="fund-median" href={median.source} target="_blank" rel="noreferrer">
          Median market cap <b>{median.value}</b> · Vanguard ↗ {median.asOf && formatDate(median.asOf)}</a>}
        {view === 3 && factors ? <>
          <div className="fund-factors">
            <h3>Factor sensitivity</h3>
            {factors.rows.map(({label, coefficient}) => <div key={label}>{label}
              <span><i style={{width: Math.abs(coefficient) / extent * 50 + "%", ...(coefficient < 0 ? {right:"50%",background:"#eb868b"} : {left:"50%"})}} /></span>
              <b>{coefficient > 0 ? "+" : ""}{coefficient.toFixed(2)}</b></div>)}
          </div>
          <p>Estimated sensitivity to US ETF benchmarks using {factors.observations} weekly returns through {formatDate(factors.through)}. Prices use each fund’s listing currency.</p>
        </> : allocation?.rows.length ? <Allocation allocation={allocation} /> :
          <p role="status">{!result ? "Loading exposure…" : result.failed ? "Exposure couldn’t be loaded." : unavailable}</p>}
      </div>
    </section>
  </div>;
}
