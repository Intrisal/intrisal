import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Run from the repository root with Node 24+.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
registerHooks({
  resolve(specifier, context, next) {
    const target = specifier.startsWith("@/")
      ? pathToFileURL(resolve(specifier.slice(2) + ".ts")).href
      : specifier;
    return next(target, context);
  },
});

if (process.argv.includes("--price-window")) process.env.INTRISAL_SEC_BULK_BACKFILL = "1";

const { loadCompanyFacts, reportedShareObservations, resolveCik, secFetch } = await import("../lib/edgar.ts");
const file = "data/shares-outstanding.json";
const previous = JSON.parse(readFileSync(file, "utf8"));
const catalog = readFileSync("DB_TICKERS.csv", "utf8").split(/\r?\n/).slice(1);
const tickers = [...new Set(catalog.filter((row) => row.includes(",Stock,")).map((row) => row.split(",")[0]))].sort();
const includeFilings = process.argv.includes("--filings");
const filingLimit = 24;
const historyStart = process.argv.find((arg) => /^--since=\d{4}-\d{2}-\d{2}$/.test(arg))?.slice(8);
const refreshTickers = new Set(process.argv.filter((arg) => arg.startsWith("--ticker=")).map((arg) => arg.slice(9).toUpperCase()));
const priceWindowMode = process.argv.includes("--price-window");
const checkpointFile = ".cache/shares-outstanding-price-window.jsonl";
const priceWindows = new Map();
for (const row of catalog) {
  const match = row.match(/^([^,]+),(?:"(?:[^"]|"")*"|[^,]*),Stock,"?(\d{4}-\d{2}-\d{2})[^,]*?(\d{4}-\d{2}-\d{2})/);
  if (match) priceWindows.set(match[1], { start: match[2], end: match[3] });
}
const checkpoints = new Map();
if (priceWindowMode && existsSync(checkpointFile)) {
  for (const line of readFileSync(checkpointFile, "utf8").split(/\r?\n/).filter(Boolean)) {
    const entry = JSON.parse(line);
    checkpoints.set(entry.ticker, entry);
  }
}
mkdirSync(".cache", { recursive: true });

const DAY = 86_400_000;
function observationCovers(records, date, end) {
  return [...records.keys()].some((observed) =>
    observed >= date && observed <= end && Date.parse(observed) - Date.parse(date) <= 45 * DAY);
}

function hasPossibleGap(records, window) {
  if (!window) return false;
  const dates = [...records.keys()].filter((date) => date >= window.start && date <= window.end).sort();
  const edges = [window.start, ...dates, window.end];
  return edges.slice(1).some((date, i) => Date.parse(date) - Date.parse(edges[i]) > 125 * DAY);
}

function attribute(tag, name) {
  return tag.match(new RegExp("\\b" + name + "=[\"']([^\"']+)[\"']", "i"))?.[1];
}

function filingCoverShares(html, cik, reportDate) {
  const contexts = new Map();
  for (const [, tag, body] of html.matchAll(/(<xbrli:context\b[^>]*>)([\s\S]*?)<\/xbrli:context>/gi)) {
    const id = attribute(tag, "id");
    const identifier = body.match(/<xbrli:identifier\b[^>]*>\s*(\d+)\s*<\/xbrli:identifier>/i)?.[1];
    const date = body.match(/<xbrli:instant>(\d{4}-\d{2}-\d{2})<\/xbrli:instant>/i)?.[1];
    if (!id || Number(identifier) !== cik || !date || date < reportDate
      || Date.parse(date) - Date.parse(reportDate) > 60 * 86400000) continue;
    const members = [...body.matchAll(/(<xbrldi:explicitMember\b[^>]*>)([^<]+)<\/xbrldi:explicitMember>/gi)];
    if (members.length > 1 || /typedMember/i.test(body)) continue;
    if (members.length && !/ClassOfStockAxis|ClassesOfShareCapitalAxis/i.test(attribute(members[0][1], "dimension") ?? "")) continue;
    contexts.set(id, { date, member: members[0]?.[2].trim() ?? "" });
  }
  const dates = new Map();
  const inline = [...html.matchAll(/(<ix:nonfraction\b[^>]*>)([\s\S]*?)<\/ix:nonfraction>/gi)]
    .filter(([, tag]) => attribute(tag, "name")?.toLowerCase() === "dei:entitycommonstocksharesoutstanding");
  const instance = [...html.matchAll(/(<dei:EntityCommonStockSharesOutstanding\b[^>]*>)([\s\S]*?)<\/dei:EntityCommonStockSharesOutstanding>/gi)];
  for (const [, tag, body] of [...inline, ...instance]) {
    const context = contexts.get(attribute(tag, "contextref"));
    if (!context || /preferred|treasury/i.test(context.member) || attribute(tag, "sign") === "-") continue;
    const digits = body.replace(/<[^>]*>/g, "").trim().replace(/[\s,]/g, "");
    if (!/^\d+(?:\.\d+)?$/.test(digits)) continue;
    const shares = Number(digits) * 10 ** Number(attribute(tag, "scale") ?? 0);
    if (!Number.isSafeInteger(shares) || shares < 0) continue;
    const members = dates.get(context.date) ?? new Map();
    const existing = members.get(context.member);
    members.set(context.member, existing != null && existing !== shares ? NaN : shares);
    dates.set(context.date, members);
  }
  return [...dates].flatMap(([date, members]) => {
    const explicit = members.get("");
    const values = [...members.values()];
    if (explicit == null && values.some((value) => !Number.isFinite(value))) return [];
    const total = explicit ?? values.reduce((sum, value) => sum + value, 0);
    return Number.isSafeInteger(total) && total > 0 ? [[date, total]] : [];
  });
}

async function loadFilingShares(cik, records, window) {
  const start = window?.start ?? historyStart;
  const url = "https://data.sec.gov/submissions/CIK" + String(cik).padStart(10, "0") + ".json";
  const { filings } = await (await secFetch(url)).json();
  const lists = [filings.recent];
  if (start) {
    for (const archive of filings.files) {
      if (archive.filingTo >= start && /^CIK\d+-submissions-\d+\.json$/.test(archive.name)) {
        lists.push(await (await secFetch("https://data.sec.gov/submissions/" + archive.name)).json());
      }
    }
  }
  const seen = new Set();
  const candidates = lists.flatMap((list) => list.form.flatMap((form, i) => {
    const reportDate = list.reportDate[i];
    const accession = list.accessionNumber[i]?.replaceAll("-", "");
    const document = list.primaryDocument[i];
    if (!/^(10-Q|10-K|20-F|40-F)$/.test(form) || !/^\d{4}-\d{2}-\d{2}$/.test(reportDate ?? "")
      || !/^\d+$/.test(accession ?? "") || !/^[\w.-]+$/.test(document ?? "")
      || (start && reportDate < start) || (window && reportDate > window.end) || seen.has(accession)) return [];
    seen.add(accession);
    return [{ reportDate, accession, document }];
  }));
  let failures = 0;
  let checked = 0;
  const work = start ? candidates : candidates.slice(0, filingLimit);
  for (const { accession, document, reportDate } of work) {
    if (window && observationCovers(records, reportDate, window.end)) continue;
    checked++;
    try {
      const directory = "https://www.sec.gov/Archives/edgar/data/" + cik + "/" + accession + "/";
      let shares = [];
      // Most issuers used separate XBRL instances before mid-2019.
      if (!start || reportDate >= "2019-06-15") {
        const html = await (await secFetch(directory + document)).text();
        shares = filingCoverShares(html, cik, reportDate);
      }
      if (!shares.length && start) {
        // Before inline XBRL, reported share counts live in the separate XBRL instance.
        const index = await (await secFetch(directory + "index.json")).json();
        const instances = index.directory.item.filter(({ name }) =>
          /^[\w.-]+\.xml$/i.test(name) && !/_(cal|def|lab|pre)\.xml$|^(?:FilingSummary|R\d+)\.xml$/i.test(name));
        for (const { name } of instances) {
          const xml = await (await secFetch(directory + name)).text();
          shares = filingCoverShares(xml, cik, reportDate);
          if (shares.length) break;
        }
      }
      for (const [date, count] of shares) {
        if ((!window || date <= window.end) && !records.has(date)) records.set(date, count);
      }
    } catch (error) {
      failures++;
      console.error(cik, accession, error instanceof Error ? error.message : error);
    }
  }
  return { failures, checked };
}

const backfill = {};
const audit = {};
const failures = [];
const batchSize = priceWindowMode ? 12 : 4;
function saveBackfill() {
  const ordered = Object.fromEntries(tickers.flatMap((ticker) => {
    const points = backfill[ticker] ?? previous[ticker];
    return points?.length ? [[ticker, points]] : [];
  }));
  const temporary = file + "." + process.pid + ".tmp";
  writeFileSync(temporary, "{\n" + Object.entries(ordered).map(([ticker, points]) =>
    "  " + JSON.stringify(ticker) + ": " + JSON.stringify(points)).join(",\n") + "\n}\n");
  renameSync(temporary, file);
  return ordered;
}
for (let start = 0; start < tickers.length; start += batchSize) {
  await Promise.all(tickers.slice(start, start + batchSize).map(async (ticker) => {
    const records = new Map(previous[ticker] ?? []);
    const window = priceWindows.get(ticker);
    const priorAudit = checkpoints.get(ticker);
    let reason = null;
    let checked = 0;
    let filingFailures = 0;
    try {
      const cik = await resolveCik(ticker);
      if (cik == null) reason = "No mapped SEC issuer";
      else {
        try {
          for (const [date, shares] of reportedShareObservations(await loadCompanyFacts(cik))) records.set(date, shares);
        } catch (error) {
          if ((!includeFilings && !priceWindowMode) || !(error instanceof Error) || !error.message.startsWith("SEC 404")) throw error;
        }
        const alreadyChecked = window && priorAudit?.window?.start === window.start
          && priorAudit?.window?.end === window.end && !priorAudit?.filingFailures && !priorAudit?.error;
        if (priceWindowMode ? !alreadyChecked && hasPossibleGap(records, window)
          : (includeFilings && records.size < 2) || refreshTickers.has(ticker)) {
          const before = records.size;
          ({ checked, failures: filingFailures } = await loadFilingShares(cik, records, priceWindowMode ? window : undefined));
          if (filingFailures) failures.push(ticker);
          console.log(ticker, "checked", checked, "filings;", records.size - before, "new share counts");
        } else if (priceWindowMode && alreadyChecked) {
          for (const point of priorAudit.observations ?? []) if (!records.has(point[0])) records.set(...point);
          checked = priorAudit.checked;
        }
        if (!records.size) reason = includeFilings ? "No verified shares outstanding in Company Facts or checked filings"
          : "No reported shares outstanding in SEC Company Facts";
      }
    } catch (error) {
      reason = error instanceof Error ? error.message : String(error);
      if (!reason.startsWith("SEC 404")) failures.push(ticker);
    }
    const observations = [...records].sort(([a], [b]) => a.localeCompare(b));
    if (observations.length) backfill[ticker] = observations;
    audit[ticker] = { count: observations.length, first: observations[0]?.[0], last: observations.at(-1)?.[0], reason,
      window, checked, filingFailures };
    if (priceWindowMode && window) {
      const added = observations.filter(([date]) => !(previous[ticker] ?? []).some(([saved]) => saved === date));
      appendFileSync(checkpointFile, JSON.stringify({ ticker, ...audit[ticker], observations: added, error: failures.includes(ticker) }) + "\n");
    }
  }));
  if (priceWindowMode) {
    saveBackfill();
    console.log("Audited", Math.min(start + batchSize, tickers.length), "of", tickers.length);
  }
}
const ordered = saveBackfill();
writeFileSync(".cache/shares-outstanding-audit.json", JSON.stringify(audit, null, 2) + "\n");
console.log(JSON.stringify({
  audited: tickers.length, stored: Object.keys(ordered).length,
  observations: Object.values(ordered).reduce((total, points) => total + points.length, 0),
  missing: tickers.filter((ticker) => !ordered[ticker]).map((ticker) => [ticker, audit[ticker].reason]),
  transientFailures: failures,
}, null, 2));
if (failures.length) process.exitCode = 1;
