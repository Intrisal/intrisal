import { unstable_cache } from "next/cache";
import { listFinancialFilings, resolveCik, secFetch } from "@/lib/edgar";
import avgo from "../data/preliminary-earnings.json";
import type { PreliminaryEarnings } from "@/lib/preliminaryEarningsTypes";

const SEC_ARCHIVE = "https://www.sec.gov/Archives/edgar/data/";
const DATE = /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+\d{1,2},?\s+\d{4}\b/i;
const QUARTER = /(?:fiscal\s+)?quarter\s+ended|(?:three|3)[ -]months?\s+ended/i;
const OTHER_DURATION = /(?:six|nine|twelve|6|9|12)[ -]months?\s+ended|(?:fiscal\s+)?year\s+ended/i;
const NON_GAAP = /non[ -]?gaap|adjusted results|reconciliation|constant currency/i;

function text(value: string) {
  return value.replace(/<[^>]*>/g, " ").replace(/&(?:nbsp|#160|#xA0);/gi, " ")
    .replace(/&(?:minus|#8722);/gi, "-").replace(/&(?:ndash|mdash|#8211|#8212);/gi, "–")
    .replace(/&dollar;/gi, "$").replace(/&amp;/gi, "&").replace(/\s+/g, " ").trim();
}

function numberCell(cell: string) {
  const clean = cell.replace(/[,$€£\s]/g, "");
  if (!/^[-+]?\d+(?:\.\d+)?$|^\(\d+(?:\.\d+)?\)$/.test(clean)) return null;
  const value = clean.startsWith("(") ? -Number(clean.slice(1, -1)) : Number(clean);
  return Number.isFinite(value) ? value : null;
}

export function parsePreliminaryEarnings(html: string, source: string, filed: string, currency: string): PreliminaryEarnings | null {
  for (const table of html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)) {
    const rows = [...table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
      .map(([, row]) => [...row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(([, cell]) => text(cell)));
    const names = rows.map((row) => row.find(Boolean) ?? "");
    const revenueIndex = names.findIndex((name) => /^(?:total |net )?(?:revenue[s]?|net sales)(?:\s*\(\d+\))?$/i.test(name));
    if (revenueIndex < 0) continue;

    const before = text(html.slice(Math.max(0, table.index! - 1_500), table.index));
    const header = rows.slice(0, revenueIndex).flat().filter(Boolean).join(" ");
    const title = before + " " + header;
    const statementHeadings = [...title.matchAll(/(?:statements? of (?:operations|income|earnings)|income statements?)/gi)];
    const statement = statementHeadings.at(-1);
    if (!statement || NON_GAAP.test(title.slice(Math.max(0, statement.index! - 22)))) continue;
    const timeHeading = header.split(/\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+\d/i)[0];
    const quarterAt = timeHeading.search(QUARTER);
    const otherAt = timeHeading.search(OTHER_DURATION);
    if (quarterAt < 0 || (otherAt !== -1 && otherAt < quarterAt)) continue;
    const firstDate = header.match(DATE)?.[0];
    if (!firstDate) continue;
    const time = Date.parse(firstDate + " UTC");
    if (!Number.isFinite(time)) continue;
    const periodEnd = new Date(time).toISOString().slice(0, 10);
    if (periodEnd > filed || Date.parse(filed) - time > 120 * 86_400_000) continue;
    const scale = /\bin\s+millions\b/i.test(title) ? 1e6 : /\bin\s+thousands\b/i.test(title) ? 1e3 : null;
    const statementText = title.slice(Math.max(0, statement.index! - 30));
    const explicitCurrency = /\b(?:US\$|USD|U\.?S\.? dollars?)\b/i.test(statementText) ? "USD"
      : /C\$|\bCAD\b|Canadian dollars?/i.test(statementText) ? "CAD"
      : /€|\bEUR\b|\beuros?\b/i.test(statementText) ? "EUR"
      : /£|\bGBP\b|pounds sterling/i.test(statementText) ? "GBP" : null;
    const statementCurrency = explicitCurrency ?? (currency === "USD" && rows[revenueIndex].join(" ").includes("$") ? "USD" : null);
    if (!scale || !statementCurrency) continue;

    function firstValue(index: number) {
      if (index < 0) return undefined;
      const cells = rows[index];
      const position = cells.findIndex(Boolean);
      // Keep the first value column, including explicit dashes for missing data.
      const cell = cells.slice(position + 1).find((cell) => cell && !/^[$€£]$/.test(cell));
      return cell ? numberCell(cell) ?? undefined : undefined;
    }
    function scaled(pattern: RegExp) {
      const value = firstValue(names.findIndex((name) => pattern.test(name)));
      return value === undefined ? undefined : value * scale!;
    }
    const revenue = firstValue(revenueIndex);
    if (revenue == null || revenue < 0) continue;
    const operatingIncome = scaled(/^(?:income|loss|income \(loss\)|profit) from operations$|^operating (?:income|loss|income \(loss\)|profit)$/i);
    const netIncome = scaled(/^net (?:income|loss|income \(loss\))(?: attributable to .+)?$/i);
    const epsIndex = names.findIndex((name, index) => /^(?:diluted (?:earnings|income|loss) per (?:common )?share|(?:earnings|income|loss) per (?:common )?share\s*[-–:]\s*diluted)$/i.test(name)
      || (/^diluted$/i.test(name) && names.slice(Math.max(index - 3, 0), index).some((prior) => /per (?:common )?share/i.test(prior))));
    const dilutedEps = firstValue(epsIndex);
    if (operatingIncome === undefined && netIncome === undefined && dilutedEps === undefined) continue;
    return { periodEnd, filed, source, currency: statementCurrency, revenue: revenue * scale, dilutedEps, operatingIncome, netIncome };
  }
  return null;
}

async function readRelease(cik: number, accession: string, filed: string, currency: string) {
  if (!/^\d{10}-\d{2}-\d{6}$/.test(accession)) return null;
  const directory = SEC_ARCHIVE + cik + "/" + accession.replaceAll("-", "") + "/";
  const index = await (await secFetch(directory + accession + "-index.htm")).text();
  const links = [...index.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
    .filter(([, row]) => />\s*EX-99(?:\.\d+)?\s*</i.test(row))
    .flatMap(([, row]) => {
      const href = row.match(/href=["']([^"']+)["']/i)?.[1];
      if (!href) return [];
      const url = new URL(href, directory).href;
      return url.startsWith(directory) && /^[\w.-]+\.html?$/i.test(url.slice(directory.length)) ? [url] : [];
    });
  for (const url of links.slice(0, 4)) {
    const release = parsePreliminaryEarnings(await (await secFetch(url)).text(), url, filed, currency);
    if (release) return release;
  }
  return null;
}

export const readCachedRelease = unstable_cache(readRelease, ["preliminary-earnings-exhibit-v2"], { revalidate: 86400 });

export const readPreliminaryEarnings = unstable_cache(async (ticker: string, currency: string, storedPeriod: string) => {
  const seed = (avgo as Record<string, PreliminaryEarnings>)[ticker] ?? null;
  try {
    const cik = await resolveCik(ticker);
    if (!cik) return { release: seed, formalAccession: null };
    const since = new Date(Date.now() - 140 * 86_400_000).toISOString().slice(0, 10);
    const filings = await listFinancialFilings(cik, since, false, {
      recentOnly: true, includeForeignAnnual: true, includeSixK: true, includeEarningsReleases: true, includeDividendNotices: false,
    });
    const formalAccession = storedPeriod ? filings
      .find((filing) => !filing.earningsRelease && !filing.sixK && filing.date > storedPeriod)?.accession ?? null : null;
    const candidates = filings.filter((filing) => (filing.earningsRelease || filing.sixK)
      && (filing.filed ?? filing.date) > storedPeriod).slice(0, 3);
    for (const filing of candidates) {
      const result = await readCachedRelease(cik, filing.accession, filing.filed ?? filing.date, currency).catch(() => null);
      if (result && result.periodEnd > storedPeriod) return { release: result, formalAccession };
    }
    return { release: seed && seed.periodEnd > storedPeriod ? seed : null, formalAccession };
  } catch {
    return { release: seed && seed.periodEnd > storedPeriod ? seed : null, formalAccession: null };
  }
}, ["preliminary-earnings-latest-v3"], { revalidate: 60 });
