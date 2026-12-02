import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = process.cwd();
const envText = await readFile(resolve(root, ".env.local"), "utf8");
for (const line of envText.split(/\r?\n/)) {
  const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
  if (!match || process.env[match[1]]) continue;
  process.env[match[1]] = match[2].replace(/^(["'])(.*)\1$/, "$2");
}

const base = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!base || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required in .env.local");
const headers = {
  apikey: key,
  ...(key.startsWith("sb_secret_") ? {} : { Authorization: `Bearer ${key}` }),
  "User-Agent": "Intrisal company-profile importer",
};

async function requestJson(url, options = {}) {
  let lastError;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const response = await fetch(url, { ...options, headers: { ...headers, ...(options.headers ?? {}) }, signal: AbortSignal.timeout(25_000) });
      if (response.status === 429 || response.status >= 500) {
        await new Promise((resolve) => setTimeout(resolve, Math.min(30_000, 1_000 * (attempt + 1) ** 2)));
        continue;
      }
      if (!response.ok) throw new Error(`HTTP ${response.status} from ${new URL(url).host}`);
      return response.json();
    } catch (error) {
      lastError = error;
      if (attempt < 4) await new Promise((resolve) => setTimeout(resolve, Math.min(30_000, 1_000 * (attempt + 1) ** 2)));
    }
  }
  throw lastError ?? new Error("Request failed");
}

async function requestText(url) {
  const response = await fetch(url, {
    headers: { "User-Agent": "Intrisal company-profile importer", Accept: "text/html,*/*" },
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok) throw new Error(`SEC filing fetch returned ${response.status}`);
  return response.text();
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const filingsCache = new Map();
async function secJson(url) {
  await sleep(260);
  return requestJson(url, { headers: { "User-Agent": "Intrisal company profile backfill contact@example.com" } });
}

function cleanText(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|ix:header|ix:resources)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/(?:p|div|tr|td|th|li|h[1-6]|section|article|br|table)[^>]*>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&quot;|&#34;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/[\t\u00a0 ]+/g, " ")
    .replace(/ *\n+ */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function isCredibleDescription(value) {
  const text = String(value ?? "").trim();
  const lead = text.slice(0, 500).toLowerCase();
  if (text.length < 100) return false;
  if (/^(?:\d{1,3}\s+|[•●▪]|[-–—]\s*[A-D](?:\.|\s)|[A-D]\.\s+[A-Z]|[-–—]\s*(?:our businesses|business overview|strategic report)\b)/.test(text)) return false;
  if (/table of contents|forward-looking statements|risk factors|the following table|the following information|the information \(including graphs and tabular data\)|annual report on form|notes to consolidated financial|results of operations|financial results|fiscal year 20\d\d|item\s+\d+[a-z]?\.?\s/i.test(lead)) return false;
  if (/^(?:international operations|human capital|competition|regulation|business segments|segment information|our results|overview of results)\b/.test(lead)) return false;
  if ((text.slice(0, 250).match(/\b\d{1,4}\b/g) ?? []).length > 8) return false;
  return true;
}

function summarizeSection(section) {
  const clipped = section.slice(0, 1_500);
  const sentenceEnd = [...clipped.matchAll(/[.!?](?=\s|$)/g)].map((item) => item.index + 1).find((position) => position >= 300);
  return clipped.slice(0, sentenceEnd ?? clipped.length).replace(/\s+/g, " ").trim();
}

function firstUsefulSection(text, form) {
  if (form === "10-K" || form === "10-K/A") {
    // Most US 10-Ks have a literal Overview heading inside Item 1. Some (such
    // as Amazon) put risk factors before it, so locating Item 1A as the boundary
    // truncates the business section. SEC HTML block boundaries distinguish the
    // actual heading from prose that merely mentions an overview.
    const itemOne = /\bITEM\s+1\.?\s+BUSINESS\b/gi;
    for (const item of text.matchAll(itemOne)) {
      const afterItem = item.index + item[0].length;
      if (/^\s*\d+\s+Item\s+1A\b/i.test(text.slice(afterItem, afterItem + 140))) continue;
      const window = text.slice(afterItem, Math.min(text.length, afterItem + 200_000));
      const heading = /\b(?:Overview\s*\n|OVERVIEW\s+(?=[A-Z]))/g.exec(window);
      if (!heading) continue;
      const offset = afterItem + heading.index + heading[0].length;
      const segment = text.slice(offset, offset + 1_500).trim();
      if (/^(?:\d+\s+)?(?:Item\s+\d|Table of Contents|Part\s+[IVX]+)/i.test(segment)) continue;
      const summary = summarizeSection(segment);
      if (isCredibleDescription(summary)) return summary;
    }
  }
  const startPatterns = form === "10-K" || form === "10-K/A"
    ? [/\bITEM\s+1\.?\s+BUSINESS\b/gi]
    : form === "20-F" || form === "20-F/A" || form === "40-F"
      ? [/\bITEM\s+4\.?\s+INFORMATION\s+ON\s+THE\s+COMPANY\b/gi, /\bITEM\s+4\.?\s+INFORMATION\s+ABOUT\s+THE\s+COMPANY\b/gi]
      : [/\b(?:BUSINESS\s+OVERVIEW|DESCRIPTION\s+OF\s+BUSINESS|OUR\s+BUSINESS|FUND\s+SUMMARY|INVESTMENT\s+OBJECTIVE)\b/gi];
  const endPattern = form === "10-K" || form === "10-K/A"
    ? /\bITEM\s+1A\.?\s+RISK\s+FACTORS\b|\bITEM\s+2\.?\s+PROPERTIES\b/gi
    : form === "20-F" || form === "20-F/A" || form === "40-F"
      ? /\bITEM\s+4A\.?\s+UNRESOLVED\s+STAFF\s+COMMENTS\b|\bITEM\s+5\.?\s+OPERATING\s+AND\s+FINANCIAL\s+REVIEW\b/gi
      : /\bITEM\s+[1-9][A-Z]?\.?\s+[A-Z][A-Z ]{5,}\b/gi;
  const candidates = [];
  for (const pattern of startPatterns) {
    for (const match of text.matchAll(pattern)) {
      const start = match.index + match[0].length;
      // Skip table-of-contents rows and cross-references that happen to repeat
      // the Item 1 title; the real section heading is followed by narrative text.
      if (/^\s*\d+\s+Item\s+1A\b/i.test(text.slice(start, start + 140))) continue;
      // Item 1A can appear before the substantive Overview in some filings
      // (including Amazon's 10-K), so search a bounded window after Item 1.
      const nearby = text.slice(start, Math.min(text.length, start + 200_000));
      // cleanText preserves block boundaries as newlines; requiring that boundary
      // avoids matching casual mentions such as “an overview of our business.”
      const overview = /\b(?:OVERVIEW|OUR BUSINESS|BUSINESS OVERVIEW)\b\s*\n/i.exec(nearby);
      let segment;
      if (overview && overview.index < 180_000) {
        const overviewStart = start + overview.index + overview[0].length;
        segment = text.slice(overviewStart, Math.min(text.length, overviewStart + 3_000)).trim();
      } else {
        endPattern.lastIndex = start;
        const end = endPattern.exec(text)?.index ?? Math.min(text.length, start + 30_000);
        segment = text.slice(start, end).trim();
      }
      if (segment.length <= 350) continue;

      const lead = segment.slice(0, 450).toLowerCase();
      const hasBoilerplate = /forward-looking statements|documents incorporated herein|table of contents|annual report on form/.test(lead);
      const hasFragmentLead = /^(?:and\s+)?(?:note\s+\d+|the following table|item\s+\d|part\s+[ivx]+)/i.test(segment);
      const score = Math.min(segment.length, 1_500) + (overview ? 3_000 : 0) - (hasBoilerplate ? 2_000 : 0) - (hasFragmentLead ? 2_500 : 0) - match.index / 1_000;
      candidates.push({ segment, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  for (const candidate of candidates) {
    const summary = summarizeSection(candidate.segment);
    if (isCredibleDescription(summary)) return summary;
  }
  return null;
}

function tickerRowsFromSecDirectory(payload) {
  if (!payload || !Array.isArray(payload.fields) || !Array.isArray(payload.data)) return [];
  const index = Object.fromEntries(payload.fields.map((field, i) => [field, i]));
  return payload.data.map((row) => ({
    ticker: String(row[index.ticker] ?? "").toUpperCase(),
    name: String(row[index.name] ?? ""),
    cik: Number(row[index.cik]),
  })).filter((row) => row.ticker && Number.isFinite(row.cik));
}

function tickerRowsFromLegacySecDirectory(payload) {
  if (!payload || typeof payload !== "object") return [];
  return Object.values(payload).map((row) => ({
    ticker: String(row?.ticker ?? "").toUpperCase(),
    name: String(row?.title ?? ""),
    cik: Number(row?.cik_str),
  })).filter((row) => row.ticker && Number.isFinite(row.cik));
}

async function fetchSubmissions(cik) {
  if (!filingsCache.has(cik)) {
    const padded = String(cik).padStart(10, "0");
    filingsCache.set(cik, secJson(`https://data.sec.gov/submissions/CIK${padded}.json`));
  }
  return filingsCache.get(cik);
}

function latestSource(submissions) {
  const recent = submissions?.filings?.recent;
  if (!recent?.form?.length) return null;
  const preferred = new Set(["10-K", "20-F", "40-F", "N-1A", "485BPOS"]);
  let index = -1;
  for (let i = 0; i < recent.form.length; i++) {
    if (preferred.has(recent.form[i])) { index = i; break; }
  }
  if (index < 0) {
    for (let i = 0; i < recent.form.length; i++) {
      if (recent.form[i] === "6-K") { index = i; break; }
    }
  }
  if (index < 0 || !recent.primaryDocument?.[index]) return null;
  const accession = recent.accessionNumber[index];
  const cik = Number(submissions.cik);
  return {
    form: recent.form[index],
    date: recent.filingDate[index] ?? null,
    url: `https://www.sec.gov/Archives/edgar/data/${cik}/${accession.replaceAll("-", "")}/${recent.primaryDocument[index]}`,
  };
}

async function getTickerRows() {
  const rows = [];
  const tickerArg = process.argv.find((arg) => arg.startsWith("--ticker="))?.slice("--ticker=".length).toUpperCase();
  const tickerList = tickerArg?.split(",").filter(Boolean);
  for (let offset = 0; ; offset += 500) {
    const missingOnly = process.argv.includes("--missing-only");
    const tickerFilter = tickerList?.length === 1 ? `&ticker=eq.${encodeURIComponent(tickerList[0])}`
      : tickerList?.length ? `&ticker=in.${encodeURIComponent(`(${tickerList.join(",")})`)}` : "";
    const page = await requestJson(`${base}/rest/v1/tickers?select=ticker,name,cik,company_description&order=ticker.asc&limit=500&offset=${offset}${tickerFilter}${missingOnly ? "&company_description=is.null" : ""}`);
    rows.push(...page);
    if (page.length < 500) return rows;
  }
}

async function patchProfile(ticker, profile) {
  const url = new URL(`/rest/v1/tickers?ticker=eq.${encodeURIComponent(ticker)}`, base);
  const response = await fetch(url, {
    method: "PATCH",
    headers: { ...headers, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({
      company_description: profile.description,
      company_description_source: profile.source,
      company_description_form: profile.form,
      company_description_as_of: profile.asOf,
      company_description_updated_at: new Date().toISOString(),
    }),
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok) throw new Error(`Supabase update for ${ticker} returned ${response.status}`);
}

const [tickers, exchangeDirectoryPayload, legacyDirectoryPayload] = await Promise.all([
  getTickerRows(),
  secJson("https://www.sec.gov/files/company_tickers_exchange.json"),
  secJson("https://www.sec.gov/files/company_tickers.json"),
]);
const suspiciousOnly = process.argv.includes("--suspicious-only");
const targetTickers = suspiciousOnly ? tickers.filter((row) => row.company_description && !isCredibleDescription(row.company_description)) : tickers;
const directory = new Map();
for (const entry of [...tickerRowsFromSecDirectory(exchangeDirectoryPayload), ...tickerRowsFromLegacySecDirectory(legacyDirectoryPayload)]) {
  if (!directory.has(entry.ticker)) directory.set(entry.ticker, entry);
}

const results = [];
for (const row of targetTickers) {
  const ticker = String(row.ticker ?? "").toUpperCase();
  if (!ticker || ticker === "TEST") continue;
  const listed = directory.get(ticker);
  const cik = listed?.cik ?? (Number(row.cik ?? 0) || null);
  const companyName = row.name?.trim() || listed?.name || ticker;
  let profile = null;
  if (cik) {
    try {
      const submissions = await fetchSubmissions(cik);
      const source = latestSource(submissions);
      let description = null;
      let descriptionFromFiling = false;
      if (source) {
        try {
          const html = await requestText(source.url);
          description = firstUsefulSection(cleanText(html), source.form);
          descriptionFromFiling = Boolean(description);
        } catch (error) {
          console.warn(`${ticker}: filing document unavailable (${error.message})`);
        }
      }
      if (!description && submissions.sicDescription) {
        description = `${submissions.name ?? companyName} is classified by the SEC under ${submissions.sicDescription}${submissions.sic ? ` (SIC ${submissions.sic})` : ""}.`;
      }
      if (description) profile = {
        description,
        source: descriptionFromFiling && source ? source.url : `https://data.sec.gov/submissions/CIK${String(cik).padStart(10, "0")}.json`,
        form: descriptionFromFiling && source ? source.form : "SEC company classification",
        asOf: descriptionFromFiling && source ? source.date : null,
      };
    } catch (error) {
      console.warn(`${ticker}: SEC lookup failed (${error.message})`);
    }
  }
  if (profile) {
    try {
      await patchProfile(ticker, profile);
      results.push({ ticker, form: profile.form, source: "SEC filing or issuer metadata" });
      console.log(`${ticker}: stored ${profile.form}`);
    } catch (error) {
      console.error(`${ticker}: database write failed (${error.message})`);
      results.push({ ticker, error: error.message });
    }
  } else {
    results.push({ ticker, source: "unavailable" });
    console.log(`${ticker}: no reliable SEC description source found`);
  }
}

const covered = results.filter((result) => result.form).length;
const failed = results.filter((result) => result.error).length;
const missing = results.filter((result) => result.source === "unavailable").length;
console.log(JSON.stringify({ processed: results.length, covered, missing, failed, byTicker: results }, null, 2));
