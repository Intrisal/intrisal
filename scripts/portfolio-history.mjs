import { writeFile } from "node:fs/promises";
import { filingUrl, latestFilings, parseReport } from "../lib/thirteenF/filing.ts";
import { secReader } from "../lib/thirteenF/sec.ts";
import managers from "../lib/thirteenF/managers.json" with { type: "json" };
import identifiers from "../lib/thirteenF/identifiers.json" with { type: "json" };
import archive from "../lib/thirteenF/history.json" with { type: "json" };
import { SecUnavailable } from "../lib/thirteenF/sec.ts";

const read = secReader();
const history = {};
let failures = 0;
const today = new Date().toISOString().slice(0, 10);
// These two cover totals differ from the sum of the filed rows by one dollar.
const differences = new Map([["0002043585-26-000022", 1], ["0000905567-26-000003", -1]]);
for (const cik of Object.keys(managers)) {
  try {
    const data = JSON.parse(await read(`https://data.sec.gov/submissions/CIK${cik}.json`));
    const current = latestFilings(cik, data, today).at(-1);
    const { periodEnd } = current;
    // Preserve the detailed option rows where both quarters are already archived.
    const archived = archive[Number(cik)];
    if (archived?.[0].date === periodEnd && archived[0].filed === current.filedAt) continue;
    const date = new Date(periodEnd);
    date.setUTCMonth(date.getUTCMonth() - 2, 0);
    const reports = [];
    for (const period of [periodEnd, date.toISOString().slice(0, 10)]) {
      const filings = latestFilings(cik, data, today, period);
      const positions = new Map();
      for (const [index, filing] of filings.entries()) {
        const report = parseReport(filing, await read(filingUrl(cik, filing.accession) + ".txt"), differences.get(filing.accession));
        if (report.number !== index || (index === 0) !== (filing.form === "13F-HR")) throw Error("Incomplete amendment chain");
        if (report.amendment !== "NEW HOLDINGS") positions.clear();
        for (const [code, name, value] of report.positions.values()) {
          if (positions.has(code)) throw Error("Overlapping amendment");
          positions.set(code, { code, name, ticker: identifiers.map[code] ?? null,
            shares: report.quantities.get(code), value, option: "" });
        }
      }
      const last = filings.at(-1);
      if (!positions.size) throw Error("Empty report");
      reports.push({ date: period, filed: last.filedAt, url: filingUrl(cik, last.accession) + "-index.htm",
        positions: [...positions.values()].sort((a,b) => b.value - a.value) });
    }
    history[cik] = reports;
    console.log(cik, reports.map(r => r.positions.length));
  } catch (error) {
    if (error instanceof SecUnavailable) throw error;
    failures++;
    console.error(cik, error.message);
  }
}
if (failures) throw Error("Incomplete history");
await writeFile(new URL("../lib/thirteenF/comparisons.json", import.meta.url), JSON.stringify(history));
