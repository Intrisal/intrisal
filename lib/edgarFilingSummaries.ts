import { unstable_cache } from "next/cache";
import { loadCompanyFacts, secFetch, type CompanyFacts } from "./edgar";

export type SummaryFiling = {
  accession: string;
  form: string;
  reportDate?: string;
  document?: string;
  earningsRelease?: boolean;
};

const archive = "https://www.sec.gov/Archives/edgar/data/";
const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const formatNumber = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 4 });
const formatDate = (date?: string) => date && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date))
  ? dateFormat.format(new Date(date)) : null;

function plainText(value: string) {
  return value.replace(/<[^>]*>/g, " ").replace(/&(?:nbsp|#160|#xA0);/gi, " ")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/\s+/g, " ").trim();
}

function xmlField(xml: string, name: string) {
  const content = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, "i").exec(xml)?.[1];
  if (!content) return "";
  return plainText(/<value>([\s\S]*?)<\/value>/i.exec(content)?.[1] ?? content);
}

function insiderSummary(xml: string) {
  if (!/<ownershipDocument[\s>]/i.test(xml)) return null;
  const owners = [...new Set([...xml.matchAll(/<rptOwnerName>([^<]+)<\/rptOwnerName>/gi)].map(match => plainText(match[1])))];
  const who = owners.length === 1 ? owners[0] : owners.length > 1 ? `${owners[0]} and other filers` : "The reporting insider";
  const actions: Record<string, string> = {
    P: "purchased", S: "sold", A: "received a grant of", F: "had withheld",
    M: "acquired",
  };
  const groups = new Map<string, { action: string; security: string; amount: number }>();
  for (const [, transaction] of xml.matchAll(/<nonDerivativeTransaction>([\s\S]*?)<\/nonDerivativeTransaction>/gi)) {
    const action = actions[xmlField(transaction, "transactionCode")];
    const security = xmlField(transaction, "securityTitle");
    const amount = Number(xmlField(transaction, "transactionShares").replaceAll(",", ""));
    if (!action || !security || !Number.isFinite(amount) || amount <= 0) continue;
    const key = `${action}:${security}`;
    groups.set(key, { action, security, amount: amount + (groups.get(key)?.amount ?? 0) });
  }
  const details = [...groups.values()].slice(0, 2)
    .map(({ action, security, amount }) => {
      const quantity = /\b(?:stock|shares)\b/i.test(security) && !/\b(?:units?|options?|warrants?)\b/i.test(security)
        ? `${formatNumber(amount)} shares of ${security}` : `${formatNumber(amount)} of ${security}`;
      if (action === "had withheld") return `had ${quantity} withheld for tax or exercise costs`;
      if (action === "acquired") return `acquired ${quantity} through an exercise or conversion`;
      return `${action} ${quantity}`;
    });
  if (details.length) return `${who} reported that they ${details.join(" and ")}.`;
  if (/<derivativeTransaction>/i.test(xml)) return `${who} reported a transaction involving derivative securities. See the filing for details.`;
  if (/<nonDerivativeTransaction>/i.test(xml)) return `${who} reported a change in securities ownership. See the filing for the transaction details.`;
  return null;
}

function reportSummary(filing: SummaryFiling, facts: CompanyFacts) {
  const end = formatDate(filing.reportDate);
  if (!end || !filing.reportDate) return null;
  const quarterly = filing.form.replace(/\/A$/, "") === "10-Q";
  function metric(tags: string[], perShare = false) {
    for (const taxonomy of ["us-gaap", "ifrs-full"]) {
      for (const tag of tags) {
        for (const [unit, points] of Object.entries(facts.facts?.[taxonomy]?.[tag]?.units ?? {})) {
          const currency = perShare ? /^([A-Z]{3})\/shares$/.exec(unit)?.[1] : /^[A-Z]{3}$/.test(unit) ? unit : null;
          if (!currency) continue;
          const point = points.find(point => {
            if (!point.start || point.end !== filing.reportDate || point.accn !== filing.accession || !Number.isFinite(point.val)) return false;
            const days = (Date.parse(point.end) - Date.parse(point.start)) / 86_400_000;
            return quarterly ? days >= 75 && days <= 105 : days >= 350 && days <= 380;
          });
          if (!point) continue;
          return new Intl.NumberFormat("en-US", {
            style: "currency", currency, currencyDisplay: "code",
            notation: perShare ? "standard" : "compact", maximumFractionDigits: 2,
          }).format(point.val);
        }
      }
    }
    return null;
  }
  const revenue = metric(["RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues", "SalesRevenueNet", "Revenue"]);
  const eps = metric(["EarningsPerShareDiluted", "DilutedEarningsLossPerShare"], true);
  const details = [revenue && `revenue of ${revenue}`, eps && `diluted EPS of ${eps}`].filter(Boolean);
  return details.length ? `For the ${quarterly ? "quarter" : "fiscal year"} ended ${end}, the company reported ${details.join(" and ")}.` : null;
}

async function releaseSummary(directory: string, filing: SummaryFiling) {
  const index = await (await secFetch(`${directory}${filing.accession}-index.htm`)).text();
  const exhibit = [...index.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].find(([, row]) =>
    />\s*EX-99\.1\s*</i.test(row) || /(?:earnings release|financial results)/i.test(plainText(row)));
  const href = exhibit?.[1].match(/href=["']([^"']+)["']/i)?.[1];
  if (!href) return null;
  const url = new URL(href, directory).href;
  if (!url.startsWith(directory) || !/^[\w.-]+\.html?$/i.test(url.slice(directory.length))) return null;
  const text = plainText(await (await secFetch(url)).text()).slice(0, 16_000);
  const revenue = /(?:\btotal\s+|\bconsolidated\s+(?:[\w&.-]+\s+){0,3}|^|[.!?•]\s*|\bcompany(?:'s)?\s+)revenues?\s+(?:(?:increased|decreased|grew|rose|fell)\b[^$€£.;]{0,60}?\s+to\s+|(?:was|were|of|reached)\s+)((?:(?:US|CA|C)\s*)?[$€£]\s*[\d,.]+\s*(?:million|billion|trillion))\b/i.exec(text)?.[1];
  const eps = /(?:^|[.!?]\s+|\bGAAP\s+)(?:diluted (?:earnings per share(?:\s*\(EPS\))?|EPS))\s+(?:(?:increased|decreased|grew|rose|fell)\b[^$€£;]{0,55}?\s+to\s+|(?:was|were|of|reached)\s+)([$€£]\s*\d[\d,]*(?:\.\d+)?)/i.exec(text)?.[1];
  const details = [revenue && `revenue of ${revenue}`, eps && `diluted EPS of ${eps}`].filter(Boolean);
  return details.length ? `The earnings release reported ${details.join(" and ")}.` : null;
}

const pendingFacts = new Map<number, Promise<CompanyFacts>>();

function getFacts(cik: number) {
  const existing = pendingFacts.get(cik);
  if (existing) return existing;
  const request = loadCompanyFacts(cik, true).finally(() => pendingFacts.delete(cik));
  pendingFacts.set(cik, request);
  return request;
}

const generateSummary = unstable_cache(async (cik: number, filing: SummaryFiling) => {
  const directory = `${archive}${cik}/${filing.accession.replaceAll("-", "")}/`;
  if (/^[45](?:\/A)?$/.test(filing.form)) {
    // EDGAR prefixes rendered ownership forms with a stylesheet directory. The raw XML is a sibling of the index.
    const filename = filing.document?.split("/").at(-1);
    if (!filename || !/^[\w.-]+\.xml$/i.test(filename)) return null;
    return insiderSummary(await (await secFetch(directory + filename)).text());
  }
  return filing.earningsRelease
    ? releaseSummary(directory, filing)
    : reportSummary(filing, await getFacts(cik));
}, ["edgar-filing-summary-v3"], { revalidate: 3600 });

const pending = new Map<string, Promise<string | null>>();
export function getFilingSummary(cik: number, filing: SummaryFiling) {
  const key = `${cik}:${filing.accession}`;
  const existing = pending.get(key);
  if (existing) return existing;
  const request = generateSummary(cik, filing).finally(() => pending.delete(key));
  pending.set(key, request);
  return request;
}
