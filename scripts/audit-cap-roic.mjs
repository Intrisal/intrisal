// Read-only check of market cap and ROIC for every stored stock.
// Usage: node scripts/audit-cap-roic.mjs [output.json]
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { require } from "./market-runtime.mjs";
const store = require("../lib/stockStore.ts");
const { isKnownFund } = require("../lib/market.ts");
const { currentMarketCap } = require("../lib/marketCap.ts");
const { marketstackSymbol } = require("../lib/marketstack.ts");
const tickers = (await store.listSignalHistoryTickers()).filter(t => !isKnownFund(t));
const rows = [];
for (let i = 0; i < tickers.length; i += 40) {
  const batch = tickers.slice(i, i + 40);
  const [companies, { quotes }, projections] = await Promise.all([
    store.readTickers(batch), store.readStoredQuotes(batch, true, false),
    Promise.all(batch.map(t => store.readFundamentalProjection(t, "charts,quarterly_charts,quarterly_currency,latest_period").catch(() => null))),
  ]);
  const byTicker = new Map(companies.map(row => [row.ticker, row]));
  batch.forEach((ticker, n) => {
    const row = byTicker.get(ticker), filing = row?.edgar_snapshot, quote = quotes[ticker], roic = projections[n]?.charts?.roic;
    if (!row || store.isStoredFund(row)) return;
    const end = filing?.revenue?.ends?.at(-1) ?? null;
    const balance = filing?.balances?.[end];
    const cik = filing?.cik ?? row.cik;
    const file = ".cache/sec-facts/CIK" + String(cik).padStart(10, "0") + ".json";
    let point = null;
    if (cik && existsSync(file)) {
      const facts = JSON.parse(readFileSync(file, "utf8")).body.facts ?? {};
      const points = [["us-gaap", "CommonStockSharesOutstanding"], ["dei", "EntityCommonStockSharesOutstanding"], ["ifrs-full", "NumberOfSharesOutstanding"]]
        .flatMap(([group, tag]) => (facts[group]?.[tag]?.units?.shares ?? []).map(p => ({ tag, end: p.end, val: p.val / 1e9, filed: p.filed })));
      point = points.sort((a, b) => b.end.localeCompare(a.end) || b.filed.localeCompare(a.filed))[0] ?? null;
    }
    rows.push({
      ticker, cik, end, frequency: filing?.periodFrequency ?? "quarterly", currency: filing?.reportingCurrency ?? "USD",
      listing: marketstackSymbol(ticker), price: quote?.price ?? null, priceDate: quote?.date ?? null,
      shares: filing?.sharesOutstandingBillions ?? null, basis: balance?.reportedShares ?? balance?.shares ?? null, estimated: !!balance?.sharesEstimated,
      cap: filing ? currentMarketCap(ticker, filing, quote?.price ?? null) : null, point, financial: !!filing?.isFinancial,
      latest: projections[n]?.latest_period ?? null, roicEnd: roic?.ends?.at(-1) ?? null, roicCount: roic?.ends?.length ?? 0, roic: roic?.values?.at(-1) ?? null,
    });
  });
}
writeFileSync(process.argv[2] ?? "../cap-roic-audit.json", JSON.stringify(rows));
const list = (name, test) => { const hit = rows.filter(test).map(r => r.ticker); console.log(`${name}: ${hit.length}${hit.length ? " " + hit.join(" ") : ""}`); };
console.log("stocks:", rows.length);
list("no filing data", r => !r.end);
list("no price", r => r.price == null);
list("market cap missing", r => r.end && r.cap == null);
list("ROIC current", r => r.end && r.roicEnd === r.end);
list("ROIC behind", r => r.end && r.roicEnd && r.roicEnd !== r.end);
list("ROIC empty", r => r.end && !r.roicEnd);
