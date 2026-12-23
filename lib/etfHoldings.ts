import holdingSnapshots from "@/data/etf-overview-snapshots.json";
import { unstable_cache } from "next/cache";
import { displayCompanyName, isCanadianFund } from "@/lib/market";
import { readStoredEtfHoldings, saveStoredEtfHoldings } from "@/lib/stockStore";
import { requestMarketstackEtfHoldings } from "@/lib/marketstack";
import type { EtfAllocation, EtfExposure, EtfFacts, EtfHolding, EtfHoldings, EtfOverview } from "@/lib/etfHoldingsTypes";
import identifiers from "@/lib/thirteenF/identifiers.json";

const cusipToTicker: Readonly<Record<string, string>> = identifiers.map;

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

const usVanguardFunds = new Set(["VEA", "VUG", "VXUS", "VGT", "VOO", "VTI", "VTV", "BND"]);
const iSharesUsPages: Partial<Record<string, string>> = {
  AGG: "https://www.ishares.com/us/products/239458/ishares-core-total-us-bond-market-etf",
  IEFA: "https://www.ishares.com/us/products/244049/ishares-core-msci-eafe-etf",
  IEMG: "https://www.ishares.com/us/products/244050/ishares-core-msci-emerging-markets-etf",
  IJH: "https://www.ishares.com/us/products/239763/ishares-core-sp-midcap-etf",
  IVV: "https://www.ishares.com/us/products/239726/ishares-core-s-p-500-etf",
  IWF: "https://www.ishares.com/us/products/239706/ishares-russell-1000-growth-etf",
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
  "TORONTO-DOMINION BANK/THE": "TD",
  "SHOPIFY INC": "SHOP",
  "ENBRIDGE INC": "ENB",
  "CANADIAN PACIFIC KANSAS CITY LTD": "CP",
  "BANK OF MONTREAL": "BMO",
  "THE BANK OF NOVA SCOTIA": "BNS",
  "BANK OF NOVA SCOTIA/THE": "BNS",
  "CANADIAN NATURAL RESOURCES LTD": "CNQ",
  "SUNCOR ENERGY INC": "SU",
  "AGNICO EAGLE MINES LTD": "AEM",
  "ALPHABET INC CLASS A": "GOOGL",
  "ALPHABET INC CLASS C": "GOOG",
  "CANADIAN IMPERIAL BANK OF COMMERCE": "CM",
  "CISCO SYSTEMS INC": "CSCO",
  "CROWDSTRIKE HOLDINGS INC": "CRWD",
  "CROWDSTRIKE HOLDINGS INC CLASS A": "CRWD",
  "CROWDSTRIKE HOLDINGS INC CL A": "CRWD",
  "PALO ALTO NETWORKS INC": "PANW",
  "CLOUDFLARE INC": "NET",
  "CLOUDFLARE INC CLASS A": "NET",
  "CLOUDFLARE INC CL A": "NET",
  "ZSCALER INC": "ZS",
  "CYBERARK SOFTWARE LTD": "CYBR",
  "LEIDOS HOLDINGS INC": "LDOS",
  "FORTINET INC": "FTNT",
};

// The CIBR filing specifies the U.S. ADR even when the provider omits that qualifier.
const cibrAliases: Readonly<Record<string, string>> = {
  "INFOSYS LTD": "INFY",
  "INFOSYS LIMITED": "INFY",
  "INFOSYS LTD ADR": "INFY",
  "INFOSYS LIMITED ADR": "INFY",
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

function symbolForIssuerName(name: string, ticker?: string) {
  const key = name.toUpperCase().replace(/[(),]/g, " ").replace(/\.(?=\s|$)/g, "").replace(/\s+/g, " ").trim();
  const alphabetClass = /^ALPHABET(?: INC)? (?:CL|CLASS) ([AC])$/.exec(key)?.[1];
  if (alphabetClass) return alphabetClass === "A" ? "GOOGL" : "GOOG";
  return namesToSymbols[key] ?? (ticker === "CIBR" ? cibrAliases[key] : undefined) ?? null;
}

const reportedSnapshots: Readonly<Partial<Record<string, { data: EtfHoldings | null }>>> = holdingSnapshots;
const isUnclassifiedAlphabet = (row: EtfHolding) => !row.symbol && /^Alphabet Inc\.?$/i.test(row.name.trim());
const isAlphabetClass = (row: EtfHolding) => row.symbol === "GOOG" || row.symbol === "GOOGL";

function fillReportedSymbols(data: EtfHoldings | null, ticker: string): EtfHoldings | null {
  if (!data || data.holdings.every(row => row.symbol || row.ounces !== undefined)) return data;
  return {
    ...data,
    holdings: data.holdings.map(row => {
      if (row.symbol || row.ounces !== undefined) return row;
      const reference = reportedSnapshots[ticker]?.data;
      if (isUnclassifiedAlphabet(row) && reference?.asOf === data.asOf && reference.source === data.source) {
        const match = reference.holdings.find(candidate => isAlphabetClass(candidate) && candidate.weight === row.weight);
        if (match) return { ...row, name: match.name, symbol: match.symbol };
      }
      // This Canadian fund holds the Taiwan-listed ordinary shares, not the U.S. ADR.
      if (ticker === "VEQT" && row.name === "Taiwan Semiconductor Manufacturing Co Ltd") {
        return { ...row, symbol: "2330" };
      }
      const symbol = symbolForIssuerName(row.name, ticker);
      return symbol ? { ...row, symbol, name: displayCompanyName(symbol, row.name) } : row;
    }),
  };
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

async function schwabHoldings(ticker: string) {
  const source = "https://www.schwab.wallst.com/Prospect/Research/etfs/portfolio.asp?symbol=" + encodeURIComponent(ticker);
  const page = await (await issuerFetch(source)).text();
  if (page.match(/<span class=['"]ticker['"]>([^<]+)<\/span>/i)?.[1].toUpperCase() !== ticker) {
    throw new Error("Unexpected ETF in Schwab holdings response");
  }
  const section = page.split('<div moduleName="PortfolioDetails"')[1]?.split("</table>")[0] ?? "";
  const date = section.match(/Portfolio Details data as of (\d{2})\/(\d{2})\/(\d{4})/);
  const rows = [...section.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(([, row]) => {
    const symbol = row.match(/class="wsodcompany">([A-Z0-9.-]+)<\/a>/i)?.[1];
    const name = row.match(/class="description">([^<]+)<\/td>/i)?.[1];
    const weight = row.match(/tsRaw="([\d.]+)" class="data percentAssets center"/i)?.[1];
    return symbol && name ? holding(cleanHtml(name), symbol, Number(weight)) : null;
  });
  return {
    data: pack(rows, date ? asIsoDate(date[3] + "-" + date[1] + "-" + date[2]) : null, source, "Schwab Research"),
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
  type VanguardHolding = {
    securityLongDescription: string; ticker?: string; marketValuePercentage: string; maturityDate?: string;
  };
  const payload = await (await issuerFetch(url)).json() as {
    holdingDetails?: {
      asOfDate?: string;
      equityHoldings?: VanguardHolding[];
      fixedIncomeHoldings?: VanguardHolding[];
    };
  };
  const details = payload.holdingDetails;
  const equities = (details?.equityHoldings ?? []).map(row =>
    holding(row.securityLongDescription, row.ticker?.trim() || null, Number.parseFloat(row.marketValuePercentage)));
  const bonds = (details?.fixedIncomeHoldings ?? []).map(row =>
    holding(row.maturityDate ? row.securityLongDescription + " · " + row.maturityDate : row.securityLongDescription,
      null, Number.parseFloat(row.marketValuePercentage)));
  return datedIssuerHoldings([...equities, ...bonds], issuerDate(details?.asOfDate), page, "Vanguard");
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

const roundhillPage = "https://www.roundhillinvestments.com/etf/dram/";

async function roundhillDramHoldings() {
  const today = new Date();
  const dates = Array.from({ length: 7 }, (_, offset) => {
    const day = new Date(today.getTime() - offset * 86_400_000);
    return day.toISOString().slice(0, 10);
  }).filter(day => ![0, 6].includes(new Date(day).getUTCDay()));
  const reports = await Promise.all(dates.map(async day => {
    const [year, month, date] = day.split("-");
    const filename = "FilepointRoundhill.40RU.RU_Holdings_" + month + date + year + ".csv";
    const source = "https://roundhillinvestments.com/assets/data/" + filename;
    try {
      const csv = await (await fetch(source, {
        cache: "no-store", signal: AbortSignal.timeout(5_000), headers: { "User-Agent": "Mozilla/5.0" },
      })).text();
      const [header, ...lines] = csv.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
      if (!header?.startsWith("Date,Account,StockTicker,CUSIP,SecurityName,")) return null;
      const entries = lines.map(csvCells).filter(row => row[1] === "DRAM");
      const asOf = issuerDate(entries[0]?.[0]);
      if (!asOf) return null;
      // Swaps, collateral and outright shares are published as separate positions.
      const snapshot = pack(entries.filter(row => row[0] === entries[0][0]).map(row =>
        holding(row[4], /^TRS$/.test(row[2]?.split(" ")[1] ?? "") ? null : row[2] || null, Number.parseFloat(row[8])),
      ), asOf, roundhillPage, "Roundhill Investments");
      return snapshot ? {
        data: { ...snapshot, grossWeights: true },
        assets: assets(entries[0][9], "USD", "Roundhill Investments"),
      } : null;
    } catch {
      return null;
    }
  }));
  const latest = reports.filter(report => report !== null).sort((a, b) => b.data.asOf.localeCompare(a.data.asOf))[0];
  if (!latest) throw new Error("Roundhill DRAM holdings unavailable");
  return {
    data: latest.data,
    facts: {
      assets: latest.assets,
      expenseRatio: expenseRatio("0.65%", "Roundhill Investments", "Gross expense ratio"),
    },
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
  if (ticker === "DRAM") return roundhillDramHoldings();
  if (ticker === "CIBR") {
    const source = "https://www.ftportfolios.com/Retail/Etf/EtfHoldings.aspx?Print=Y&Ticker=CIBR";
    const html = await (await issuerFetch(source)).text();
    const date = /Holdings of the Fund as of (\d{2}\/\d{2}\/\d{4})/.exec(html)?.[1];
    const rows = tableRows(html).flatMap(([name, symbol, cusip, , , , weight]) =>
      /^[A-Z0-9*@#]{9}$/.test(cusip ?? "") && /^[A-Z0-9][A-Z0-9.-]*$/.test(symbol ?? "") && weight?.endsWith("%")
        ? [holding(name, symbol, Number.parseFloat(weight))] : []);
    return { data: pack(rows, issuerDate(date), source, "First Trust"), facts: noFacts };
  }
  const overview = blackRock ? await blackRockHoldings(blackRock)
    : vanguard ? await issuerTable(vanguard, true)
      : ticker === "QQQ" ? await invescoHoldings()
        : ticker === "SCHD" || ticker === "SPMO" ? await schwabHoldings(ticker)
          : await issuerTable(ticker === "SPYM" ? spdrPortfolioPage : SPYPAGE, false);
  if (!overview.data && !overview.facts.assets && !overview.facts.expenseRatio) throw new Error("ETF issuer data unavailable");
  return overview;
}

const issuerHoldings = unstable_cache(async (ticker: string) => {
  const result = await loadIssuerHoldings(ticker);
  const data = fillReportedSymbols(result.data, ticker);
  const underlying = vanguardUnderlying[ticker];
  if (!data || !underlying || !data.holdings.some(isUnclassifiedAlphabet)) return { ...result, data };

  // The Canadian wrapper reports the underlying portfolio but omits share classes.
  const reference = (await usVanguardHoldings(underlying).catch(() => null))?.data;
  if (reference?.asOf !== data.asOf) return { ...result, data };
  const holdings = data.holdings.map(row => {
    if (!isUnclassifiedAlphabet(row) || row.weight == null) return row;
    const matches = reference.holdings.filter(candidate => isAlphabetClass(candidate)
      && candidate.weight != null && Math.abs(candidate.weight - row.weight!) <= 0.005);
    return matches.length === 1 ? { ...row, name: matches[0].name, symbol: matches[0].symbol } : row;
  });
  return { ...result, data: { ...data, holdings } };
}, ["etf-issuer-overview-v4"], { revalidate: 86_400 });

const marketstackHoldings = unstable_cache(async (ticker: string) => {
  const report = await requestMarketstackEtfHoldings(ticker);
  if (!report) return null;
  const { attributes, holdings } = report;
  const rows = (holdings ?? []).map(({ investment_security: entry }) => {
    if (!entry?.name) return null;
    const name = cleanHtml(entry.name);
    const isin = entry.isin?.trim().toUpperCase() ?? "";
    const symbol = isinToSymbol[isin] ?? (/^US[A-Z0-9]{9}\d$/.test(isin) ? cusipToTicker[isin.slice(2, 11)] : undefined)
      ?? symbolForIssuerName(name, ticker);
    return holding(name, symbol, Number(entry.percent_value));
  });
  return pack(rows, asIsoDate(attributes?.end_report_period ?? attributes?.date_report_period),
    "https://blog.apilayer.com/introducing-marketstack-v2-api/#etf-holdings", "Marketstack");
}, ["etf-reported-holdings-v2"], { revalidate: 604_800 });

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
    || usVanguardFunds.has(ticker) || bmoFunds.has(ticker) || ["SPY", "SPYM", "QQQ", "SCHD", "SPMO", "GLD", "DRAM", "CIBR"].includes(ticker);
  const load = refresh ? loadIssuerHoldings : issuerHoldings;
  return supported ? load(ticker).catch(() => null) : Promise.resolve(null);
}

async function fetchEtfHoldings(ticker: string, issuer: ReturnType<typeof startIssuerOverview>) {
  return (await issuer)?.data ?? await marketstackHoldings(ticker);
}

export function startEtfOverview(ticker: string) {
  const issuer = startIssuerOverview(ticker);
  const holdings = readStoredEtfHoldings(ticker).catch(() => null).then(async stored => {
    const saved = fillReportedSymbols(stored, ticker);
    if (saved && (ticker === "CIBR" || (vanguardUnderlying[ticker] && saved.holdings.some(isUnclassifiedAlphabet)))) {
      const direct = (await issuer)?.data;
      if (direct && (direct.asOf > saved.asOf || (direct.asOf === saved.asOf
        && (saved.sourceLabel !== direct.sourceLabel
          || direct.holdings.filter(isUnclassifiedAlphabet).length < saved.holdings.filter(isUnclassifiedAlphabet).length)))) {
        await saveStoredEtfHoldings(ticker, direct).catch(() => undefined);
        return { data: direct, holdingsError: false };
      }
    }
    if (saved && (ticker !== "DRAM" || saved.grossWeights)) return { data: saved, holdingsError: false };
    try {
      const data = await fetchEtfHoldings(ticker, issuer);
      if (data) await saveStoredEtfHoldings(ticker, data).catch(() => undefined);
      return { data: fillReportedSymbols(data, ticker) ?? saved, holdingsError: false };
    } catch {
      return { data: saved, holdingsError: !saved };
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

type EtfAllocations = Omit<EtfExposure, "factors">;

function allocation(rows: EtfAllocation["rows"], asOf: string | null, source: string, sourceLabel: string): EtfAllocation | undefined {
  const valid = rows.filter(({ label, weight }) => label && Number.isFinite(weight) && weight > 0 && weight <= 100);
  if (!valid.length) return undefined;
  return { rows: valid.sort((a, b) => b.weight - a.weight), asOf, source, sourceLabel };
}

function tableRows(html: string) {
  return [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(([, row]) =>
    [...row.matchAll(/<(?:td|th)\b[^>]*>([\s\S]*?)<\/(?:td|th)>/gi)].map(([, cell]) => cleanHtml(cell)));
}

function tableAllocation(html: string, column: number, source: string, sourceLabel: string) {
  return allocation(tableRows(html).flatMap(cells => cells[column]?.endsWith("%")
    ? [{ label: cells[0], weight: Number.parseFloat(cells[column]) }] : []),
    asIsoDate(cleanHtml(html).match(/\bas (?:at|of) ([a-z]{3,9} \d{1,2},? \d{4})/i)?.[1]), source, sourceLabel);
}

function iSharesAllocation(page: string, variable: string, source: string) {
  const table = new RegExp("\\b" + variable + "DataTable\\s*=\\s*\\[([\\s\\S]*?)\\];").exec(page);
  if (!table) return undefined;
  const rows = [...table[1].matchAll(/"name"\s*:\s*"([^"]+)"\s*,\s*"value"\s*:\s*"([\d.]+)"/g)]
    .map(([, label, weight]) => ({ label: cleanHtml(label), weight: Number(weight) }));
  const date = page.slice(table.index + table[0].length).match(/class="component-date-list"[^>]*>\s*as of ([a-z]{3,9} \d{1,2},? \d{4})/i)?.[1];
  return allocation(rows, asIsoDate(date), source, "iShares");
}

function vanguardExposures(html: string, source: string) {
  const section = (name: string) => new RegExp("<" + name + "\\b[^>]*>([\\s\\S]*?)</" + name + ">").exec(html)?.[1] ?? "";
  const country = tableAllocation(section("europe-core-market-allocation-container"), 2, source, "Vanguard");
  const marketCap = tableAllocation(section("europe-core-market-capitalization-container"), 1, source, "Vanguard");
  const characteristics = tableRows(html).find(row => /^median market cap/i.test(row[0] ?? ""));
  const median = characteristics?.[1];
  const medianMarketCap = median && /^[\d.,]+\s*[BMT]$/i.test(median)
    ? { value: "$" + median.replace(/\s+/g, ""), asOf: asIsoDate(characteristics?.at(-1)), source } : undefined;
  return { country, marketCap, medianMarketCap };
}

const canadianIsharesDirectory = unstable_cache(async () => {
  const origin = "https://www.blackrock.com";
  const html = await (await issuerFetch(origin + "/ca/investors/en/products/product-list")).text();
  return Object.fromEntries([...html.matchAll(
    /<a href="(\/ca\/investors\/en\/products\/\d+\/[a-z0-9-]+)">([A-Z][A-Z0-9.]*)<\/a>/g,
  )].map(([, path, symbol]) => [symbol, origin + path]));
}, ["etf-canadian-ishares-directory-v1"], { revalidate: 86_400 });

async function issuerAllocations(ticker: string): Promise<EtfAllocations> {
  const iShares = blackRockPages[ticker] ?? iSharesUsPages[ticker] ??
    (isCanadianFund(ticker) && ticker.startsWith("X") ? (await canadianIsharesDirectory())[ticker] : undefined);
  const vanguard = vanguardPages[ticker];
  const stateStreet = ticker === "SPY" ? SPYPAGE : ticker === "SPYM" ? spdrPortfolioPage : undefined;
  if (iShares && iSharesUsPages[ticker]) {
    const csv = await (await issuerFetch(iShares + "/latest-holdings.csv")).text();
    const rows = csv.replace(/^\uFEFF/, "").split(/\r?\n/).map(csvCells);
    const date = issuerDate(rows.find(cells => cells[0] === "Fund Holdings as of")?.[1]);
    const header = rows.findIndex(cells => cells[0] === "Ticker" && cells.includes("Weight (%)"));
    if (header < 0) return {};
    const weightIndex = rows[header].indexOf("Weight (%)");
    function group(column: string) {
      const index = rows[header].indexOf(column);
      if (index < 0) return undefined;
      const totals = new Map<string, number>();
      for (const row of rows.slice(header + 1)) {
        const label = row[index];
        const weight = Number.parseFloat(row[weightIndex]);
        if (label && label !== "-" && Number.isFinite(weight)) totals.set(label, (totals.get(label) ?? 0) + weight);
      }
      const weights = Array.from(totals, ([label, weight]) => ({ label, weight }));
      // CSV rounding can add up to slightly above 100%, especially for a single country.
      return allocation(weights.map(row => ({ ...row, weight: row.weight <= 100.5 ? Math.min(100, row.weight) : row.weight })), date, iShares!, "iShares holdings");
    }
    return { sector: ticker === "SGOV" ? undefined : group("Sector"), country: group("Location") };
  }
  if (iShares) {
    const html = await (await issuerFetch(iShares)).text();
    return { sector: iSharesAllocation(html, "tabsSector", iShares), country: iSharesAllocation(html, "subTabsCountries", iShares) };
  }
  if (vanguard) return vanguardExposures(await (await issuerFetch(vanguard)).text(), vanguard);
  if (stateStreet) {
    const html = await (await issuerFetch(stateStreet)).text();
    const section = html.match(/Fund Sector Breakdown<\/button>([\s\S]*?<\/table>)/i)?.[1];
    return { sector: section ? tableAllocation(section, 1, stateStreet, "State Street") : undefined };
  }
  return {};
}

const fundataIds: Partial<Record<string, string>> = {
  XIC: "2307", XIU: "1982", XEQT: "479187", VEQT: "474490",
  ZCN: "155291", ZSP: "314797", VCN: "362371", XAW: "415237", XFH: "415240",
  CSAV: "477872", TEC: "475394", TPE: "429506", VBAL: "454399",
  VCE: "299967", VDY: "313365", VGRO: "454400", VSP: "313361",
  ZAG: "173681", ZEB: "157278", ZLB: "299232",
};

const bondFunds = new Set(["BND", "AGG", "SGOV"]);
const vanguardUnderlying: Partial<Record<string, string>> = { VFV: "VOO", VUN: "VTI" };

async function fundataAllocations(ticker: string, id: string): Promise<EtfAllocations> {
  const source = "https://idata.fundata.com/ETF/ETFSnapshot.aspx?IID=" + id;
  const html = await (await issuerFetch(source)).text();
  const title = cleanHtml(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
  const heading = cleanHtml(html.slice(0, html.indexOf("<!--Sector Allocation start")));
  if (!title.includes("(" + ticker + ")") && !heading.includes("(" + ticker + ")")) return {};
  function chart(name: string, label: string) {
    const section = html.match(new RegExp("<!--" + name + " Allocation start[\\s\\S]*?<!--" + name + " Allocation end"))?.[0];
    if (!section) return undefined;
    const asOf = asIsoDate(cleanHtml(section).match(/As of\s+([a-z]+ \d{1,2}, \d{4})/i)?.[1]);
    const weights = new Map<string, number>();
    for (const [, category, weight] of section.matchAll(/<area\b[^>]*\btitle="([^"]+): ([\d.]+)%"/gi)) {
      weights.set(cleanHtml(category), Number(weight));
    }
    if (!asOf) return undefined;
    return allocation(Array.from(weights, ([label, weight]) => ({ label, weight })), asOf, source, label);
  }
  return {
    sector: chart("Sector", "Fundata sector allocation"),
    country: chart("Geographic", "Fundata regional allocation"),
  };
}

async function usVanguardAllocations(ticker: string, underlying?: string): Promise<EtfAllocations> {
  const symbol = underlying ?? ticker;
  const source = "https://investor.vanguard.com/investment-products/etfs/profile/" + symbol.toLowerCase();
  type Breakdown = {
    asOfDate?: string;
    long?: { name: string; value: string }[];
    exposure?: { name: string; value: string }[];
  };
  const response = await issuerFetch("https://investor.vanguard.com/irr/funds/profile/" + symbol);
  const payload = await response.json() as {
    portfolioComposition?: { ticker?: string; weightedExposures?: Record<string, Breakdown> };
  };
  if (payload.portfolioComposition?.ticker !== symbol) return {};
  const exposures = payload.portfolioComposition.weightedExposures;
  const label = underlying ? "Vanguard · " + symbol + " underlying fund" : "Vanguard";
  function breakdown(group?: Breakdown) {
    const asOf = issuerDate(group?.asOfDate);
    if (!asOf) return undefined;
    return allocation((group?.long ?? group?.exposure ?? []).map(row => ({
      label: row.name, weight: Number.parseFloat(row.value),
    })), asOf, source, label);
  }
  return {
    sector: breakdown(ticker === "BND" ? exposures?.issuer : exposures?.sectorExposure),
    country: breakdown(exposures?.markets),
  };
}

async function schwabAllocations(ticker: string, underlying?: string): Promise<EtfAllocations> {
  const source = "https://www.schwab.wallst.com/Prospect/Research/etfs/portfolio.asp?symbol=" + encodeURIComponent(underlying ?? ticker);
  const html = await (await issuerFetch(source)).text();
  if (html.match(/<span class=['"]ticker['"]>([^<]+)<\/span>/i)?.[1].toUpperCase() !== (underlying ?? ticker)) return {};
  const dateIn = (section: string) => asIsoDate(cleanHtml(section).match(/as of\s+(\d{1,2}\/\d{1,2}\/\d{4})/i)?.[1]);
  const portfolio = html.match(/id="portfolioBreakdownSide"[\s\S]*?class="breakdownGroups"/i)?.[0] ?? "";
  const asOf = dateIn(portfolio);
  const label = underlying ? "Schwab portfolio data · " + underlying + " underlying fund" : "Schwab portfolio data";
  const equity = html.match(/moduleName="SectorWeightings"[\s\S]*?<\/table>/i)?.[0] ?? "";
  const fixed = html.match(/<h3>Sector Weightings[^<]*Fixed Income<\/h3>[\s\S]*?<\/table>/i)?.[0] ?? "";
  const cap = html.match(/<h3>Market Capitalization<\/h3>[\s\S]*?<\/table>/i)?.[0] ?? "";
  const country = html.match(/id="tthTop10CountriesFundBreakdownTable"[\s\S]*?<\/table>/i)?.[0] ?? "";
  const rows = (section: string) => tableRows(section).flatMap(([name, weight]) =>
    weight?.endsWith("%") ? [{ label: name.replace(/^&bull;\s*/, ""), weight: Number.parseFloat(weight) }] : []);
  const isBond = bondFunds.has(ticker);
  const sector = isBond
    ? allocation(rows(fixed), asOf, source, label + " · fixed income")
    : allocation([...equity.matchAll(/<tr\b[^>]*>\s*<td tsraw="([^"]+)"[^>]*>(?:(?!<\/td>)[\s\S])*<\/td>\s*<td tsraw="([\d.]+)" class="percentAssets">/gi)]
      .map(([, name, weight]) => ({ label: cleanHtml(name), weight: Number(weight) })),
    dateIn(equity), source, label);
  return {
    sector,
    country: allocation(rows(country), asOf, source, label + " · top 10 countries"),
    marketCap: isBond || ticker === "GLD" ? undefined : allocation(rows(cap), asOf, source, label),
  };
}

export const etfAllocationTag = (ticker: string) => "etf-allocations:" + ticker;

async function loadEtfAllocations(ticker: string): Promise<EtfAllocations> {
  if (ticker === "GLD") return {};
  const id = fundataIds[ticker];
  const underlying = vanguardUnderlying[ticker];
  const sources = [issuerAllocations(ticker)];
  if (underlying || usVanguardFunds.has(ticker) || ["VOO", "VTI", "VTV", "BND"].includes(ticker)) {
    sources.push(usVanguardAllocations(ticker, underlying));
  }
  if (id) sources.push(fundataAllocations(ticker, id));
  if (underlying || !isCanadianFund(ticker)) sources.push(schwabAllocations(ticker, underlying));
  const results = await Promise.allSettled(sources);
  const available = results.flatMap(result => result.status === "fulfilled" ? [result.value] : []);
  if (!available.some(result => result.sector || result.country || result.marketCap || result.medianMarketCap)) {
    const failure = results.find(result => result.status === "rejected");
    if (failure?.status === "rejected") throw failure.reason;
  }
  return {
    sector: available.find(value => value.sector)?.sector,
    country: available.find(value => value.country)?.country,
    marketCap: available.find(value => value.marketCap)?.marketCap,
    medianMarketCap: available.find(value => value.medianMarketCap)?.medianMarketCap,
  };
}

export function readEtfAllocations(ticker: string) {
  return unstable_cache(() => loadEtfAllocations(ticker), ["etf-exposure-allocations-v3", ticker], {
    revalidate: 86_400, tags: ["etf-allocations", etfAllocationTag(ticker)],
  })();
}
