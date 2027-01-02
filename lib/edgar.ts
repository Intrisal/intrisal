import { capitalMetrics, parentAmounts, normalizedRate, operatingCash } from "@/lib/capitalReturns";
import { operatingReturn } from "@/lib/roic";
import { debtByPeriod, supplementalDebt } from "@/lib/secDebt";
import { repairFiling } from "@/lib/filingRepairs";
import { issuerCapitalSpending } from "@/lib/displayValuation";
import { VERIFIED_SHARE_SPLITS } from "@/lib/shareSplits";
import { ANNUAL_REVENUE_TAGS, mergeInlineFilingFacts, type SegmentFact } from "@/lib/inlineFilingFacts";
import { priceSplits, rawPriceSplitFactor, sharesOnPriceBasis } from "@/lib/valuationReview";
import type { StockHistory } from "@/lib/marketstack";
/**
 * SEC EDGAR / data.sec.gov client.
 * Fair-access: identifying User-Agent, ~2–5 req/s, disk cache, no polling from the UI.
 * https://www.sec.gov/search-filings/edgar-search-assistance/accessing-edgar-data
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import path from "path";
import { displayCompanyName, isKnownFund, isSearchableTicker, normalizeTicker, searchMatchScore } from "@/lib/market";
import { isFiscalQuarterGap } from "@/lib/fiscalQuarter";

const TICKERS_URL = "https://www.sec.gov/files/company_tickers.json";
const FUNDS_URL = "https://www.sec.gov/files/company_tickers_mf.json";
const FACTS_URL = (cik: number) =>
  `https://data.sec.gov/api/xbrl/companyfacts/CIK${String(cik).padStart(10, "0")}.json`;

const CACHE_DIR = path.join(process.cwd(), ".cache");
const TICKERS_FILE = path.join(CACHE_DIR, "sec-tickers.json");
const FACTS_DIR = path.join(CACHE_DIR, "sec-facts");
const TICKERS_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const FACTS_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const EPS_SPLIT_BASIS_VERSION = 3;
export const REPORTING_CURRENCIES = ["USD", "EUR", "TWD", "CAD", "JPY", "CNY", "DKK", "CHF", "INR", "GBP", "BRL", "MXN", "KRW", "AUD", "SEK", "NOK"] as const;
export type ReportingCurrency = (typeof REPORTING_CURRENCIES)[number];

/** Minimum gap between SEC requests (ms). */
// Archive backfill is a single paced process. Leave room for the regular filing job.
const MIN_GAP_MS = process.env.INTRISAL_SEC_BULK_BACKFILL === "1" ? 175 : 250;

let nextRequestAt = 0;

export type FactPoint = {
  end: string;
  start?: string;
  val: number;
  form?: string;
  filed?: string;
  frame?: string;
  fy?: number;
  fp?: string;
  accn?: string;
};

export type QuarterlySeries = {
  ends: string[];
  values: number[]; // same length; units noted by caller
};

export type DebtStatus = "reported" | "confirmed_zero" | "unknown";

export type EdgarFundamentals = {
  pddQuarterly?: EdgarFundamentals;
  exhibitFilings?: { date: string; filed: string; accession: string }[];
  asmlQuarters?: import("./asmlFundamentals").AsmlQuarter[];
  ticker: string;
  cik: number;
  entityName: string;
  asOf: string;
  filingAccession?: string;
  epsSplitBasisVersion?: number;
  epsSplitBasis?: string;
  reportingCurrency?: ReportingCurrency;
  /** Duration of directly reported observations in a manually loaded snapshot. */
  periodFrequency?: "quarterly" | "annual";
  /** Quarterly revenue, USD billions */
  revenue: QuarterlySeries;
  /** Quarterly operating income, USD billions */
  operatingIncome: QuarterlySeries;
  /** Diluted EPS per share. The legacy ASML 6-K series is already trailing 12 months. */
  dilutedEps: QuarterlySeries;
  /** Basic EPS per share, used only when there is no usable diluted-EPS history. */
  basicEps?: QuarterlySeries;
  /** Quarterly free cash flow approx (CFO - capex), USD billions */
  freeCashFlow: QuarterlySeries;
  tax: QuarterlySeries;
  pretax: QuarterlySeries;
  balances: Record<string, {
    debt: number | null; cash: number | null; shares: number | null; sti?: number | null;
    debtStatus?: DebtStatus; debtSource?: string | null;
    sharesEstimated?: boolean; reportedShares?: number;
  }>;
  /** Instant shares outstanding (billions) */
  sharesOutstandingBillions: number | null;
  /** Date of a share count read from a filing cover, in units of the listed security. */
  sharesOutstandingAsOf?: string;
  sharesOutstandingSource?: string;
  /** Instant cash, USD billions */
  cashBillions: number | null;
  /** Instant interest-bearing debt approx, USD billions */
  debtBillions: number | null;
  /** Instant stockholders' equity, USD billions */
  equityBillions: number | null;
  /** Latest annualized dividend per share (USD), if any */
  dividendPerShare: number | null;
  /** Last period end date from income statement */
  lastReportEnd: string | null;
  /** True when EDGAR tags indicate a bank/insurer/broker (deposit interest or net interest revenue). */
  isFinancial?: boolean;
  source: "edgar" | "edgar-6k";
};

type TickersFile = {
  at: number;
  map: Record<string, number>;
  names?: Record<string, string>;
};

function userAgent() {
  const raw = process.env.SEC_USER_AGENT?.replace(/[\r\n]+/g, " ").trim();
  return raw || "Intrisal contact@intrisal.com";
}

export class SecRequestError extends Error {
  constructor(readonly status: number, url: string) {
    super(`SEC ${status} for ${url}`);
  }
}

export async function secFetch(url: string, allowMissing = false): Promise<Response> {
  const now = Date.now();
  const requestAt = Math.max(now, nextRequestAt);
  nextRequestAt = requestAt + MIN_GAP_MS;
  const wait = requestAt - now;
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));

  const res = await fetch(url, {
    headers: {
      "User-Agent": userAgent(),
      Accept: "application/json",
      "Accept-Encoding": "gzip, deflate",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok && !(allowMissing && res.status === 404)) {
    throw new SecRequestError(res.status, url);
  }
  return res;
}

/** Best-effort mkdir — Vercel /var/task is read-only, so never throw. */
function ensureDir(dir: string) {
  try {
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    return true;
  } catch {
    return false;
  }
}

function readJsonFile<T>(file: string): T | null {
  try {
    if (!existsSync(file)) return null;
    return JSON.parse(readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

function writeJsonFile(file: string, value: unknown) {
  try {
    if (!ensureDir(path.dirname(file))) return;
    writeFileSync(file, JSON.stringify(value), "utf8");
  } catch {
    /* read-only fs — Supabase is the durable cache in production */
  }
}

/** Load ticker → CIK map (cached 7 days). */
let tickerDirectory: TickersFile | undefined;
let tickerRequest: Promise<TickersFile> | undefined;

async function fetchTickerDirectory(): Promise<TickersFile> {
  const cached = readJsonFile<TickersFile>(TICKERS_FILE);
  if (cached?.names && Date.now() - cached.at < TICKERS_TTL_MS) return cached;

  const res = await secFetch(TICKERS_URL);
  const raw = (await res.json()) as Record<string, { cik_str: number; ticker: string; title: string }>;
  const map: Record<string, number> = {};
  const names: Record<string, string> = {};
  for (const row of Object.values(raw)) {
    if (!row?.ticker) continue;
    map[row.ticker.toUpperCase()] = row.cik_str;
    names[row.ticker.toUpperCase()] = row.title;
  }
  // Intrisal catalog aliases
  if (map["BRK-B"] && !map["BRK.B"]) map["BRK.B"] = map["BRK-B"];
  const directory = { at: Date.now(), map, names };
  writeJsonFile(TICKERS_FILE, directory);
  return directory;
}

async function getTickerDirectory() {
  if (tickerDirectory && Date.now() - tickerDirectory.at < TICKERS_TTL_MS) return tickerDirectory;
  tickerRequest ??= fetchTickerDirectory().then((directory) => {
    tickerDirectory = directory;
    return directory;
  }).finally(() => { tickerRequest = undefined; });
  return tickerRequest;
}

export async function loadCikMap() {
  return (await getTickerDirectory()).map;
}

let fundDirectory: { at: number; symbols: Set<string> } | undefined;
let fundRequest: Promise<Set<string>> | undefined;

async function loadFundSymbols() {
  if (fundDirectory && Date.now() - fundDirectory.at < TICKERS_TTL_MS) return fundDirectory.symbols;
  fundRequest ??= (async () => {
    const response = await secFetch(FUNDS_URL);
    const { fields, data } = await response.json() as { fields: string[]; data: unknown[][] };
    const tickerIndex = fields.indexOf("symbol");
    if (tickerIndex < 0) throw new Error("SEC fund directory has no symbol column");
    const symbols = new Set(data.map((row) => row[tickerIndex]).filter(
      (symbol): symbol is string => typeof symbol === "string",
    ).map((symbol) => symbol.toUpperCase()));
    fundDirectory = { at: Date.now(), symbols };
    return symbols;
  })().finally(() => { fundRequest = undefined; });
  return fundRequest;
}

export async function lookupStockKind(ticker: string): Promise<"company" | "fund" | null> {
  const id = normalizeTicker(ticker);
  if (isKnownFund(id)) return "fund";
  const directory = await getTickerDirectory();
  const secKey = id.replace(/\./g, "-");
  const name = directory.names?.[id] ?? directory.names?.[secKey] ?? "";
  if (/\b(?:ETFS?|EXCHANGE[- ]TRADED FUND)\b/i.test(name)) return "fund";
  if ((await loadFundSymbols()).has(id)) return "fund";
  return Object.hasOwn(directory.map, id) || Object.hasOwn(directory.map, secKey) ? "company" : null;
}

export async function searchEdgarTickers(query: string) {
  const term = query.toUpperCase();
  const normalizedTerm = normalizeTicker(term);
  if (!isSearchableTicker(normalizedTerm)) return [];
  const { names } = await getTickerDirectory();
  const seen = new Set<string>();
  const matches: { ticker: string; name: string; score: number }[] = [];
  for (const [rawTicker, name] of Object.entries(names ?? {})) {
    const ticker = normalizeTicker(rawTicker);
    if (!isSearchableTicker(ticker) || seen.has(ticker)) continue;
    const score = searchMatchScore(normalizedTerm, ticker, displayCompanyName(ticker, name));
    if (!Number.isFinite(score)) continue;
    seen.add(ticker);
    matches.push({ ticker, name, score });
  }
  if (/^[A-Z][A-Z0-9]{1,7}$/.test(normalizedTerm) && !seen.has(normalizedTerm)) {
    const funds = await loadFundSymbols().catch(() => null);
    if (funds?.has(normalizedTerm)) {
      matches.push({ ticker: normalizedTerm, name: "Fund", score: searchMatchScore(normalizedTerm, normalizedTerm, "Fund") });
    }
  }
  return matches
    .sort((a, b) => a.score - b.score || a.ticker.localeCompare(b.ticker))
    .slice(0, 8)
    .map(({ ticker, name }) => [ticker, name] as [string, string]);
}

/** Explicit mappings for securities with multiple SEC registrants. */
const CIK_OVERRIDES: Record<string, number> = {
  BAC: 70858,
  XOM: 2115436,
  "T.TO": 868675,
};
const XOM_PREDECESSOR_CIK = 34088;

export async function resolveCik(ticker: string): Promise<number | null> {
  const id = normalizeTicker(ticker);
  if (Object.hasOwn(CIK_OVERRIDES, id)) return CIK_OVERRIDES[id];
  // ETFs / funds are not in company_tickers the same way for XBRL facts we need.
  if (isKnownFund(id)) return null;
  const map = await loadCikMap();
  return map[id] ?? map[id.replace(/\./g, "-")] ?? null;
}

export type CompanyFacts = {
  cik: number;
  entityName?: string;
  facts?: Record<string, Record<string, { units?: Record<string, FactPoint[]> }>>;
};

async function loadRegistrantFacts(cik: number, refresh: boolean, notBefore: number): Promise<CompanyFacts> {
  const file = path.join(FACTS_DIR, `CIK${String(cik).padStart(10, "0")}.json`);
  const cached = readJsonFile<{ at: number; body: CompanyFacts }>(file);
  if (!refresh && cached && cached.at >= notBefore && Date.now() - cached.at < FACTS_TTL_MS) return cached.body;

  const res = await secFetch(FACTS_URL(cik));
  const body = (await res.json()) as CompanyFacts;
  writeJsonFile(file, { at: Date.now(), body });
  return body;
}

export async function loadCompanyFacts(cik: number, refresh = false, notBefore = 0): Promise<CompanyFacts> {
  const current = await loadRegistrantFacts(cik, refresh, notBefore);
  if (cik !== CIK_OVERRIDES.XOM) return current;
  return withPredecessorFacts(current, XOM_PREDECESSOR_CIK);
}

/** Add the history filed by the company this registrant replaced in a one-for-one reorganization. */
export async function withPredecessorFacts(current: CompanyFacts, predecessorCik: number): Promise<CompanyFacts> {

  // The July 2026 redomiciliation exchanged shares one-for-one. The successor
  // reports the same consolidated group and inherits the predecessor's history.
  const predecessor = await loadRegistrantFacts(predecessorCik, false, 0);
  const facts = predecessor.facts ?? {};
  for (const [taxonomy, concepts] of Object.entries(current.facts ?? {})) {
    const combined = facts[taxonomy] ??= {};
    for (const [tag, concept] of Object.entries(concepts)) {
      const units = { ...combined[tag]?.units };
      for (const [unit, points] of Object.entries(concept.units ?? {})) {
        units[unit] = [...(units[unit] ?? []), ...points];
      }
      combined[tag] = { ...concept, units };
    }
  }
  return { ...current, facts };
}

export type FinancialFiling = { accession: string; date: string; document: string; cik?: number; filed?: string; form?: string; amendment?: boolean; earningsRelease?: boolean; sixK?: boolean };
const PERIODIC_FORMS = /^(10-K|10-Q|20-F|40-F)(\/A)?$/;
export const ASML_CIK = 937966;
export function hasTrailingFilingSeries(ticker: string, filing: EdgarFundamentals) {
  // The legacy ASML backfill contains trailing values, including records that
  // predate the source field. Current quarterly imports identify their source.
  return ticker === "ASML" && filing.periodFrequency !== "quarterly" && (!filing.source || filing.source === "edgar-6k");
}
const DAILY_INDEX_ROOT = "https://www.sec.gov/Archives/edgar/daily-index/";
const dailyIndexQuarter = (date: string) => date.slice(0, 4) + "/QTR" + Math.ceil(Number(date.slice(5, 7)) / 3);

export async function publishedEarningsIndexDates(dates: string[]) {
  const quarters = [...new Set(dates.map(dailyIndexQuarter))];
  const published = await Promise.all(quarters.map(async (quarter) => {
    const response = await secFetch(DAILY_INDEX_ROOT + quarter + "/index.json");
    const { directory } = await response.json() as { directory: { item: { name: string }[] } };
    return new Set(directory.item.map(({ name }) => name));
  }));
  return dates.filter((date) => published[quarters.indexOf(dailyIndexQuarter(date))]
    .has(`master.${date.replaceAll("-", "")}.idx`));
}

/** The SEC publishes a daily index covering all filers, including their accession numbers. */
export async function listIndexedEarnings(date: string) {
  const url = `${DAILY_INDEX_ROOT}${dailyIndexQuarter(date)}/master.${date.replaceAll("-", "")}.idx`;
  const index = await secFetch(url, true);
  if (index.status === 404) return [];
  const body = await index.text();
  if (!/CIK\|Company Name\|Form Type\|Date Filed\|File ?Name/i.test(body)) {
    throw new Error("Invalid SEC daily filing index for " + date);
  }
  return body.split(/\r?\n/).flatMap((line) => {
    const [cik, , form, , file] = line.split("|");
    if (!PERIODIC_FORMS.test(form ?? "") && !(Number(cik) === ASML_CIK && form === "6-K")) return [];
    const accession = file?.match(/(\d{10}-\d{2}-\d{6})\.txt\s*$/)?.[1];
    return accession && /^\d+$/.test(cik) ? [{ cik: Number(cik), accession, form }] : [];
  });
}

export async function loadRecentEarningsIndexes(startedAt: number) {
  // Look back far enough to retry filings when Company Facts is slow to catch up.
  const since = new Date(startedAt - 14 * 86_400_000).toISOString().slice(0, 10);
  const dates = Array.from({ length: 15 }, (_, index) =>
    new Date(startedAt - (14 - index) * 86_400_000).toISOString().slice(0, 10));
  const published = await publishedEarningsIndexDates(dates);
  const indexes = await Promise.allSettled(published.map(listIndexedEarnings));
  const filings: (Awaited<ReturnType<typeof listIndexedEarnings>>[number] & { filedOn: string })[] = [];
  const indexErrors: string[] = [];
  for (const [index, result] of indexes.entries()) {
    const filedOn = published[index];
    if (result.status === "fulfilled") {
      filings.push(...result.value.map((filing) => ({ ...filing, filedOn })));
    } else {
      indexErrors.push(filedOn);
      console.error("Could not read SEC index for " + filedOn, result.reason);
    }
  }
  return { since, filings, indexErrors };
}

type SubmissionRows = {
  form: string[]; accessionNumber: string[]; reportDate: string[]; primaryDocument: string[];
  filingDate?: string[];
  isXBRL?: (number | boolean)[];
  items?: string[];
};

export async function listAsmlEarningsFilings(since: string): Promise<FinancialFiling[]> {
  const response = await secFetch("https://data.sec.gov/submissions/CIK0000937966.json");
  const { filings: { recent } } = await response.json() as { filings: { recent: SubmissionRows } };
  return recent.form.flatMap((form, index) => {
    const filed = recent.filingDate?.[index];
    const document = recent.primaryDocument[index];
    const accession = recent.accessionNumber[index];
    const earnings = /quarterlyfilings|q[1-4]x?results/i.test(document) ||
      (filed && filed < "2021-04-21" && document === "form6k.htm" && accession.startsWith("0000937966-"));
    return form === "6-K" && filed && filed >= since && earnings
      ? [{ accession, filed, date: recent.reportDate[index], document }] : [];
  }).reverse();
}

type Submissions = { recent: SubmissionRows; files: { name: string; filingTo: string }[] };
const pendingSubmissions = new Map<number, Promise<Submissions>>();
function readSubmissions(cik: number) {
  const pending = pendingSubmissions.get(cik);
  if (pending) return pending;
  const request = secFetch("https://data.sec.gov/submissions/CIK" + String(cik).padStart(10, "0") + ".json")
    .then(response => response.json() as Promise<{ filings: Submissions }>)
    .then(data => data.filings)
    .finally(() => pendingSubmissions.delete(cik));
  pendingSubmissions.set(cik, request);
  return request;
}

export async function listFinancialFilings(cik: number, since: string, includeAmendments = false, options: {
  includeForeignAnnual?: boolean; recentOnly?: boolean; includeSixK?: boolean; includeEarningsReleases?: boolean; includeDividendNotices?: boolean;
  includeOtherEvents?: boolean;
} = {}): Promise<FinancialFiling[]> {
  const root = "https://data.sec.gov/submissions/";
  const filings = await readSubmissions(cik);
  const pages = [filings.recent];
  if (!options.recentOnly) {
    for (const file of filings.files.filter(({ filingTo }) => filingTo >= since)) {
      pages.push(await (await secFetch(root + file.name)).json() as SubmissionRows);
    }
  }
  const current = pages.flatMap((page) => page.form.flatMap((form, index) => {
    const date = page.reportDate[index];
    const amendment = form.endsWith("/A");
    const earningsRelease = Boolean(options.includeEarningsReleases && form === "8-K" &&
      (/\b2\.02\b/.test(page.items?.[index] ?? "") || (options.includeDividendNotices !== false && /dividend/i.test(page.primaryDocument[index]))
        || (options.includeOtherEvents && /\b(?:7\.01|8\.01)\b/.test(page.items?.[index] ?? ""))));
    const periodic = (PERIODIC_FORMS.test(form) && (options.includeForeignAnnual || form.startsWith("10-")) ||
      options.includeSixK && form === "6-K" ||
      earningsRelease) &&
      (!amendment || (includeAmendments && page.isXBRL?.[index] !== 0 && page.isXBRL?.[index] !== false));
    return periodic && date >= since && page.primaryDocument[index]
      ? [{ accession: page.accessionNumber[index], date, document: page.primaryDocument[index], cik,
        filed: page.filingDate?.[index], form, amendment, ...(form === "6-K" ? { sixK: true } : {}), ...(earningsRelease ? { earningsRelease } : {}) }] : [];
  }));
  if (cik !== CIK_OVERRIDES.XOM || since > "2026-06-30") return current;
  const predecessor = await listFinancialFilings(XOM_PREDECESSOR_CIK, since, includeAmendments, options);
  const currentAccessions = new Set(current.map(filing => filing.accession));
  return [...current, ...predecessor.filter(filing => !currentAccessions.has(filing.accession))];
}

/** META reports class-level quarter-end shares missing from Company Facts. */
export async function readMetaFilingBalances(filing: FinancialFiling) {
  if (!/^\d{10}-\d{2}-\d{6}$/.test(filing.accession) || !/^[\w.-]+\.html?$/i.test(filing.document)) {
    throw new Error("Invalid META filing reference");
  }
  const url = "https://www.sec.gov/Archives/edgar/data/1326801/" + filing.accession.replaceAll("-", "") + "/" + filing.document;
  const html = await (await secFetch(url)).text();
  const contexts = new Map<string, string>();
  const consolidatedContexts = new Set<string>();
  for (const [, id, body] of html.matchAll(/<xbrli:context\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/xbrli:context>/gi)) {
    if (!body.includes("<xbrli:instant>" + filing.date + "</xbrli:instant>")) continue;
    const members = [...body.matchAll(/<xbrldi:explicitMember\b[^>]*>([^<]+)</g)].map((match) => match[1]);
    if (/<xbrldi:typedMember\b/.test(body)) continue;
    if (members.length === 0) consolidatedContexts.add(id);
    if (members.length === 1) contexts.set(id, members[0]);
  }
  const values = new Map<string, Set<number>>();
  // Scan opening tags independently because SEC filings can nest identical numeric facts.
  for (const match of html.matchAll(/<ix:nonFraction\b[^>]*>/gi)) {
    const attributes = match[0];
    const context = attributes.match(/\bcontextRef="([^"]+)"/i)?.[1] ?? "";
    const concept = attributes.match(/\bname="([^"]+)"/i)?.[1];
    const member = concept === "us-gaap:CommonStockSharesOutstanding" ? contexts.get(context)
      : /^(?:fb|meta):NotionalCashPoolOverdraftBalance$/.test(concept ?? "") && consolidatedContexts.has(context) ? "overdraft" : null;
    if (!member) continue;
    const content = html.slice(match.index + attributes.length, match.index + attributes.length + 1000).match(/^(?:\s*<[^/][^>]*>)*\s*([\d,.]+)\s*</);
    const raw = Number(content?.[1].replaceAll(",", ""));
    const value = raw * 10 ** Number(attributes.match(/\bscale="(-?\d+)"/i)?.[1] ?? 0);
    if (!Number.isFinite(value) || value <= 0) continue;
    const candidates = values.get(member) ?? new Set<number>();
    candidates.add(value);
    values.set(member, candidates);
  }
  function unambiguous(member: string) {
    const candidates = [...(values.get(member) ?? [])];
    return candidates.length === 1 ? candidates[0] : null;
  }
  const a = unambiguous("us-gaap:CommonClassAMember");
  const b = unambiguous("us-gaap:CommonClassBMember");
  const shares = a != null && b != null ? a + b : unambiguous("us-gaap:CommonStockMember");
  const text = html.replace(/<[^>]+>/g, " ").replace(/&#(?:32|160|x0*(?:20|a0));|&nbsp;/gi, " ")
    .replace(/\s+/g, " ");
  const dateLabel = new Intl.DateTimeFormat("en-US", {
    year: "numeric", month: "long", day: "numeric", timeZone: "UTC",
  }).format(new Date(filing.date + "T00:00:00Z"));
  const unusedFacility = new RegExp("As of " + dateLabel + " *, no amounts? had been drawn down", "i").test(text);
  const explicitlyDebtFree = new RegExp("As of " + dateLabel + " *, we had no (?:outstanding debt|debt outstanding)\\b", "i").test(text);
  const overdraft = unambiguous("overdraft");
  // Meta’s filings identify the revolver as undrawn before the bond issuance.
  // When the pool existed, require its actual balance before assigning debt.
  const debt = explicitlyDebtFree ? 0
    : filing.date < "2018-01-01" && unusedFacility ? 0
    : filing.date < "2022-09-30" && unusedFacility && overdraft != null ? toBillions(overdraft) : null;
  return { shares: shares == null ? null : toBillions(shares), debt, url };
}

export async function readMetaCashPoolDebt(reported2019Debt: number) {
  const facts = await loadCompanyFacts(1326801);
  const movements = pickUnit(facts, ["ProceedsFromRepaymentsOfBankOverdrafts"], ["USD"]);
  // The filings date the start of the cash pool to 2018. Reconstruct its first
  // two years only if the cash movements reconcile to the reported 2019 balance.
  const balances = new Map<string, number>();
  let opening = 0;
  for (const year of ["2018", "2019"]) {
    for (const monthDay of ["03-31", "06-30", "09-30", "12-31"]) {
      const date = year + "-" + monthDay;
      const candidates = new Set(movements.filter(({ start, end }) => start === year + "-01-01" && end === date)
        .map(({ val }) => val));
      const value = [...candidates][0];
      if (candidates.size !== 1 || !Number.isFinite(value) || opening + value < 0) return new Map<string, number>();
      balances.set(date, toBillions(opening + value));
      if (monthDay === "12-31") opening += value;
    }
  }
  return Math.abs(toBillions(opening) - reported2019Debt) < 0.000001 ? balances : new Map<string, number>();
}

export type FormalFiling = {
  accession: string; periodEnd?: string; document?: string; filed?: string; form: string;
};

export async function latestFinancialFiling(cik: number): Promise<FormalFiling | undefined> {
  const recent = (await readSubmissions(cik))?.recent;
  if (!recent || !Array.isArray(recent.form) || !Array.isArray(recent.accessionNumber)) {
    throw new Error("SEC submissions response is missing filing details");
  }
  const index = recent.form.findIndex((form, i) =>
    /^(10-K|10-Q|20-F|40-F)(\/A)?$/.test(form) &&
    recent.isXBRL?.[i] !== 0 && recent.isXBRL?.[i] !== false && Boolean(recent.accessionNumber[i]),
  );
  return index < 0 ? undefined : {
    accession: recent.accessionNumber[index],
    periodEnd: recent.reportDate?.[index],
    document: recent.primaryDocument?.[index],
    filed: recent.filingDate?.[index],
    form: recent.form[index],
  };
}

export const CONTINUING_EPS_TICKERS = new Set(["ABNB", "GD", "KIM", "MNST", "REG", "STE", "VRSN", "WEC"]);
export const EPS_SHARE_CLASSES: Record<string, string> = {
  ARES: "ares:ClassACommonStockAndNonVotingCommonStockMember",
  ASTS: "us-gaap:CommonClassAMember", BAM: "us-gaap:CommonClassAMember",
  BKR: "us-gaap:CommonClassAMember", CVNA: "us-gaap:CommonClassAMember",
  ERIE: "us-gaap:CommonClassAMember", HSY: "us-gaap:CommonStockMember",
  JOUT: "us-gaap:CommonClassAMember", STZ: "us-gaap:CommonClassAMember",
};

export async function loadFormalFilingFacts(cik: number, filing: FormalFiling, recent: FinancialFiling[] = [], segments?: SegmentFact[], ticker?: string) {
  const facts = await loadCompanyFacts(cik, true).catch(() => ({ cik }) as CompanyFacts);
  const epsTags = ["EarningsPerShareDiluted", "DilutedEarningsLossPerShare", "EarningsPerShareBasicAndDiluted",
    "NetIncomeLossNetOfTaxPerOutstandingLimitedPartnershipUnitDiluted"];
  if (ticker && CONTINUING_EPS_TICKERS.has(ticker)) epsTags.push("IncomeLossFromContinuingOperationsPerDilutedShare");
  if (ticker === "NTRS") epsTags.push("EarningsPerShareDilutedUndistributed");
  const shareClass = ticker ? EPS_SHARE_CLASSES[ticker] : undefined;
  const byPeriod = new Map<string, FormalFiling>();
  if (filing.periodEnd) byPeriod.set(filing.periodEnd, filing);
  for (const item of recent) {
    if (byPeriod.size >= 4) break;
    if (item.cik !== cik || !item.form || !PERIODIC_FORMS.test(item.form) || !item.date || !filing.periodEnd
      || item.date >= filing.periodEnd || byPeriod.has(item.date)) continue;
    byPeriod.set(item.date, { accession: item.accession, periodEnd: item.date, document: item.document, filed: item.filed, form: item.form });
  }
  for (const report of byPeriod.values()) {
    if (!report.periodEnd || !report.document || !report.filed || report.filed < report.periodEnd
      || !/^\d{10}-\d{2}-\d{6}$/.test(report.accession) || !/^[\w.-]+\.html?$/i.test(report.document)) continue;
    const companyFactsIndexed = Object.values(facts.facts ?? {}).some(taxonomy =>
      Object.values(taxonomy).some(concept => Object.values(concept.units ?? {}).some(points =>
        points.some(point => point.accn === report.accession && point.end === report.periodEnd && point.start && Number.isFinite(point.val)))));
    const collect = report.accession === filing.accession ? segments : undefined;
    const needsAnnualRevenue = Boolean(ANNUAL_REVENUE_TAGS[cik]) && /^(?:10-K|20-F|40-F)(?:\/A)?$/.test(report.form);
    const needsFacts = !companyFactsIndexed || cik === 1841666 || needsAnnualRevenue;
    const hasEps = epsTags.some(tag => Object.values(facts.facts ?? {}).some(taxonomy =>
      Object.entries(taxonomy[tag]?.units ?? {}).some(([unit, points]) => unit.endsWith("/shares")
        && points.some(point => point.accn === report.accession && point.end === report.periodEnd
          && Number.isFinite(point.val) && (isQuarterDuration(point) || isAnnualDuration(point))))));
    const needsEps = Boolean(shareClass) || !hasEps;
    if (!needsFacts && !collect && !needsEps) continue;
    const directory = "https://www.sec.gov/Archives/edgar/data/" + cik + "/" + report.accession.replaceAll("-", "") + "/";
    const metadata = { cik, accession: report.accession, periodEnd: report.periodEnd, filed: report.filed, form: report.form };
    try {
      const html = await (await secFetch(directory + report.document)).text();
      mergeInlineFilingFacts(needsFacts || needsEps ? facts : { cik }, html, metadata, collect, shareClass);
      // Suncor files its audited financial statements as Exhibit 99-2 to the 40-F.
      if (cik === 311337 && needsAnnualRevenue) {
        const exhibit = html.match(/\bhref\s*=\s*["'](su-[\w-]*ex99d2\.html?)["']/i)?.[1];
        const resources = html.match(/<ix:resources\b[^>]*>[\s\S]*?<\/ix:resources>/i)?.[0];
        if (exhibit) {
          const statements = await (await secFetch(directory + exhibit)).text();
          mergeInlineFilingFacts(facts, (resources ?? "") + statements, metadata);
        }
      }
    } catch (error) {
      if (report.accession === filing.accession && needsFacts) throw error;
      console.warn("Could not read inline SEC filing " + report.accession, error);
    }
  }
  return facts;
}

function daysBetween(start?: string, end?: string) {
  if (!start || !end) return null;
  const a = Date.parse(start + "T00:00:00Z");
  const b = Date.parse(end + "T00:00:00Z");
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / 86400000);
}

function pickUnit(
  facts: CompanyFacts,
  tags: string[],
  unitKeys: string[] = ["USD", "EUR"],
): FactPoint[] {
  // Prefer US-GAAP, then IFRS — foreign 20-F filers often use EUR.
  for (const ns of ["us-gaap", "ifrs-full"] as const) {
    const bag = facts.facts?.[ns] ?? {};
    for (const tag of tags) {
      if (tag.includes(":")) {
        const [namespace, name] = tag.split(":");
        const units = facts.facts?.[namespace]?.[name]?.units;
        for (const unit of unitKeys) {
          const points = units?.[unit];
          if (points?.length) return points;
        }
        continue;
      }
      const node = bag[tag];
      if (!node?.units) continue;
      for (const unit of unitKeys) {
        const pts = node.units[unit];
        if (pts?.length) return pts;
      }
    }
  }
  return [];
}

/**
 * Prefer the concept with the latest quarterly coverage (and longest series).
 * First-hit order is wrong when an older tag still has a few stale quarters
 * (e.g. NVDA RevenueFromContract… stops in 2019 while Revenues continues).
 */
function pickBestUnit(facts: CompanyFacts, tags: string[], unitKeys: string[]): FactPoint[] {
  let best: FactPoint[] = [];
  let bestScore = -1;
  for (const tag of tags) {
    const pts = pickUnit(facts, [tag], unitKeys);
    if (!pts.length) continue;
    const q = quarterlyPoints(pts);
    if (!q.length) continue;
    const latestMs = Date.parse(q[q.length - 1].end + "T00:00:00Z") || 0;
    const score = latestMs + q.length;
    if (score > bestScore) {
      bestScore = score;
      best = pts;
    }
  }
  return best;
}

/**
 * Choose the debt fact with the freshest instant coverage. Issuers often leave
 * old XBRL debt concepts in Company Facts after switching to a newer tag; a
 * first-hit lookup can then miss all of the current balance-sheet quarters.
 */
function pickBestInstantUnit(facts: CompanyFacts, tags: string[], unitKeys: string[]): FactPoint[] {
  let best: FactPoint[] = [];
  let bestScore = -1;
  for (const tag of tags) {
    const points = pickUnit(facts, [tag], unitKeys).filter((point) => !point.start);
    if (!points.length) continue;
    const latestMs = Date.parse(points.reduce((latest, point) => point.end > latest ? point.end : latest, "") + "T00:00:00Z") || 0;
    const score = latestMs + points.length;
    if (score > bestScore) {
      best = points;
      bestScore = score;
    }
  }
  return best;
}

function isQuarterDuration(p: FactPoint) {
  const d = daysBetween(p.start, p.end);
  return d !== null && isFiscalQuarterGap(d + 1);
}

function isAnnualDuration(p: FactPoint) {
  if (p.frame && /^CY\d{4}$/.test(p.frame)) return true;
  if (p.fp === "FY") {
    const d = daysBetween(p.start, p.end);
    return d !== null && d >= 350 && d <= 380;
  }
  const d = daysBetween(p.start, p.end);
  return d !== null && d >= 350 && d <= 380;
}

/**
 * SEC often omits Q4 as a standalone fact and only files the full year.
 * Derive the missing quarter: Q4 = FY − (Q1+Q2+Q3) when exactly three
 * in-year quarters exist (common for MSFT and peers).
 */
type QuarterDerivation = boolean | "average" | "revenue";

function deriveMissingQuarters(quarters: FactPoint[], allPoints: FactPoint[], mode: QuarterDerivation): FactPoint[] {
  const byEnd = new Map<string, FactPoint>();
  for (const q of quarters) {
    if (!q.end || typeof q.val !== "number") continue;
    const prev = byEnd.get(q.end);
    if (!prev || (q.filed && (!prev.filed || q.filed >= prev.filed))) byEnd.set(q.end, q);
  }

  const annuals = allPoints
    .filter((p) => typeof p.val === "number" && p.start && p.end && isAnnualDuration(p))
    .sort((a, b) => a.end.localeCompare(b.end) || (b.filed || "").localeCompare(a.filed || ""));

  const seenAnnualEnds = new Set<string>();
  for (const annual of annuals) {
    if (seenAnnualEnds.has(annual.end)) continue;
    seenAnnualEnds.add(annual.end);
    if (byEnd.has(annual.end)) continue; // already have a quarter ending on FY end

    const inYear = [...byEnd.values()]
      .filter((q) => {
        if (!annual.start || q.end <= annual.start || q.end > annual.end || q.end === annual.end) {
          return false;
        }
        // Prefer points that start inside the fiscal year when start is present.
        if (q.start && q.start < annual.start) return false;
        return true;
      })
      .sort((a, b) => a.end.localeCompare(b.end));

    if (inYear.length !== 3) continue;
    const sum3 = inYear.reduce((s, p) => s + p.val, 0);
    const lastQ = inYear[inYear.length - 1];
    let q4 = annual.val - sum3;
    if (mode === "average") {
      const boundaries = [annual.start!, ...inYear.map(({ end }) => end), annual.end];
      const durations = boundaries.slice(1).map((end, i) => (daysBetween(boundaries[i], end) ?? 0) + (i === 0 ? 1 : 0));
      if (!durations.every(isFiscalQuarterGap)) continue;
      q4 = (annual.val * durations.reduce((sum, days) => sum + days, 0)
        - inYear.reduce((sum, point, i) => sum + point.val * durations[i], 0)) / durations[3];
    }
    // Per-share data is not strictly additive because the weighted share count can change.
    const avg = sum3 / 3;
    if (mode === "revenue") {
      const boundaries = [annual.start!, ...inYear.map(({ end }) => end), annual.end];
      if (!boundaries.slice(1).every((end, i) =>
        isFiscalQuarterGap((daysBetween(boundaries[i], end) ?? NaN) + (i === 0 ? 1 : 0)))) continue;
      // A restatement can leave the annual amount and the individual quarters
      // on different bases. Reconcile the quarters to the nine-month filing
      // when that comparative is available before deriving Q4.
      const nineMonths = allPoints.filter(point => point.start === annual.start && point.end === lastQ.end
        && Number.isFinite(point.val) && point.filed && annual.filed && point.filed <= annual.filed)
        .sort((a, b) => (b.filed ?? "").localeCompare(a.filed ?? ""))[0];
      if (nineMonths && Math.abs(nineMonths.val - sum3) > Math.max(1, Math.abs(nineMonths.val) * 0.001)) continue;
      // A partial-year total can share a tag with consolidated revenue across
      // restatements. Do not publish a negative residual from positive sales.
      if (annual.val >= 0 && inYear.every(point => point.val >= 0) && q4 < 0) continue;
    } else if (mode !== true && (!(q4 > 0) || q4 > avg * 3 || q4 < avg * 0.15)) continue;

    const start =
      lastQ.end &&
      (() => {
        const d = new Date(lastQ.end + "T00:00:00Z");
        d.setUTCDate(d.getUTCDate() + 1);
        return d.toISOString().slice(0, 10);
      })();

    byEnd.set(annual.end, {
      end: annual.end,
      start: start || annual.start,
      val: q4,
      form: annual.form,
      filed: annual.filed,
      fy: annual.fy,
      fp: "Q4",
    });
  }

  return [...byEnd.values()].sort((a, b) => a.end.localeCompare(b.end));
}

/**
 * Prefer CY*Qn frames, also keep duration-based quarters, then fill Q4
 * gaps from annual filings when XBRL omits the fourth quarter.
 */
function quarterlyPoints(points: FactPoint[], mode: QuarterDerivation = false): FactPoint[] {
  const framed = points.filter((p) => p.frame && /^CY\d{4}Q[1-4]$/.test(p.frame));
  const duration = points.filter((p) => !p.frame && isQuarterDuration(p));

  // Merge by period end (framed wins over unframed duration duplicates).
  const byEnd = new Map<string, FactPoint>();
  for (const p of [...duration, ...framed]) {
    if (typeof p.val !== "number" || !p.end) continue;
    const prev = byEnd.get(p.end);
    if (
      !prev ||
      (p.frame && !prev.frame) ||
      (p.filed && prev.filed && p.filed > prev.filed) ||
      (!prev.filed && p.filed)
    ) {
      byEnd.set(p.end, p);
    }
  }

  return deriveMissingQuarters([...byEnd.values()], points, mode);
}

function latestInstant(points: FactPoint[]): FactPoint | null {
  const instants = points
    .filter((p) => typeof p.val === "number" && p.end && !p.start)
    .sort((a, b) => {
      const end = b.end.localeCompare(a.end);
      if (end) return end;
      return (b.filed || "").localeCompare(a.filed || "");
    });
  return instants[0] ?? null;
}

/**
 * Shares for market cap: prefer point-in-time shares outstanding; many filers
 * (e.g. META) only report weighted-average diluted shares in income statements.
 */
function latestSharesOutstanding(facts: CompanyFacts): number | null {
  const instantPts = [
    ...pickUnit(facts, ["CommonStockSharesOutstanding", "EntityCommonStockSharesOutstanding"], ["shares"]),
    ...(facts.facts?.dei?.EntityCommonStockSharesOutstanding?.units?.shares ?? []),
  ];
  const instant = latestInstant(instantPts);
  const weightedPts = pickBestUnit(
    facts,
    ["WeightedAverageNumberOfDilutedSharesOutstanding", "WeightedAverageNumberOfSharesOutstandingBasic"],
    ["shares"],
  );
  // Issuers with several share classes stop reporting a total, which leaves an
  // old or single-class count behind. Do not use one from an earlier year.
  const latestPeriod = weightedPts.reduce((end, point) => point.end > end ? point.end : end, "");
  if (instant && instant.val > 0
    && (!latestPeriod || Date.parse(latestPeriod) - Date.parse(instant.end) <= 200 * 86400000)) return instant.val;

  const quarterly = quarterlyPoints(weightedPts);
  if (quarterly.length && quarterly[quarterly.length - 1].val > 0) {
    return quarterly[quarterly.length - 1].val;
  }

  const fallback = weightedPts
    .filter((p) => typeof p.val === "number" && p.val > 0 && p.end && isQuarterDuration(p))
    .sort((a, b) => b.end.localeCompare(a.end) || (b.filed || "").localeCompare(a.filed || ""));
  return fallback[0]?.val ?? null;
}

function toBillions(usd: number) {
  return usd / 1e9;
}

function seriesFromPoints(points: FactPoint[], scale: (n: number) => number, mode: boolean | "average" = false): QuarterlySeries {
  const q = quarterlyPoints(points, mode);
  return {
    ends: q.map((p) => p.end),
    values: q.map((p) => scale(p.val)),
  };
}

function consolidatedQuarters(facts: CompanyFacts, concepts: string[], currency: ReportingCurrency, mode: QuarterDerivation = true) {
  const quarters = new Map<string, number>();
  for (const concept of concepts) {
    for (const point of quarterlyPoints(pickUnit(facts, [concept], [currency]), mode)) {
      if (!quarters.has(point.end)) quarters.set(point.end, point.val);
    }
  }
  return quarters;
}

function seriesFromQuarterMap(quarters: Map<string, number>): QuarterlySeries {
  const ends = [...quarters.keys()].sort();
  return { ends, values: ends.map((end) => toBillions(quarters.get(end)!)) };
}

function revenueSeries(facts: CompanyFacts, currency: ReportingCurrency, ticker: string): QuarterlySeries {
  if (ticker === "HBAN" || ticker === "MTB") {
    // The income statement reports the two components of net revenue separately.
    const interest = consolidatedQuarters(facts, ["InterestIncomeExpenseNet"], currency);
    const noninterest = consolidatedQuarters(facts, ["NoninterestIncome"], currency);
    return seriesFromQuarterMap(new Map([...interest].flatMap(([end, amount]) => {
      const other = noninterest.get(end);
      return other == null ? [] : [[end, amount + other] as const];
    })));
  }
  // Synchrony has no net revenue tag. Pretax income plus provision and noninterest expense
  // gives net interest income after retailer share arrangements plus other income.
  if (ticker === "SYF") {
    const [pretax, provision, expense] = [
      ["IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest"],
      ["ProvisionForLoanLossesExpensed"], ["NoninterestExpense"],
    ].map((tags) => consolidatedQuarters(facts, tags, currency));
    return seriesFromQuarterMap(new Map([...pretax].flatMap(([end, income]) => {
      const losses = provision.get(end);
      const costs = expense.get(end);
      return losses == null || costs == null ? [] : [[end, income + losses + costs] as const];
    })));
  }
  // SoFi's contract-revenue tag covers only part of consolidated net revenue.
  if (ticker === "SOFI") {
    return seriesFromQuarterMap(consolidatedQuarters(facts, ["RevenuesNetOfInterestExpense"], currency));
  }
  // Mastercard tags gross revenue separately from consolidated net revenue.
  if (ticker === "MA") {
    const quarters = consolidatedQuarters(facts, ["Revenues", "SalesRevenueNet"], currency, "revenue");
    // The 2015 10-K restates all four 2014 net revenue quarters under SalesRevenueNet.
    for (const [end, value] of consolidatedQuarters(facts, ["SalesRevenueNet"], currency, "revenue")) {
      if (end.startsWith("2014-")) quarters.set(end, value);
    }
    return seriesFromQuarterMap(quarters);
  }

  const concepts = [
    "RevenueFromContractWithCustomerExcludingAssessedTax",
    "Revenues", "SalesRevenueNet", "Revenue",
    "RevenueFromContractWithCustomerIncludingAssessedTax",
    "RevenuesNetOfInterestExpense",
    "InterestAndDividendIncomeOperating",
    "RegulatedAndUnregulatedOperatingRevenue",
    "ElectricUtilityRevenue",
    "OilAndGasRevenue",
    "InsuranceServicesRevenue",
    "RealEstateRevenueNet",
    "HealthCareOrganizationRevenue",
    "FinancialServicesRevenue",
  ];
  // These issuers report contract revenue as a subset of consolidated revenue.
  if ([
    "AMT", "APTV", "BAM", "BG", "BRK.A", "BRK.B", "CCI", "CFG", "CMS", "CNC", "CP", "DOC",
    "ENB", "ESS", "EVRG", "EXR", "FE", "GM", "HIG", "IRM", "KEY", "KKR", "L",
    "LYB", "MELI", "MET", "MKL", "NWS", "NWSA", "SBAC", "UDR", "UNP", "URI",
  ].includes(ticker)) {
    concepts.unshift("Revenues");
  }
  if (ticker === "IBKR" || ticker === "AXP") concepts.unshift("RevenuesNetOfInterestExpense");
  const quarters = consolidatedQuarters(facts, concepts, currency, "revenue");
  // The 2025 annual tag also contains a partial revenue observation. Use the
  // standalone fourth-quarter income statement filed with the SEC.
  if (ticker === "JAKK" && currency === "USD") quarters.set("2025-12-31", 127_114_000);
  // APA's 2024 filings do not tag total revenue. Full year 9,737 less nine months 7,025 (in
  // millions), both excluding derivatives, divestitures, previously sold properties and other.
  // https://www.sec.gov/Archives/edgar/data/1841666/000204026625000007/R3.htm
  // https://www.sec.gov/Archives/edgar/data/1841666/000204026624000003/R2.htm
  if (ticker === "APA" && currency === "USD" && !quarters.has("2024-12-31")) quarters.set("2024-12-31", 2_712_000_000);
  // Clorox files its annual statements as an untagged exhibit. Fiscal 2026 net sales of
  // 6,720 less the three reported quarters, in millions.
  // https://www.sec.gov/Archives/edgar/data/21076/000002107626000034/R3.htm
  if (ticker === "CLX" && currency === "USD" && !quarters.has("2026-06-30")) quarters.set("2026-06-30", 1_948_000_000);
  // Aptiv's Q3 2026 exhibit recasts these comparatives after the Versigent spin-off.
  if (ticker === "APTV" && currency === "USD" && quarters.has("2026-09-30")) {
    quarters.set("2025-03-31", 2_987_000_000);
    quarters.set("2025-06-30", 3_199_000_000);
    quarters.set("2025-09-30", 3_127_000_000);
    quarters.set("2025-12-31", 3_084_000_000);
    quarters.set("2026-03-31", 3_032_000_000);
  }

  const serviceByFiling = new Map<string, number>();
  for (const point of pickUnit(facts, ["SalesRevenueServicesNet"], [currency])) {
    if (point.accn && isQuarterDuration(point)) {
      serviceByFiling.set(`${point.accn}:${point.start}:${point.end}`, point.val);
    }
  }
  const componentQuarters = new Map<string, FactPoint>();
  for (const point of pickUnit(facts, ["SalesRevenueGoodsNet"], [currency])) {
    if (!point.accn || !isQuarterDuration(point)) continue;
    const services = serviceByFiling.get(`${point.accn}:${point.start}:${point.end}`);
    if (services == null) continue;
    const existing = componentQuarters.get(point.end);
    if (!existing || (point.filed ?? "") >= (existing.filed ?? "")) {
      componentQuarters.set(point.end, { ...point, val: point.val + services });
    }
  }
  const comparable = [...componentQuarters.values()].filter(({ end }) => quarters.has(end));
  // Only fill gaps from components after confirming that they reconcile to
  // this issuer's consolidated total in comparable periods.
  if (comparable.length >= 2 && comparable.every(({ end, val }) => {
    const total = quarters.get(end)!;
    return Math.abs(val - total) <= Math.max(Math.abs(total) * 0.005, 1);
  })) {
    for (const { end, val } of componentQuarters.values()) {
      if (!quarters.has(end)) quarters.set(end, val);
    }
  }
  return seriesFromQuarterMap(quarters);
}

export const CAPEX_CONCEPTS = [
  "PaymentsToAcquirePropertyPlantAndEquipment",
  "PaymentsToAcquireProductiveAssets",
  "PaymentsToAcquirePropertyAndEquipment",
  "PaymentsToAcquireAndDevelopRealEstate",
  "PaymentsToAcquireOilAndGasPropertyAndEquipment",
];

function cashFlowQuarters(points: FactPoint[]) {
  const quarters = new Map(points.filter(isQuarterDuration).sort(
    (a, b) => (a.filed ?? "").localeCompare(b.filed ?? ""),
  ).map((point) => [point.end, point]));
  const byFiscalStart = new Map<string, Map<string, FactPoint>>();
  for (const point of points) {
    const days = daysBetween(point.start, point.end);
    if (!point.start || days == null || days < 70 || days > 380 || !Number.isFinite(point.val)) continue;
    const ends = byFiscalStart.get(point.start) ?? new Map<string, FactPoint>();
    const saved = ends.get(point.end);
    if (!saved || (point.filed ?? "") >= (saved.filed ?? "")) ends.set(point.end, point);
    byFiscalStart.set(point.start, ends);
  }
  // Cash flow statements often give year-to-date figures. Difference adjacent
  // filings with the same fiscal-year start to recover each standalone quarter.
  for (const ends of byFiscalStart.values()) {
    const cumulative = [...ends.values()].sort((a, b) => a.end.localeCompare(b.end));
    for (let index = 1; index < cumulative.length; index++) {
      const previous = cumulative[index - 1];
      const current = cumulative[index];
      const gap = daysBetween(previous.end, current.end);
      if (gap == null || !isFiscalQuarterGap(gap) || quarters.has(current.end)) continue;
      const start = new Date(previous.end + "T00:00:00Z");
      start.setUTCDate(start.getUTCDate() + 1);
      quarters.set(current.end, { ...current, start: start.toISOString().slice(0, 10), val: current.val - previous.val });
    }
  }
  return [...quarters.values()].sort((a, b) => a.end.localeCompare(b.end));
}

type ShareObservation = [date: string, shares: number];

const AVERAGE_SHARE_TAGS = ["WeightedAverageNumberOfSharesOutstandingBasic", "WeightedAverageNumberOfDilutedSharesOutstanding"];

/** Recover missing scale only when an independent share count confirms it. */
export function validateShareCount(value: number, reference?: number): number | null {
  if (!Number.isFinite(value) || value < 1) return null;
  if (!reference) return value;
  if (Math.max(value, reference) / Math.min(value, reference) < 100) return value;
  for (const scale of [1_000, 1_000_000, 1_000_000_000]) {
    for (const corrected of [value * scale, value / scale]) {
      if (corrected >= 1 && Math.abs(corrected / reference - 1) <= 0.12) return Math.round(corrected);
    }
  }
  return null;
}

function shareCountReference(facts: CompanyFacts) {
  const cover = facts.facts?.dei?.EntityCommonStockSharesOutstanding?.units?.shares ?? [];
  const periodEndShares = new Map(pickUnit(facts, ["CommonStockSharesOutstanding"], ["shares"])
    .filter(point => !point.start).map(point => [point.end, point.val]));
  const averages = AVERAGE_SHARE_TAGS.map(tag => {
    const byEnd = new Map<string, Set<number>>();
    for (const { end, val } of pickUnit(facts, [tag], ["shares"])) {
      if (!Number.isFinite(val) || val < 1) continue;
      const values = byEnd.get(end) ?? new Set<number>();
      values.add(val);
      byEnd.set(end, values);
    }
    return byEnd;
  });
  const memo = new Map<string, number | undefined>();
  return (end: string) => {
    if (memo.has(end)) return memo.get(end);
    // Basic and diluted counts in the same period independently establish scale.
    // Preserve the larger corroborated scale when both contain scaled duplicates.
    const basic = [...(averages[0].get(end) ?? [])].sort((a, b) => b - a);
    const diluted = [...(averages[1].get(end) ?? [])];
    const pairs = basic.filter(value => diluted.some(other => Math.abs(other / value - 1) <= 0.2));
    const nearby = cover.reduce<{ value: number; days: number } | undefined>((best, point) => {
      const days = Math.abs(daysBetween(end, point.end) ?? Infinity);
      // Annual reports often disclose the cover count 6–10 weeks after year-end.
      if (!Number.isFinite(point.val) || point.val < 1 || days > 75 || (best && best.days <= days)) return best;
      return { value: point.val, days };
    }, undefined);
    // Prefer the scale independently reported on both the cover and the income
    // statement. A cover or comparative table can contain a mis-scaled fact.
    const coverCount = nearby?.value;
    const paired = pairs.find(value => coverCount != null && Math.abs(value / coverCount - 1) <= 0.2)
      ?? pairs[0];
    const periodEndCount = periodEndShares.get(end);
    const coverConfirmed = coverCount != null && periodEndCount != null
      && Math.abs(periodEndCount / coverCount - 1) <= 0.2;
    const reference = !coverConfirmed && paired && coverCount
      && Math.max(paired, coverCount) / Math.min(paired, coverCount) >= 100
      ? paired : coverCount ?? paired;
    memo.set(end, reference);
    return reference;
  };
}

/** Resolve filing-backed splits even when the vendor's raw prices were already adjusted. */
export function filingShareSplits(facts: CompanyFacts, history: StockHistory, ticker: string, priced = priceSplits(history)) {
  const verified = (VERIFIED_SHARE_SPLITS[ticker] ?? [])
    .filter(({ date }) => date > history.dates[0] && date <= history.asOf);
  const splits = [...verified, ...priced.filter(event => !verified.some(known =>
    known.factor === event.factor && Math.abs(daysBetween(known.date, event.date) ?? Infinity) <= 7))];

  const covers = new Map<string, Set<number>>();
  for (const point of facts.facts?.dei?.EntityCommonStockSharesOutstanding?.units?.shares ?? []) {
    if (!point.filed || point.filed < point.end || point.end < history.dates[0]
      || point.end > history.asOf || !Number.isFinite(point.val) || point.val <= 0) continue;
    const values = covers.get(point.end) ?? new Set<number>();
    values.add(point.val);
    covers.set(point.end, values);
  }
  const observations = [...covers].sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([date, values]) => values.size === 1 ? [{ date, count: [...values][0]! }] : []);
  const tags = pickUnit(facts, ["StockholdersEquityNoteStockSplitConversionRatio1"], ["pure"]);
  for (let i = 1; i < observations.length; i++) {
    const before = observations[i - 1];
    const after = observations[i];
    if ((daysBetween(before.date, after.date) ?? Infinity) > 150 ||
        splits.some(split => split.date > before.date && split.date <= after.date)) continue;
    const observed = after.count / before.count;
    const matches = new Map<number, Set<string>>();
    for (const { end, val } of tags) {
      if (!Number.isFinite(val) || val <= 0 || val === 1 || end <= before.date || end > after.date) continue;
      const factor = [val, 1 / val].find(ratio => Math.abs(observed / ratio - 1) <= 0.035);
      if (factor === undefined || Math.abs(factor - 1) < 0.15) continue;
      const dates = matches.get(factor) ?? new Set<string>();
      dates.add(end);
      matches.set(factor, dates);
    }
    // Ambiguous tag dates (often declaration plus distribution) need issuer review.
    if (matches.size !== 1) continue;
    const [[factor, dates]] = matches;
    if (dates.size !== 1) continue;
    splits.push({ date: [...dates][0]!, factor });
  }
  return splits.sort((a, b) => a.date.localeCompare(b.date));
}

export function reportedShareObservations(facts: CompanyFacts): ShareObservation[] {
  const observations = new Map<string, number>();
  const concepts = ["CommonStockSharesOutstanding", "NumberOfSharesOutstanding"];
  const sources = [
    ...concepts.map((tag) => pickUnit(facts, [tag], ["shares"])),
    facts.facts?.dei?.EntityCommonStockSharesOutstanding?.units?.shares ?? [],
  ];
  const referenceFor = shareCountReference(facts);
  const today = new Date().toISOString().slice(0, 10);
  for (const points of sources) {
    for (const point of [...points].sort((a, b) => (b.filed ?? "").localeCompare(a.filed ?? ""))) {
      if (!point.start && /^\d{4}-\d{2}-\d{2}$/.test(point.end) && point.end <= today && !observations.has(point.end)) {
        // Chipotle's 10-Q cover reports 27,962,448 shares. The extracted fact dropped the scale.
        // https://www.sec.gov/Archives/edgar/data/1058090/000105809022000027/cmg-20220331x10q.htm
        const value = facts.cik === 1058090 && point.end === "2022-04-25" && point.val === 27_962
          ? 27_962_448 : point.val;
        const shares = value === point.val ? validateShareCount(value, referenceFor(point.end)) : value;
        if (shares !== null) observations.set(point.end, shares);
      }
    }
  }
  return [...observations].sort(([a], [b]) => a.localeCompare(b));
}

export type RoicSignalPoint = { end: string; available: string; value: number | null };

// These 20-F issuers changed the tag for their top line. The comparative
// year agrees with the prior series. Other issuers may use these tags for
// just part of their revenue, so they are not general IFRS fallbacks.
function annualRevenueAlternates(cik: number) {
  if (cik === 929869) return ["RevenueFromContractsWithCustomers"]; // RELX
  if (cik === 1610520) return ["RevenueAndOperatingIncome"]; // UBS
  return [];
}

// A lease-inclusive total replaces debt, never adds to it. Operating leases
// stay in operating expenses and are not capitalized a second time.
function consolidatedDebt(debt?: number, inclusive?: number) {
  return inclusive != null && inclusive >= (debt ?? 0) ? inclusive : debt;
}

export async function loadFundamentalRatios(ticker: string, currency: ReportingCurrency, includeCapex: boolean, annual = false, history: StockHistory | null = null, quarterly = false, roicOnly = false, priceCurrencyMatches = true, factsNotBefore = 0, filingFacts?: CompanyFacts, storedRevenue?: QuarterlySeries, filingBalances?: EdgarFundamentals["balances"]) {
  const empty = { ends: [], values: [] } satisfies QuarterlySeries;
  const cik = filingFacts?.cik ?? await resolveCik(ticker);
  if (cik == null) return { profitMargin: empty, capexIntensity: empty, grossMargin: empty, roic: empty, fcfYield: empty, sharesOutstanding: empty, roicHistory: [] as RoicSignalPoint[] };
  const [filedFacts, savedShareData] = await Promise.all([
    filingFacts ?? loadCompanyFacts(cik, false, factsNotBefore),
    roicOnly || !history ? null : import("../data/shares-outstanding.json", { with: { type: "json" } }),
  ]);
  const issuerSpending = roicOnly || currency !== "USD" ? null : issuerCapitalSpending(filedFacts, ticker);
  const facts: CompanyFacts = issuerSpending?.points.length ? { ...filedFacts, facts: { ...filedFacts.facts,
    "us-gaap": { ...filedFacts.facts?.["us-gaap"], StatementCapex: { units: { USD: issuerSpending.points } } } } } : filedFacts;
  const grossTags = ["GrossProfit"];
  const costTags = ["CostOfRevenue", "CostOfGoodsAndServicesSold", "CostOfGoodsSold", "CostOfSales"];
  if (["CTSH", "DASH", "EFX", "GDDY", "IONQ", "IQV", "IRM", "LIN", "UBER"].includes(ticker)) costTags.push("CostOfGoodsAndServiceExcludingDepreciationDepletionAndAmortization");
  const operatingTags = ["OperatingIncomeLoss", "ProfitLossFromOperatingActivities"];
  const taxTags = ["IncomeTaxExpenseBenefit", "IncomeTaxExpenseContinuingOperations", "IncomeTaxExpenseContinuingOperationsNet", "IncomeTaxExpenseBenefitContinuingOperations"];
  const pretaxTags = ["IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest", "IncomeLossFromContinuingOperationsBeforeIncomeTaxes",
    "IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments", "ProfitLossBeforeTax"];
  const cfoTags = ["NetCashProvidedByUsedInOperatingActivities", "CashFlowsFromUsedInOperatingActivities"];
  function instants(tags: string[], unit: string = currency) {
    const result = new Map<string, number>();
    const points = tags.flatMap((tag) => pickUnit(facts, [tag], [unit])
      .filter((point) => !point.start && Number.isFinite(point.val))
      .sort((a, b) => (b.filed ?? "").localeCompare(a.filed ?? "")));
    for (const point of points) if (!result.has(point.end)) result.set(point.end, point.val);
    return result;
  }
  const equity = instants(["StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest", "StockholdersEquity", "Equity"]);
  // Reconstruct missing consolidated equity only from matching balance sheets.
  // Redeemable interests can sit outside both liabilities and common equity.
  const liabilities = instants(["Liabilities"]);
  const temporaryEquity = instants(["TemporaryEquityCarryingAmount", "RedeemableNoncontrollingInterestEquityCarryingAmount"]);
  for (const [end, assets] of instants(["Assets"])) {
    const owed = liabilities.get(end);
    if (!equity.has(end) && assets > 0 && owed != null && owed >= 0 && !temporaryEquity.get(end)) {
      equity.set(end, assets - owed);
    }
  }
  const cash = instants(["CashAndCashEquivalentsAtCarryingValue", "CashAndCashEquivalents"]);
  // Some issuers stopped tagging the balance-sheet line. Their cash flow
  // statement still reports the same balance, plus any restricted cash.
  for (const [end, amount] of instants(["CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents",
    "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalentsIncludingDisposalGroupAndDiscontinuedOperations"])) {
    if (!cash.has(end)) cash.set(end, amount);
  }
  const periodDebt = roicOnly ? null : debtByPeriod(tag => pickUnit(facts, [tag], [currency]));
  const leaseDebt = instants(["DebtAndFinanceLeaseObligations", "DebtAndCapitalLeaseObligations"]);
  const totalDebt = instants(["DebtCurrentAndNoncurrent", "DebtLongtermAndShorttermCombinedAmount", "Borrowings"]);
  const combinedLongDebt = instants([
    "LongTermDebt", "LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities",
    "LongTermDebtAndFinanceLeaseObligations",
  ]);
  const longDebt = instants([
    "LongTermDebtNoncurrent", "LongTermDebtAndFinanceLeaseObligationsNoncurrent",
    "LongTermDebtAndCapitalLeaseObligationsNoncurrent", "LongTermDebtAndCapitalLeaseObligations",
    "NoncurrentBorrowings", "LongtermBorrowings", "BorrowingsNoncurrent", "LoansAndBorrowingsNoncurrent",
  ]);
  const currentDebt = instants([
    "LongTermDebtCurrent", "LongTermDebtAndFinanceLeaseObligationsCurrent",
    "LongTermDebtAndCapitalLeaseObligationsCurrent", "CurrentPortionOfLongtermBorrowings",
  ]);
  const totalCurrentDebt = instants(["DebtCurrent", "CurrentBorrowings"]);
  const shortDebt = instants(["ShortTermBorrowings", "ShortTermDebtCurrent", "ShorttermBorrowings"]);
  // Signals can only use a reviewed balance after its actual filing.
  const signalDebt = new Map<string, number>();
  const debtFiled = new Map<string, string>();
  if (roicOnly) {
    for (const point of pickUnit(facts, ["Assets"], [currency])) {
      if (point.start || !point.accn || !point.filed) continue;
      const review = supplementalDebt(ticker, Number(cik), currency, point.end);
      if (!review || !review.debtSource.replaceAll("-", "").includes(point.accn.replaceAll("-", ""))) continue;
      signalDebt.set(point.end, review.debt * 1e9);
      debtFiled.set(point.end, point.filed);
    }
  }
  // Cloudflare presents its notes separately. Require both pieces from
  // the same filing, including an explicit zero for current maturities.
  const notes = new Map<string, number>();
  if (ticker === "NET" && Number(cik) === 1477333 && currency === "USD") {
    const current = pickUnit(facts, ["ConvertibleDebtCurrent"], [currency]);
    const long = pickUnit(facts, ["ConvertibleDebtNoncurrent"], [currency]);
    for (const p of long.filter(p => !p.start && p.accn && p.filed && p.val >= 0)
      .sort((a, b) => a.filed!.localeCompare(b.filed!))) {
      const match = current.find(c => c.end === p.end && c.accn === p.accn && !c.start && c.val >= 0);
      if (match) notes.set(p.end, p.val + match.val);
    }
  }
  function reviewedDebt(end: string) {
    // Balance snapshots are in billions, Company Facts amounts in whole units.
    const balance = filingBalances?.[end];
    const amount = periodDebt?.get(end)?.debt ?? (balance?.debtStatus === "unknown" ? undefined : balance?.debt);
    if (amount == null) {
      const review = supplementalDebt(ticker, Number(cik), currency, end);
      return review ? review.debt * 1e9 : null;
    }
    return amount >= 0 ? amount * 1e9 : null;
  }
  function capital(end: string) {
    const e = equity.get(end);
    const c = cash.get(end);
    const long = longDebt.get(end);
    const reportedCurrent = currentDebt.get(end);
    const short = shortDebt.get(end);
    const current = totalCurrentDebt.get(end) ?? (reportedCurrent != null || short != null
      ? (reportedCurrent ?? 0) + (short ?? 0) : null);
    const combined = combinedLongDebt.get(end);
    const components = long != null || current != null ? (long ?? 0) + (current ?? 0) : null;
    // Some issuers use the combined tag for a lease subtotal. A combined
    // figure below either reported debt component cannot represent both.
    const useCombined = combined != null && combined >= Math.max(long ?? 0, reportedCurrent ?? 0);
    const debt = consolidatedDebt(totalDebt.get(end), leaseDebt.get(end)) ?? (useCombined ? combined + (short ?? 0) : null)
      ?? components ?? notes.get(end)
      ?? (roicOnly ? signalDebt.get(end) : reviewedDebt(end));
    return e != null && c != null && debt != null ? e + debt - c : null;
  }
  function trailingCashFlow(tags: string[]) {
    const trailing = new Map<string, number>();
    for (const tag of tags) {
      const years = new Map<string, FactPoint>();
      const periods = new Map<string, FactPoint>();
      const points = pickUnit(facts, [tag], [currency]).filter(({ start, val }) => start && Number.isFinite(val))
        .sort((a, b) => (b.filed ?? "").localeCompare(a.filed ?? ""));
      for (const point of points) {
        const length = daysBetween(point.start, point.end);
        if (length == null || length < 70 || length > 380) continue;
        const key = point.start + "/" + point.end;
        if (!periods.has(key)) periods.set(key, point);
        if (length >= 345 && !years.has(point.start!)) years.set(point.start!, point);
      }
      const byStart = new Map([...years.values()].map((year) => {
        const next = new Date(year.end + "T00:00:00Z");
        next.setUTCDate(next.getUTCDate() + 1);
        return [next.toISOString().slice(0, 10), year];
      }));
      const byYearStart = new Map<string, FactPoint[]>();
      for (const point of periods.values()) {
        const entries = byYearStart.get(point.start!) ?? [];
        entries.push(point);
        byYearStart.set(point.start!, entries);
      }
      for (const point of periods.values()) {
        if (trailing.has(point.end)) continue;
        if (years.get(point.start!) === point) {
          trailing.set(point.end, point.val);
          continue;
        }
        const priorYear = byStart.get(point.start!);
        if (!priorYear) continue;
        const prior = byYearStart.get(priorYear.start!)?.find((candidate) => {
          const gap = daysBetween(candidate.end, point.end);
          return gap != null && gap >= 350 && gap <= 380;
        });
        if (prior) trailing.set(point.end, priorYear.val + point.val - prior.val);
      }
    }
    return trailing;
  }
  function annualAmounts(concepts: string[], unit: string = currency, transform?: (points: FactPoint[]) => FactPoint[]) {
    const result = new Map<string, FactPoint>();
    for (const concept of concepts) {
      const points = pickUnit(facts, [concept], [unit]);
      const records = (transform ? transform(points) : points)
        .filter(({ start, end, form, val }) => start && Number.isFinite(val)
          && /^(20-F|40-F|10-K)(\/A)?$/.test(form ?? "")
          && (daysBetween(start, end) ?? 0) >= 345 && (daysBetween(start, end) ?? 0) <= 380)
        .sort((a, b) => (b.filed ?? "").localeCompare(a.filed ?? ""));
      for (const record of records) if (!result.has(record.end)) result.set(record.end, record);
    }
    return result;
  }
  const capexTags = issuerSpending?.replacesTags ? ["StatementCapex"]
    : [...(issuerSpending?.points.length ? ["StatementCapex"] : []), ...CAPEX_CONCEPTS, "PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities"];
  const ttmCapex = !roicOnly && !annual && !quarterly ? trailingCashFlow(capexTags) : undefined;
  function extraRatios(ends: string[], sales: Map<string, number>, amounts: (tags: string[], cashFlow?: boolean) => Map<string, number>) {
    const gross = roicOnly ? new Map<string, number>() : amounts(grossTags);
    // https://www.sec.gov/Archives/edgar/data/1009829/000118518526000629/jakkex10-1.htm
    if (!annual && !roicOnly && ticker === "JAKK" && currency === "USD") gross.set("2025-12-31", 39_401_000);
    const costs = roicOnly ? new Map<string, number>() : amounts(costTags);
    const operating = amounts(operatingTags);
    const tax = amounts(taxTags);
    const pretax = amounts(pretaxTags);
    const continuingIncome = amounts(["IncomeLossFromContinuingOperations", "ProfitLossFromContinuingOperations"]);
    for (const [end, income] of continuingIncome) {
      const expense = tax.get(end);
      if (!pretax.has(end) && expense != null) pretax.set(end, income + expense);
    }
    if (ticker === "COST") {
      // Costco's 2026-11-22 10-Q tags pretax income as IncomeLossAttributableToParent.
      // Use the filed figure only when it reconciles to net income and tax.
      // https://www.sec.gov/Archives/edgar/data/909832/000090983226000185/cost-20261122.htm
      const net = amounts(["NetIncomeLoss"]);
      for (const [end, income] of amounts(["IncomeLossAttributableToParent"])) {
        if (!pretax.has(end) && income === (net.get(end) ?? NaN) + (tax.get(end) ?? NaN)) {
          pretax.set(end, income);
        }
      }
    }
    // Some issuers only tag pretax income annually. Use the tax bridge for
    // charts only when all four quarters reconcile exactly to the filed year.
    // A later annual filing must never inform an earlier signal.
    if (!annual && !roicOnly && ends.some(end => !pretax.has(end) && tax.has(end))) {
      const net = amounts(["NetIncomeLoss"]);
      const exclusions = amounts(["IncomeLossFromDiscontinuedOperationsNetOfTax", "NetIncomeLossAttributableToNoncontrollingInterest"]);
      for (const [end, year] of annualAmounts(pretaxTags)) {
        const dates = ends.filter(date => date >= year.start! && date <= end);
        if (dates.length !== 4 || dates[3] !== end || !dates.some(date => !pretax.has(date))
          || dates.some((date, i) => exclusions.get(date) || !isFiscalQuarterGap(daysBetween(i ? dates[i - 1] : year.start, date) ?? 0))) continue;
        const derived = dates.map(date => (net.get(date) ?? NaN) + (tax.get(date) ?? NaN));
        if (derived.reduce((a, b) => a + b, 0) !== year.val
          || dates.some((date, i) => pretax.has(date) && pretax.get(date) !== derived[i])) continue;
        dates.forEach((date, i) => pretax.set(date, derived[i]));
      }
    }
    bridgePretax(ends, pretax, tax, amounts);
    const isFinancial = pickUnit(facts, ["InterestExpenseDeposits", "RevenuesNetOfInterestExpense"], [currency]).length > 0;
    const sector = (require("../data/stock-sectors.json") as Record<string,{industry:string;cik:number}>)[ticker];
    const financial = sector && sector.cik === Number(cik)
      ? ["Banks","Insurance","Consumer Finance","Capital Markets"].includes(sector.industry)
      : isFinancial || pickUnit(facts, ["PremiumsEarnedNet","InsuranceRevenue"], [currency]).length > 0;
    const interest = amounts(["InterestExpense", ...(financial ? [] : ["InterestExpenseNonoperating"]), "InterestExpenseDebt", "InterestAndDebtExpense",
      "InterestExpenseOnBorrowings", ...(financial ? [] : ["InterestExpenseOperating"])]);
    // Issuers that only report interest net of interest income. Income is positive.
    const netInterest = financial ? new Map<string, number>() : amounts(["InterestIncomeExpenseNonoperatingNet", "InterestIncomeExpenseNet"]);
    if (!isFinancial) {
      for (const [end, pre] of pretax) {
        const expense = interest.get(end);
        if (operating.has(end)) continue;
        if (expense != null && expense >= 0) operating.set(end, pre + expense);
        else if (expense == null && netInterest.has(end)) operating.set(end, pre - netInterest.get(end)!);
      }
    }
    const cfo = roicOnly ? new Map<string, number>() : amounts(cfoTags, true);
    const capex = roicOnly ? new Map<string, number>() : amounts(capexTags, true);
    const ttmCfo = !roicOnly && !annual ? trailingCashFlow(cfoTags) : null;
    const reportedShares = history ? new Map(reportedShareObservations(facts)) : new Map<string, number>();
    // JSON is exposed directly by CommonJS builds and under default by ESM.
    const savedCounts = (savedShareData?.default ?? savedShareData) as Record<string, ShareObservation[]> | null;
    const savedShares = savedCounts?.[ticker] ?? [];
    const backedShareCounts = new Map(reportedShares);
    if (history && savedShares.length) {
      const referenceFor = shareCountReference(facts);
      for (const [date, count] of savedShares) {
        if (backedShareCounts.has(date)) continue;
        const validated = validateShareCount(count, referenceFor(date));
        if (validated !== null) backedShareCounts.set(date, validated);
      }
    }
    const averageShares = new Map<string, number>();
    if (history) {
      const referenceFor = shareCountReference(facts);
      for (const tag of AVERAGE_SHARE_TAGS) {
        const points = pickUnit(facts, [tag], ["shares"]).flatMap(point => {
          const val = validateShareCount(point.val, referenceFor(point.end));
          return val === null ? [] : [{ ...point, val }];
        });
        const candidates = annual ? points.filter(({ start, end }) => {
          const duration = daysBetween(start, end);
          return duration != null && duration >= 345 && duration <= 380;
        }).sort((a, b) => (b.filed ?? "").localeCompare(a.filed ?? "")) : quarterlyPoints(points, "average");
        for (const { end, val } of candidates) {
          if (val > 0 && !averageShares.has(end)) averageShares.set(end, val);
        }
      }
    }
    const pricedSplits = history ? priceSplits(history) : [];
    const shareSplits = history ? filingShareSplits(facts, history, ticker, pricedSplits) : [];
    const rawPriceSplits = history ? shareSplits.map(split => ({
      date: split.date,
      factor: pricedSplits.some(priced => Math.abs(priced.factor / split.factor - 1) < .01
        && Math.abs(daysBetween(priced.date, split.date) ?? Infinity) <= 7)
        ? split.factor : rawPriceSplitFactor(history, split),
    })) : [];
    const basis = history ? sharesOnPriceBasis({
      operatingIncome: { ends, values: [] },
      balances: Object.fromEntries(ends.map((end) => [end, { shares: reportedShares.get(end) ?? averageShares.get(end) ?? null, cash: null, debt: null }])),
    }, history, shareSplits) : null;
    const build = (calculate: (period: string[], end: string, i: number) => number | null): QuarterlySeries => {
      const series: QuarterlySeries = { ends: [], values: [] };
      ends.forEach((end, i) => {
        const period = annual || quarterly ? [end] : ends.slice(Math.max(0, i - 3), i + 1);
        if (!annual && !quarterly && (period.length < 4 || !period.slice(1).every((date, j) =>
          isFiscalQuarterGap(daysBetween(period[j], date) ?? NaN)))) return;
        const value = calculate(period, end, i);
        if (value != null && Number.isFinite(value)) {
          const last = series.ends.at(-1);
          const gap = daysBetween(last, end);
          const consecutive = gap != null && (annual ? gap >= 345 && gap <= 385 : isFiscalQuarterGap(gap));
          // Keep the most recent uninterrupted history. Never join across a missing period.
          if (last && !consecutive) {
            series.ends.length = 0;
            series.values.length = 0;
          }
          series.ends.push(end);
          series.values.push(value * 100);
        }
      });
      return series;
    };
    const sum = (period: string[], values: Map<string, number>) =>
      period.reduce((result, end) => result + (values.get(end) ?? NaN), 0);
    const grossByEnd = new Map(ends.map((end) =>
      [end, gross.get(end) ?? ((sales.get(end) ?? NaN) - (costs.get(end) ?? NaN))]));
    const positions = new Map(ends.map((date,index)=>[date,index]));
    const invested = (date: string) => {
      const base = capital(date), index = positions.get(date);
      if (base == null || index == null || financial) return base;
      // Test positivity after restoring operating cash at both endpoints.
      const dates = ends.slice(Math.max(0,index-(annual ? 0 : 3)),index+1);
      if (!annual && (dates.length !== 4 || dates.slice(1).some((d,j)=>!isFiscalQuarterGap(daysBetween(dates[j],d) ?? NaN)))) return base;
      return base + operatingCash(cash.get(date) ?? 0,sum(dates,sales));
    };
    const rateAt = (i:number) => normalizedRate(ends,i,tax,pretax,annual);
    const calculateRoic = (period: string[], end: string, i: number, income = operating) => {
        const previous = ends[i - (annual ? 1 : 4)];
        const gap = previous ? daysBetween(previous, end) : null;
        if (gap == null || gap < 345 || gap > 385) return null;
        const startCapital = invested(previous);
        const endCapital = invested(end);
        if (startCapital == null || endCapital == null || startCapital <= 0 || endCapital <= 0) return null;
        const operatingPeriod = quarterly ? ends.slice(i - 3, i + 1) : period;
        if (quarterly && ![previous, ...operatingPeriod].slice(1).every((date, j) =>
          isFiscalQuarterGap(daysBetween(j === 0 ? previous : operatingPeriod[j - 1], date) ?? NaN))) return null;
        const pretaxIncome = sum(operatingPeriod, pretax);
        const normalized = rateAt(i);
        const taxes = normalized == null ? sum(operatingPeriod, tax) : pretaxIncome * normalized;
        return operatingReturn(sum(operatingPeriod, income), pretaxIncome, taxes,
          (startCapital + endCapital) / 2);
    };
    const filingsByEnd = new Map(debtFiled);
    if (roicOnly) {
      // Delay use until all observed source revisions for the relevant periods were available.
      for (const taxonomy of Object.values(facts.facts ?? {})) {
        for (const [tag, fact] of Object.entries(taxonomy)) {
          if (![...operatingTags, ...taxTags, ...pretaxTags].includes(tag) && !/Revenue|Sales/.test(tag)
            && !/^(Assets|Liabilities)$|Equity|Debt|Borrowing|InterestExpense|CashAndCashEquivalents|CashCashEquivalentsRestrictedCash|CashEquivalentsAtCarryingValue|ContinuingOperations|^ProfitLoss$|^NetIncomeLoss/.test(tag)) continue;
          for (const point of fact.units?.[currency] ?? []) {
            if (point.filed && point.filed > (filingsByEnd.get(point.end) ?? "")) filingsByEnd.set(point.end, point.filed);
          }
        }
      }
    }
    const roicHistory: RoicSignalPoint[] = [];
    if (roicOnly) ends.forEach((end, i) => {
      const period = annual ? [end] : ends.slice(Math.max(0, i - 3), i + 1);
      const inputs = ends.slice(Math.max(0, i - (annual ? 2 : 11)), i + 1);
      const filed = inputs.map((date) => filingsByEnd.get(date));
      const required = filed.slice(-(annual ? 2 : 5));
      const available = required.some((date) => !date) ? "9999-12-31" : filed.filter(Boolean).sort().at(-1)!;
      const continuous = annual || (period.length === 4 && period.slice(1).every((date, j) =>
        isFiscalQuarterGap(daysBetween(period[j], date) ?? NaN)));
      const value = continuous ? calculateRoic(period, end, i) : null;
      roicHistory.push({ end, available, value: value != null && Number.isFinite(value) ? value * 100 : null });
    });
    function sharesOutstanding(): QuarterlySeries {
      if (roicOnly || !history?.rawCloses?.some((close) => close != null)) return empty;
      const firstPrice = history.dates[0];
      const lastPrice = history.dates.at(-1)!;
      const dates = [...backedShareCounts.keys()].filter((date) => date >= firstPrice && date <= lastPrice).sort();
      // Annual cover pages can be dated more than 45 days after year-end.
      // Tie those observations to the latest balance sheet in the same accession.
      const yearEnds = new Map<string, string>();
      for (const { accn, end, form } of pickUnit(facts, ["Assets"], [currency])) {
        if (accn && form === "10-K" && end > (yearEnds.get(accn) ?? "")) yearEnds.set(accn, end);
      }
      const annualCovers = new Map<string, string>();
      for (const point of facts.facts?.dei?.EntityCommonStockSharesOutstanding?.units?.shares ?? []) {
        const end = point.accn && yearEnds.get(point.accn);
        if (end && point.form === "10-K" && point.filed && point.end <= point.filed
          && reportedShares.get(point.end) === point.val) annualCovers.set(point.end, end);
      }
      const adjusted = sharesOnPriceBasis({
        operatingIncome: { ends: dates, values: [] },
        balances: Object.fromEntries(dates.map((date) => [date, { shares: backedShareCounts.get(date)!, cash: null, debt: null }])),
      }, history, shareSplits);
      const series: QuarterlySeries = { ends: [], values: [] };
      for (const [i, end] of ends.entries()) {
        if (end < firstPrice || end > lastPrice) continue;
        // Prefer fiscal-end counts. Cover-page disclosures may be dated after period end.
        const next = ends[i + 1] ?? "9999-12-31";
        const observation = adjusted.shares.has(end) ? end : dates.find((date) =>
          date > end && date < next && adjusted.shares.has(date)
          && ((daysBetween(end, date) ?? Infinity) <= 45
            || (annualCovers.get(date) === end && (daysBetween(end, date) ?? Infinity) <= 90)));
        if (!observation) continue;
        series.ends.push(end);
        series.values.push(adjusted.shares.get(observation)! * adjusted.factorAfter(observation) / 1e9);
      }
      return series;
    }
    // Nike's consolidated statement reports gross profit and total SG&A.
    // Its reported operating income excludes other income and net interest.
    // Keep this reconstruction outside rating inputs and valuation histories.
    let nikeDisplay;
    if (ticker === "NKE" && Number(cik) === 320187 && !annual && !quarterly && !roicOnly) {
      const costs = amounts(["SellingGeneralAndAdministrativeExpense"]);
      const earnings = new Map<string, number>();
      for (const [date, profit] of gross) {
        const expense = costs.get(date);
        if (expense != null && expense >= 0) earnings.set(date, profit - expense);
      }
      const dates = ends.filter(d => earnings.has(d));
      nikeDisplay = {
        operating: { ends: dates, values: dates.map(d => earnings.get(d)! / 1e9) },
        roic: build((period, end, i) => calculateRoic(period, end, i, earnings)),
      };
    }
    return {
      ...(nikeDisplay && { nikeDisplay }),
      grossMargin: build((period) => sum(period, sales) > 0 ? sum(period, grossByEnd) / sum(period, sales) : null),
      roic: build(calculateRoic),
      ...(!roicOnly && !quarterly && { capitalMetrics: financial ? capitalMetrics(ends, annual, financial,
        parentAmounts(amounts(["NetIncomeLoss","ProfitLossAttributableToOwnersOfParent"]),
          amounts(["ProfitLoss"]), amounts(["NetIncomeLossAttributableToNoncontrollingInterest"])),
        parentAmounts(instants(["StockholdersEquity","EquityAttributableToOwnersOfParent"]),
          instants(["StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest"]), instants(["MinorityInterest"])),
        instants(["Assets"])) : {} }),
      roicHistory,
      sharesOutstanding: sharesOutstanding(),
      fcfYield: build((period, end) => {
        // KDP's reverse merger puts pre-close cash flows and traded DPS prices
        // on different company bases. December 2018 is the first full quarter.
        // https://www.sec.gov/Archives/edgar/data/1418135/000141813519000007/kdp-10kx12312018.htm
        if (ticker === "KDP" && period[0] < "2018-12-31") return null;
        const shares = basis?.shares.get(end);
        if (!priceCurrencyMatches || !history || !basis || !shares) return null;
        let i = history.dates.findIndex((date) => date > end);
        i = i < 0 ? history.dates.length - 1 : i - 1;
        const age = daysBetween(history.dates[i] ?? "", end);
        const close = history.rawCloses?.[i];
        if (age == null || age > 7 || !close || close <= 0) return null;
        // Put both inputs on the latest share basis. Some stored raw closes
        // already reflect a split, while quarterly share facts may still be as filed.
        const priceDate = history.dates[i];
        let priceAdjustment = 1;
        for (const split of rawPriceSplits) {
          if (split.date <= priceDate) continue;
          if (split.factor == null) return null;
          priceAdjustment *= split.factor;
        }
        const marketCap = close * shares * basis.factorAfter(end) / priceAdjustment;
        if (!Number.isFinite(marketCap) || marketCap <= 0) return null;
        const spending = period.reduce((result, date) => result + Math.abs(capex.get(date) ?? NaN), 0);
        const operatingCash = sum(period, cfo);
        const trailingSpending = quarterly ? undefined : ttmCapex?.get(end);
        const cashFlow = Number.isFinite(operatingCash) ? operatingCash : (!quarterly ? ttmCfo?.get(end) : undefined) ?? NaN;
        const capitalSpending = Number.isFinite(spending) ? spending : Math.abs(trailingSpending ?? NaN);
        return (cashFlow - capitalSpending) / marketCap;
      }),
    };
  }
  if (annual) {
    const customTag = ANNUAL_REVENUE_TAGS[cik];
    const revenue = annualAmounts([...(customTag ? [customTag] : []),
      "Revenues", "Revenue", "SalesRevenueNet", "RevenueFromContractWithCustomerExcludingAssessedTax",
      ...annualRevenueAlternates(cik)]);
    function annualRatio(numerator: Map<string, FactPoint>, absolute = false): QuarterlySeries {
      const ends: string[] = [];
      const values: number[] = [];
      for (const end of [...revenue.keys()].sort()) {
        const sales = revenue.get(end)!;
        const value = numerator.get(end);
        if (sales.val <= 0 || !value || sales.start !== value.start) continue;
        ends.push(end);
        values.push((absolute ? Math.abs(value.val) : value.val) / sales.val * 100);
      }
      return { ends, values };
    }
    return {
      ...extraRatios([...revenue.keys()].sort(), new Map([...revenue].map(([end, fact]) => [end, fact.val])),
        (tags) => new Map([...annualAmounts(tags)].filter(([end, fact]) => revenue.get(end)?.start === fact.start)
          .map(([end, fact]) => [end, fact.val]))),
      profitMargin: annualRatio(annualAmounts(["NetIncomeLoss", "ProfitLossAttributableToOwnersOfParent", "ProfitLoss"])),
      capexIntensity: includeCapex ? annualRatio(annualAmounts(capexTags), true) : empty,
    };
  }
  // Use the same reviewed quarterly amounts as the stock snapshot for chart denominators.
  const revenue = storedRevenue ?? revenueSeries(facts, currency, ticker);
  const income = consolidatedQuarters(facts, [
    "NetIncomeLoss", "ProfitLossAttributableToOwnersOfParent", "ProfitLoss", "NetIncomeLossAvailableToCommonStockholdersBasic",
  ], currency);
  const capex = new Map<string, number>();
  if (includeCapex) {
    for (const concept of capexTags) {
      const points = pickUnit(facts, [concept], [currency]);
      const quarters = new Map(cashFlowQuarters(points).map(({ end, val }) => [end, Math.abs(val)]));
      // Recover one missing quarter only from the same concept and fiscal year.
      const years = new Map<string, FactPoint>();
      for (const point of points) {
        const days = daysBetween(point.start, point.end);
        if (days == null || days < 345 || days > 380 || !Number.isFinite(point.val)) continue;
        if ((years.get(point.end)?.filed ?? "") <= (point.filed ?? "")) years.set(point.end, point);
      }
      for (const year of years.values()) {
        const dates = revenue.ends.filter(date => date >= year.start! && date <= year.end);
        if (dates.length !== 4 || dates[3] !== year.end || !dates.every((date, i) =>
          isFiscalQuarterGap(daysBetween(i ? dates[i - 1] : year.start, date) ?? 0))) continue;
        const missing = dates.filter(date => !quarters.has(date));
        if (missing.length !== 1) continue;
        const remainder = Math.abs(year.val) - dates.reduce((sum, date) => sum + (quarters.get(date) ?? 0), 0);
        if (remainder >= 0) quarters.set(missing[0]!, remainder);
      }
      for (const [end, amount] of quarters) {
        if (Number.isFinite(amount) && !capex.has(end)) capex.set(end, amount);
      }
    }
  }

  function trailingRatio(numerator: Map<string, number>, trailing?: Map<string, number>): QuarterlySeries {
    const ends: string[] = [];
    const values: number[] = [];
    const warmup = quarterly ? 0 : 3;
    for (let i = warmup; i < revenue.ends.length; i++) {
      const quarters = revenue.ends.slice(i - warmup, i + 1);
      if (!quarters.slice(1).every((end, index) => {
        const gap = daysBetween(quarters[index], end);
        return gap != null && isFiscalQuarterGap(gap);
      })) continue;
      const amounts = quarters.map((end) => numerator.get(end));
      const total = amounts.every((amount): amount is number => amount != null && Number.isFinite(amount))
        ? amounts.reduce((sum, value) => sum + value, 0) : trailing?.get(revenue.ends[i]);
      if (total == null || !Number.isFinite(total) || (numerator === capex && total < 0)) continue;
      const sales = revenue.values.slice(i - warmup, i + 1).reduce((sum, value) => sum + value, 0) * 1e9;
      if (!(sales > 0)) continue;
      ends.push(revenue.ends[i]);
      values.push(total / sales * 100);
    }
    return { ends, values };
  }

  return {
    profitMargin: trailingRatio(income, quarterly ? undefined : trailingCashFlow(["NetIncomeLoss", "ProfitLoss"])),
    capexIntensity: trailingRatio(capex, includeCapex ? ttmCapex : undefined),
    ...extraRatios(revenue.ends, new Map(revenue.ends.map((end, i) => [end, revenue.values[i] * 1e9])),
      (tags, cashFlow) => {
        if (!cashFlow) return consolidatedQuarters(facts, tags, currency);
        const result = new Map<string, number>();
        for (const tag of tags) {
          for (const { end, val } of cashFlowQuarters(pickUnit(facts, [tag], [currency]))) {
            if (Number.isFinite(val) && !result.has(end)) result.set(end, val);
          }
        }
        const cumulative = new Map<string, FactPoint>();
        for (const tag of tags) {
          for (const point of pickUnit(facts, [tag], [currency])) {
            if (!point.start || !Number.isFinite(point.val)) continue;
            const key = point.start + "/" + point.end;
            const existing = cumulative.get(key);
            if (!existing || (existing.filed ?? "") < (point.filed ?? "")) cumulative.set(key, point);
          }
        }
        for (const { end, val } of cashFlowQuarters([...cumulative.values()])) {
          if (!result.has(end)) result.set(end, val);
        }
        return result;
      }),
  };
}

// Effective dates from filings and issuer announcements. These anchor repeated
// comparative restatements to a single split instead of treating each as a new one.
const VERIFIED_EPS_SPLITS: Record<number, { date: string; ratio: number }[]> = {
  319201: [{ date: "2026-06-11", ratio: 10 }], // KLA 2026 10-K
  1035267: [{ date: "2017-10-06", ratio: 3 }, { date: "2021-10-05", ratio: 3 }], // Intuitive Surgical
  1093557: [{ date: "2022-06-10", ratio: 4 }], // Dexcom Q2 2022 10-Q
  1324404: [{ date: "2015-06-17", ratio: 5 }], // CF Industries 2015 10-K
  1327567: [{ date: "2022-09-14", ratio: 3 }, { date: "2024-12-12", ratio: 2 }], // Palo Alto Networks
  1690820: [{ date: "2026-05-08", ratio: 5 }], // Carvana Q2 2026 10-Q
  2023554: [{ date: "2026-11-20", ratio: 8 }], // Sandisk November 2026 8-K
  11544: [{ date: "2019-04-03", ratio: 1.5 }, { date: "2022-03-24", ratio: 1.5 }, { date: "2024-07-11", ratio: 1.5 }],
};

export function splitAdjustedEps(facts: CompanyFacts, eps: FactPoint[]) {
  const tags = pickUnit(facts, ["StockholdersEquityNoteStockSplitConversionRatio1"], ["pure"]);
  const today = new Date().toISOString().slice(0, 10);
  const activeTags = tags.filter(({ end, val }) => end <= today && Number.isFinite(val) && val > 0 && val !== 1);
  const ratios = [...new Set(activeTags.map(({ val }) => val))];
  const weightedShares = pickUnit(facts, [
    "WeightedAverageNumberOfDilutedSharesOutstanding",
    "DilutedWeightedAverageNumberOfOrdinarySharesOutstanding",
  ], ["shares"]);
  const periodKey = (point: FactPoint) => `${point.start}:${point.end}`;
  const filingKey = (point: FactPoint) => point.accn ?? point.filed;
  const epsByFiling = new Map(eps.map((point) => [`${periodKey(point)}:${filingKey(point)}`, point.val]));
  const sharesByPeriod = new Map<string, FactPoint[]>();
  for (const point of weightedShares) {
    if (!point.start || !point.filed || point.filed > today || point.val <= 0 ||
        (!isQuarterDuration(point) && !isAnnualDuration(point))) continue;
    const key = periodKey(point);
    const period = sharesByPeriod.get(key) ?? [];
    period.push(point);
    sharesByPeriod.set(key, period);
  }

  type SplitEvidence = { ratio: number; before: string; after: string; period: string; tag?: number };
  const evidence: SplitEvidence[] = [];
  for (const [period, shares] of sharesByPeriod) {
    shares.sort((a, b) => a.filed!.localeCompare(b.filed!));
    for (let i = 1; i < shares.length; i++) {
      const previous = shares[i - 1];
      const current = shares[i];
      if (previous.filed === current.filed) continue;
      const observed = current.val / previous.val;
      const exact = (ratio: number) => Math.abs(observed / ratio - 1) <= 0.005;
      const tag = ratios.find((ratio) => exact(ratio) || exact(1 / ratio));
      const size = Math.round(Math.max(observed, 1 / observed));
      const inferred = observed > 1 ? size : 1 / size;
      const ratio = tag === undefined ? inferred : exact(tag) ? tag : 1 / tag;
      if (ratio === 1 || !exact(ratio)) continue;
      if (tag === undefined) {
        // Require matching EPS restatements to distinguish untagged splits from revised share counts.
        const oldEps = epsByFiling.get(`${period}:${filingKey(previous)}`);
        const newEps = epsByFiling.get(`${period}:${filingKey(current)}`);
        if (oldEps == null || newEps == null || Math.abs(newEps) < 0.05 ||
            Math.abs(oldEps / ratio - newEps) > Math.max(0.01, Math.abs(newEps) * 0.04)) continue;
      }
      evidence.push({ ratio, before: previous.filed!, after: current.filed!, period, tag });
    }
  }

  const transitions: (SplitEvidence & { periods: Set<string> })[] = [];
  for (const item of evidence.sort((a, b) => a.after.localeCompare(b.after))) {
    const match = transitions.find((event) =>
      event.ratio === item.ratio && item.before < event.after && event.before < item.after,
    );
    if (match) {
      if (item.before > match.before) match.before = item.before;
      match.periods.add(item.period);
    } else {
      transitions.push({ ...item, periods: new Set([item.period]) });
    }
  }
  const confirmed = transitions.filter((event) => event.tag !== undefined || event.periods.size >= 2);
  const events = confirmed
    .filter((event) => event.tag !== undefined || !confirmed.some((other) =>
      other.tag !== undefined && event.before < other.after && other.before < event.after,
    ))
    .map(({ after, ratio }) => ({ date: after, ratio }));

  for (const ratio of ratios) {
    if (confirmed.some((event) => event.tag === ratio)) continue;
    // A single date can establish the basis when the restated comparative is unavailable.
    const dates = new Set(activeTags.filter((point) => !point.start && point.val === ratio).map((point) => point.end));
    if (dates.size === 1) events.push({ date: [...dates][0], ratio });
  }

  const verified = (VERIFIED_EPS_SPLITS[Number(facts.cik)] ?? []).filter(event => event.date <= today);
  const resolvedEvents = [...verified, ...events.filter(event => !verified.some(split => {
    const days = daysBetween(split.date, event.date) ?? Infinity;
    return Math.abs(days) <= 7 || (days >= 0 && days <= 370 && Math.abs(event.ratio / split.ratio - 1) <= 0.005);
  }))];
  const factorAtFiling = (basisDate: string) => resolvedEvents.reduce((total, event) =>
    basisDate < event.date ? total * event.ratio : total, 1);
  const firstObservation = new Map<string, FactPoint>();
  if (resolvedEvents.length) {
    for (const point of eps) {
      const key = periodKey(point);
      const first = firstObservation.get(key);
      if (point.filed && (!first?.filed || point.filed < first.filed)) firstObservation.set(key, point);
    }
  }
  const points = eps.map((point) => {
    // A comparative value filed after the split is already on the new basis.
    // Normalize each submission before choosing a quarter or subtracting annual totals.
    const basisDate = point.filed ?? point.end;
    const first = firstObservation.get(periodKey(point));
    // Some historical observations reappear unchanged in later filings.
    // An exact duplicate of the original remains on that original basis.
    const unchangedShares = first && sharesByPeriod.get(periodKey(point))?.some(p =>
      filingKey(p) === filingKey(first) && sharesByPeriod.get(periodKey(point))?.some(q =>
        filingKey(q) === filingKey(point) && q.val === p.val));
    const factor = factorAtFiling(first?.val === point.val && (verified.length || unchangedShares)
      ? first.filed ?? basisDate : basisDate);
    return factor === 1 ? point : { ...point, val: point.val / factor };
  });
  const basis = resolvedEvents.sort((a, b) => a.date.localeCompare(b.date)).map(({ ratio }) => ratio).join(",") || "1";
  return { points, basis, factorAtFiling };
}

// Restore scale only where the filing confirms the malformed Company Facts values.
function filedEpsScale(cik: number, points: FactPoint[], diluted: boolean) {
  return points.flatMap(point => {
    const { end, val } = point;
    if (cik === 1792044 && ((end === "2020-06-28" && val === -9071) || (end === "2020-09-27" && val === -1689743))) {
      // Upjohn's carve-out had no outstanding shares. These are not EPS observations.
      // https://www.sec.gov/Archives/edgar/data/1792044/000119312521270106/d224377ds4.htm
      return [];
    }
    if (cik === 1571949 && end >= "2010-01-01" && end <= "2016-09-30" && Math.abs(val) >= 10_000) {
      // Historical ICE disclosures include both scaled EPS and shares
      // outstanding in this tag. The larger observations are share counts.
      return Math.abs(val) <= 10_000_000 ? [{ ...point, val: val / 1e6 }] : [];
    }
    if (Math.abs(val) < 10_000) return [point];
    if (cik === 45012 && end >= "2020-06-30" && end <= "2023-09-30") return [{ ...point, val: val / 1e6 }];
    if (cik === 874766 && end.startsWith("2013")) {
      if (diluted && isQuarterDuration(point)) {
        if (end === "2013-03-31") return [{ ...point, val: -0.58 }];
        if (end === "2013-06-30") return [{ ...point, val: -0.42 }];
      }
      return [{ ...point, val: val / 1e6 }];
    }
    if (cik === 97745 && end === "2008-09-27") return [{ ...point, val: val / 1e6 }];
    return [point];
  });
}

/**
 * Build fundamentals from company facts. Does not call Marketstack —
 * pass live price later to compute market cap / EV / yield.
 */
export async function fetchEdgarFundamentals(
  ticker: string, refresh = false, filing?: { cik: number; accession?: string; facts?: CompanyFacts },
): Promise<EdgarFundamentals | null> {
  const id = ticker.trim().toUpperCase();
  const cik = filing?.cik ?? await resolveCik(id);
  if (cik == null) return null;

  const facts = filing?.facts ?? await loadCompanyFacts(cik, refresh);
  if (filing?.accession && !Object.values(facts.facts ?? {}).some((taxonomy) =>
    Object.values(taxonomy).some((concept) => Object.values(concept.units ?? {}).some(
      (points) => points.some((point) => point.accn === filing.accession),
    )),
  )) {
    throw new Error("The latest SEC filing is not yet indexed in Company Facts");
  }
  let reportingCurrency: ReportingCurrency = "USD";
  let revenue = revenueSeries(facts, reportingCurrency, id);
  for (const currency of REPORTING_CURRENCIES.slice(1)) {
    const candidate = revenueSeries(facts, currency, id);
    if (candidate.ends.length >= 4 && candidate.ends.length > revenue.ends.length) {
      reportingCurrency = currency;
      revenue = candidate;
    }
  }
  const money = [reportingCurrency];
  const perShare = [`${reportingCurrency}/shares`];
  const epsPts = pickBestUnit(facts, ["EarningsPerShareDiluted", "DilutedEarningsLossPerShare"], perShare);
  const epsKeys = new Set(epsPts.map((point) => `${point.accn}:${point.start}:${point.end}`));
  const comparableEpsTags = ["EarningsPerShareBasicAndDiluted", "NetIncomeLossNetOfTaxPerOutstandingLimitedPartnershipUnitDiluted"];
  if (CONTINUING_EPS_TICKERS.has(id)) comparableEpsTags.push("IncomeLossFromContinuingOperationsPerDilutedShare");
  if (id === "NTRS") comparableEpsTags.push("EarningsPerShareDilutedUndistributed");
  for (const tag of comparableEpsTags) {
    for (const point of pickUnit(facts, [tag], perShare)) {
      const key = `${point.accn}:${point.start}:${point.end}`;
      if (epsKeys.has(key)) continue;
      epsPts.push(point);
      epsKeys.add(key);
    }
  }
  const basicEpsPts = pickBestUnit(facts, [
    "EarningsPerShareBasic", "BasicEarningsLossPerShare", "IncomeLossFromContinuingOperationsPerBasicShare",
  ], perShare);
  const basicEpsKeys = new Set(basicEpsPts.map((point) => `${point.accn}:${point.start}:${point.end}`));
  for (const point of pickUnit(facts, ["EarningsPerShareBasicAndDiluted"], perShare)) {
    const key = `${point.accn}:${point.start}:${point.end}`;
    if (basicEpsKeys.has(key)) continue;
    basicEpsPts.push(point);
    basicEpsKeys.add(key);
  }
  const cfoPts = pickBestUnit(facts, ["NetCashProvidedByUsedInOperatingActivities", "CashFlowsFromUsedInOperatingActivities"], money);
  const cashPts = pickUnit(facts, ["CashAndCashEquivalentsAtCarryingValue", "CashAndCashEquivalents"], money);
  const cashCombinedPts = pickUnit(facts, ["CashCashEquivalentsAndShortTermInvestments"], money);
  const cashFallbacks = [
    "CashAndDueFromBanks",
    "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents",
    "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalentsIncludingDisposalGroupAndDiscontinuedOperations",
  ].map((tag) => pickUnit(facts, [tag], money));
  const cashFallbackPts = cashFallbacks.find((points) => points.length) ?? [];
  const debtTotal = pickBestInstantUnit(facts, [
    "DebtLongtermAndShorttermCombinedAmount",
    "DebtCurrentAndNoncurrent",
    "Borrowings",
    "LoansAndBorrowings",
  ], money);
  const debtLong = pickBestInstantUnit(facts, [
    "LongTermDebtNoncurrent",
    "LongTermDebtAndFinanceLeaseObligationsNoncurrent",
    "LongTermDebtAndCapitalLeaseObligationsNoncurrent",
    "BorrowingsNoncurrent",
    "LoansAndBorrowingsNoncurrent",
    "NoncurrentBorrowings",
  ], money);
  const debtCurrent = pickBestInstantUnit(facts, [
    "LongTermDebtCurrent",
    "LongTermDebtAndFinanceLeaseObligationsCurrent",
    "LongTermDebtAndCapitalLeaseObligationsCurrent",
    "CurrentPortionOfLongTermDebt",
  ], money);
  const shortBorrowings = pickBestInstantUnit(facts, [
    "ShortTermBorrowings", "ShortTermDebt", "ShortTermDebtCurrent", "NotesPayableCurrent",
    "ShortTermBankLoansAndNotesPayable", "ShortTermNotesPayable", "BankLoansPayableCurrent",
  ], money);
  const sharePts = [
    ...pickUnit(facts, ["CommonStockSharesOutstanding", "EntityCommonStockSharesOutstanding"], ["shares"]),
    ...(facts.facts?.dei?.EntityCommonStockSharesOutstanding?.units?.shares ?? []),
  ];
  const averageShares = seriesFromPoints(
    pickBestUnit(facts, ["WeightedAverageNumberOfSharesOutstandingBasic", "WeightedAverageNumberOfDilutedSharesOutstanding"], ["shares"]),
    toBillions,
    "average",
  );
  const averageSharesByDate = new Map(averageShares.ends.map((date, index) => [date, averageShares.values[index]]));
  const equityPts = pickUnit(
    facts,
    ["StockholdersEquity", "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest"],
    money,
  );
  const divPts = pickUnit(
    facts,
    ["CommonStockDividendsPerShareDeclared", "CommonStockDividendsPerShareCashPaid"],
    perShare,
  );

  const pretaxMap = consolidatedQuarters(facts, [
    "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest",
    "IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments",
    "ProfitLossBeforeTax",
  ], reportingCurrency);
  const operatingMap = consolidatedQuarters(
    facts, ["OperatingIncomeLoss", "ProfitLossFromOperatingActivities"], reportingCurrency,
  );
  // Many US-GAAP filers (e.g. IBM, LLY, NKE, PFE, CVX, XOM, ADP, BRK.B, and financials) do not
  // tag OperatingIncomeLoss (or stopped tagging it in recent years). Fall back to EBIT = pretax + interest
  // (or pretax for banks) for missing quarters when pretax has better coverage.
  const latestOpEnd = [...operatingMap.keys()].sort().at(-1) ?? "";
  const latestPreEnd = [...pretaxMap.keys()].sort().at(-1) ?? "";
  const isFinancial =
    pickUnit(facts, ["InterestExpenseDeposits", "RevenuesNetOfInterestExpense"], money).length > 0;
  if (
    pretaxMap.size >= 4 &&
    (operatingMap.size < 4 || operatingMap.size < pretaxMap.size * 0.75 || latestPreEnd > latestOpEnd)
  ) {
    const interestMap = isFinancial
      ? new Map<string, number>()
      : consolidatedQuarters(
          facts,
          ["InterestExpense", "InterestExpenseDebt", "InterestAndDebtExpense"],
          reportingCurrency,
        );
    for (const [end, pre] of pretaxMap) {
      if (!operatingMap.has(end)) {
        const interest = interestMap.get(end);
        operatingMap.set(end, interest != null && Number.isFinite(interest) && interest > 0 ? pre + interest : pre);
      }
    }
  }
  if (reportingCurrency === "USD") {
    const replace = id in OPERATING_FROM_COSTS || NET_PLUS_TAX.has(id) || INTEREST_RELABELED.has(id);
    for (const [end, value] of derivedOperatingIncome(facts, id, reportingCurrency)) {
      if (replace || !operatingMap.has(end)) operatingMap.set(end, value);
    }
  }
  const operatingIncome = seriesFromQuarterMap(operatingMap);
  const { points: adjustedEps, basis: epsSplitBasis } = splitAdjustedEps(facts, filedEpsScale(cik, epsPts, true));
  const dilutedEps = seriesFromPoints(adjustedEps, (n) => n);
  if (id === "IRM" && reportingCurrency === "USD") {
    // Standalone GAAP diluted EPS from the Q4 2021 and Q4 2025 SEC exhibits.
    // Accessions 0001020569-22-000028 and 0001020569-26-000009.
    const quarters = new Map(dilutedEps.ends.map((end, index) => [end, dilutedEps.values[index]]));
    for (const [end, value] of [["2020-12-31", 0.86], ["2024-12-31", 0.35], ["2025-12-31", 0.30]] as const) {
      if (!quarters.has(end)) quarters.set(end, value);
    }
    Object.assign(dilutedEps, seriesFromQuarterMap(quarters));
  }
  const { points: adjustedBasicEps } = splitAdjustedEps(facts, filedEpsScale(cik, basicEpsPts, false));
  const basicEps = seriesFromPoints(adjustedBasicEps, (n) => n);

  // FCF ≈ CFO − |CapEx|. Match exact quarter ends first, then nearest capex within ~45 days.
  // Utilities like NEE often omit PPE payment tags; fall back to investing outflows.
  const cfoQ = cashFlowQuarters(cfoPts);
  const capexByEnd = new Map(cashFlowQuarters(pickBestUnit(facts, CAPEX_CONCEPTS, money))
    .map((p) => [p.end, Math.abs(p.val)]));
  for (const concept of CAPEX_CONCEPTS) {
    for (const point of cashFlowQuarters(pickUnit(facts, [concept], money))) {
      if (!capexByEnd.has(point.end)) capexByEnd.set(point.end, Math.abs(point.val));
    }
  }
  const investingByEnd = new Map(cashFlowQuarters(
    pickUnit(facts, ["NetCashProvidedByUsedInInvestingActivities"], money),
  ).map((p) => [p.end, p.val]));
  const capexEnds = [...capexByEnd.keys()].sort();
  const nearestCapex = (end: string) => {
    const exact = capexByEnd.get(end);
    if (exact != null) return exact;
    const target = Date.parse(end);
    let best: { diff: number; val: number } | null = null;
    for (const date of capexEnds) {
      const diff = Math.abs(Date.parse(date) - target);
      if (diff <= 45 * 86_400_000 && (!best || diff < best.diff)) best = { diff, val: capexByEnd.get(date)! };
    }
    return best?.val;
  };
  const freeCashFlowEnds: string[] = [];
  const freeCashFlowValues: number[] = [];
  for (const { end, val } of cfoQ) {
    let capex = nearestCapex(end);
    if (capex == null) {
      const investing = investingByEnd.get(end);
      if (investing != null && investing < 0) capex = -investing;
    }
    // Financials often omit PPE capex tags; treat missing capex as $0 so FCF ≈ CFO.
    if (capex == null && !isFinancial) continue;
    freeCashFlowEnds.push(end);
    freeCashFlowValues.push(toBillions(val - (capex ?? 0)));
  }
  const freeCashFlow = { ends: freeCashFlowEnds, values: freeCashFlowValues };

  const sharesVal = latestSharesOutstanding(facts);
  const cash = latestInstant(cashPts) ?? latestInstant(cashCombinedPts) ?? latestInstant(cashFallbackPts);
  const byDate = (points: FactPoint[]) => {
    const map = new Map<string, number>();
    for (const point of points.filter((point) => !point.start).sort((a, b) => (a.filed ?? "").localeCompare(b.filed ?? ""))) {
      map.set(point.end, toBillions(point.val));
    }
    return map;
  };
  const periodDebt = debtByPeriod(tag => pickUnit(facts, [tag], money));
  const [total, long, current, short, cashByDate, cashCombinedByDate, cashFallbackByDate, sharesByDate] =
    [debtTotal, debtLong, debtCurrent, shortBorrowings, cashPts, cashCombinedPts, cashFallbackPts, sharePts].map(byDate);
  const alternativeLong = byDate(pickBestInstantUnit(facts, [
    "LongTermDebt",
    "LongTermDebtAndCapitalLeaseObligations",
    "LongTermDebtAndFinanceLeaseObligations",
    "LongTermBorrowings",
  ], money));
  const alternativeCurrent = byDate(pickBestInstantUnit(facts, [
    "DebtCurrent", "BorrowingsCurrent", "LoansAndBorrowingsCurrent",
  ], money));
  // Total debt including finance/capital leases (used as primary for MU and fallback for others).
  const totalWithLeases = byDate(pickBestInstantUnit(facts, [
    "DebtAndCapitalLeaseObligations", "DebtAndFinanceLeaseObligations",
  ], money));
  const investments = [
    "ShortTermInvestments", "MarketableSecuritiesCurrent", "MarketableSecurities",
    "DebtSecuritiesAvailableForSaleExcludingAccruedInterestCurrent",
    "AvailableForSaleSecuritiesDebtSecuritiesCurrent", "AvailableForSaleSecuritiesCurrent", "DebtSecuritiesCurrent",
  ].map((tag) => byDate(pickUnit(facts, [tag], money)));
  const coverShares = [...sharesByDate.entries()].sort(([a], [b]) => a.localeCompare(b));
  const nearestCoverShares = (date: string) => {
    const exact = sharesByDate.get(date);
    if (exact != null) return exact;
    const target = Date.parse(date);
    let best: { diff: number; val: number } | null = null;
    for (const [d, val] of coverShares) {
      const diff = Math.abs(Date.parse(d) - target);
      if (diff <= 45 * 86_400_000 && (!best || diff < best.diff)) best = { diff, val };
    }
    return best?.val;
  };
  const lateCoverShares = (date: string) => {
    const late = coverShares.find(([d, val]) => val > 0 && d > date && Date.parse(d) - Date.parse(date) <= 60 * 86_400_000);
    const prior = coverShares.findLast(([d, val]) => val > 0 && d <= date && Date.parse(date) - Date.parse(d) <= 100 * 86_400_000);
    // A count for one share class would not be close to the previous total.
    return late && prior && Math.abs(Math.log(late[1] / prior[1])) < 0.1 ? late[1] : undefined;
  };
  const balances: EdgarFundamentals["balances"] = {};
  for (const date of new Set([...revenue.ends, ...operatingIncome.ends])) {
    const noncurrent = long.get(date);
    const allCurrent = alternativeCurrent.get(date);
    const currentDebt = current.get(date);
    const longTerm = alternativeLong.get(date);
    const shortDebt = short.get(date);
    // All-current debt already includes current maturities and short-term
    // borrowing. A consolidated total must never be added to either again.
    const combinedDebt = noncurrent != null && allCurrent != null ? noncurrent + allCurrent
      : longTerm != null && shortDebt != null ? longTerm + shortDebt
      : noncurrent != null && currentDebt != null && shortDebt != null ? noncurrent + currentDebt + shortDebt
      : null;
    const rawDebt = consolidatedDebt(total.get(date), totalWithLeases.get(date)) ?? combinedDebt;
    let debt = rawDebt;
    let debtStatus: DebtStatus = rawDebt == null ? "unknown" : "reported";
    let debtSource = rawDebt == null
      ? null
      : `SEC Company Facts (CIK ${String(cik).padStart(10, "0")})`;
    // Fortinet's filings show no debt outstanding through Dec. 31, 2020;
    // its first $1B senior-note issuance closed in March 2021. Companyfacts
    // omits zero balances, so restore the disclosed debt-free history in the
    // period covered by FTNT's available price history.
    if (id === "FTNT" && date >= "2016-12-31" && date <= "2020-12-31" && rawDebt == null) {
      debt = 0;
      debtStatus = "confirmed_zero";
      debtSource = "https://www.sec.gov/Archives/edgar/data/1262039/000126203922000008/ftnt-20211231.htm";
    }
    // Intuitive Surgical's audited balance sheets from 2016 through 2025
    // itemize liabilities without borrowings; the 2025 filing separately
    // says it has no finance leases. Operating lease liabilities are excluded
    // from this debt measure. SEC Company Facts omits zero debt balances.
    if (id === "ISRG" && date >= "2016-12-31" && rawDebt == null) {
      debt = 0;
      debtStatus = "confirmed_zero";
      debtSource = "SEC 10-K: https://www.sec.gov/Archives/edgar/data/1035267/000103526717000021/isrg-20161231x10k.htm; https://www.sec.gov/Archives/edgar/data/1035267/000103526726000010/isrg-20251231.htm";
    }
    const recovered = periodDebt.get(date);
    if (debt == null && recovered) {
      debt = recovered.debt;
      debtStatus = "reported";
      debtSource = recovered.debtSource;
    }
    if (debt == null) {
      const reviewed = supplementalDebt(id, Number(cik), reportingCurrency, date);
      if (reviewed) ({ debt, debtStatus, debtSource } = reviewed);
    }
    const rawCash = cashByDate.get(date);
    const combinedCash = rawCash == null ? cashCombinedByDate.get(date) : undefined;
    const cashVal = rawCash ?? combinedCash ?? cashFallbackByDate.get(date)
      ?? cashFallbacks.map((points) => byDate(points).get(date)).find((value) => value != null) ?? null;
    // Do not subtract STI separately if cash came from CashCashEquivalentsAndShortTermInvestments.
    const sti = combinedCash != null
      ? undefined
      : investments.map((series) => series.get(date)).find((value) => value != null);
    const coverShareVal = nearestCoverShares(date);
    const shareVal = coverShareVal ?? averageSharesByDate.get(date)
      // An annual report's cover can be dated up to 60 days after the year ends.
      ?? lateCoverShares(date) ?? null;
    balances[date] = {
      debt,
      debtStatus,
      debtSource,
      cash: cashVal,
      shares: shareVal,
      ...(shareVal != null ? { sharesEstimated: coverShareVal == null } : {}),
      ...(sti != null ? { sti } : {}),
    };
  }
  if (id === "META" && filing?.accession) {
    const recent = await listFinancialFilings(cik, operatingIncome.ends.at(-1) ?? "9999").catch(() => []);
    const report = recent.find(({ accession }) => accession === filing.accession);
    if (report && balances[report.date]) {
      const verified = await readMetaFilingBalances(report).catch(() => null);
      if (verified?.shares != null) {
        balances[report.date].reportedShares = verified.shares;
      }
      if (verified?.debt != null && balances[report.date].debt == null) balances[report.date].debt = verified.debt;
    }
  }

  const equity = latestInstant(equityPts);

  const divQ = quarterlyPoints(divPts);
  const dividendAsOf = revenue.ends.at(-1);
  const yearAgo = dividendAsOf ? new Date(dividendAsOf + "T00:00:00Z") : null;
  if (yearAgo) yearAgo.setUTCFullYear(yearAgo.getUTCFullYear() - 1);
  const precedingYear = yearAgo?.toISOString().slice(0, 10);
  const paidLastYear = divQ.filter(point => precedingYear && dividendAsOf && point.end > precedingYear && point.end <= dividendAsOf);
  const dividendPerShare =
    paidLastYear.length
      ? paidLastYear.reduce((sum, p) => sum + p.val, 0)
      // Company Facts uses these standard dividend-per-share tags for U.S.
      // issuers. No reported values means no reported dividend. Keep 6-K
      // issuers unknown because their filings may use other disclosures.
      : divQ.length ? null : 0;

  const lastReportEnd =
    revenue.ends[revenue.ends.length - 1] ||
    operatingIncome.ends[operatingIncome.ends.length - 1] ||
    null;

  return repairFiling({
    ticker: id,
    cik,
    entityName: id === "BAC" ? "Bank of America Corporation" : facts.entityName || id,
    asOf: new Date().toISOString().slice(0, 10),
    filingAccession: filing?.accession,
    epsSplitBasisVersion: EPS_SPLIT_BASIS_VERSION,
    epsSplitBasis,
    reportingCurrency,
    isFinancial,
    revenue,
    operatingIncome,
    dilutedEps,
    basicEps,
    freeCashFlow,
    tax: seriesFromPoints(pickBestUnit(facts, ["IncomeTaxExpenseBenefit", "IncomeTaxExpenseContinuingOperations"], money), toBillions, true),
    pretax: seriesFromQuarterMap(pretaxMap),
    balances,
    sharesOutstandingBillions: sharesVal != null ? sharesVal / 1e9 : null,
    cashBillions: cash ? toBillions(cash.val) : null,
    debtBillions: lastReportEnd ? balances[lastReportEnd]?.debt ?? null : null,
    equityBillions: equity ? toBillions(equity.val) : null,
    dividendPerShare,
    lastReportEnd,
    source: "edgar",
  });
}

/**
 * Consolidated net income plus income tax equals pretax income. Use that for
 * untagged periods unless it disagrees with a pretax figure the issuer reported.
 */
function bridgePretax(ends: string[], pretax: Map<string, number>, tax: Map<string, number>,
  amounts: (tags: string[]) => Map<string, number>) {
  if (!ends.some(end => !pretax.has(end) && tax.has(end))) return;
  const consolidated = amounts(["ProfitLoss"]);
  const parent = amounts(["NetIncomeLoss"]);
  const minority = amounts(["NetIncomeLossAttributableToNoncontrollingInterest"]);
  const discontinued = amounts(["IncomeLossFromDiscontinuedOperationsNetOfTax", "IncomeLossFromDiscontinuedOperationsNetOfTaxAttributableToReportingEntity"]);
  const matches: boolean[] = [];
  for (const end of ends) {
    const expense = tax.get(end);
    const income = consolidated.get(end) ?? (minority.get(end) ? undefined : parent.get(end));
    if (expense == null || income == null || discontinued.get(end)) continue;
    const derived = income + expense;
    const reported = pretax.get(end);
    if (reported != null) matches.push(Math.abs(derived - reported) <= Math.max(1, Math.abs(reported) * .01));
    else if (matches.slice(-8).every(Boolean)) pretax.set(end, derived);
  }
}

const INTEREST_TAGS = ["InterestExpense", "InterestExpenseDebt", "InterestAndDebtExpense",
  "InterestExpenseNonoperating", "InterestExpenseOperating", "InterestExpenseBorrowings"];
const PRETAX_TAGS = [
  "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest",
  "IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments",
];
// These homebuilders tag the pretax line of the income statement as domestic income.
const DOMESTIC_PRETAX = new Set(["NVR", "PHM"]);
// Filed annual pretax income equals net income plus tax, but the quarters are untagged.
const NET_PLUS_TAX = new Set(["ACGL", "BNY"]);
// REITs whose statements give revenue and total expenses but no tagged operating income.
// The value says whether total expenses include interest, which is added back.
const OPERATING_FROM_COSTS: Record<string, boolean> = { BXP: false, INVH: true, PSA: true };
// Interest moved to a new tag in 2024, so later quarters would otherwise leave it out.
const INTEREST_RELABELED = new Set(["O", "WELL"]);
const RECENT_OPERATING_START = "2019-01-01";
// Income statement figures in filings whose quarter cannot be derived from tagged data.
// Full-year pretax income and interest, in billions, less the three reported quarters.
const FILED_YEARS: Record<string, { end: string; pretax: number; interest: number; url: string }> = {
  WELL: { end: "2025-12-31", pretax: -0.480025, interest: 0.651955,
    url: "https://www.sec.gov/Archives/edgar/data/766704/000076670426000010/R4.htm" },
  CLX: { end: "2026-06-30", pretax: 0.791, interest: 0.130,
    url: "https://www.sec.gov/Archives/edgar/data/21076/000002107626000034/R3.htm" },
};

/**
 * Operating income for quarters without a tagged figure, as pretax income plus interest
 * expense. Empty when that disagrees with the operating income the issuer does report.
 */
export function derivedOperatingIncome(facts: CompanyFacts, ticker: string, currency: ReportingCurrency) {
  const amounts = (tags: string[]) => new Map([...consolidatedQuarters(facts, tags, currency)]
    .filter(([end]) => end >= RECENT_OPERATING_START));
  const interest = amounts(INTEREST_TAGS);
  if (ticker in OPERATING_FROM_COSTS) {
    const sales = amounts(["Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax"]);
    const result = new Map<string, number>();
    for (const [end, costs] of amounts(["CostsAndExpenses"])) {
      const revenue = sales.get(end);
      const expense = OPERATING_FROM_COSTS[ticker] ? interest.get(end) : 0;
      if (revenue != null && expense != null) result.set(end, revenue - costs + expense);
    }
    return result;
  }
  const tax = amounts(["IncomeTaxExpenseBenefit", "IncomeTaxExpenseContinuingOperations"]);
  const pretax = amounts([...PRETAX_TAGS,
    ...(DOMESTIC_PRETAX.has(ticker) ? ["IncomeLossFromContinuingOperationsBeforeIncomeTaxesDomestic"] : [])]);
  if (NET_PLUS_TAX.has(ticker)) {
    const parent = amounts(["NetIncomeLoss"]);
    const consolidated = amounts(["ProfitLoss"]);
    pretax.clear();
    for (const [end, expense] of tax) {
      const income = consolidated.get(end) ?? parent.get(end);
      if (income != null) pretax.set(end, income + expense);
    }
  } else {
    bridgePretax([...new Set([...pretax.keys(), ...tax.keys()])].sort(), pretax, tax, amounts);
  }
  const sector = (require("../data/stock-sectors.json") as Record<string, { industry: string }>)[ticker]?.industry;
  // Interest is a cost of sales for banks and brokers.
  const bank = ["Banks", "Consumer Finance", "Capital Markets"].includes(sector ?? "");
  const derived = new Map<string, number>();
  for (const [end, income] of pretax) {
    // Homebuilders charge almost all interest to cost of sales.
    const expense = bank ? 0 : interest.get(end) ?? (DOMESTIC_PRETAX.has(ticker) ? 0 : undefined);
    if (expense != null && expense >= 0) derived.set(end, income + expense);
  }
  const filed = FILED_YEARS[ticker];
  if (filed && !derived.has(filed.end)) {
    const yearStart = new Date(Date.parse(filed.end) - 360 * 86400000).toISOString().slice(0, 10);
    const quarters = [...derived].filter(([end]) => end > yearStart && end < filed.end);
    if (quarters.length === 3) {
      derived.set(filed.end, (filed.pretax + filed.interest) * 1e9 - quarters.reduce((sum, [, value]) => sum + value, 0));
    }
  }
  const tagged = amounts(["OperatingIncomeLoss"]);
  const gaps = [...derived].filter(([end]) => tagged.has(end)).sort(([a], [b]) => b.localeCompare(a)).slice(0, 8)
    .map(([end, value]) => Math.abs(value - tagged.get(end)!) / Math.max(1, Math.abs(tagged.get(end)!))).sort((a, b) => a - b);
  return gaps.length && gaps[Math.floor(gaps.length / 2)] > 0.05 ? new Map<string, number>() : derived;
}

/** Extend an existing annual series from exact full-year facts in a formal report. */
export function extendAnnualFundamentals(previous: EdgarFundamentals, facts: CompanyFacts, filing: FormalFiling): EdgarFundamentals | null {
  const end = filing.periodEnd;
  const currency = previous.reportingCurrency ?? "USD";
  if (previous.periodFrequency !== "annual" || previous.cik !== Number(facts.cik) || !end
    || !/^(?:10-K|20-F|40-F)(?:\/A)?$/.test(filing.form)) return null;

  function fiscalValues(tags: string[], unit: string) {
    for (const tag of tags) {
      const candidates = new Map<string, Set<number>>();
      for (const point of pickUnit(facts, [tag], [unit])) {
        const length = daysBetween(point.start, point.end);
        if (point.accn !== filing.accession || point.end > end! || length == null || length < 330 || length > 400 || !Number.isFinite(point.val)) continue;
        const values = candidates.get(point.end) ?? new Set<number>();
        values.add(point.val);
        candidates.set(point.end, values);
      }
      const values = new Map([...candidates].flatMap(([date, entries]) =>
        entries.size !== 1 ? [] : [[date, [...entries][0]!] as const]));
      if (values.has(end!)) return values;
    }
    return new Map<string, number>();
  }

  const customTag = ANNUAL_REVENUE_TAGS[previous.cik];
  const revenue = fiscalValues([...(customTag ? [customTag] : []),
    "Revenue", "Revenues", "SalesRevenueNet", ...annualRevenueAlternates(previous.cik)], currency);
  if (!(Number(revenue.get(end)) > 0)) return null;
  const oldEnd = previous.revenue.ends.at(-1);
  const oldRevenue = previous.revenue.values.at(-1);
  const comparable = oldEnd && revenue.get(oldEnd);
  // Verify continuity whenever the current report includes our stored fiscal year.
  if (typeof comparable === "number" && oldRevenue && Math.abs(comparable / 1e9 - oldRevenue) > oldRevenue * 0.025) return null;

  function extend(old: QuarterlySeries, values: Map<string, number>, divisor = 1e9): QuarterlySeries {
    const points = new Map(old.ends.map((date, index) => [date, old.values[index]]));
    for (const [date, value] of values) {
      if (!points.has(date)) points.set(date, value / divisor);
    }
    const ends = [...points.keys()].sort();
    return { ends, values: ends.map(date => points.get(date)!) };
  }

  const cfo = fiscalValues(["NetCashProvidedByUsedInOperatingActivities", "CashFlowsFromUsedInOperatingActivities"], currency);
  const capex = fiscalValues([...CAPEX_CONCEPTS, "PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities"], currency);
  const freeCashFlow = new Map([...cfo].flatMap(([date, value]) => {
    const spend = capex.get(date);
    return spend === undefined ? [] : [[date, value - Math.abs(spend)] as const];
  }));
  return {
    ...previous,
    asOf: new Date().toISOString().slice(0, 10),
    lastReportEnd: end,
    filingAccession: filing.accession,
    revenue: extend(previous.revenue, revenue),
    operatingIncome: extend(previous.operatingIncome, fiscalValues(["OperatingIncomeLoss", "ProfitLossFromOperatingActivities"], currency)),
    tax: extend(previous.tax, fiscalValues(["IncomeTaxExpenseBenefit", "IncomeTaxExpenseContinuingOperations"], currency)),
    pretax: extend(previous.pretax, fiscalValues([
      "ProfitLossBeforeTax", "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest",
    ], currency)),
    // Retain the existing EPS basis unless a separately verified split/ADR history is available.
    freeCashFlow: extend(previous.freeCashFlow, freeCashFlow),
  };
}

export async function loadSignalRoic(ticker: string, currency: ReportingCurrency, annual: boolean, factsNotBefore = 0, filingCik?: number) {
  const fallback = filingCik && !(await resolveCik(ticker)) ? await loadCompanyFacts(filingCik, false, factsNotBefore) : undefined;
  const data = await loadFundamentalRatios(ticker, currency, false, annual, null, false, true, true, factsNotBefore, fallback);
  return data.roicHistory;
}

/** Reporting data for the disruption pilot. No signal or valuation inputs. */
export async function loadDisruptionQuarters(ticker: string): Promise<import("@/lib/disruptionWatch").DisruptionQuarter[]> {
  const cik = await resolveCik(ticker);
  if (cik === null) return [];
  const facts = await loadCompanyFacts(cik);
  const series = (tags: string[]) =>
    quarterlyPoints(pickBestUnit(facts, tags, ["USD"]));
  const byEnd = (points: FactPoint[]) => new Map(points.map(point => [point.end, point.val]));
  const operating = byEnd(series(["OperatingIncomeLoss"]));
  const income = byEnd(series(["NetIncomeLoss"]));
  const cfo = byEnd(cashFlowQuarters(pickUnit(facts, ["NetCashProvidedByUsedInOperatingActivities"], ["USD"])));
  const capex = byEnd(cashFlowQuarters(pickBestUnit(facts, CAPEX_CONCEPTS, ["USD"])));
  for (const concept of CAPEX_CONCEPTS) {
    for (const point of cashFlowQuarters(pickUnit(facts, [concept], ["USD"]))) {
      if (!capex.has(point.end)) capex.set(point.end, point.val);
    }
  }
  const revenueTags = ["RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues", "SalesRevenueNet"];
  const revenue = new Map(series(revenueTags).map(point => [point.end, point]));
  for (const tag of revenueTags) {
    for (const point of series([tag])) {
      if (!revenue.has(point.end)) revenue.set(point.end, point);
    }
  }
  return [...revenue.values()]
    .sort((a, b) => a.end.localeCompare(b.end)).map(({ end, val }) => ({
      end, revenue: val, operating: operating.get(end), income: income.get(end),
      fcf: cfo.has(end) && capex.has(end) ? cfo.get(end)! - Math.abs(capex.get(end)!) : undefined,
    }));
}




