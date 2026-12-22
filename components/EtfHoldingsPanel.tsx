"use client";

import type { EtfOverview } from "@/lib/etfHoldingsTypes";

const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
});

export function EtfHoldingsPanel({ overview }: { overview: Partial<EtfOverview> | null }) {
  const data = overview?.data;
  const showQuantity = data?.holdings.some(holding => holding.ounces !== undefined);
  const weight = !data?.grossWeights && !showQuantity && data?.holdings.length && data.holdings.every(holding => holding.weight !== null)
    ? data.holdings.reduce((sum, holding) => sum + holding.weight!, 0) : undefined;
  return (
    <aside className="etf-holdings-panel" aria-label="ETF holdings" aria-busy={data === undefined}>
      <header className="etf-holdings-head">
        <h2>{data?.holdings.length === 10 ? "Top 10 Holdings" : "Top Holdings"}</h2>
        {weight !== undefined && <span className="etf-holdings-total">{weight.toFixed(2)}% of assets</span>}
      </header>
      {data === undefined ? (
        <div className="etf-holdings-state" role="status">Loading holdings…</div>
      ) : data ? (
        <>
          <table className="etf-holdings-table">
            <thead>
              <tr><th scope="col">Name</th>{!showQuantity && <th scope="col">Symbol</th>}<th scope="col">{showQuantity ? "Troy ounces" : "Weight"}</th></tr>
            </thead>
            <tbody>
              {data.holdings.map(({ name, symbol, weight, ounces }, index) => (
                <tr key={`${symbol ?? name}-${index}`}>
                  <th scope="row" data-tooltip={name}>{name}</th>
                  {!showQuantity && <td className="etf-holdings-symbol">{symbol ?? "—"}</td>}
                  <td>{ounces !== undefined ? ounces.toLocaleString("en-US") : weight === null ? "—" : weight.toFixed(2) + "%"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <footer className="etf-holdings-footer">
            <time dateTime={data.asOf}>As of {dateFormat.format(new Date(data.asOf + "T00:00:00Z"))}</time>
            {data.sourceLabel !== "Marketstack" && <a href={data.source} target="_blank" rel="noreferrer">{data.sourceLabel} <span aria-hidden="true">↗</span></a>}
          </footer>
        </>
      ) : (
        <p className="etf-holdings-state" role="status">
          {overview?.holdingsError ? "Holdings couldn’t be loaded." : "Holdings unavailable for this ETF."}
        </p>
      )}
    </aside>
  );
}
