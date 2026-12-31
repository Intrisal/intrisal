import { adminData } from "@/lib/adminData";
import exDividends from "../data/ex-dividends.json";
import { recordResponse } from "@/lib/workflowUsage";
import { listFinancialFilings, secFetch, type FinancialFiling } from "@/lib/edgar";
import { isKnownFund } from "@/lib/market";
import { isStoredFund, readStoredTickerDirectory, readTicker } from "@/lib/stockStore";
import { unstable_cache } from "next/cache";

export type DividendPayment = {
  date: string;
  amount: number;
  currency: string;
  source: string;
  exDate?: boolean;
  coverageThrough?: string;
};

// Ex-dividend dates identify distributions when payment dates are missing.
// Never insert these into the payment ledger or combine the two calendars.
export function chartDividends(ticker: string, payments: DividendPayment[]): DividendPayment[] {
  const cutoff = new Date();
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 1);
  if (payments.some(p => p.date > cutoff.toISOString().slice(0, 10))) return payments;
  if (!Object.hasOwn(exDividends, ticker)) return payments;
  const entry = exDividends[ticker as keyof typeof exDividends];
  return Object.entries(entry.dates).reverse().map(([date, amount]) => ({
    date, amount, currency: entry.currency, exDate: true, coverageThrough: entry.through,
    source: "https://finance.yahoo.com/quote/" + entry.symbol + "/history/?filter=div",
  }));
}


const LIMIT = 5;
const SPDR_DISTRIBUTIONS = "https://www.ssga.com/library-content/products/fund-data/etfs/us/spdr-etf-historical-distributions.xlsx";
const spdrDividendFunds = new Set([
  "BIL", "DIA", "MDY", "SDY", "SPDW", "SPEM", "SPMD", "SPSM", "SPTM", "SPY",
  "SPYG", "SPYM", "SPYV", "XLC", "XLE", "XLF", "XLI", "XLK", "XLP", "XLU", "XLV", "XLY",
]);
const spdrDividendPayments = unstable_cache(async () => {
  const { readSheet } = await import("read-excel-file/node");
  const response = await fetch(SPDR_DISTRIBUTIONS, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error("State Street distribution workbook unavailable");
  const [header, ...rows] = await readSheet(Buffer.from(await response.arrayBuffer()));
  const symbol = header.indexOf("TICKER");
  const payable = header.indexOf("PAYABLE DATE");
  const cash = header.indexOf("DIVIDEND ($)");
  if ([symbol, payable, cash].includes(-1)) throw new Error("State Street distribution workbook has unexpected columns");
  const funds: Record<string, DividendPayment[]> = {};
  for (const row of rows) {
    const ticker = String(row[symbol]);
    if (!spdrDividendFunds.has(ticker)) continue;
    const item = payment(String(row[payable] ?? ""), String(row[cash] ?? ""), "USD", SPDR_DISTRIBUTIONS);
    if (item) (funds[ticker] ??= []).push(item);
  }
  return funds;
}, ["spdr-paid-cash-distributions-v1"], { revalidate: 86_400 });

function isVerifiedCashPayment(ticker: string, row: DividendPayment) {
  // Hartford's $375 Series G preferred distribution does not belong to HIG.
  if (ticker === "HIG" && row.amount === 375) return false;
  // Keep the exact common-share amount when the feed rounds it or a filing
  // parser attaches the previous quarter's amount to the same payable date.
  const verifiedAmounts: Record<string, number> = {
    "BAM:2026-03-31": 0.5025, "NDAQ:2026-06-26": 0.31,
    "REG:2026-10-02": 0.755, "MCHP:2026-12-08": 0.455,
  };
  const verified = verifiedAmounts[ticker + ":" + row.date];
  if (verified !== undefined && row.currency === "USD" && row.amount !== verified) return false;
  // This vendor action was the FedEx Freight stock distribution, not cash.
  return !(ticker === "FDX" && row.date === "2026-06-01" && row.amount === 80.19);
}
const ISSUER_PAGES: Partial<Record<string, { url: string; currency: string; followDividendReleases?: boolean }>> = {
  ADI: { url: "https://investor.analog.com/stock-info/dividends-splits", currency: "USD" },
  ADM: { url: "https://investors.adm.com/financials/dividend-information/default.aspx", currency: "USD" },
  ADP: { url: "https://investors.adp.com/news/default.aspx", currency: "USD", followDividendReleases: true },
  AEE: { url: "https://www.amereninvestors.com/company-info/dividend-history/default.aspx", currency: "USD" },
  AEP: { url: "https://www.aep.com/investors/stock/", currency: "USD" },
  ALL: { url: "https://www.allstateinvestors.com/dividend-history", currency: "USD" },
  AMAT: { url: "https://investor.appliedmaterials.com/stock-information/dividend-history", currency: "USD" },
  BMY: { url: "https://investors.bms.com/iframes/dividend-history/default.aspx", currency: "USD" },
  BA: { url: "https://investors.boeing.com/investors/stock-information/", currency: "USD" },
  BG: { url: "https://investors.bunge.com/stock-information/dividend-schedule", currency: "USD" },
  CAT: { url: "https://investors.caterpillar.com/stock-info/dividend-history/default.aspx", currency: "USD" },
  CB: { url: "https://investors.chubb.com/stock-info/Dividends/default.aspx", currency: "USD" },
  CF: { url: "https://ir.cfindustries.com/Investors/stock-info/dividend-history/default.aspx", currency: "USD" },
  COST: { url: "https://investor.costco.com/stock-info/dividend-history/default.aspx", currency: "USD" },
  CP: { url: "https://investor.cpkcr.com/stock/", currency: "CAD" },
  D: { url: "https://investors.dominionenergy.com/stock-information/dividends-and-splits/default.aspx?LanguageId=1", currency: "USD" },
  DUK: { url: "https://investors.duke-energy.com/stock-info/dividend-history/default.aspx", currency: "USD" },
  ENB: { url: "https://www.enbridge.com/investment-center/stock-and-dividend-information/dividends-and-common-shares", currency: "CAD" },
  FDX: { url: "https://investors.fedex.com/stock-information/dividends/default.aspx?LanguageId=1", currency: "USD" },
  HIG: { url: "https://ir.thehartford.com/stock-info/dividend-history/default.aspx", currency: "USD" },
  JPM: { url: "https://jpmorganchaseco.gcs-web.com/ir/shareholder-information/dividend-history/", currency: "USD" },
  LOW: { url: "https://corporate.lowes.com/investors/news-events/financial-press-releases", currency: "USD", followDividendReleases: true },
  NKE: { url: "https://investors.nike.com/investors/stock-information/default.aspx?toggle=topBanner", currency: "USD", followDividendReleases: true },
  AAPL: { url: "https://investor.apple.com/dividend-history/", currency: "USD" },
  ABBV: { url: "https://investors.abbvie.com/stock-information/stock-quote", currency: "USD" },
  CM: { url: "https://www.cibc.com/en/about-cibc/investor-relations/share-information/common-share-information/common-dividends.html", currency: "CAD" },
  MA: { url: "https://investor.mastercard.com/stock-information/dividend-history/default.aspx", currency: "USD" },
  MSFT: { url: "https://www.microsoft.com/en-us/investor/dividends-and-stock-history", currency: "USD" },
  PWR: { url: "https://investors.quantaservices.com/news-events/press-releases", currency: "USD", followDividendReleases: true },
  T: { url: "https://investors.att.com/stock-information/historical-stock-information/historical-common-dividends/att-inc", currency: "USD" },
  GOOG: { url: "https://abc.xyz/investor/faqs-and-general-information/default.aspx", currency: "USD" },
  GOOGL: { url: "https://abc.xyz/investor/faqs-and-general-information/default.aspx", currency: "USD" },
  V: { url: "https://investor.visa.com/stock-information/dividends/default.aspx", currency: "USD" },
  TXN: { url: "https://investor.ti.com/stock-information/dividends-stock-splits", currency: "USD" },
  XEQT: { url: "https://www.blackrock.com/ca/investors/en/products/309480/ishares-core-equity-etf-portfolio", currency: "CAD" },
  VFV: { url: "https://www.vanguard.ca/en/product/etf/equity/9563/vanguard-sp-500-index-etf", currency: "CAD" },
  VZ: { url: "https://www.verizon.com/about/investors/feed/dividend-history", currency: "USD" },
  YUM: { url: "https://investors.yum.com/stock/dividend-history/default.aspx", currency: "USD" },
};

const DATE = String.raw`(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+\d{1,2},?\s+\d{4}`;
const PAYMENT_DATE = new RegExp(`^(?:${DATE}|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4})$`, "i");

function plainText(html: string) {
  return html.replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;|&#xA0;/gi, " ")
    .replace(/&dollar;|&#36;/gi, "$")
    .replace(/\s+/g, " ").trim();
}

function payment(dateText: string, amountText: string, currency: string, source: string): DividendPayment | null {
  const amountMatch = amountText.match(/^(?:(US|CA|C)?\$\s*)?(\d*(?:\.\d+)?)$/i);
  if (!amountMatch || !PAYMENT_DATE.test(dateText)) return null;
  const timestamp = Date.parse(dateText + " UTC");
  const amount = Number(amountMatch[2]);
  if (!Number.isFinite(timestamp) || !Number.isFinite(amount) || amount <= 0) return null;
  const explicitCurrency = amountMatch[1]?.toUpperCase();
  return { date: new Date(timestamp).toISOString().slice(0, 10), amount,
    currency: explicitCurrency ? explicitCurrency === "US" ? "USD" : "CAD" : currency, source };
}

function readPayments(html: string, currency: string, source: string, issuerTicker?: string) {
  const payments: DividendPayment[] = [];
  for (const table of html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)) {
    let columns: { date: number; amount: number }[] = [];
    let typeColumn = -1;
    let tickerColumn = -1;
    let hasLeadingYear = false;
    let previousHeader: string[] = [];
    for (const row of table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const cells = Array.from(row[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi), (cell) => plainText(cell[1])).filter(Boolean);
      const header = previousHeader.length === cells.length && cells.every(cell => /^[a-z /-]+$/i.test(cell))
        ? cells.map((cell, i) => previousHeader[i] + " " + cell) : cells;
      const dateColumns = (labels: string[]) => labels.flatMap((cell, i) =>
        /^(?:(?:cash )?distribution (?:payment |payable )?date|payment date|pay date|paid date|payable date|date (?:paid|payable)|payable)$/i.test(cell)
        || (issuerTicker === "CM" && /^payment$/i.test(cell)) ? [i] : []);
      const labels = dateColumns(header).length ? header : cells;
      const dates = dateColumns(labels);
      if (dates.length) {
        const amounts = labels.flatMap((cell, i) => /^(?:(?:cash )?dividend(?: amount)?(?: per (?:common )?share)?|cash (?:amount|distribution per unit)|per share (?:dividend|amount)|amount (?:payable )?per share(?: \((?:CDN|CAD|US|USD) ?\$\))?|(?:distribution|regular) per share)$/i.test(cell)
          || (issuerTicker && /^(?:dividend(?: amount)?|amount)$/i.test(cell))
          || (issuerTicker === "V" && /^class a$/i.test(cell))
          || (issuerTicker === "CM" && /^quarterly$/i.test(cell)) ? [i] : []);
        columns = dates.length === amounts.length ? dates.map((date, i) => ({ date, amount: amounts[i] })) : [];
        typeColumn = labels.findIndex((cell) => /^type$/i.test(cell));
        tickerColumn = labels.findIndex((cell) => /^(?:ticker|symbol)$/i.test(cell));
        hasLeadingYear = /^year$/i.test(labels[0] ?? "");
        previousHeader = [];
        continue;
      }
      previousHeader = cells.length && cells.every(cell => /^[a-z /-]+$/i.test(cell)) ? cells : [];
      if (!columns.length || /\b(?:preferred|preference|stock dividend|split)\b/i.test(cells.join(" "))) continue;
      if (typeColumn >= 0 && /reinvest|non.cash/i.test(cells[typeColumn] ?? "")) continue;
      if (tickerColumn >= 0 && cells[tickerColumn]?.toUpperCase() !== issuerTicker) continue;
      const values = cells.flatMap((cell, i) => cell === "$" ? [] :
        cells[i - 1] === "$" ? ["$" + cell] : [cell]);
      if (hasLeadingYear && !/^\d{4}$/.test(values[0])) values.unshift("");
      for (const { date, amount } of columns) {
        const rowPayment = payment(values[date] ?? "", values[amount] ?? "", currency, source);
        if (rowPayment) payments.push(rowPayment);
      }
    }
  }
  const body = plainText(html);
  if (issuerTicker === "ENB") {
    const current = body.match(new RegExp(String.raw`\bCommon Share Dividend Info\s+Quarterly Amount:\s*(\$\d+(?:\.\d+)?)\s+Payment Date:\s*(${DATE})`, "i"));
    if (current) {
      const row = payment(current[2], current[1], currency, source);
      if (row) payments.push(row);
    }
  }
  const sentenceBridge = String.raw`((?:[^.;]{0,220}[.;]\s+){0,2}[^.;]{0,220}?)`;
  const declaredDividend = new RegExp(String.raw`\b(?:cash\s+)?dividends?\b[^.;]{0,180}?(?:of\s+)?\$\s*(\d+(?:\.\d+)?)\)?\s+((?:per\s+(?:common\s+)?(?:share|unit)\b)?)${sentenceBridge}\b(?:payable|paid|to be paid|payment date|distributed)\s+(?:on\s+)?(${DATE})([^.;]{0,120})`, "gi");
  const centsDividend = new RegExp(String.raw`\b(?:cash\s+)?dividends?\b[^.;]{0,180}?(\d+(?:\.\d+)?)\s+cents?\s+per\s+((?:common\s+)?(?:share|unit))\b${sentenceBridge}\b(?:payable|paid|to be paid|payment date|distributed)\s+(?:on\s+)?(${DATE})([^.;]{0,120})`, "gi");
  for (const [pattern, cents] of [[declaredDividend, false], [centsDividend, true]] as const) {
    for (const match of body.matchAll(pattern)) {
      if (/preferred|preference|depositary|stock dividend|stock split/i.test(match[3] + match[5])) continue;
      // A date in a later sentence must not be attached to a prior-period amount.
      const leadIn = body.slice(Math.max(0, match.index - 70), match.index);
      if (/\b(?:previous|prior|from the)\s+(?:quarterly\s+)?(?:cash\s+)?$/i.test(leadIn)) continue;
      if (/\bpaid\s+(?:in|during)\b|\$\s*\d|\b\d+(?:\.\d+)?\s+cents?\s+per\b/i.test(match[3])) continue;
      const commonShares = /\b(?:common stock|common share|class [abc](?:\b|,))/i.test(match[2] + match[3] + match[5]);
      if (!match[2] && !commonShares) continue;
      const holders = /^\s*,?\s*to\s+(?:all\s+)?(?:shareholders|stockholders) of record/i.test(match[5]);
      if (!commonShares && !holders && !/\bcommon\b/i.test(match[2])) continue;
      const rowPayment = payment(match[4], cents ? String(Number(match[1]) / 100) : match[1], currency, source);
      if (rowPayment) payments.push(rowPayment);
    }
  }
  return payments;
}

function paymentToday(date = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Toronto", dateStyle: "short" }).format(date);
}

function latestPayments(sec: DividendPayment[], issuer: DividendPayment[] = []) {
  const today = paymentToday();
  const secDates = new Set(sec.map((row) => row.date));
  const rows = new Map<string, DividendPayment>();
  for (const row of [...sec, ...issuer.filter((row) => !secDates.has(row.date))]) {
    const key = `${row.date}:${row.currency}:${row.amount}`;
    if (row.date <= today && !rows.has(key)) rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, LIMIT);
}

const DAY_MS = 86_400_000;
const pending = new Map<string, Promise<DividendPayment[]>>();

async function issuerPayments(ticker: string, issuer: NonNullable<typeof ISSUER_PAGES[string]>) {
  const response = await fetch(issuer.url, { signal: AbortSignal.timeout(8_000) });
  if (!response.ok) throw new Error("Dividend issuer HTTP " + response.status);
  const html = await response.text();
  const rows = readPayments(html, issuer.currency, issuer.url, ticker);
  if (!issuer.followDividendReleases) return rows;

  const origin = new URL(issuer.url).origin;
  const releaseUrls = [...new Set([...html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)]
    .filter(match => /dividend/i.test(plainText(match[2])))
    .map(match => new URL(match[1], issuer.url))
    .filter(url => url.origin === origin).map(url => url.href))].slice(0, 12);
  for (let i = 0; i < releaseUrls.length; i += 4) {
    const releases = await Promise.allSettled(releaseUrls.slice(i, i + 4).map(async url => {
      const release = await fetch(url, { signal: AbortSignal.timeout(8_000) });
      return release.ok ? readPayments(await release.text(), issuer.currency, url, ticker) : [];
    }));
    for (const result of releases) if (result.status === "fulfilled") rows.push(...result.value);
  }
  return rows;
}

async function filingPayments(cik: number, filing: FinancialFiling, currency: string) {
  const { accession, document, earningsRelease } = filing;
  if (!/^\d{10}-\d{2}-\d{6}$/.test(accession) || !/^[\w.-]+\.html?$/i.test(document)) return [];
  const url = "https://www.sec.gov/Archives/edgar/data/" + cik + "/" + accession.replaceAll("-", "") + "/" + document;
  const html = await (await secFetch(url)).text();
  const rows = readPayments(html, currency, url);
  if (!earningsRelease || rows.length || !/dividend|99\.1/i.test(html)) return rows;
  const exhibit = html.match(/<a\b[^>]*href=["']([\w.-]+\.html?)["'][^>]*>\s*(?:<[^>]+>\s*)*(?:exhibit\s+)?99\.1\s*</i)?.[1];
  if (!exhibit) return rows;
  const exhibitUrl = new URL(exhibit, url).href;
  return readPayments(await (await secFetch(exhibitUrl)).text(), currency, exhibitUrl);
}

async function refreshDividendPayments(ticker: string) {
  const checkedAt = new Date();
  const identity = await readTicker(ticker);
  if (!identity) return [];
  const issuer = ISSUER_PAGES[ticker];
  let issuerRows: DividendPayment[] = [];
  let error: unknown;
  if (issuer || spdrDividendFunds.has(ticker)) {
    try {
      issuerRows = issuer ? await issuerPayments(ticker, issuer) : (await spdrDividendPayments())[ticker] ?? [];
    } catch (failure) {
      error = failure;
    }
  }
  const direct = latestPayments([], issuerRows);
  const replaceSince = direct.length === LIMIT && !issuer?.followDividendReleases ? direct.at(-1)!.date : null;
  if (replaceSince) {
    const upcoming = issuerRows.map(row => row.date).filter(date => date > paymentToday(checkedAt)).sort()[0];
    await storeDividendPayments(ticker, direct, checkedAt, 7, replaceSince, upcoming);
    return readStoredDividendPayments(ticker);
  }

  const stored = await readStoredDividendPayments(ticker);
  const knownPayer = (identity.edgar_snapshot?.dividendPerShare ?? 0) > 0 || stored.length > 0;
  const secRows: DividendPayment[] = [];
  if (identity.cik && !isKnownFund(ticker) && !isStoredFund(identity)) {
    try {
      const since = new Date(checkedAt);
      since.setUTCFullYear(since.getUTCFullYear() - 6);
      const filings = await listFinancialFilings(Number(identity.cik), since.toISOString().slice(0, 10), false, {
        recentOnly: true, includeForeignAnnual: true, includeSixK: true, includeEarningsReleases: true, includeOtherEvents: true,
      });
      const byDate = (a: FinancialFiling, b: FinancialFiling) => (b.filed ?? b.date).localeCompare(a.filed ?? a.date);
      const ordered = filings.sort(byDate);
      const periodic = ordered.filter(filing => !filing.earningsRelease && !filing.sixK);
      const named = ordered.filter(filing => filing.earningsRelease && /dividend/i.test(filing.document));
      const events = ordered.filter(filing => (filing.earningsRelease || filing.sixK) && !named.includes(filing));
      const priority = [...new Set([...named.slice(0, 5), ...periodic.slice(0, 5)])].sort(byDate);
      const deadline = Date.now() + 30_000;
      const currency = identity.edgar_snapshot?.reportingCurrency ?? "USD";
      const extended = [...new Set([...periodic.slice(5, 9), ...events.slice(0, 7)])].sort(byDate);
      async function scan(candidates: FinancialFiling[]) {
        for (let i = 0; i < candidates.length && Date.now() < deadline; i += 2) {
          const results = await Promise.allSettled(candidates.slice(i, i + 2).map(filing =>
            filingPayments(filing.cik ?? Number(identity!.cik), filing, currency)));
          for (const result of results) {
            if (result.status === "fulfilled") secRows.push(...result.value);
            else error = result.reason;
          }
        }
      }
      const recentEvents = knownPayer ? events.slice(0, 3) : [];
      await scan(knownPayer ? [...priority, ...recentEvents].sort(byDate) : priority.slice(0, 3));
      if ((knownPayer || secRows.length > 0) && latestPayments(direct, secRows).length < LIMIT) await scan(extended);
    } catch (failure) {
      error = failure;
    }
  }
  const history = latestPayments(direct, secRows);
  const upcoming = [...issuerRows, ...secRows].map(row => row.date).filter(date => date > paymentToday(checkedAt)).sort()[0];
  const cadence = history.length || knownPayer ? 7 : error ? 3 : 30;
  await storeDividendPayments(ticker, history, checkedAt, cadence, null, upcoming);
  const saved = await readStoredDividendPayments(ticker);
  if (!saved.length && error) throw error;
  return saved;
}

export function readDividendPayments(ticker: string) {
  const existing = pending.get(ticker);
  if (existing) return existing;
  const work = refreshDividendPayments(ticker).finally(() => pending.delete(ticker));
  pending.set(ticker, work);
  return work;
}

/** Fill date gaps from the licensed feed while keeping already verified issuer or SEC amounts. */
export async function seedDividendPayments(ticker: string, incoming: DividendPayment[]) {
  const checkedAt = new Date();
  if (!incoming.length) return 0;
  const stored = await readStoredDividendPayments(ticker);
  const oldest = stored.length === LIMIT ? stored.at(-1)?.date : undefined;
  const additions = latestPayments(incoming.filter(row => (!oldest || row.date > oldest)
    && !stored.some(prior => prior.date === row.date && prior.currency === row.currency)));
  if (!additions.length) return 0;
  await storeDividendPayments(ticker, additions, checkedAt, 1, null);
  return additions.length;
}

async function dividendRequest<T>(path: string, body?: object): Promise<T> {
  const base = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw new Error("Dividend storage is unavailable");
  const response = await fetch(new URL("/rest/v1/" + path, base), {
    method: body ? "POST" : "GET",
    headers: { apikey: key, ...(key.startsWith("sb_secret_") ? {} : { Authorization: "Bearer " + key }),
      ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error("Dividend storage HTTP " + response.status);
  const result = response.status === 204 ? "" : await response.text();
  recordResponse(path, result);
  return result ? JSON.parse(result) as T : undefined as T;
}

async function storeDividendPayments(ticker: string, payments: DividendPayment[], checkedAt: Date,
  cadence: number, replaceSince: string | null, upcoming?: string) {
  if (upcoming) {
    await adminData("dividend_announcements", {
      body: { ticker, payment_date: upcoming },
      prefer: "resolution=ignore-duplicates,return=minimal",
    });
  }
  const nextCheck = checkedAt.getTime() + cadence * DAY_MS;
  // Recheck known declarations once their payable date arrives.
  const due = upcoming ? Date.parse(upcoming + "T12:00:00Z") : null;
  await dividendRequest("rpc/save_dividend_payment_refresh", {
    symbol: ticker, checked_at: checkedAt.toISOString(),
    refresh_after: new Date(due ? Math.min(due, nextCheck) : nextCheck).toISOString(),
    replace_since: replaceSince,
    payments: payments.filter(row => isVerifiedCashPayment(ticker, row))
      .map(row => ({ payment_date: row.date, amount: row.amount, currency: row.currency, source_url: row.source })),
  });
}

export async function dueDividendTickers(limit: number) {
  const params = new URLSearchParams({
    select: "ticker", order: "dividends_refresh_after.asc.nullslast,ticker.asc",
    or: "(dividends_refresh_after.is.null,dividends_refresh_after.lte." + new Date().toISOString() + ")",
    ticker: "neq.TEST", limit: String(limit),
  });
  const rows = await dividendRequest<{ ticker: string }[]>("tickers?" + params);
  return rows.map(row => row.ticker);
}

export async function canRefreshDividendHistory(ticker: string) {
  const params = new URLSearchParams({
    select: "ticker", ticker: "eq." + ticker,
    or: "(dividends_refresh_after.is.null,dividends_refresh_after.lte." + new Date().toISOString() + ")", limit: "1",
  });
  return (await dividendRequest<{ ticker: string }[]>("tickers?" + params)).length > 0;
}

export async function readStoredDividendPayments(ticker: string): Promise<DividendPayment[]> {
  const base = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return [];
  const url = new URL("/rest/v1/dividend_payment_history", base);
  url.search = new URLSearchParams({
    select: "payment_date,amount,currency,source_url",
    ticker: "eq." + ticker,
    order: "payment_date.desc,updated_at.desc,currency.asc,amount.desc",
    payment_date: "lte." + paymentToday(),
    limit: String(LIMIT + 5),
  }).toString();
  const response = await fetch(url, {
    headers: { apikey: key, ...(key.startsWith("sb_secret_") ? {} : { Authorization: "Bearer " + key }) },
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error("Could not read dividend payments");
  const result = await response.text();
  recordResponse("dividend_payment_history", result);
  return (JSON.parse(result) as { payment_date: string; amount: number; currency: string; source_url: string }[])
    .map(({ payment_date, amount, currency, source_url }) => ({ date: payment_date, amount, currency, source: source_url }))
    .filter(row => isVerifiedCashPayment(ticker, row)).slice(0, LIMIT);
}

export async function backfillDividendPayments(offset = 0, limit = 25, timeBudgetMs = 45_000, onlyTickers?: string[]) {
  const directory = await readStoredTickerDirectory();
  const supported = new Set(directory.map(([ticker]) => ticker));
  const tickers = onlyTickers ? [...new Set(onlyTickers)].filter(ticker => supported.has(ticker)) : [...supported];
  let completed = 0;
  let failed = 0;
  const start = Math.max(0, offset);
  const end = Math.min(tickers.length, start + Math.max(1, limit));
  const startedAt = Date.now();
  let nextOffset = start;
  const failures: string[] = [];
  let populated = 0;
  for (let index = start; index < end; index = nextOffset) {
    if (Date.now() - startedAt >= timeBudgetMs) break;
    const batch = tickers.slice(index, Math.min(index + 4, end));
    const results = await Promise.allSettled(batch.map(async (ticker) => {
      return readDividendPayments(ticker);
    }));
    results.forEach((result, position) => {
      if (result.status === "fulfilled") {
        completed++;
        if (result.value.length) populated++;
      } else {
        failed++;
        failures.push(batch[position]);
      }
    });
    nextOffset = index + batch.length;
  }
  return { total: tickers.length, offset: start, nextOffset, completed, populated, failed, failures, done: nextOffset >= tickers.length };
}
