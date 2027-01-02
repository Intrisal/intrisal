/**
 * Reads capital spending from the cash-flow statement of each 10-K and 10-Q for issuers that report
 * it under their own tags, which SEC Company Facts leaves out. A filing is kept only when the
 * statement's operating cash flow equals the amount SEC publishes for the same report.
 *
 *   node scripts/backfill-capital-spending.mjs [TICKERS] [--since=2019-06-30] [--write]
 *
 * Rerun it after these issuers file a new report. It writes data/valuation-filing-lines.json only.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

/** Lines that make up capital spending. Acquisitions of businesses and of real estate portfolios are excluded. */
export const LINES = {
  TKO: /^purchases? of property/i,
  WY: /^capital expenditures for/i,
  PSX: /^capital expenditures and investments/i,
  COP: /^capital expenditures and investments/i,
  URI: /^(payments for )?purchases of (rental|non-rental) equipment/i,
  TPL: /^purchases? of fixed assets/i,
  CI: /^property and equipment purchases|^purchases? of property and equipment/i,
  PSA: /^capital expenditures|^development and expansion of real estate|^construction in process/i,
  VLO: /^capital expenditures|^deferred turnaround and catalyst/i,
  D: /^plant construction and other property additions/i,
  NEE: /^capital expenditures of|^independent power and other investments|^nuclear fuel purchases|^other capital expenditures/i,
  DTE: /^plant and equipment expenditures/i,
  FRT: /^capital expenditures/i,
  VMRK: /^investment in real estate development|^capital expenditures|^non-real estate capital additions|^improvements to real estate|^additions to non-real estate/i,
  KIM: /^improvements to (operating )?real estate|^improvements to real estate under development/i,
  ESS: /^redevelopment|^development acquisitions|^capital expenditures on rental|^(revenue generating|non-revenue generating|lease-up)/i,
  UUUU: /^additions to (property|mineral)|^purchases? of (property|mineral)|^payments to acquire property/i,
  PLD: /^real estate (and other )?development|^tenant improvements and lease commissions|^property improvements/i,
  VTR: /^(re)?development (and development )?project expenditures|^redevelopment and development|^(other )?capital expenditures/i,
  AEP: /^construction expenditures|^acquisitions? of nuclear fuel/i,
  BEN: /^additions of property and equipment/i,
  HSIC: /^(purchases of (property and equipment|fixed assets)|capitalized software costs)/i,
  IBM: /^(payments for property, plant and equipment|investment in software)/i,
  BXP: /^construction in progress|^building and other capital|^building, pre-development|^tenant improvements/i,
  CLX: /^capital expenditures/i,
  ALL: /^purchases of property and equipment/i,
  ARE: /^additions to (investments in )?real estate/i,
  CPT: /^development and capital improvements/i,
  DOW: /^capital expenditures$/i,
  FCX: /^capital expenditures$/i,
  PFG: /^net \(?purchases\)?( sales)? of property and equipment/i,
  PS: /^purchases of fixed assets/i,
  VYLR: /^capital expenditures/i,
  ED: /^(non-)?utility (capital|construction) expenditures/i,
  CMS: /^capital expenditures/i,
  DLR: /^improvements to investments in real estate/i,
  ETR: /^construction\/capital expenditures|^nuclear fuel purchases|^payments to acquire property, plant|^payments for nuclear fuel/i,
  MAA: /^capital improvements|^development costs/i,
  NVDA: /^purchases related to property and equipment/i,
  REG: /^real estate development and capital improvements/i,
  WAT: /^additions to property, plant/i,
  WTW: /^additions to fixed assets|^capitalized software costs/i,
  VICI: /^payments for real estate under development|^acquisition of property and equipment/i,
  LNT: /^utility (business )?construction|^other construction|^construction and acquisition expenditures/i,
};
/** SEC Company Facts is missing the operating total of some reports from these issuers. */
const MISSING_TOTALS = ["BXP", "CHD", "CLX", "CMS", "DRI", "EBAY", "NEM", "PNR", "RTX"];
/** These issuers can list the lines under each consolidated entity after the group statement, not inside it. */
const LISTED_BY_ENTITY = new Set(["CMS", "FCX", "VLO"]);

/** The group's operating total, adding discontinued operations where the statement shows no combined line. */
export function operatingTotal(lines) {
  const rows = lines.filter((line) => line.value != null && /net cash.*(operating activities|by operations)/i.test(line.label) && !/adjust|changes/i.test(line.label));
  const total = rows.find((line) => !/continu/i.test(line.label));
  const continuing = rows.find((line) => /continuing/i.test(line.label) && !/discontinued/i.test(line.label));
  const discontinued = rows.find((line) => /discontinued/i.test(line.label));
  // RTX gives the continuing total, then a plain operating line under a discontinued-operations heading.
  if (continuing && !(total && discontinued)) return continuing.value + ((discontinued ?? total)?.value ?? 0);
  return total?.value ?? null;
}

const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&#8217;|&#39;/g, "'").replace(/&amp;/g, "&")
  .replace(/&#\d+;|&nbsp;/g, " ").replace(/\s+/g, " ").trim();
function amount(value) {
  const match = value.replace(/[$\s,]/g, "").match(/^(\()?(-?[\d.]+)\)?/);
  return match ? (match[1] ? -1 : 1) * Number(match[2]) : null;
}

/** Year-to-date amounts from an SEC viewer page, or null when the page is not a cash-flow statement. */
export function parseCashFlowPage(html, expectedMonths) {
  const rows = [...html.split(/class="authRefData"/)[0].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((match) => match[1]);
  const cells = (row) => [...row.matchAll(/<t[dh]([^>]*)>([\s\S]*?)<\/t[dh]>/g)]
    .map(([, attributes, body]) => ({ attributes, span: Number(attributes.match(/colspan="(\d+)"/)?.[1] ?? 1), text: text(body) }));
  const head = rows.length ? cells(rows[0]) : [];
  const title = head[0]?.text ?? "";
  if (!/cash ?flow/i.test(title) || /parenthetical|supplement|details/i.test(title)) return null;
  const scale = /in thousands/i.test(title) ? 1e3 : /in millions/i.test(title) ? 1e6 : 1;
  let column = 0;
  let longest = null;
  for (const cell of head.slice(1)) {
    const months = Number(cell.text.match(/(\d+) Months? Ended/i)?.[1] ?? 0);
    // Some quarterly statements also show the prior fiscal year, so the longest column can be the wrong one.
    if (months && (!longest || (longest.months !== expectedMonths && (months === expectedMonths || months > longest.months)))) longest = { months, column };
    column += cell.span;
  }
  if (!longest) return null;
  const lines = rows.slice(1).flatMap((row) => {
    const values = cells(row);
    // The first heading also spans a column for the label's footnotes when there are any.
    const value = amount(values[head[0].span + longest.column]?.text ?? "");
    return values.length ? [{ label: values[0].text, tag: row.match(/defref_([\w-]+)/)?.[1]?.replace("us-gaap_", "") ?? "",
      value: value == null ? null : value * scale }] : [];
  });
  return { title, months: longest.months, lines };
}

/** Lines between the group's operating total and its investing total. Combined reports repeat both for each subsidiary. */
export function investingLines(lines, operatingCash) {
  const start = lines.findIndex((line) => line.value != null && Math.abs(line.value - operatingCash) < 1);
  if (start < 0) return null;
  const end = lines.findIndex((line, i) => i > start && line.value != null && /^(?!other).*cash.*investing/i.test(line.label));
  return end < 0 ? null : lines.slice(start + 1, end);
}

async function main() {
  process.env.INTRISAL_SEC_BULK_BACKFILL = "1";
  const { require } = await import(pathToFileURL(resolve("scripts/market-runtime.mjs")).href);
  const { readTicker } = require(resolve("lib/stockStore.ts"));
  const { listFinancialFilings, loadCompanyFacts, secFetch } = require(resolve("lib/edgar.ts"));
  const args = process.argv.slice(2);
  const since = args.find((arg) => arg.startsWith("--since="))?.slice(8) ?? "2019-06-30";
  const only = args.filter((arg) => !arg.startsWith("--"));
  const recovered = JSON.parse(readFileSync(resolve("data/valuation-sec-filings.json"), "utf8"));
  const file = resolve("data/valuation-filing-lines.json");
  const existing = JSON.parse(readFileSync(file, "utf8"));
  const found = [];
  const totals = [];
  async function page(url, months) {
    for (let attempt = 0; ; attempt++) {
      try {
        const response = await secFetch(url, true);
        return response.ok ? parseCashFlowPage(await response.text(), months) : null;
      } catch (error) {
        if (error.status && error.status < 500) throw error;
        // SEC times out on a few old pages every time. That one report is then skipped.
        if (attempt === 2) return null;
        await new Promise((done) => setTimeout(done, 3000));
      }
    }
  }
  async function read(symbol) {
    const { cik } = (await readTicker(symbol)).edgar_snapshot;
    const facts = (await loadCompanyFacts(cik)).facts["us-gaap"];
    const cash = [...(facts.NetCashProvidedByUsedInOperatingActivities?.units?.USD ?? []),
      ...recovered.filter((row) => row.ticker === symbol).flatMap(({ rows, ...report }) => rows
        .filter((row) => row.tag === "NetCashProvidedByUsedInOperatingActivities").map((row) => ({ ...report, ...row })))];
    // Reports with both tagged parts are already combined by lib/displayValuation.ts.
    const parts = (tag) => facts[tag]?.units?.USD ?? [];
    const discontinued = parts("CashProvidedByUsedInOperatingActivitiesDiscontinuedOperations");
    cash.push(...parts("NetCashProvidedByUsedInOperatingActivitiesContinuingOperations").flatMap((row) => {
      const other = discontinued.find((point) => point.accn === row.accn && point.start === row.start && point.end === row.end);
      return other && !cash.some((point) => point.accn === row.accn && point.end === row.end) ? [{ ...row, val: row.val + other.val }] : [];
    }));
    // Fiscal years do not start on fixed dates, so take the period from any fact in the same report.
    const periods = new Map();
    for (const concept of Object.values(facts)) for (const point of concept.units?.USD ?? []) {
      if (!point.start || !point.accn || Date.parse(point.end) - Date.parse(point.start) > 380 * 86_400_000) continue;
      const key = `${point.accn}|${point.end}`;
      if (!periods.has(key) || point.start < periods.get(key)) periods.set(key, point.start);
    }
    const monthsEarlier = (end, count) => {
      const [year, month] = end.split("-").map(Number);
      return new Date(Date.UTC(year, month - count, 1)).toISOString().slice(0, 10);
    };
    const filings = (await listFinancialFilings(cik, since, false)).filter((filing) => /^10-[KQ]$/.test(filing.form ?? ""));
    let position = 7;
    filings.sort((a, b) => a.date.localeCompare(b.date));
    for (const filing of filings) {
      const folder = `https://www.sec.gov/Archives/edgar/data/${cik}/${filing.accession.replaceAll("-", "")}/`;
      let reported = cash.filter((row) => row.accn === filing.accession && row.end === filing.date)
        .sort((a, b) => a.start.localeCompare(b.start))[0];
      if (reported && !LINES[symbol]) continue;
      const start = periods.get(`${filing.accession}|${filing.date}`);
      const months = !reported && start ? Math.round((Date.parse(filing.date) - Date.parse(start)) / (30.44 * 86_400_000))
        : !reported ? Math.round((Date.parse(filing.date) - Date.parse(filings.findLast((other) => other.form === "10-K" && other.date < filing.date)?.date)) / (30.44 * 86_400_000)) : reported && Math.round((Date.parse(reported.end) - Date.parse(reported.start)) / (30.44 * 86_400_000));
      let statement = null;
      const others = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16].filter((n) => n !== position)
        .sort((a, b) => Math.abs(a - position) - Math.abs(b - position));
      for (const number of [position, ...others]) {
        const candidate = await page(`${folder}R${number}.htm`, months);
        // Combined reports also have a page for each subsidiary, and some have a page of cash-flow notes.
        const investing = candidate && reported && investingLines(candidate.lines, reported.val);
        if (!candidate || (reported && !investing)) continue;
        statement ??= candidate;
        if (!investing || !LINES[symbol] || LISTED_BY_ENTITY.has(symbol) || investing.some((line) => LINES[symbol].test(line.label))) {
          statement = candidate;
          position = number;
          break;
        }
      }
      if (!reported && statement && MISSING_TOTALS.includes(symbol)) {
        const val = operatingTotal(statement.lines);
        if (val != null) {
          reported = { start: start ?? monthsEarlier(filing.date, statement.months), val };
          totals.push({ ticker: symbol, accn: filing.accession, url: folder + (filing.document ?? ""), form: filing.form, end: filing.date,
            filed: filing.filed, rows: [{ tag: "NetCashProvidedByUsedInOperatingActivities", ...reported }] });
          console.log(symbol, filing.form, filing.date, "operating total", reported.start, val / 1e6);
        }
      }
      if (!LINES[symbol]) continue;
      const investing = statement && reported ? investingLines(statement.lines, reported.val) : null;
      const matches = (investing ?? []).filter((line) => line.value != null && LINES[symbol].test(line.label) && line.value <= 0);
      if (!matches.length && investing && LISTED_BY_ENTITY.has(symbol)) {
        matches.push(...statement.lines.slice(statement.lines.indexOf(investing.at(-1)) + 1)
          .filter((line) => line.value != null && LINES[symbol].test(line.label) && line.value <= 0 && !/not paid|accrued/i.test(line.label)));
        // CMS lists its 2023 purchase of a power plant under the same label, after its own spending.
        if (symbol === "CMS") matches.splice(1);
      }
      if (!matches.length) {
        console.log(symbol, filing.form, filing.date, "skipped:", !statement ? "no statement" : !reported ? "no SEC total" : !investing ? "total differs" : "no matching line");
        continue;
      }
      const capex = Math.abs(matches.reduce((sum, line) => sum + line.value, 0));
      console.log(symbol, filing.form, filing.date, capex / 1e6, matches.map((line) => `${line.label.slice(0, 45)}=${-line.value / 1e6}`).join("; "));
      found.push({ symbol, start: reported.start, end: filing.date, filed: filing.filed ?? reported.filed, form: filing.form,
        accn: filing.accession, url: folder + (filing.document ?? ""), capex, gross: null });
    }
  }
  // secFetch spaces the requests; working on a few issuers at once only hides the network delay.
  const queue = only.length ? only : [...new Set([...Object.keys(LINES), ...MISSING_TOTALS])];
  await Promise.all([0, 1, 2, 3].map(async () => { while (queue.length) await read(queue.shift()); }));
  found.sort((a, b) => a.symbol.localeCompare(b.symbol) || a.end.localeCompare(b.end));
  const newTotals = totals.filter((row) => !recovered.some((old) => old.ticker === row.ticker && old.accn === row.accn));
  const added = found.filter((row) => !existing.some((old) => old.symbol === row.symbol && old.accn === row.accn && old.capex != null));
  console.log(`${found.length} reports read, ${added.length} new. ${newTotals.length} missing operating totals.`);
  if (args.includes("--write") && newTotals.length) {
    writeFileSync(resolve("data/valuation-sec-filings.json"), `${JSON.stringify([...recovered, ...newTotals], null, 2)}\n`);
  }
  if (args.includes("--write") && added.length) {
    writeFileSync(file, `${JSON.stringify([...existing, ...added], null, 2)}\n`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
