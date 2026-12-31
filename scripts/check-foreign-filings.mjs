import { require } from "./market-runtime.mjs";

const { foreignIssuers, isForeignIssuer } = require("../lib/foreignQuarter.ts");
const { inspectForeignIssuer } = require("../lib/foreignRefresh.ts");

// Exercise exactly the discovery and validation used by the daily EDGAR job.
// No queue claims, database updates or cache invalidations.
const tickers = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(foreignIssuers);
for (const ticker of tickers) {
  try {
    if (!isForeignIssuer(ticker)) throw new Error("No validated parser");
    const { previous, next } = await inspectForeignIssuer(ticker);
    console.log(ticker, previous.revenue.ends.at(-1), next
      ? ["pending", next.lastReportEnd, next.reportingCurrency, next.filingAccession].join(" ")
      : "no new quarter");
  } catch (error) {
    console.error(ticker, error.message);
    process.exitCode = 1;
  }
}
