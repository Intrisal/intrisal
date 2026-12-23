import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { registerHooks } from "node:module";
import { extname, resolve } from "node:path";

const require = createRequire(import.meta.url);
const ts = require("typescript");
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
registerHooks({
  resolve(specifier, context, next) {
    if (!specifier.startsWith("@/")) return next(specifier, context);
    const local = specifier.slice(2);
    return next(resolve(extname(local) ? local : local + ".ts"), context);
  },
});
require.extensions[".ts"] = (module, file) => module._compile(ts.transpileModule(readFileSync(file, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
}).outputText, file);

const { listFinancialFilings, resolveCik, secFetch } = require("../lib/edgar.ts");
const { readCompanyKpiSeries } = require("../lib/stockStore.ts");
const { withSupplementalMetrics } = require("../lib/secAdvanced.ts");
const { matchAdvancedEarningsDates } = require("../lib/advancedEarningsDates.ts");

const args = process.argv.slice(2);
const reportExhibits = args.includes("--report-exhibits");
const target = args.find(arg => arg.startsWith("--output="))?.slice("--output=".length)
  ?? "data/advanced-earnings-releases.json";
const saved = existsSync(target) ? JSON.parse(readFileSync(target, "utf8")) : {};
const auditPath = args.find(arg => arg.startsWith("--missing-from="))?.slice("--missing-from=".length);
const audited = auditPath ? new Map(JSON.parse(readFileSync(auditPath, "utf8")).results
  .filter(row => row.missing.length).map(row => [row.ticker, row.missing])) : null;
const tracked = [...new Set(readFileSync("DB_TICKERS.csv", "utf8").split(/\r?\n/)
  .filter(line => line.includes(",Stock,")).map(line => line.split(",")[0]))];
const startAt = Number(args.find(arg => arg.startsWith("--start="))?.split("=")[1] ?? 0);
const stopAt = Number(args.find(arg => arg.startsWith("--stop="))?.split("=")[1] ?? tracked.length);
const selected = args.filter(arg => !arg.startsWith("--"));
const priority = ["META", "MSFT", "GOOG", "GOOGL", "NVDA", "AMZN", "AAPL", "AVGO", "NOW", "CRM"];
const tickers = [...new Set([...priority, ...tracked])].filter(ticker => tracked.includes(ticker) && (!selected.length || selected.includes(ticker)) && (!audited || audited.has(ticker)))
  .slice(startAt, stopAt);
const months = "Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?";
const datePattern = "(?:(?:" + months + ")\\.? \\d{1,2},? \\d{4}|\\d{1,2} (?:" + months + ") \\d{4})";
const reportedPeriod = "\\b(?:quarter|(?:three|six|nine|twelve|3|6|9|12) months|(?:13|26|39|52|53) weeks|year|period)"
  + "(?: (?:of )?(?:(?:fiscal(?: year)?|year)(?: \\d{4})?|\\d{4}))?,?(?: which)? end(?:ed|ing)(?: on)? (" + datePattern + ")";
const publication = new RegExp("\\bOn (" + datePattern + "),? (.{0,205}?)\\b(issued|released|published|furnished|announced|reported)\\b ([^.]{1,430}(?:\\.(?=\\d)[^.]{1,120})?)", "gi");
const quarterTitle = /\b(?:(first|second|third|fourth)[ -]quarter|Q([1-4])) (?:of )?(?:fiscal(?: year)? |FY ?)?(20\d{2})\b/i;
const quarterNames = ["first", "second", "third", "fourth"];
const calendarEnds = ["03-31", "06-30", "09-30", "12-31"];
const iso = value => {
  const time = Date.parse(value + " UTC");
  return Number.isFinite(time) ? new Date(time).toISOString().slice(0, 10) : null;
};
const day = 86_400_000;

function compact(html) {
  return html.replace(/<[^>]*>/g, " ").replace(/&nbsp;|&#160;|&#xA0;/gi, " ")
    .replace(/&(?:mdash|ndash);|&#(?:8212|8211);/gi, " — ").replace(/\s+/g, " ").trim();
}

function parseRelease(raw, filing, periods, fiscalPeriods = new Map()) {
  const hits = {};
  for (const [document] of raw.matchAll(/<DOCUMENT>[\s\S]*?<\/DOCUMENT>/gi)) {
    const exhibit = /<TYPE>EX-99(?:[.\d-]+)?\s/i.test(document);
    if (!exhibit && !/<TYPE>(?:8-K|6-K)\s/i.test(document)) continue;
    const file = document.match(/<FILENAME>([A-Za-z0-9_.-]+)\s/i)?.[1];
    if (!file) continue;
    const body = compact(document.slice(document.indexOf("<TEXT>") + 6));
    if (!exhibit) {
      const section = body.match(/\bitem 2\.02[\s\S]+?(?=\bitem (?!2\.02)\d\.\d\d|\bsignatures\b|$)/i)?.[0];
      for (const [, published, , verb, description] of (section ?? body.slice(0, 16000)).matchAll(publication)) {
        if (!/\b(?:earnings|results|net income)\b/i.test(description)) continue;
        if (/^.{0,65}\b(?:will|would|plans to|expects to)\s+(?:announce|report|release|publish)\b/i.test(description)) continue;
        if (!/\b(?:press release|news release|letter to shareholders)\b/i.test(description)
          && !(section && /^(?:announced|reported)$/i.test(verb))) continue;
        const periodText = description.match(new RegExp(reportedPeriod, "i"))?.[1];
        const period = (periodText && iso(periodText)) ?? periodFromTitle(description, fiscalPeriods);
        const date = iso(published);
        if (period && date && periods.has(period) && date > period && date <= filing.filed
          && Date.parse(filing.filed) - Date.parse(date) <= 7 * day && Date.parse(date) - Date.parse(period) <= 110 * day) {
          hits[period] ??= { date, file };
        }
      }
      continue;
    }
    const heading = body.slice(0, 5200);
    if (!/\b(?:announces|announced|reports|reported|reporting|releases|released|posts|posted|publishes|published)\b.{0,100}\b(?:results|earnings|financial performance|net income|profit)\b/i.test(heading.slice(0, 1200))) continue;
    const periodText = heading.match(new RegExp(reportedPeriod, "i"))?.[1];
    // Fiscal-quarter titles are usable when periodic filings confirm the period.
    const titledPeriod = periodFromTitle(heading.slice(0, 750), fiscalPeriods);
    // An earlier quarter can appear as a comparison later in the release.
    const statedPeriod = periodText && iso(periodText);
    if (titledPeriod && statedPeriod && titledPeriod !== statedPeriod) continue;
    const period = titledPeriod ?? statedPeriod;
    const maxLag = titledPeriod ? 110 : 85;
    if (!period || !periods.has(period) || period >= filing.filed || Date.parse(filing.filed) - Date.parse(period) > maxLag * day) continue;
    const dateline = [...heading.slice(0, 1100).matchAll(new RegExp("(" + datePattern + ")", "gi"))]
      .map(match => iso(match[1])).find(value => value && value > period && value <= filing.filed
        && Date.parse(filing.filed) - Date.parse(value) <= 7 * day);
    const date = dateline ?? (filing.earningsRelease && filing.date === filing.filed ? filing.date : null);
    if (date) hits[period] = { date, file };
  }
  return hits;
}

function periodFromTitle(text, fiscalPeriods) {
  const title = text.match(quarterTitle);
  if (title) {
    const quarter = title[1] ? quarterNames.indexOf(title[1].toLowerCase()) + 1 : Number(title[2]);
    return fiscalPeriods.get(`${title[3]}:${quarter}`) ?? null;
  }
  const short = text.match(/\b(?:Q([1-4])[- ]?(\d{2})|([1-4])Q[- ]?(\d{2}))\b/i);
  return short ? fiscalPeriods.get(`20${short[2] ?? short[4]}:${short[1] ?? short[3]}`) ?? null : null;
}

function fiscalPeriodIndex(filings) {
  const ends = [...new Set(filings.filter(filing => ["10-K", "20-F", "40-F"].includes(filing.form)).map(filing => filing.date))].sort();
  const interim = [...new Set(filings.filter(filing => filing.form === "10-Q").map(filing => filing.date))].sort();
  const index = new Map();
  for (let i = 0; i < ends.length; i++) {
    const end = ends[i];
    if (end.slice(5, 7) < "03") continue; // January and February year ends often use the prior FY label.
    const year = end.slice(0, 4);
    index.set(`${year}:4`, end);
    if (i === 0) continue;
    const quarters = interim.filter(date => date > ends[i - 1] && date < end);
    if (quarters.length === 3) quarters.forEach((date, j) => index.set(`${year}:${j + 1}`, date));
  }
  if (ends.length >= 2 && ends.every(date => date.endsWith("-12-31"))) {
    interim.forEach(date => {
      const quarter = calendarEnds.indexOf(date.slice(5)) + 1;
      if (quarter > 0) index.set(`${date.slice(0, 4)}:${quarter}`, date);
    });
  }
  return index;
}

async function readPeriodicRelease(cik, filing, fiscalPeriods) {
  const directory = `https://www.sec.gov/Archives/edgar/data/${cik}/${filing.accession.replaceAll("-", "")}/`;
  const index = await (await secFetch(directory + filing.accession + "-index.htm")).text();
  for (const [row] of index.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)) {
    if (!/>\s*EX-99(?:\.\d+)?\s*</i.test(row)) continue;
    const href = row.match(/href="([^"]+)"/i)?.[1];
    if (!href) continue;
    const url = new URL(href, directory).href;
    if (!url.startsWith(directory) || !/^[\w.-]+\.html?$/i.test(url.slice(directory.length))) continue;
    const exhibit = await (await secFetch(url)).text();
    const wrapped = `<DOCUMENT><TYPE>EX-99.1\n<FILENAME>${url.slice(directory.length)}\n<TEXT>${exhibit}</DOCUMENT>`;
    const hit = parseRelease(wrapped, filing, new Set([filing.date]), fiscalPeriods)[filing.date];
    if (hit) return { date: hit.date, source: url };
  }
  return null;
}

const summaries = [];
const errors = [];
for (let offset = 0; offset < tickers.length; offset += 6) {
  await Promise.all(tickers.slice(offset, offset + 6).map(async ticker => {
    try {
      const metrics = withSupplementalMetrics(ticker, await readCompanyKpiSeries(ticker));
      const all = [...new Set(metrics.flatMap(metric => metric.dates))].sort();
      if (!all.length) return;
      const cik = await resolveCik(ticker);
      if (!cik) { summaries.push({ ticker, total: all.length, matched: 0 }); return; }
      const filings = await listFinancialFilings(cik, all[0], false, {
        includeForeignAnnual: true, includeSixK: true, includeEarningsReleases: true, includeDividendNotices: false,
      });
      const base = matchAdvancedEarningsDates(ticker, metrics, filings, false).dates;
      const fiscalPeriods = fiscalPeriodIndex(filings);
      const found = saved[ticker] ?? {};
      const missing = new Set((audited?.get(ticker) ?? all).filter(period => all.includes(period) && !base[period] && !found[period]));
      const requested = new Map();
      const releases = filings.filter(f => (f.earningsRelease || f.sixK) && f.filed);
      if (reportExhibits) {
        for (const period of missing) {
          const report = filings.find(f => f.date === period && ["10-K", "10-Q", "20-F", "40-F"].includes(f.form) && f.filed);
          if (!report) continue;
          try {
            const row = await readPeriodicRelease(cik, report, fiscalPeriods);
            if (row && !Object.values(found).some(other => other.date === row.date)) {
              found[period] = row;
              missing.delete(period);
            }
          } catch (error) {
            errors.push({ ticker, accession: report.accession, message: error.message });
          }
        }
      }
      for (const period of reportExhibits ? [] : missing) {
        const cutoff = Date.parse(period);
        const report = filings.find(f => f.date === period && !f.earningsRelease && !f.sixK && f.filed);
        const candidates = releases.filter(f => {
          const elapsed = Date.parse(f.filed) - cutoff;
          return elapsed >= 7 * day && elapsed <= 110 * day;
        }).sort((a, b) => {
          if (a.earningsRelease !== b.earningsRelease) return Number(Boolean(b.earningsRelease)) - Number(Boolean(a.earningsRelease));
          const reportTime = Date.parse(report?.filed ?? "");
          return report ? Math.abs(Date.parse(a.filed) - reportTime) - Math.abs(Date.parse(b.filed) - reportTime)
            : a.filed.localeCompare(b.filed);
        });
        for (const filing of candidates.slice(0, audited ? 10 : 4)) {
          const related = requested.get(filing.accession) ?? { filing, periods: new Set() };
          related.periods.add(period);
          requested.set(filing.accession, related);
        }
      }
      for (const { filing, periods } of requested.values()) {
        if (![...periods].some(period => missing.has(period))) continue;
        const dir = "https://www.sec.gov/Archives/edgar/data/" + cik + "/" + filing.accession.replaceAll("-", "") + "/";
        try {
          const raw = await (await secFetch(dir + filing.accession + ".txt")).text();
          const pendingPeriods = new Set([...periods].filter(period => missing.has(period)));
          for (const [period, { date, file }] of Object.entries(parseRelease(raw, filing, pendingPeriods, fiscalPeriods))) {
            if (Object.entries(found).some(([other, row]) => other !== period && row.date === date)) continue;
            found[period] = { date, source: dir + file };
            missing.delete(period);
          }
        } catch (error) {
          errors.push({ ticker, accession: filing.accession, message: error.message });
        }
      }
      if (Object.keys(found).length) saved[ticker] = found;
      summaries.push({ ticker, total: all.length, matched: all.length - missing.size, added: Object.keys(found).length });
    } catch (error) { errors.push({ ticker, message: error.message }); }
  }));
  const ordered = Object.fromEntries(Object.entries(saved).sort().map(([ticker, rows]) => [ticker, Object.fromEntries(Object.entries(rows).sort())]));
  writeFileSync(target + ".tmp", JSON.stringify(ordered, null, 2) + "\n");
  renameSync(target + ".tmp", target);
  console.log(JSON.stringify({ processed: Math.min(offset + 6, tickers.length), tickers: tickers.length,
    periods: summaries.reduce((sum, row) => sum + row.total, 0),
    matched: summaries.reduce((sum, row) => sum + row.matched, 0), errors: errors.length }));
}
console.log(JSON.stringify({ summaries, errors }));
