import { existsSync, readFileSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { extname, resolve } from "node:path";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const require = createRequire(import.meta.url);
const ts = require("typescript");
registerHooks({
  resolve(specifier, context, next) {
    if (!specifier.startsWith("@/")) return next(specifier, context);
    const local = specifier.slice(2);
    return next(resolve(extname(local) ? local : local + ".ts"), context);
  },
});
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename);

const { fetchMarketstackDividendPayments, marketstackRequestsPaused, marketstackSymbol } = require("../lib/marketstack.ts");
if (marketstackRequestsPaused()) throw new Error("Marketstack requests are temporarily paused");
const { seedDividendPayments } = require("../lib/dividendHistory.ts");
const quotaFloor = Number(process.argv.find(arg => arg.startsWith("--reserve="))?.slice(10));
const selected = new Set(process.argv.slice(2).filter(arg => !arg.startsWith("--")).map(ticker => ticker.toUpperCase()));
if (!Number.isSafeInteger(quotaFloor) || quotaFloor < 0) throw new Error("Pass --reserve=<remaining requests to keep>");

const base = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!base || !key) throw new Error("Supabase credentials are required");
const headers = { apikey: key, ...(key.startsWith("sb_secret_") ? {} : { Authorization: "Bearer " + key }) };
const tickers = [];
for (let offset = 0; ; offset += 500) {
  const url = new URL("/rest/v1/tickers", base);
  url.search = new URLSearchParams({
    select: "ticker,currency:edgar_snapshot->>reportingCurrency", ticker: "neq.TEST", name: "not.is.null",
    order: "ticker.asc", limit: "500", offset: String(offset),
  }).toString();
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(8_000) });
  if (!response.ok) throw new Error("Could not read ticker directory");
  const rows = await response.json();
  tickers.push(...rows);
  if (rows.length < 500) break;
}

const symbols = new Map();
for (const { ticker, currency } of tickers) {
  if (selected.size && !selected.has(ticker)) continue;
  const symbol = marketstackSymbol(ticker);
  const cashCurrency = symbol.endsWith(".TO") ? "CAD" : "USD";
  // The endpoint has no currency field. Foreign-currency filings are handled by their issuer/SEC sources.
  if (currency && currency !== cashCurrency) continue;
  if (/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol)) symbols.set(symbol, { ticker, cashCurrency });
}
const cutoff = new Date();
cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 6);
const from = cutoff.toISOString().slice(0, 10);
const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Toronto", dateStyle: "short" }).format(new Date());
const all = [...symbols.keys()];
const seen = new Set();
const failures = [];
let remaining = null;
let added = 0;
let checked = 0;

const batchSize = 10;
for (let i = 0; i < all.length; i += batchSize) {
  const batch = all.slice(i, i + batchSize);
  if (remaining !== null && remaining - batch.length < quotaFloor) break;
  const data = await fetchMarketstackDividendPayments(batch, from);
  remaining = data.remaining;
  if (remaining === null) throw new Error("Marketstack did not report remaining quota");
  if (data.total != null && data.total > data.rows.length) {
    failures.push(...batch);
    continue;
  }
  const payments = new Map();
  for (const row of data.rows) {
    const identity = symbols.get(row.symbol);
    const date = row.payment_date?.slice(0, 10);
    if (!identity || !batch.includes(row.symbol) || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date)
      || date > today || !Number.isFinite(row.dividend) || row.dividend <= 0) continue;
    payments.set(identity.ticker, [...(payments.get(identity.ticker) ?? []), {
      date, amount: row.dividend, currency: identity.cashCurrency, source: "https://marketstack.com/documentation",
    }]);
  }
  for (const [ticker, rows] of payments) {
    try {
      seen.add(ticker);
      added += await seedDividendPayments(ticker, rows);
    } catch {
      failures.push(ticker);
    }
  }
  checked += batch.length;
  if (checked % 100 === 0) console.log(JSON.stringify({ checked, total: all.length, added, remaining }));
  await new Promise(resolve => setTimeout(resolve, 230));
}
console.log(JSON.stringify({ checked, total: all.length, withPayDates: seen.size, added, remaining, failures }));
