import { readFile, writeFile } from "node:fs/promises";
import { bySic } from "./edgar-sector-map.mjs";
import { STOCK_SECTORS } from "../lib/stockSectors.ts";

const rows = JSON.parse(await readFile(".cache/sec-industries/inventory.json", "utf8"));
const filing = (path) => "https://www.sec.gov/Archives/edgar/data/" + path;

// Use the issuer's filing where its SIC code is broad or differs from its business.
const byCik = new Map([
  [1652044, ["Communication Services", "Digital Advertising", "1652044/000165204426000018/goog-20251231.htm"]],
  [1326801, ["Communication Services", "Digital Advertising", "1326801/000162828026025534/meta-12312025x10kars.htm"]],
  [1751008, ["Communication Services", "Digital Advertising", "1751008/000175100826000010/app-20251231.htm"]],
  [104169, ["Consumer Staples", "Staples Retail", "104169/000010416926000055/wmt-20260131.htm"]],
  [909832, ["Consumer Staples", "Staples Retail", "909832/000090983226000093/cost-20260830.htm"]],
  [29534, ["Consumer Staples", "Staples Retail", "29534/000110465926032325/dg-20260130x10k.htm"]],
  [935703, ["Consumer Staples", "Staples Retail", "935703/000093570326000056/ars2025dltr.pdf#page=11"]],
  [1141391, ["Financials", "Payments", "1141391/000114139126000013/ma-20251231.htm"]],
  [1403161, ["Financials", "Payments", "1403161/000130817925000637/v014524-ars.pdf"]],
  [1181412, ["Industrials", "Aerospace & Satellite Services", "1181412/000162828026036936/spaceexplorationtechnologi.htm"]],
  [1543151, ["Industrials", "Rail & Ground Transportation", "1543151/000154315126000015/uber-20251231.htm"]],
  [1792789, ["Consumer Discretionary", "Delivery & Marketplaces", "1792789/000179278926000013/dash-20251231.htm"]],
  [1838359, ["Technology", "Quantum Computing", "1838359/000110465926023454/rgti-20251231x10k.htm"]],
  [1824920, ["Technology", "Quantum Computing", "1824920/000119312526071562/ionq-20251231.htm"]],
  [1513845, ["Technology", "Cloud Infrastructure", "1513845/000110465926052948/nbis-20251231x20f.htm"]],
  [1274494, ["Technology", "Solar Equipment", "1274494/000127449426000021/fslr-20251231.htm"]],
]);

// PSH is identified in its investment manager's filing. Keep that filing as the
// source without attributing the manager's CIK to the fund.
const byTicker = new Map([
  ["PSH", ["Financials", "Closed-End Funds", "2026053/000114036126016419/ny20040230x28_s1a.htm"]],
]);

const output = new Map();
const missing = [];
for (const { ticker, cik, sic } of rows) {
  const override = byTicker.get(ticker) ?? byCik.get(cik);
  const classification = override
    ? { sector: override[0], industry: override[1], source: filing(override[2]) }
    : bySic.get(Number(sic));

  if (!classification) {
    missing.push(ticker + " (" + (sic ?? "no SIC") + ")");
    continue;
  }
  if (!STOCK_SECTORS.includes(classification.sector) || !classification.industry || output.has(ticker)) {
    throw new Error("Invalid or duplicate classification: " + ticker);
  }
  const { sector, industry, source } = classification;
  output.set(ticker, { sector, industry, cik, sic, ...(source ? { source } : {}) });
}
if (missing.length) throw new Error("Unmapped tickers: " + missing.join(", "));

const entries = [...output].sort(([left], [right]) => left.localeCompare(right, "en"));
const lines = entries.map(([ticker, row]) => "  " + JSON.stringify(ticker) + ": " + JSON.stringify(row));
await writeFile("data/stock-sectors.json", "{\n" + lines.join(",\n") + "\n}\n");
console.log(`Wrote ${output.size} classifications across ${new Set(entries.map(([, row]) => row.sector)).size} sectors`);
