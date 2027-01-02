// Downloads each stock's full price history from Marketstack and compares it with
// the stored closes, much of which came from a one-time Yahoo load. Nothing is written
// to Supabase: review .cache/marketstack-refetch/report.json before replacing rows.
//
//   node scripts/refetch-marketstack-prices.mjs --max-requests=300 [TICKER ...]
//
// Marketstack bills each request, so downloads resume where the last run stopped.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { require } from "./market-runtime.mjs";

const { fetchBatchLatestEod, hasMarketstackKey, marketstackRequestsPaused } = require("../lib/marketstack.ts");
const { adminData } = require("../lib/adminData.ts");

const maxRequests = Number(process.argv.find(arg => arg.startsWith("--max-requests="))?.slice(15));
if (!Number.isSafeInteger(maxRequests) || maxRequests < 1) throw new Error("Pass --max-requests=<most requests to spend>");
if (marketstackRequestsPaused()) throw new Error("Marketstack requests are paused. Lift the pause in lib/marketstack.ts first.");
if (!hasMarketstackKey()) throw new Error("MARKETSTACK_API_KEY is not set");

const DAY = 86_400_000;
// 1,390 calendar days hold at most 993 weekdays, so they stay under Marketstack's 1,000 rows per response.
const WINDOW_DAYS = 1390;
const day = time => new Date(time).toISOString().slice(0, 10);
const dir = ".cache/marketstack-refetch";
mkdirSync(dir, { recursive: true });
const file = ticker => `${dir}/${encodeURIComponent(ticker)}.json`;

async function storedPrices(ticker) {
  const rows = [];
  for (;;) {
    const page = await adminData("price_history", { query: {
      select: "date,close", ticker: "eq." + ticker, order: "date.asc", limit: "1000", offset: String(rows.length),
    } });
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

const requested = process.argv.slice(2).filter(arg => !arg.startsWith("--")).map(ticker => ticker.toUpperCase());
const directory = await adminData("tickers", { query: { select: "ticker", order: "ticker.asc", limit: "5000" } });
const tickers = directory.map(row => row.ticker).filter(ticker => !requested.length || requested.includes(ticker));

let requests = 0;
let stopped;
for (const ticker of tickers) {
  if (existsSync(file(ticker))) continue;
  const stored = await storedPrices(ticker);
  if (!stored.length) continue;
  const windows = [];
  for (let start = Date.parse(stored[0].date); start <= Date.now(); start += WINDOW_DAYS * DAY) {
    windows.push([day(start), day(Math.min(start + (WINDOW_DAYS - 1) * DAY, Date.now()))]);
  }
  if (requests + windows.length > maxRequests) { stopped = "request limit"; break; }
  const bars = [];
  for (const [from, to] of windows) {
    requests += 1;
    const { barsByTicker, failure } = await fetchBatchLatestEod([ticker], from, to);
    if (failure) { stopped = `${ticker}: ${failure instanceof Error ? failure.message : failure}`; break; }
    bars.push(...barsByTicker.get(ticker) ?? []);
  }
  if (stopped) break;

  const fresh = new Map(bars.map(bar => [bar.date, bar.rawClose]));
  const different = [];
  const missing = [];
  for (const { date, close } of stored) {
    const next = fresh.get(date);
    if (next == null) missing.push(date);
    else if (Math.abs(next / close - 1) > 0.005) different.push({ date, stored: close, marketstack: next });
  }
  writeFileSync(file(ticker), JSON.stringify({
    ticker, fetchedAt: new Date().toISOString(), storedRows: stored.length, missing, different,
    rows: bars.map(({ date, rawClose, close, volume, high, low }) => ({ date, close: rawClose, adjusted_close: close, volume, high, low })),
  }));
}

const report = readdirSync(dir).filter(name => name.endsWith(".json") && name !== "report.json").map(name => {
  const { rows, missing, different, ...rest } = JSON.parse(readFileSync(`${dir}/${name}`, "utf8"));
  return { ...rest, marketstackRows: rows.length, missing: missing.length, different: different.length,
    examples: different.slice(0, 3) };
});
writeFileSync(`${dir}/report.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ requests, downloaded: report.length, stopped: stopped ?? null,
  noMarketstackData: report.filter(row => !row.marketstackRows).map(row => row.ticker),
  withGaps: report.filter(row => row.missing).length, withDifferences: report.filter(row => row.different).length }));
if (stopped && stopped !== "request limit") process.exitCode = 1;
