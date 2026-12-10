import { unstable_cache } from "next/cache";
import { displayCompanyName, isCanadianFund } from "@/lib/market";
import { readStoredEtfHoldings, saveStoredEtfHoldings } from "@/lib/stockStore";
import { requestMarketstackEtfHoldings } from "@/lib/marketstack";
import type { EtfFacts, EtfHolding, EtfHoldings, EtfOverview } from "@/lib/etfHoldingsTypes";

const blackRockPages: Partial<Record<string, string>> = {
  XEQT: "https://www.blackrock.com/ca/investors/en/products/309480/ishares-core-equity-etf-portfolio-fund",
  XIC: "https://www.blackrock.com/ca/investors/en/products/239837/ishares-sptsx-capped-composite-index-etf",
  XEF: "https://www.blackrock.com/ca/investors/en/products/251421/ishares-msci-eafe-imi-index-etf",
  XIU: "https://www.blackrock.com/ca/investors/en/products/239832/ishares-sptsx-60-index-etf",
};

const vanguardPages: Partial<Record<string, string>> = {
  VFV: "https://www.vanguard.ca/en/product/etf/equity/9563/vanguard-sp-500-index-etf",
  VUN: "https://www.vanguard.ca/en/product/etf/equity/9557/vanguard-morningstar-u-s-total-market-index-etf",
  VCN: "https://www.vanguard.ca/en/product/etf/equity/9561/vanguard-ftse-canada-all-cap-index-etf",
  VEQT: "https://www.vanguard.ca/en/product/etf/asset-allocation/9692/vanguard-all-equity-etf-portfolio",
};

const usVanguardFunds = new Set(["VEA", "VUG", "VXUS", "VGT"]);
const iSharesUsPages: Partial<Record<string, string>> = {
  IVV: "https://www.ishares.com/us/products/239726/ishares-core-s-p-500-etf",
  SGOV: "https://www.ishares.com/us/products/314116/ishares-0-3-month-treasury-bond-etf",
};
const bmoFunds = new Set(["ZSP", "ZCN"]);
const spdrPortfolioPage = "https://www.ssga.com/us/en/intermediary/etfs/state-street-spdr-portfolio-sp-500-etf-spym";
const goldTrustPage = "https://www.spdrgoldshares.com/usa/gld/";
const noFacts: EtfFacts = { assets: null, expenseRatio: null };

const SPYPAGE = "https://www.ssga.com/us/en/intermediary/etfs/spdr-sp-500-etf-trust-spy";
const QQQPAGE = "https://www.invesco.com/qqq-etf/en/about.html";
const QQQHOLDINGS = "https://dng-api.invesco.com/cache/v1/accounts/en_US/shareclasses/QQQ/holdings/fund?idType=ticker&productType=ETF";

const namesToSymbols: Readonly<Record<string, string>> = {
  "APPLE INC": "AAPL",
  "NVIDIA CORP": "NVDA",
  "MICROSOFT CORP": "MSFT",
  "AMAZON.COM INC": "AMZN",
  "ALPHABET INC CL A": "GOOGL",
  "ALPHABET INC CL C": "GOOG",
  "BROADCOM INC": "AVGO",
  "META PLATFORMS INC": "META",
  "META PLATFORMS INC CLASS A": "META",
  "ELI LILLY & CO": "LLY",
  "TESLA INC": "TSLA",
  "BERKSHIRE HATHAWAY INC CL B": "BRK.B",
  "ROYAL BANK OF CANADA": "RY",
  "THE TORONTO-DOMINION BANK": "TD",
  "SHOPIFY INC": "SHOP",
  "ENBRIDGE INC": "ENB",
  "CANADIAN PACIFIC KANSAS CITY LTD": "CP",
  "BANK OF MONTREAL": "BMO",
  "THE BANK OF NOVA SCOTIA": "BNS",
  "CANADIAN IMPERIAL BANK OF COMMERCE": "CM",
};

const isinToSymbol: Readonly<Record<string, string>> = {
  US0378331005: "AAPL", US67066G1040: "NVDA", US5949181045: "MSFT", US0231351067: "AMZN",
  US02079K3059: "GOOGL", US02079K1079: "GOOG", US11135F1012: "AVGO", US30303M1027: "META",
  US5324571083: "LLY", US88160R1014: "TSLA", US0846707026: "BRK.B",
};

function asIsoDate(text?: string) {
  if (!text) return null;
  const date = new Date(text + (/^\d{4}-\d{2}-\d{2}$/.test(text) ? "T00:00:00Z" : " UTC"));
  if (!Number.isFinite(date.getTime()) || date.getTime() > Date.now()) return null;
  return date.toISOString().slice(0, 10);
}

function cleanHtml(text: string) {
  return text.replace(/<[^>]*>/g, "").replace(/&amp;|&#38;/gi, "&")
    .replace(/&#43;/g, "&").replace(/&nbsp;|&#160;/gi, " ").replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, " ").trim();
}

function assets(value: string | undefined, currency: "CAD" | "USD", source: string): EtfFacts["assets"] {
  const match = value?.trim().match(/^(?:CAD|USD)?\s*\$?\s*([\d,]+(?:\.\d+)?)\s*(T|B|M|tn|bn|mn)?$/i);
  const scale = { t: 1e12, tn: 1e12, b: 1e9, bn: 1e9, m: 1e6, mn: 1e6 };
  if (!match) return null;
  const unit = match[2]?.toLowerCase() as keyof typeof scale | undefined;
  const amount = Number(match[1].replaceAll(",", "")) * (unit ? scale[unit] : 1);
  return Number.isFinite(amount) && amount > 0 ? { amount, currency, source } : null;
}

function expenseRatio(value: string | undefined, source: string, label: string): EtfFacts["expenseRatio"] {
  const match = value?.trim().match(/^(\d+(?:\.\d+)?)\s*%?$/);
  const percent = match ? Number(match[1]) : NaN;
  return Number.isFinite(percent) && percent <= 100 ? { percent, source, label } : null;
}

function issuerTableFacts(html: string, vanguard: boolean): EtfFacts {
  if (vanguard) {
    const totalAssets = html.match(/data-cy="fund-fact-tooltip-totalAssets"[^>]*>([\s\S]*?)<\/button>/i)?.[1];
    const mer = html.match(/data-cy="fund-fact-tooltip-mer"[^>]*>([\s\S]*?)<\/button>/i)?.[1];
    return {
      assets: assets(totalAssets && cleanHtml(totalAssets), "CAD", "Vanguard"),
      expenseRatio: expenseRatio(mer && cleanHtml(mer), "Vanguard", "Management expense ratio (MER)"),
    };
  }

  const fundAssets = html.match(/Assets Under Management\s*<\/div>\s*<div class="data">([^<]*)/i)?.[1];
  const fee = html.match(/<div class="label">\s*Gross Expense Ratio[\s\S]{0,1400}?<div class="data">([^<]*)/i)?.[1];
  return { assets: assets(fundAssets, "USD", "State Street"), expenseRatio: expenseRatio(fee, "State Street", "Gross expense ratio") };
}

function holding(name: string, symbol: string | null, weight: number): EtfHolding | null {
  if (!name || !Number.isFinite(weight) || weight <= 0) return null;
  return { name: symbol ? displayCompanyName(symbol, name) : name, symbol, weight };
}

function pack(rows: Array<EtfHolding | null>, asOf: string | null, source: string, sourceLabel: string): EtfHoldings | null {
  const holdings = rows.filter((row): row is EtfHolding => row !== null)
    .sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0)).slice(0, 10);
  return asOf && holdings.length ? { holdings, asOf, source, sourceLabel } : null;
}

async function issuerFetch(url: string) {
  // The parsed response is cached below so the full issuer pages are never sent to browsers.
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(7_000) });
  if (!response.ok) throw new Error("ETF issuer returned HTTP " + response.status);
  return response;
}

function symbolForIssuerName(name: string) {
  return namesToSymbols[name.toUpperCase()] ?? null;
}

async function issuerTable(url: string, vanguard: boolean) {
  const html = await (await issuerFetch(url)).text();
  const anchor = vanguard ? /<h5\b[^>]*>Top 10 Holdings<\/h5>/i : /<h2\b[^>]*>\s*Top Holdings\b/i;
  const area = html.split(anchor)[1];
  const facts = issuerTableFacts(html, vanguard);
  if (!area) return { data: null, facts };
  const table = area.match(/<table\b[^>]*>[\s\S]*?<\/table>/i);
  const tbody = table?.[0].match(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i)?.[1];
  if (!table || !tbody) return { data: null, facts };
  const heading = cleanHtml(area.slice(0, table.index));
  const date = /\bas (?:at|of) ([a-z]{3,9} \d{1,2},? \d{4})/i.exec(heading)?.[1];
  const rows = [...tbody.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(([, row]) => {
    const cells = [...row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(([, cell]) => cleanHtml(cell));
    const [name] = cells;
    const weight = cells[vanguard ? 1 : 2];
    return name && weight?.endsWith("%") ? holding(name, symbolForIssuerName(name), Number.parseFloat(weight)) : null;
  });
  return { data: pack(rows, asIsoDate(date), url, vanguard ? "Vanguard" : "State Street"), facts };
}

async function blackRockHoldings(pageUrl: string) {
  const url = new URL(pageUrl);
  // XEQT uses the generic fund path for its top-holdings feed.
  url.pathname = url.pathname.replace(/(\/309480)\/[^/]+$/, "$1/fund") + "/1464253357814.ajax";
  url.search = "tab=top&fileType=json";
  const [page, holdings] = await Promise.all([
    issuerFetch(pageUrl).then(response => response.text()),
    issuerFetch(url.href).then(response => response.json() as Promise<{
      aaData?: Array<[string, string, string, unknown, { raw?: number }]>;
    }>).catch(() => null),
  ]);
  const tab = page.split('id="topHoldingsTab"')[1]?.slice(0, 2500);
  const date = tab?.match(/\bas of ([a-z]{3,9} \d{1,2},? \d{4})/i)?.[1];
  const fundAssets = page.match(/>\s*Net Assets\s*<div class="as-of-date">[^<]*<\/div>\s*<\/div>\s*<div class="data">([^<]*)/i)?.[1];
  const mer = page.match(/class="[^"]*fee-code-mer[^"]*">[\s\S]{0,1800}?<td class="data">([^<]*)/i)?.[1];
  const facts = {
    assets: assets(fundAssets, "CAD", "BlackRock"),
    expenseRatio: expenseRatio(mer, "BlackRock", "Management expense ratio (MER)"),
  };
  const rows = (holdings?.aaData ?? []).map(([symbol, name, sector, , weight]) =>
    holding(cleanHtml(name), sector === "Cash and/or Derivatives" ? null : symbol || null, weight?.raw ?? NaN),
  );
  return { data: pack(rows, asIsoDate(date), pageUrl, "BlackRock"), facts };
}

async function invescoHoldings() {
  const payload = await (await issuerFetch(QQQHOLDINGS)).json() as {
    cusip?: string;
    effectiveDate?: string;
    holdings?: Array<{ ticker?: string; issuerName?: string; percentageOfTotalNetAssets?: number }>;
  };
  const rows = (payload.cusip === "QQQ" ? payload.holdings ?? [] : []).map(row =>
    holding(row.issuerName?.trim() ?? "", row.ticker?.trim() || null, row.percentageOfTotalNetAssets ?? NaN),
  );
  return { data: pack(rows, asIsoDate(payload.effectiveDate), QQQPAGE, "Invesco"),
    facts: { assets: null, expenseRatio: null } };
}

const SCHD_RESEARCH = "https://www.schwab.wallst.com/Prospect/Research/etfs/portfolio.asp?symbol=SCHD";

async function schwabHoldings() {
  const page = await (await issuerFetch(SCHD_RESEARCH)).text();
  const section = page.split('<div moduleName="PortfolioDetails"')[1]?.split("</table>")[0] ?? "";
  const date = section.match(/Portfolio Details data as of (\d{2})\/(\d{2})\/(\d{4})/);
  const rows = [...section.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(([, row]) => {
    const symbol = row.match(/class="wsodcompany">([A-Z0-9.-]+)<\/a>/i)?.[1];
    const name = row.match(/class="description">([^<]+)<\/td>/i)?.[1];
    const weight = row.match(/tsRaw="([\d.]+)" class="data percentAssets center"/i)?.[1];
    return symbol && name ? holding(cleanHtml(name), symbol, Number(weight)) : null;
  });
  return {
    data: pack(rows, date ? asIsoDate(date[3] + "-" + date[1] + "-" + date[2]) : null, SCHD_RESEARCH, "Schwab Research"),
    facts: { assets: null, expenseRatio: null },
  };
}

function datedIssuerHoldings(rows: Array<EtfHolding | null>, date: string | null, source: string, label: string) {
  return { data: pack(rows, date, source, label), facts: noFacts };
}

function issuerDate(value: string | undefined) {
  const date = value?.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return asIsoDate(date ? date[3] + "-" + date[1] + "-" + date[2] : value);
}

async function usVanguardHoldings(ticker: string) {
  const page = "https://investor.vanguard.com/investment-products/etfs/profile/" + ticker.toLowerCase();
  const url = "https://investor.vanguard.com/irr/funds/profile/" + ticker + "-AdditionalFundData";
  const payload = await (await issuerFetch(url)).json() as {
    holdingDetails?: {
      asOfDate?: string;
      equityHoldings?: Array<{ securityLongDescription: string; ticker?: string; marketValuePercentage: string }>;
    };
  };
  const details = payload.holdingDetails;
  const rows = (details?.equityHoldings ?? []).map(row =>
    holding(row.securityLongDescription, row.ticker?.trim() || null, Number.parseFloat(row.marketValuePercentage)));
  return datedIssuerHoldings(rows, issuerDate(details?.asOfDate), page, "Vanguard");
}

function csvCells(line: string) {
  return [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,"]*))/g)]
    .map(([, quoted, plain]) => (quoted?.replaceAll('""', '"') ?? plain).trim());
}

async function iSharesUsHoldings(page: string) {
  const csv = await (await issuerFetch(page + "/latest-holdings.csv")).text();
  const lines = csv.replace(/^\uFEFF/, "").split(/\r?\n/);
  const asOf = lines.map(csvCells).find(cells => cells[0] === "Fund Holdings as of")?.[1];
  const headerIndex = lines.findIndex(line => /^(?:Ticker,)?Name,/.test(line));
  if (headerIndex < 0) return datedIssuerHoldings([], null, page, "iShares");
  const header = csvCells(lines[headerIndex]);
  const nameIndex = header.indexOf("Name");
  const weightIndex = header.findIndex(column => column === "Weight (%)" || column === "Market Weight");
  const symbolIndex = header.indexOf("Ticker");
  const maturityIndex = header.indexOf("Maturity");
  const rows = lines.slice(headerIndex + 1).map(line => {
    const cells = csvCells(line);
    const name = cells[nameIndex] ?? "";
    const maturity = cells[maturityIndex];
    return holding(maturity && maturity !== "-" ? name + " · " + maturity : name,
      cells[symbolIndex] || null, Number.parseFloat(cells[weightIndex]));
  });
  return datedIssuerHoldings(rows, issuerDate(asOf), page, "iShares");
}

async function bmoHoldings(ticker: string) {
  const { readSheet } = await import("read-excel-file/node");
  const date = new Date();
  // The issuer publishes date-stamped workbooks, with gaps for weekends and holidays.
  for (let attempt = 0; attempt < 7; attempt++, date.setUTCDate(date.getUTCDate() - 1)) {
    if (date.getUTCDay() === 0 || date.getUTCDay() === 6) continue;
    const iso = date.toISOString().slice(0, 10);
    const url = "https://df.bmogam.com/assets/static/reports/etf-funds-holdings/Holdings_Extract_en_US_"
      + ticker + "_" + iso.replaceAll("-", "") + ".xlsx";
    const response = await issuerFetch(url).catch(() => null);
    if (!response) continue;
    const workbook = Buffer.from(await response.arrayBuffer());
    if (workbook.subarray(0, 2).toString() !== "PK") continue;
    const [header, ...data] = await readSheet(workbook);
    const weightIndex = header.indexOf("Weight (%)");
    const nameIndex = header.indexOf("Name");
    const isinIndex = header.indexOf("ISIN");
    const rows = data.map(row => {
      const name = String(row[nameIndex] ?? "");
      const symbol = isinToSymbol[String(row[isinIndex])] ?? symbolForIssuerName(name.replace(/[.,]+$/, ""));
      return holding(name, symbol, Number(row[weightIndex]));
    });
    const result = datedIssuerHoldings(rows, iso, url, "BMO");
    if (result.data) return result;
  }
  throw new Error("BMO did not publish a readable holdings workbook");
}

async function goldTrustHoldings() {
  const { readSheet } = await import("read-excel-file/node");
  const url = "https://api.spdrgoldshares.com/api/v1/historical-archive?product=gld&exchange=NYSE&lang=en";
  const response = await issuerFetch(url);
  const [columns, ...rows] = await readSheet(Buffer.from(await response.arrayBuffer()), 2);
  const ouncesIndex = columns.indexOf("Total Ounces of Gold in the Trust");
  const latest = rows.findLast(row => typeof row[ouncesIndex] === "number" && typeof row[0] === "string");
  const asOf = asIsoDate(typeof latest?.[0] === "string" ? latest[0] : undefined);
  if (!latest || !asOf) throw new Error("SPDR Gold Trust did not publish dated gold holdings");
  return {
    data: {
      asOf, source: goldTrustPage, sourceLabel: "SPDR Gold Shares",
      holdings: [{ name: "Physical gold bullion", symbol: null, weight: null, ounces: Number(latest[ouncesIndex]) }],
    },
    facts: noFacts,
  };
}

async function loadIssuerHoldings(ticker: string) {
  const blackRock = blackRockPages[ticker];
  const vanguard = vanguardPages[ticker];
  const usIshares = iSharesUsPages[ticker];
  if (usIshares) return iSharesUsHoldings(usIshares);
  if (usVanguardFunds.has(ticker)) return usVanguardHoldings(ticker);
  if (bmoFunds.has(ticker)) return bmoHoldings(ticker);
  if (ticker === "GLD") return goldTrustHoldings();
  const overview = blackRock ? await blackRockHoldings(blackRock)
    : vanguard ? await issuerTable(vanguard, true)
      : ticker === "QQQ" ? await invescoHoldings()
        : ticker === "SCHD" ? await schwabHoldings()
          : await issuerTable(ticker === "SPYM" ? spdrPortfolioPage : SPYPAGE, false);
  if (!overview.data && !overview.facts.assets && !overview.facts.expenseRatio) throw new Error("ETF issuer data unavailable");
  return overview;
}

const issuerHoldings = unstable_cache(loadIssuerHoldings, ["etf-issuer-overview-v3"], { revalidate: 86_400 });

const marketstackHoldings = unstable_cache(async (ticker: string) => {
  const report = await requestMarketstackEtfHoldings(ticker);
  if (!report) return null;
  const { attributes, holdings } = report;
  const rows = (holdings ?? []).map(({ investment_security: entry }) => {
    if (!entry?.name) return null;
    const name = cleanHtml(entry.name);
    const symbol = (entry.isin && isinToSymbol[entry.isin]) || symbolForIssuerName(name);
    return holding(name, symbol, Number(entry.percent_value));
  });
  return pack(rows, asIsoDate(attributes?.end_report_period ?? attributes?.date_report_period),
    "https://blog.apilayer.com/introducing-marketstack-v2-api/#etf-holdings", "Marketstack");
}, ["etf-reported-holdings-v1"], { revalidate: 604_800 });

const rankedFacts = unstable_cache(async (canadian: boolean) => {
  const url = canadian ? "https://www.cfraresearch.com/solutions/etf-data-and-analytics/canada-listed-etfs/"
    : "https://www.reviewetf.com/largest-etfs";
  const html = await (await issuerFetch(url)).text();
  const result: Record<string, EtfFacts> = {};
  for (const [, row] of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(([, cell]) => cleanHtml(cell));
    const ticker = cells[1];
    if (!ticker || !/^[A-Z][A-Z0-9.-]{0,12}$/.test(ticker)) continue;
    const netAssets = assets(cells[canadian ? 3 : 5], canadian ? "CAD" : "USD", canadian ? "CFRA" : "ReviewETF");
    if (netAssets) result[ticker] = {
      assets: netAssets,
      expenseRatio: canadian ? null : expenseRatio(cells[4], "ReviewETF", "Expense ratio"),
    };
  }
  if (!Object.keys(result).length) throw new Error("ETF rankings could not be read");
  return result;
}, ["etf-ranked-facts-v1"], { revalidate: 86_400 });

// BMO ETF Facts, CAD units. These are published MERs, including fund expenses.
const bmoMer: Partial<Record<string, number>> = { ZSP: 0.09, ZCN: 0.06 };

function startIssuerOverview(ticker: string, refresh = false) {
  const supported = blackRockPages[ticker] || vanguardPages[ticker] || iSharesUsPages[ticker]
    || usVanguardFunds.has(ticker) || bmoFunds.has(ticker) || ["SPY", "SPYM", "QQQ", "SCHD", "GLD"].includes(ticker);
  const load = refresh ? loadIssuerHoldings : issuerHoldings;
  return supported ? load(ticker).catch(() => null) : Promise.resolve(null);
}

async function fetchEtfHoldings(ticker: string, issuer: ReturnType<typeof startIssuerOverview>) {
  return (await issuer)?.data ?? await marketstackHoldings(ticker);
}

export function startEtfOverview(ticker: string) {
  const issuer = startIssuerOverview(ticker);
  const holdings = readStoredEtfHoldings(ticker).catch(() => null).then(async saved => {
    if (saved) return { data: saved, holdingsError: false };
    try {
      const data = await fetchEtfHoldings(ticker, issuer);
      if (data) await saveStoredEtfHoldings(ticker, data).catch(() => undefined);
      return { data, holdingsError: false };
    } catch {
      return { data: null, holdingsError: true };
    }
  });

  const facts = issuer.then(async overview => {
    const direct = overview?.facts;
    if (direct?.assets && direct.expenseRatio) return direct;
    const fallback = await rankedFacts(isCanadianFund(ticker)).then(rows => rows[ticker] ?? null).catch(() => null);
    const mer = bmoMer[ticker];
    return {
      assets: direct?.assets ?? fallback?.assets ?? null,
      expenseRatio: direct?.expenseRatio ?? fallback?.expenseRatio
        ?? (mer === undefined ? null : { percent: mer, source: "BMO ETF Facts", label: "Management expense ratio (MER)" }),
    };
  });
  return { holdings, facts };
}

export async function refreshEtfHoldings(ticker: string) {
  try {
    const data = await fetchEtfHoldings(ticker, startIssuerOverview(ticker, true));
    if (data) await saveStoredEtfHoldings(ticker, data);
    return { ticker, asOf: data?.asOf ?? null, holdingsError: false };
  } catch (error) {
    console.error("ETF holdings refresh failed for " + ticker, error);
    return { ticker, asOf: null, holdingsError: true };
  }
}

export async function readEtfOverview(ticker: string): Promise<EtfOverview> {
  const overview = startEtfOverview(ticker);
  const [holdings, facts] = await Promise.all([overview.holdings, overview.facts]);
  return { ...holdings, facts };
}
