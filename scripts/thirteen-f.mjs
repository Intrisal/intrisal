// Node 24. Reads public issuer/SEC sources and the tracked ticker snapshot only. Never contacts Supabase.
import { readFile, writeFile } from "node:fs/promises";
import env from "@next/env";
import Papa from "papaparse";
import { loadSnapshot } from "../lib/thirteenF/filing.ts";
import { secReader, SecUnavailable } from "../lib/thirteenF/sec.ts";
import managers from "../lib/thirteenF/managers.json" with { type: "json" };

const local = name => new URL("../" + name, import.meta.url);
const write = (name, data) => writeFile(local(name), JSON.stringify(data, null, 2) + "\n");
const mappingFile = "lib/thirteenF/identifiers.json";
const source = "https://investor.vanguard.com/irr/funds/profile/VTI-AdditionalFundData";

function validCusip(id) {
  if (!/^[A-Z0-9]{8}\d$/.test(id)) return false;
  return [...id].reduce((sum, c, i) => {
    const n = parseInt(c, 36) * (1 + i % 2);
    return sum + Math.floor(n / 10) + n % 10;
  }, 0) % 10 === 0;
}

async function buildIdentifiers() {
  const csv = await readFile(local("DB_TICKERS.csv"), "utf8");
  const stocks = new Set(Papa.parse(csv, { header: true }).data.filter(r => r.Type === "Stock").map(r => r.Ticker));
  const response = await fetch(source, { signal: AbortSignal.timeout(25_000) });
  if (!response.ok) throw new Error(`Vanguard HTTP ${response.status}`);
  const { asOfDate, equityHoldings } = (await response.json()).holdingDetails;
  const ids = new Map(), tickers = new Map();
  for (const item of equityHoldings) {
    const ticker = item.ticker?.trim().replace(/^([A-Z]+)[/-]([A-Z])$/, "$1.$2");
    const id = item.cusip?.trim();
    if (item.securityMainType !== "EQ" || !validCusip(id) || !ticker) continue;
    ids.set(id, ids.has(id) && ids.get(id) !== ticker ? null : ticker);
    tickers.set(ticker, tickers.has(ticker) && tickers.get(ticker) !== id ? null : id);
  }
  const map = Object.fromEntries([...ids].filter(([id, ticker]) =>
    ticker && stocks.has(ticker) && tickers.get(ticker) === id).sort());
  if (!asOfDate || Object.keys(map).length < 400 || map["037833100"] !== "AAPL" ||
      map["02079K107"] !== "GOOG" || map["02079K305"] !== "GOOGL") throw new Error("Unexpected issuer coverage");
  await write(mappingFile, { source, asOfDate, map });
  console.log(`${Object.keys(map).length} unambiguous tracked stock identifiers as of ${asOfDate}`);
}

async function bundle() {
  env.loadEnvConfig(process.cwd());
  const read = secReader();
  const { map, asOfDate } = JSON.parse(await readFile(local(mappingFile), "utf8"));
  const snapshots = [];
  const verified = [];
  for (const [cik, name] of Object.entries(managers)) {
    try {
      const report = await loadSnapshot(read, cik);
      const mapped = report.positions.filter(([id]) => map[id]).length;
      const bundled = report.positions.length <= 150 && mapped > 0;
      verified.push({ cik, periodEnd: report.periodEnd, filedAt: report.filedAt,
        accessions: report.accessions, positions: report.positions.length, mapped, bundled });
      if (bundled) snapshots.push(report);
      console.log(`${name}: ${report.periodEnd}, ${mapped}/${report.positions.length} mapped`);
    } catch (error) {
      if (error instanceof SecUnavailable) throw error;
      console.warn(`${name}: ${error.message}`);
    }
  }
  if (snapshots.length < 10 || verified.length < 50) throw new Error("Insufficient verified coverage; keeping old bundle");
  await writeFile(local("lib/thirteenF/bundled.json"), "[\n" + snapshots.map(s => JSON.stringify(s)).join(",\n") + "\n]\n");
  await write("scripts/db_state_data/thirteen_f_coverage.json", {
    generated: new Date().toISOString(), identifierDate: asOfDate, verified,
  });
  console.log(`${verified.length} verified, ${snapshots.length} bundled`);
}

if (process.argv[2] === "--identifiers") await buildIdentifiers();
else if (process.argv[2] === "--bundle") await bundle();
else throw new Error("Choose --identifiers or --bundle");
