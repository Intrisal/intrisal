import { require } from "./market-runtime.mjs";
import { writeFileSync } from "node:fs";
const { latestFinancialFiling, listFinancialFilings, loadFormalFilingFacts } = require("../lib/edgar.ts");
const { trackedFilingIssuers } = require("../lib/stockStore.ts");

// Presentation only. Don't splice annual 20-F/40-F amounts into quarterly histories.
const symbols = "AZN BN BP CNI EQNR FFH IOR NEE.PN PBR PBR.A SAN SONY TRI TU UL".split(" ");
const directory = await trackedFilingIssuers();
const output = {};
for (const ticker of symbols) {
  const { cik, currency } = directory.find(i => i.ticker === ticker);
  const filing = await latestFinancialFiling(cik);
  const annual = !["IOR", "NEE.PN"].includes(ticker);
  if (!filing?.periodEnd || !currency || !(annual ? /^(20-F|40-F)/ : /^10-Q/).test(filing.form)) throw Error(ticker);
  const recent = annual ? [] : await listFinancialFilings(cik, "2025-01-01", false, { recentOnly: true });
  const facts = await loadFormalFilingFacts(cik, filing, recent, undefined, ticker);
  if (+facts.cik !== cik) throw Error(ticker);
  const series = [];
  function add(label, tag, perShare = false, instant = false) {
    const candidates = new Map();
    for (const ns of Object.values(facts.facts)) {
      const points = ns[tag]?.units?.[currency + (perShare ? "/shares" : "")] ?? [];
      for (const p of points) {
        if (!p.filed || !p.accn || p.end > filing.periodEnd || !Number.isFinite(p.val)) continue;
        if (!(annual ? /^(20-F|40-F)/ : /^10-[KQ]/).test(p.form) && !(ticker === "CNI" && p.form === "6-K")) continue;
        if (ticker === "CNI" && !p.end.endsWith("-12-31")) continue;
        const days = (Date.parse(p.end) - Date.parse(p.start)) / 86400000;
        if (instant ? !!p.start : !(annual ? days >= 345 && days <= 380 : days >= 77 && days <= 104)) continue;
        const old = candidates.get(p.end);
        if (!old || old.filed < p.filed) candidates.set(p.end, { ...p });
        else if (old.filed === p.filed && old.val !== p.val) old.conflict = true;
      }
    }
    const rows = [];
    for (const p of [...candidates.values()].sort((a,b) => b.end.localeCompare(a.end))) {
      const days = (Date.parse(rows[0]?.end) - Date.parse(p.end)) / 86400000;
      // Only compare EPS restated on the same filing's share basis.
      if (perShare && rows.length && rows[0].accn !== p.accn) break;
      if (p.conflict || (rows.length && !(annual ? days >= 345 && days <= 385 : days >= 77 && days <= 104))) break;
      rows.unshift(p);
    }
    if (rows.length < 2 || rows.at(-1).end !== filing.periodEnd || (rows.at(-1).accn !== filing.accession && !(ticker === "CNI" && rows.at(-1).filed === filing.filed))) return;
    series.push({ label, tag, perShare, dates: rows.map(p=>p.end), values: rows.map(p=>perShare ? p.val : p.val/1e9), accessions: rows.map(p=>p.accn) });
  }
  if (ticker === "FFH") add("Insurance revenue", "InsuranceRevenue");
  else if (ticker !== "IOR") add("Revenue", ticker === "CNI" ? "RevenueFromContractWithCustomerExcludingAssessedTax" :
    ticker === "NEE.PN" ? "RegulatedAndUnregulatedOperatingRevenue" : "Revenue");
  add("Operating income", annual && ticker !== "CNI" ? "ProfitLossFromOperatingActivities" : "OperatingIncomeLoss");
  add("Net income including minority interests", "ProfitLoss");
  if (["CNI","IOR"].includes(ticker)) add("Net income", "NetIncomeLoss");
  if (!["NEE.PN","PBR.A"].includes(ticker)) add("Diluted EPS", ["IOR","CNI"].includes(ticker) ? "EarningsPerShareDiluted" : "DilutedEarningsLossPerShare", true);
  add("Total assets", "Assets", false, true);
  console.log(ticker, series.map(s=>s.label+" "+s.values.at(-1)).join(", "));
  if (!series.length) throw Error(ticker);
  output[ticker] = { cik, currency, annual, end: filing.periodEnd, series };
}
writeFileSync("data/sec-reported-charts.json", JSON.stringify(output,null,2)+"\n");
