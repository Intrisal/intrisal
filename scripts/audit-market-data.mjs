// Read-only dev/Muse entry point. Import readAuditData for bulk audits instead
// of downloading price_history or multi-year valuation JSON on each pass.
import { require } from "./market-runtime.mjs";
import { pathToFileURL } from "node:url";
const { readPrices, readRatingSeries, readStockValuationVersion } = require("../lib/stockStore.ts");
const { workflowUsage } = require("../lib/workflowUsage.ts");

export async function readAuditData(ticker) {
  const history = await readPrices(ticker, Infinity);
  const version = await readStockValuationVersion(ticker);
  const series = version && version.revision === version.valuation_revision
    ? await readRatingSeries(ticker, version.revision) : null;
  // A pending valuation is never silently substituted for a current one.
  return { history, series };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const symbols = [...new Set(process.argv.slice(2).map(value => value.toUpperCase()))];
  if (!symbols.length) throw new Error("Specify tickers, e.g. node scripts/audit-market-data.mjs MSFT GOOG");
  for (const ticker of symbols) {
    const usage = { dbRequests: 0, dbResponseBytes: 0, priceBytes: 0, valuationBytes: 0 };
    const { history, series } = await workflowUsage.run(usage, readAuditData, ticker);
    console.log(JSON.stringify({ ticker, dates: history?.dates.length, asOf: history?.asOf,
      valuation: series ? "published" : "unavailable or pending", ...usage }));
  }
}
