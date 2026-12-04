import { unstable_cache } from "next/cache";
import { listFinancialFilings, secFetch } from "@/lib/edgar";
import { readStoredTickerDirectory, readTicker } from "@/lib/stockStore";

export type DividendPayment = {
  date: string;
  amount: number;
  currency: string;
  source: string;
};

const LIMIT = 5;
const ISSUER_PAGES: Partial<Record<string, { url: string; currency: string; followDividendReleases?: boolean }>> = {
  ADI: { url: "https://investor.analog.com/stock-info/dividends-splits", currency: "USD" },
  ADM: { url: "https://investors.adm.com/financials/dividend-information/default.aspx", currency: "USD" },
  ADP: { url: "https://investors.adp.com/news/default.aspx", currency: "USD", followDividendReleases: true },
  AEE: { url: "https://www.amereninvestors.com/company-info/dividend-history/default.aspx", currency: "USD" },
  AEP: { url: "https://www.aep.com/investors/stock/", currency: "USD" },
  ALL: { url: "https://www.allstateinvestors.com/dividend-history", currency: "USD" },
  AMAT: { url: "https://investor.appliedmaterials.com/stock-information/dividend-history", currency: "USD" },
  BMY: { url: "https://investors.bms.com/iframes/dividend-history/default.aspx", currency: "USD" },
  BG: { url: "https://investors.bunge.com/stock-information/dividend-schedule", currency: "USD" },
  CAT: { url: "https://investors.caterpillar.com/stock-info/dividend-history/default.aspx", currency: "USD" },
  CB: { url: "https://investors.chubb.com/stock-info/Dividends/default.aspx", currency: "USD" },
  COST: { url: "https://investor.costco.com/stock-info/dividend-history/default.aspx", currency: "USD" },
  D: { url: "https://investors.dominionenergy.com/stock-information/dividends-and-splits/default.aspx?LanguageId=1", currency: "USD" },
  DUK: { url: "https://investors.duke-energy.com/stock-info/dividend-history/default.aspx", currency: "USD" },
  JPM: { url: "https://jpmorganchaseco.gcs-web.com/ir/shareholder-information/dividend-history/", currency: "USD" },
  NKE: { url: "https://investors.nike.com/investors/stock-information/default.aspx?toggle=topBanner", currency: "USD", followDividendReleases: true },
  AAPL: { url: "https://investor.apple.com/dividend-history/", currency: "USD" },
  ABBV: { url: "https://investors.abbvie.com/stock-information/stock-quote", currency: "USD" },
  CM: { url: "https://www.cibc.com/en/about-cibc/investor-relations/share-information/common-share-information/common-dividends.html", currency: "CAD" },
  MA: { url: "https://investor.mastercard.com/stock-information/dividend-history/default.aspx", currency: "USD" },
  MSFT: { url: "https://www.microsoft.com/en-us/investor/dividends-and-stock-history", currency: "USD" },
  GOOG: { url: "https://abc.xyz/investor/faqs-and-general-information/default.aspx", currency: "USD" },
  GOOGL: { url: "https://abc.xyz/investor/faqs-and-general-information/default.aspx", currency: "USD" },
  V: { url: "https://investor.visa.com/stock-information/dividends/default.aspx", currency: "USD" },
  TXN: { url: "https://investor.ti.com/stock-information/dividends-stock-splits", currency: "USD" },
  VFV: { url: "https://www.vanguard.ca/en/product/etf/equity/9563/vanguard-sp-500-index-etf", currency: "CAD" },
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
    for (const row of table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const cells = Array.from(row[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi), (cell) => plainText(cell[1])).filter(Boolean);
      const dates = cells.flatMap((cell, i) => /^(?:payment date|pay date|paid date|distribution date|payable date|date payable|payable)$/i.test(cell)
        || (issuerTicker === "CM" && /^payment$/i.test(cell)) ? [i] : []);
      if (dates.length) {
        const amounts = cells.flatMap((cell, i) => /^(?:(?:cash )?dividend(?: amount)?(?: per (?:common )?share)?|cash distribution per unit|per share dividend|amount per share|distribution per share)$/i.test(cell)
          || (issuerTicker && /^(?:dividend(?: amount)?|amount)$/i.test(cell))
          || (issuerTicker === "V" && /^class a$/i.test(cell))
          || (issuerTicker === "CM" && /^quarterly$/i.test(cell)) ? [i] : []);
        columns = dates.length === amounts.length ? dates.map((date, i) => ({ date, amount: amounts[i] })) : [];
        typeColumn = cells.findIndex((cell) => /^type$/i.test(cell));
        continue;
      }
      if (!columns.length || /\b(?:preferred|preference|stock dividend|split)\b/i.test(cells.join(" "))) continue;
      if (typeColumn >= 0 && /reinvest|non.cash/i.test(cells[typeColumn] ?? "")) continue;
      const values = cells.flatMap((cell, i) => cell === "$" ? [] :
        cells[i - 1] === "$" ? ["$" + cell] : [cell]);
      for (const { date, amount } of columns) {
        const rowPayment = payment(values[date] ?? "", values[amount] ?? "", currency, source);
        if (rowPayment) payments.push(rowPayment);
      }
    }
  }
  const body = plainText(html);
  const sentenceBridge = String.raw`((?:[^.;]{0,220}[.;]\s+){0,2}[^.;]{0,220}?)`;
  const declaredDividend = new RegExp(String.raw`\b(?:cash\s+)?dividends?\b[^.;]{0,180}?(?:of\s+)?\$\s*(\d+(?:\.\d+)?)\s+per\s+((?:common\s+)?(?:share|unit))\b${sentenceBridge}\b(?:payable|paid|to be paid|payment date|distributed)\s+(?:on\s+)?(${DATE})([^.;]{0,120})`, "gi");
  const centsDividend = new RegExp(String.raw`\b(?:cash\s+)?dividends?\b[^.;]{0,180}?(\d+(?:\.\d+)?)\s+cents?\s+per\s+((?:common\s+)?(?:share|unit))\b${sentenceBridge}\b(?:payable|paid|to be paid|payment date|distributed)\s+(?:on\s+)?(${DATE})([^.;]{0,120})`, "gi");
  for (const [pattern, cents] of [[declaredDividend, false], [centsDividend, true]] as const) {
    for (const match of body.matchAll(pattern)) {
      if (/preferred|preference|depositary|stock dividend|stock split/i.test(match[3] + match[5])) continue;
      const commonShares = /\b(?:common stock|common share|class [abc](?:\b|,))/i.test(match[2] + match[3] + match[5]);
      const holders = /^\s*,?\s*to\s+(?:all\s+)?(?:shareholders|stockholders) of record/i.test(match[5]);
      if (!commonShares && !holders && !/\bcommon\b/i.test(match[2])) continue;
      const rowPayment = payment(match[4], cents ? String(Number(match[1]) / 100) : match[1], currency, source);
      if (rowPayment) payments.push(rowPayment);
    }
  }
  return payments;
}

function latestPayments(sec: DividendPayment[], issuer: DividendPayment[] = []) {
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Toronto", dateStyle: "short" }).format(new Date());
  const secDates = new Set(sec.map((row) => row.date));
  const rows = new Map<string, DividendPayment>();
  for (const row of [...sec, ...issuer.filter((row) => !secDates.has(row.date))]) {
    const key = `${row.date}:${row.currency}:${row.amount}`;
    if (row.date <= today && !rows.has(key)) rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, LIMIT);
}

export const readDividendPayments = unstable_cache(async (ticker: string) => {
  const identity = await readTicker(ticker);
  if (!identity) return [];
  const secPayments: DividendPayment[] = [];
  const issuer = ISSUER_PAGES[ticker];
  let sourceError: unknown;
  if (identity.cik) {
    try {
      const since = new Date();
      since.setUTCFullYear(since.getUTCFullYear() - 3);
      const filings = await listFinancialFilings(Number(identity.cik), since.toISOString().slice(0, 10), false,
        { recentOnly: true, includeEarningsReleases: true });
      const recent = filings.sort((a, b) => (b.filed ?? b.date).localeCompare(a.filed ?? a.date)).slice(0, 20);
      const deadline = Date.now() + 25_000;
      for (let index = 0; index < recent.length; index += 3) {
        const batch = await Promise.allSettled(recent.slice(index, index + 3).map(async ({ accession, document, earningsRelease }) => {
          if (!/^\d{10}-\d{2}-\d{6}$/.test(accession) || !/^[\w.-]+\.html?$/i.test(document)) return [];
          const url = `https://www.sec.gov/Archives/edgar/data/${Number(identity.cik)}/${accession.replaceAll("-", "")}/${document}`;
          const html = await (await secFetch(url)).text();
          const rows = readPayments(html, "USD", url);
          if (!earningsRelease) return rows;
          const exhibit = html.match(/<a\b[^>]*href=["']([\w.-]+\.html?)["'][^>]*>\s*(?:<[^>]+>\s*)*(?:exhibit\s+)?99\.1\s*</i)?.[1];
          if (!exhibit) return rows;
          const exhibitUrl = new URL(exhibit, url).href;
          return rows.concat(readPayments(await (await secFetch(exhibitUrl)).text(), "USD", exhibitUrl));
        }));
        for (const result of batch) {
          if (result.status === "fulfilled") secPayments.push(...result.value);
          else sourceError = result.reason;
        }
        if (latestPayments(secPayments).length === LIMIT || Date.now() >= deadline) break;
      }
    } catch (error) {
      sourceError = error;
    }
  }
  const secHistory = latestPayments(secPayments);
  if (!issuer) {
    if (!secHistory.length && sourceError) throw sourceError;
    await storeDividendPayments(ticker, secHistory);
    return secHistory;
  }
  try {
    const response = await fetch(issuer.url, { signal: AbortSignal.timeout(8_000) });
    if (!response.ok) throw new Error(`Issuer HTTP ${response.status}`);
    const issuerHtml = await response.text();
    let issuerPayments = readPayments(issuerHtml, issuer.currency, issuer.url, ticker);
    if (issuer.followDividendReleases) {
      const releaseUrls = [...issuerHtml.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)]
        .filter((match) => /dividend/i.test(plainText(match[2])))
        .map((match) => new URL(match[1], issuer.url).href)
        .filter((url, index, all) => /^https:\/\//i.test(url) && all.indexOf(url) === index)
        .slice(0, 20);
      for (let index = 0; index < releaseUrls.length; index += 4) {
        const releases = await Promise.allSettled(releaseUrls.slice(index, index + 4).map(async (url) => {
          const release = await fetch(url, { signal: AbortSignal.timeout(8_000) });
          return release.ok ? readPayments(await release.text(), issuer.currency, url, ticker) : [];
        }));
        for (const result of releases) if (result.status === "fulfilled") issuerPayments.push(...result.value);
        if (latestPayments(secPayments, issuerPayments).length === LIMIT) break;
      }
    }
    const combined = latestPayments(secPayments, issuerPayments);
    await storeDividendPayments(ticker, combined);
    return combined;
  } catch (error) {
    if (!secHistory.length) throw error;
    await storeDividendPayments(ticker, secHistory);
    return secHistory;
  }
}, ["dividend-payments-v1"], { revalidate: 86_400 });

async function storeDividendPayments(ticker: string, payments: DividendPayment[]) {
  const base = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return;
  const headers = {
    apikey: key,
    ...(key.startsWith("sb_secret_") ? {} : { Authorization: "Bearer " + key }),
    "Content-Type": "application/json",
    Prefer: "resolution=merge-duplicates,return=minimal",
  };
  if (!payments.length) return;
  // The backfill fills missing histories. Keep previously verified rows if
  // a later scrape is incomplete or a source is temporarily unavailable.
  if ((await readStoredDividendPayments(ticker)).length) return;
  const response = await fetch(new URL("/rest/v1/dividend_payment_history?on_conflict=ticker,payment_date,amount,currency", base), {
    method: "POST",
    headers,
    body: JSON.stringify(payments.slice(0, LIMIT).map((row) => ({
      ticker, payment_date: row.date, amount: row.amount, currency: row.currency, source_url: row.source,
    }))),
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error("Could not store dividend payments");
}

export async function readStoredDividendPayments(ticker: string): Promise<DividendPayment[]> {
  const base = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return [];
  const url = new URL("/rest/v1/dividend_payment_history", base);
  url.search = new URLSearchParams({
    select: "payment_date,amount,currency,source_url",
    ticker: "eq." + ticker,
    order: "payment_date.desc",
    limit: String(LIMIT),
  }).toString();
  const response = await fetch(url, {
    headers: { apikey: key, ...(key.startsWith("sb_secret_") ? {} : { Authorization: "Bearer " + key }) },
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error("Could not read dividend payments");
  return (await response.json() as { payment_date: string; amount: number; currency: string; source_url: string }[])
    .map(({ payment_date, amount, currency, source_url }) => ({ date: payment_date, amount, currency, source: source_url }));
}

export async function backfillDividendPayments(offset = 0, limit = 25, timeBudgetMs = 45_000, onlyTickers?: string[]) {
  const directory = await readStoredTickerDirectory();
  const tickers = onlyTickers?.length
    ? directory.map(([ticker]) => ticker).filter((ticker) => onlyTickers.includes(ticker))
    : directory.map(([ticker]) => ticker);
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
      const stored = await readStoredDividendPayments(ticker);
      return stored.length ? stored : readDividendPayments(ticker);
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
