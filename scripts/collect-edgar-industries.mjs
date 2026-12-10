import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isKnownFund, normalizeTicker } from "../lib/market.ts";

const cache = ".cache/sec-industries";
const priorSubmissions = process.env.INTRISAL_EDGAR_SUBMISSIONS_CACHE;
const secHeaders = { "User-Agent": process.env.SEC_USER_AGENT || "Intrisal contact@intrisal.com" };
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const base = process.env.SUPABASE_URL?.replace(/\/$/, "");
if (!key || !base) throw new Error("Load the Intrisal environment before running the collector.");
const dbHeaders = { apikey: key, ...(!key.startsWith("sb_secret_") && { Authorization: "Bearer " + key }) };

async function readJson(file) {
  try { return JSON.parse(await readFile(file, "utf8")); }
  catch (error) {
    if (error.code !== "ENOENT") throw error;
    return null;
  }
}

let nextRequest = 0;
async function secJson(url) {
  const at = Math.max(Date.now(), nextRequest);
  nextRequest = at + 300;
  if (at > Date.now()) await new Promise(resolve => setTimeout(resolve, at - Date.now()));
  const response = await fetch(url, { headers: secHeaders, signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error("SEC HTTP " + response.status);
  return response.json();
}

await mkdir(cache, { recursive: true });
const tickerFile = join(cache, "company_tickers.json");
const directory = (await readJson(tickerFile)) ?? await secJson("https://www.sec.gov/files/company_tickers.json");
await writeFile(tickerFile, JSON.stringify(directory));
const ciksBySymbol = new Map(Object.values(directory).map(row => [normalizeTicker(row.ticker), Number(row.cik_str)]));
const inventory = [];
for (let offset = 0; ; offset += 500) {
  const query = new URLSearchParams({ select: "ticker,name,cik", order: "ticker.asc", limit: "500", offset: String(offset) });
  const response = await fetch(base + "/rest/v1/tickers?" + query, { headers: dbHeaders, signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error("Ticker inventory HTTP " + response.status);
  const rows = await response.json();
  inventory.push(...rows);
  if (rows.length < 500) break;
}

// The checked-in inventory has reviewed stock/fund types. Match the app's
// fund detection for any new database rows absent from that inventory.
const inventoryCsv = await readFile("DB_TICKERS.csv", "utf8");
const reviewedFunds = new Set(inventoryCsv.split(/\r?\n/).flatMap(line => {
  const match = /^([^,]+),(?:"(?:[^"]|"")*"|[^,]*),ETF,/.exec(line);
  return match ? [match[1]] : [];
}));
const stocks = inventory.filter(({ ticker, name, cik }) => ticker !== "TEST"
  && !reviewedFunds.has(ticker) && !isKnownFund(ticker)
  && (cik || !/\b(?:ETFS?|EXCHANGE[- ]TRADED FUND|TRUST|FUND|SHARES|MINISHARES|ULTRAPRO|ULTRASHORT)\b|^(?:ProShares|iShares|SPDR|Vanguard|Direxion|Global X|ARK|WisdomTree|Avantis|PIMCO|Invesco|VanEck|Schwab|Fidelity)\b/i.test(name ?? "")));
const issuers = new Map();

for (const stock of stocks) {
  const cik = stock.ticker === "T.TO" ? 868675 : ciksBySymbol.get(normalizeTicker(stock.ticker)) ?? Number(stock.cik);
  stock.cik = cik || null;
  if (cik && !issuers.has(cik)) issuers.set(cik, null);
}

const queue = [...issuers.keys()];
let done = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let cik; (cik = queue.shift()) !== undefined; ) {
    const padded = "CIK" + String(cik).padStart(10, "0");
    const file = join(cache, padded + ".json");
    try {
      const saved = await readJson(file);
      const prior = !saved && priorSubmissions
        ? await readJson(join(priorSubmissions, padded + "-submissions.json")) : null;
      const submission = saved ?? (prior?.sic ? prior : await secJson("https://data.sec.gov/submissions/" + padded + ".json"));
      const industry = { sic: submission.sic ?? null, description: submission.sicDescription ?? null, issuer: submission.name ?? submission.issuer ?? null };
      await writeFile(file, JSON.stringify(industry));
      issuers.set(cik, industry);
    } catch (error) {
      console.warn(padded + ": " + error.message);
    }
    if (++done % 50 === 0) console.log(`${done} of ${issuers.size} SEC issuers checked`);
  }
}));

const output = stocks.map(stock => ({ ...stock, ...(issuers.get(stock.cik) ?? { sic: null, description: null }) }));
await writeFile(join(cache, "inventory.json"), JSON.stringify(output, null, 2) + "\n");
console.log(`${output.length} tracked stocks, ${output.filter(row => row.sic && row.sic !== "0000").length} with SEC SIC metadata`);
