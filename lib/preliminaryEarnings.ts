import { operatingCash } from "@/lib/capitalReturns";
import { operatingReturn } from "@/lib/roic";
import { unstable_cache } from "next/cache";
import { listFinancialFilings, resolveCik, secFetch } from "@/lib/edgar";
import verifiedReleases from "../data/preliminary-earnings.json";
import type { PreliminaryEarnings } from "@/lib/preliminaryEarningsTypes";

const SEC_ARCHIVE = "https://www.sec.gov/Archives/edgar/data/";
const DATE = /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+\d{1,2},?\s+\d{4}\b/i;
const QUARTER = /(?:fiscal\s+)?quarter\s+ended|(?:three|3)[ -]months?\s+ended|(?:12|13|14|16|17)[ -]weeks?\s+ended/i;
const OTHER_DURATION = /(?:six|nine|twelve|6|9|12)[ -]months?\s+ended|(?:24|26|28|36|39|40|52|53)[ -]weeks?\s+ended|(?:fiscal\s+)?year\s+ended/i;
const NON_GAAP = /non[ -]?gaap|adjusted results|reconciliation|constant currency/i;

function text(value: string) {
  return value.replace(/&#(?:47|x2f);/gi, "/").replace(/<[^>]*>/g, " ").replace(/&(?:nbsp|#160|#xA0);/gi, " ")
    .replace(/&(?:minus|#8722);/gi, "-").replace(/&(?:ndash|mdash|#8211|#8212);/gi, "–")
    .replace(/&#(?:8203|x200b);|\u200b/gi, "").replace(/&dollar;/gi, "$").replace(/&amp;/gi, "&").replace(/\s+/g, " ").trim();
}

function numberCell(cell: string) {
  const clean = cell.replace(/[,$€£\s]/g, "");
  if (!/^[-+]?\d+(?:\.\d+)?$|^\(\d+(?:\.\d+)?\)$/.test(clean)) return null;
  const value = clean.startsWith("(") ? -Number(clean.slice(1, -1)) : Number(clean);
  return Number.isFinite(value) ? value : null;
}

// Match two comparable year-end columns. Never assume an absent debt line is zero.
function averageCapital(html: string, period: string, scale: number, sales: (number|null)[]) {
  for (const table of html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)) {
    const title = text(html.slice(Math.max(0, table.index! - 2000), table.index));
    if (!/consolidated balance sheets?/i.test(title) || !/in millions/i.test(title) || scale !== 1e6) continue;
    const rows = [...table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
      .map(([, row]) => [...row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(([, cell]) => text(cell)).filter(Boolean));
    const dates = [...rows.slice(0, 4).flat().join(" ").matchAll(new RegExp(DATE.source, "gi"))]
      .map(match => Date.parse(match[0] + " UTC"));
    const days = (dates[0] - dates[1]) / 86400000;
    if (dates.length !== 2 || dates[0] !== Date.parse(period) || !(days >= 345 && days <= 385)) continue;
    const cash = rows.find(([name]) => /^cash and cash equivalents$/i.test(name));
    const equity = rows.find(([name]) => /^total (?:stockholders|shareholders)(?:.|&#8217;)? equity$/i.test(name));
    const debt = rows.filter(([name]) => /debt|borrowings|notes payable/i.test(name));
    if (!cash || !equity || debt.length !== 2 || !(debt.every(([name]) => /^debt$/i.test(name))
      || (/^short.term debt$/i.test(debt[0][0]) && /^long.term debt$/i.test(debt[1][0])))) continue;
    const pair = (row: string[]) => row.slice(1).filter(c => c !== "$")
      .map(c => /^[-–—]$/.test(c) ? 0 : numberCell(c));
    const pairs = [equity, cash, ...debt].map(pair);
    if (!pairs.every(values => values.length === 2 && values.every(v => v != null && v >= 0))) continue;
    const capital = [0, 1].map(i => pairs[0][i]! - pairs[1][i]! + pairs[2][i]! + pairs[3][i]!);
    const invested = capital.map((value, i) => value + operatingCash(pairs[1][i]!, sales[i] ?? 0));
    if (invested.every(value => value > 0)) return (invested[0]! + invested[1]!) / 2;
  }
}

function cashFlow(html: string, period: string) {
  for (const table of html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)) {
    const rows = [...table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
      .map(([, row]) => [...row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(([, cell]) => text(cell)).filter(Boolean));
    const header = rows.slice(0, 10).flat().join(" ");
    const title = text(html.slice(Math.max(0, table.index! - 2000), table.index)) + " " + header;
    const date = header.replace(/(\b[A-Za-z]+ \d{1,2},)\s*\(in (?:thousands|millions)[^)]*\)\s*(20\d{2})/i, "$1 $2").match(DATE)?.[0]
      ?? header.match(/\b(?:0?[1-9]|1[012])\/(?:0?[1-9]|[12]\d|3[01])\/20\d{2}\b/)?.[0];
    const scale = /in millions/i.test(title) ? 1e6 : /in thousands/i.test(title) ? 1e3 : 0;
    if (!/statements? of cash flows/i.test(title) || !scale || !date || Date.parse(date + " UTC") !== Date.parse(period)
      || !QUARTER.test(header) || (OTHER_DURATION.test(header) && header.search(OTHER_DURATION) < header.search(QUARTER)) || NON_GAAP.test(header)) continue;
    const read = (pattern: RegExp) => {
      const cell = rows.find(row => pattern.test(row[0]))?.slice(1).find(c => !/^[$€£]$/.test(c));
      return cell ? numberCell(cell) : null;
    };
    const cash = read(/^net cash (?:provided by|from|used in) operating activities$/i);
    const purchases = read(/^(?:(?:purchases?|additions) (?:of|to) property,? (?:plant (?:and |& )?)?equipment|(?:purchases of|additions to) property and equipment|capital expenditures)$/i);
    if (cash != null && purchases != null && purchases <= 0) return { capex: -purchases * scale, fcf: (cash + purchases) * scale };
  }
  return {};
}

// Accept only quarter-first segment tables that reconcile exactly to consolidated sales.
function segmentValues(html: string, revenue: number, scale: number, period: string) {
  for (const table of html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)) {
    const rows = [...table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
      .map(([, row]) => [...row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(([, cell]) => text(cell)).filter(Boolean));
    const header = rows.slice(0, 16).flat().join(" ");
    const heading = header.match(/(?:revenue by segment|segment results information)/i);
    if (!heading) continue;
    const columns = header.slice(heading.index);
    const quarter = columns.match(/\bQ[1-4][ '’]*(?:20)?(\d\d)\b/i);
    if (!quarter || /\bFY|full year|non-gaap/i.test(columns.slice(0, quarter.index))
      || Math.abs(Number(quarter[1]) - Number(period.slice(2, 4))) > 1) continue;
    const segments: Record<string, number> = {};
    let group = "";
    for (const row of rows) {
      if (!row.length) continue;
      const name = row[0];
      if (/^non-gaap/i.test(name)) break;
      if (/ group$/i.test(name)) group = name;
      if (/segment results information/i.test(heading[0]) && !(group && /^revenue$/i.test(name))) continue;
      const value = numberCell(row.slice(1).find(c => c !== "$") ?? "");
      if (value == null || value <= 0 || value >= revenue || !/^[A-Za-z][\w &,-]{1,75}$/.test(name)) continue;
      segments[(group || name).replace(/ segment$/i, "").replace(/CrossLab/g, "Cross Lab") + " Segment Revenue"] = value * scale;
      if (Object.keys(segments).length >= 2 && Object.values(segments).reduce((a,b) => a+b, 0) === revenue * scale) return segments;
    }
  }
  return {};
}

export function parsePreliminaryEarnings(html: string, source: string, filed: string, currency: string): PreliminaryEarnings | null {
  for (const table of html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)) {
    const rows = [...table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
      .map(([, row]) => [...row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(([, cell]) => text(cell)));
    const names = rows.map((row) => row.find(Boolean) ?? "");
    const consolidatedRevenue = names.findIndex((name) => /^(?:total|consolidated) (?:net )?revenues?(?:\s*\(\d+\))?$/i.test(name));
    const revenueIndex = consolidatedRevenue >= 0 ? consolidatedRevenue
      : names.findIndex((name) => /^(?:net revenues?|revenues?|(?:net )?sales(?: and revenues?)?)(?:\s*\(\d+\))?$/i.test(name));
    if (revenueIndex < 0) continue;

    const before = text(html.slice(Math.max(0, table.index! - 1_500), table.index));
    // The first revenue line marks the end of the column headers, even if total revenue appears later.
    const headerEnd = names.findIndex((name) => /^(?:(?:net )?sales|(?:total |net )?revenues?)(?:\s*\(\d+\))?$/i.test(name));
    const header = rows.slice(0, headerEnd >= 0 ? headerEnd : revenueIndex).flat().filter(Boolean).join(" ");
    const title = before + " " + header;
    const statementHeadings = [...title.matchAll(/(?:statements? of (?:operations|income|earnings)|income statements?)/gi)];
    const statement = statementHeadings.at(-1);
    // Some releases open with exact reported results and put the quarter end in the lead paragraph.
    // Accept that format only for a dated quarter-first table with unadjusted net income and EPS.
    const lead = table.index! < 80_000 ? text(html.slice(0, table.index)) : "";
    const summaryDate = !statement && /\bnews release\b/i.test(lead)
      && /\bfourth quarter\b.*\bfull year\b/i.test(header) && !NON_GAAP.test(header)
      && names.some(name => /^net income$/i.test(name)) && names.some(name => /^(?:fully )?diluted eps$/i.test(name))
      ? lead.match(new RegExp("\\bfourth quarter ended\\s+(" + DATE.source + ")", "i"))?.[1] : undefined;
    if ((!statement && !summaryDate) || (statement && NON_GAAP.test(title.slice(Math.max(0, statement.index! - 22))))) continue;
    const timeHeading = header.split(/\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+\d/i)[0];
    const quarterAt = timeHeading.search(QUARTER);
    const otherAt = timeHeading.search(OTHER_DURATION);
    if (!summaryDate && (quarterAt < 0 || (otherAt !== -1 && otherAt < quarterAt))) continue;
    // Some releases split the date around the units caption or encode US dates with slashes.
    const columns = header.replace(/(\b[A-Za-z]+ \d{1,2},)\s*\(in (?:thousands|millions)[^)]*\)\s*(20\d{2})/i, "$1 $2");
    const named = columns.match(DATE);
    const numeric = currency === "USD" && columns.match(/\b(?:0?[1-9]|1[012])\/(?:0?[1-9]|[12]\d|3[01])\/20\d{2}\b/);
    const firstDate = summaryDate ?? (numeric && (!named || numeric.index! < named.index!) ? numeric[0] : named?.[0]);
    if (!firstDate) continue;
    const time = Date.parse(firstDate + " UTC");
    if (!Number.isFinite(time)) continue;
    const periodEnd = new Date(time).toISOString().slice(0, 10);
    if (periodEnd > filed || Date.parse(filed) - time > 120 * 86_400_000) continue;
    const scale = /\bin\s+millions\b/i.test(title) ? 1e6 : /\bin\s+thousands\b/i.test(title) ? 1e3 : null;
    const statementText = statement ? title.slice(Math.max(0, statement.index! - 30)) : header;
    const explicitCurrency = /\b(?:US\$|USD|U\.?S\.? dollars?)\b/i.test(statementText) ? "USD"
      : /C\$|\bCAD\b|Canadian dollars?/i.test(statementText) ? "CAD"
      : /€|\bEUR\b|\beuros?\b/i.test(statementText) ? "EUR"
      : /£|\bGBP\b|pounds sterling/i.test(statementText) ? "GBP" : null;
    const statementCurrency = explicitCurrency ?? (currency === "USD" && rows.some(row => row.some(cell => cell.includes("$"))) ? "USD" : null);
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
    const netIncome = scaled(/^net (?:income|earnings|loss|income \(loss\))(?: attributable to .+)?$/i);
    const epsIndex = names.findIndex((name, index) => /^(?:diluted (?:net )?(?:earnings|income|loss) per (?:common )?share|(?:earnings|income|loss) per (?:common )?share\s*[-–:]\s*diluted)$/i.test(name)
      || (/^net earnings$/i.test(name) && names.slice(Math.max(0, index - 3), index).some(n => /^diluted net earnings per share/i.test(n)))
      || (Boolean(summaryDate) && /^(?:fully )?diluted eps$/i.test(name))
      || (/^net income per share$/i.test(name) && names.slice(Math.max(index - 3, 0), index).some(prior => /^diluted income \(loss\) per share/i.test(prior)))
      || (/^diluted(?: earnings| loss)?$/i.test(name) && names.slice(Math.max(index - 3, 0), index).some((prior) => /^(?:net )?(?:income|earnings|loss|profit).*per (?:common )?share/i.test(prior)) && !names.slice(Math.max(index - 3, 0), index).some(prior => /shares|weighted average/i.test(prior))));
    const dilutedEps = firstValue(epsIndex);
    if (operatingIncome === undefined && netIncome === undefined && dilutedEps === undefined) continue;
    const grossIndex = names.findIndex(n => /^gross profit$/i.test(n));
    const gross = firstValue(grossIndex);
    const metrics: Record<string, number> = segmentValues(html, revenue, scale, periodEnd);
    for (let i = 0; i < revenueIndex; i++) {
      const name = names[i].replace(/:$/, "");
      const value = firstValue(i);
      if (value != null && value >= 0 && value <= revenue && /^net sales$/i.test(name)) metrics["Net Sales"] = value * scale;
      if (value != null && value >= 0 && value <= revenue && /^(subscription|product|services?|licenses?|advertising|membership fees)( revenues?)?$/i.test(name)) {
        metrics[name.replace(/ revenues?$/i, "").replace(/^membership fees$/i, "Membership Fee") + " Revenue"] = value * scale;
      }
    }
    const prose = text(html.slice(0, 60000));
    for (const [label, pattern] of [
      ["Remaining Performance Obligations", /remaining performance obligations(?: \([^)]{1,24}\))? (?:were|was|of|totaled) \$([\d.]+) billion/i],
      ["Total Adobe Annual Recurring Revenue", /Total Adobe Annualized Recurring Revenue.{0,35}exiting the quarter was \$([\d.]+) billion/i],
    ] as const) {
      const amount = Number(prose.match(pattern)?.[1]);
      if (statementCurrency === "USD" && amount > 0 && Number.isFinite(amount)) metrics[label] = amount * 1e9;
    }
    let averageBasicShares = scaled(/^shares used to compute basic net income per share$|^weighted.average basic shares outstanding$/i);
    const basicIndex = names.findIndex((n,i) => /^basic$/i.test(n) &&
      /(?:weighted.average.*shares|average shares outstanding|shares used in calculation)/i.test(names[i-1] ?? ""));
    const count = firstValue(basicIndex);
    if (count && count > 0 && dilutedEps && netIncome) {
      const shareScale = /000s|thousands/i.test(names[basicIndex-1]) ? 1000 : scale;
      const implied = netIncome / dilutedEps;
      const shares = count * shareScale;
      if (implied > 0 && shares >= implied * 0.8 && shares <= implied * 1.1) averageBasicShares = shares;
    }
    let annualRoic;
    let annualGrossMargin;
    const dates = [...header.matchAll(new RegExp(DATE.source, "gi"))];
    const annualColumn = dates.length - 2;
    if (/twelve months ended|year ended/i.test(header) && [4, 5].includes(dates.length) && dates[annualColumn][0] === firstDate) {
      const annual = (index: number) => index < 0 ? null : numberCell(rows[index].filter(Boolean).slice(1).filter(c => !/^[$€£]$/.test(c))[annualColumn] ?? "");
      const operating = annual(names.findIndex(n => /^operating (?:income|loss|income \(loss\))$/i.test(n)));
      const pretax = annual(names.findIndex(n => /^income before income taxes$/i.test(n)));
      const tax = annual(names.findIndex(n => /^provision for (?:\(benefit from\) )?income taxes$/i.test(n)));
      if (operating != null) {
        const revenues = rows[revenueIndex].filter(Boolean).slice(1).filter(c => !/^[$€£]$/.test(c));
        const capital = averageCapital(html, periodEnd, scale, [annual(revenueIndex),numberCell(revenues[annualColumn+1] ?? "")]);
        const result = capital && operatingReturn(operating, pretax, tax, capital);
        if (result != null) annualRoic = result * 100;
      }
      const sales = annual(revenueIndex), profit = annual(grossIndex);
      if (sales && sales >= revenue && profit != null && profit <= sales) annualGrossMargin = profit / sales * 100;
    }
    return { averageBasicShares, annualRoic, ...cashFlow(html, periodEnd), metrics, annualGrossMargin, grossProfit: gross == null ? undefined : gross * scale,
      periodEnd, filed, source, currency: statementCurrency, revenue: revenue * scale, dilutedEps, operatingIncome, netIncome };
  }
  return null;
}

export async function earningsExhibitUrls(cik: number, accession: string) {
  if (!/^\d{10}-\d{2}-\d{6}$/.test(accession)) return [];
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
  return links.slice(0, 4);
}

async function readRelease(cik: number, accession: string, filed: string, currency: string) {
  for (const url of await earningsExhibitUrls(cik, accession)) {
    const release = parsePreliminaryEarnings(await (await secFetch(url)).text(), url, filed, currency);
    if (release) return release;
  }
  return null;
}

export const readCachedRelease = unstable_cache(readRelease, ["preliminary-earnings-exhibit-v10"], { revalidate: 86400 });

function fallbackRelease(ticker: string, currency: string, storedPeriod: string) {
  const seed = (verifiedReleases as Record<string, PreliminaryEarnings>)[ticker];
  return seed && seed.currency === currency && seed.periodEnd > storedPeriod
    && Date.now() - Date.parse(seed.filed) <= 140 * 86_400_000 ? seed : null;
}

async function lookupEarnings(ticker: string, currency: string, storedPeriod: string) {
  const seed = fallbackRelease(ticker, currency, storedPeriod);
  const cik = await resolveCik(ticker);
  if (!cik) return { release: seed, formalAccession: null, releaseUnavailable: false };
  const since = new Date(Date.now() - 140 * 86_400_000).toISOString().slice(0, 10);
  const filings = await listFinancialFilings(cik, since, false, {
    recentOnly: true, includeForeignAnnual: true, includeSixK: true, includeEarningsReleases: true, includeDividendNotices: false,
  });
  const formalAccession = storedPeriod ? filings
    .find((filing) => !filing.earningsRelease && !filing.sixK && filing.date > storedPeriod)?.accession ?? null : null;
  // A completed quarter's own announcement usually arrives weeks after period end.
  // Avoid fetching old exhibits when the next fiscal quarter cannot have closed yet.
  const earliestNextQuarter = Date.parse(storedPeriod) + 70 * 86_400_000;
  const candidates = filings.filter((filing) => (filing.earningsRelease || filing.sixK)
    && (filing.filed ?? filing.date) > storedPeriod
    && (!storedPeriod || Date.parse(filing.filed ?? filing.date) >= earliestNextQuarter)).slice(0, 3);
  let releaseUnavailable = false;
  for (const filing of candidates) {
    const directory = "/" + filing.accession.replaceAll("-", "") + "/";
    if (seed?.source.includes(directory)) return { release: seed, formalAccession, releaseUnavailable };
    const result = await readCachedRelease(cik, filing.accession, filing.filed ?? filing.date, currency).catch(() => {
      releaseUnavailable = true;
      return null;
    });
    if (result && result.currency === currency && result.periodEnd > storedPeriod
      && (!storedPeriod || Date.parse(result.periodEnd) >= earliestNextQuarter)) {
      const release = seed && (seed.periodEnd > result.periodEnd ||
        (seed.periodEnd === result.periodEnd && seed.filed > result.filed)) ? seed : result;
      return { release, formalAccession, releaseUnavailable };
    }
  }
  return { release: seed, formalAccession, releaseUnavailable };
}

const readLatestEarnings = unstable_cache(lookupEarnings, ["preliminary-earnings-latest-v14"], { revalidate: 30 });

// The live feed has already observed a new accession. Never use a stale list of submissions here.
export async function readNewEarnings(ticker: string, currency: string, storedPeriod: string) {
  const result = await lookupEarnings(ticker, currency, storedPeriod);
  if (result.releaseUnavailable) throw new Error("Could not verify the latest earnings exhibit");
  return result.release;
}

export function readPreliminaryEarnings(ticker: string, currency: string, storedPeriod: string) {
  return readLatestEarnings(ticker, currency, storedPeriod).catch(() => ({
    release: fallbackRelease(ticker, currency, storedPeriod),
    formalAccession: null,
    releaseUnavailable: true,
  }));
}

