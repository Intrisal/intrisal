import type { CompanyFacts } from "@/lib/edgar";
import type { CompanyKpiHistory } from "@/lib/stockStore";
import { historicalMetrics } from "@/lib/secAdvanced";
import { DAY_MS } from "@/lib/fiscalQuarter";

const concepts: Record<string, string[]> = {
  "Total Assets": ["Assets"],
  "Total Liabilities": ["Liabilities"],
  "Current Assets": ["AssetsCurrent"],
  "Current Liabilities": ["LiabilitiesCurrent"],
  "Total Equity": ["Equity"],
  "Goodwill": ["Goodwill"],
  "Inventory": ["InventoryNet", "Inventories"],
  "Net Property and Equipment": ["PropertyPlantAndEquipmentNet", "PropertyPlantAndEquipment"],
  "Cash and Cash Equivalents": ["CashAndCashEquivalentsAtCarryingValue", "CashAndCashEquivalents"],
  "Accounts Receivable": ["AccountsReceivableNetCurrent"],
  "Trade and Other Current Receivables": ["TradeAndOtherCurrentReceivables"],
  "Long-Term Debt, Excluding Current Portion": ["LongTermDebtNoncurrent"],
  "Long-Term Operating Lease Liabilities": ["OperatingLeaseLiabilityNoncurrent"],
  "Current Customer Contract Liabilities": ["ContractWithCustomerLiabilityCurrent"],
  "Deposits": ["Deposits"],
  "Remaining Performance Obligations": ["RevenueRemainingPerformanceObligation"],
};

export type AdvancedRow = {
  ticker: string; metric_name: string; period_end: string; filed_on: string;
  unit: CompanyKpiHistory["unit"]; currency: string | null; value: number;
  source_name: string; source_url: string; source_locator: string;
};

export function advancedFactRows(ticker: string, facts: CompanyFacts) {
  const rows = new Map<string, AdvancedRow>();
  for (const metric of historicalMetrics(ticker)) {
    const annual = metric.label.endsWith(" (Annual)");
    const tags = concepts[metric.label.replace(/ \(Annual\)$/, "")];
    const last = metric.dates.at(-1);
    if (!tags || !last || !metric.currency) continue;
    for (const namespace of ["us-gaap", "ifrs-full"]) {
      for (const tag of tags) {
        const points = facts.facts?.[namespace]?.[tag]?.units?.[metric.currency] ?? [];
        for (const point of points) {
          if (!Number.isFinite(Date.parse(point.end)) || !Number.isFinite(Date.parse(point.filed ?? "")) || point.start || point.end <= last || !point.filed || point.filed < point.end ||
              !point.accn || !/^\d{10}-\d{2}-\d{6}$/.test(point.accn) ||
              !Number.isFinite(point.val) || point.val < 0) continue;
          const form = point.form?.replace(/\/A$/, "");
          if (annual ? !["10-K", "20-F", "40-F"].includes(form ?? "") : !["10-Q", "10-K"].includes(form ?? "")) continue;
          // Exclude old comparative columns and interim periods in annual reports.
          if (Date.parse(point.filed) - Date.parse(point.end) > 200 * DAY_MS) continue;
          const key = metric.label + point.end;
          if ((rows.get(key)?.filed_on ?? "") >= point.filed) continue;
          rows.set(key, {
            ticker, metric_name: metric.label, period_end: point.end, filed_on: point.filed,
            unit: metric.unit, currency: metric.currency, value: point.val / 1e9,
            source_name: "SEC EDGAR Company Facts", source_locator: namespace + ":" + tag,
            source_url: `https://www.sec.gov/Archives/edgar/data/${facts.cik}/${point.accn.replaceAll("-", "")}/${point.accn}-index.htm`,
          });
        }
      }
    }
  }
  return [...rows.values()];
}

// The shareholder letter lists cumulative figures first and the standalone
// quarter last. Require the years and the full row layout before reading it.
export function mercadoReleaseRows(html: string, filed: string, url: string): AdvancedRow[] {
  const text = html.replace(/<[^>]*>/g, " ").replace(/&(?:nbsp|#160|#xa0);/gi, " ").replace(/\s+/g, " ");
  const header = /Three Months Ended (March 31|June 30|September 30|December 31),? \(in millions, except %\) (?:\(1\) )?((?:20\d\d ){2,4})Fintech monthly active users /i.exec(text);
  if (!header) return [];
  const years = header[2].trim().split(" ").map(Number);
  if (![2,4].includes(years.length) || years.some((year,i) => year !== years[0] - i % 2)) return [];
  const end = Date.parse(header[1] + ", " + years[0] + " UTC");
  const age = (Date.parse(filed) - end) / DAY_MS;
  if (!(age >= 0 && age <= 120)) return [];
  const period_end = new Date(end).toISOString().slice(0,10);
  const names = ["Fintech monthly active users", "Unique active buyers", "Gross merchandise volume",
    "Number of items sold", "Total payment volume", "Acquiring total payment volume", "Total payment transactions"];
  const labels = ["Fintech Monthly Active Users", "Unique Active Buyers", "Gross Merchandise Volume",
    "Items Sold", "Total Payment Volume", "Acquiring Payment Volume", "Total Payment Transactions"];
  const metrics = historicalMetrics("MELI");
  let tail = text.slice(header.index + header[0].length - names[0].length - 1);
  const rows: AdvancedRow[] = [];
  for (const [index, name] of names.entries()) {
    if (!tail.toLowerCase().startsWith(name.toLowerCase() + " ")) return [];
    tail = tail.slice(name.length + 1);
    const pair = tail.match(/^(?:[\d,]+ ){2,4}(?!\d)/)?.[0];
    if (!pair) return [];
    const values = pair.trim().replaceAll(",", "").split(" ").map(Number);
    if (values.length !== years.length || !values.every(value => Number.isFinite(value) && value > 0)) return [];
    const metric = metrics.find(m => m.label === labels[index])!;
    rows.push({ ticker: "MELI", metric_name: metric.label, period_end, filed_on: filed,
      unit: metric.unit, currency: metric.currency, value: values.at(-2)! / 1000,
      source_name: "SEC earnings release", source_url: url, source_locator: name });
    tail = tail.slice(pair.length);
  }
  return rows;
}

// Match the same reported quarter a year ago to disambiguate units and
// similarly named rows (e.g. Mobility bookings vs Mobility revenue).
export function comparativeRows(ticker: string, html: string, filed: string, url: string,
  history: CompanyKpiHistory[]): AdvancedRow[] {
  const matches = new Map<string, AdvancedRow | null>();
  const clean = (s: string) => s.replace(/<[^>]*>/g, " ").replace(/&(?:nbsp|#160|#xa0);/gi, " ")
    .replace(/&amp;/gi, "&").replace(/\s+/g, " ").trim();
  const key = (s: string) => s.toLowerCase().replace(/\s*\(\d+\)|\s*\(in millions\)|:$/g, "").trim();
  const aliases: Record<string,string[]> = {
    "accounts receivable": ["accounts receivable, net"],
    "net property and equipment": ["property, plant and equipment, net"],
    "cash and cash equivalents": ["cash and equivalents"],
    "long-term debt, excluding current portion": ["long-term debt"],
    "long-term operating lease liabilities": ["operating lease liabilities"],
    "inventory": ["inventories"],
    "monthly active platform consumers": ["mapcs", "monthly active platform consumers (mapcs)"],
    "monthly active users": ["maus", "total maus"],
    "ad-supported monthly active users": ["ad-supported maus"],
    "vehicle deliveries": ["total deliveries"],
    "gross merchandise volume": ["gmv"],
    "family daily active people": ["family daily active people (dap)", "dap"],
  };
  for (const table of html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)) {
    const rows = [...table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
      .map(([, row]) => [...row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(([,cell]) => clean(cell)).filter(Boolean));
    const caption = clean(html.slice(Math.max(0, table.index! - 1500), table.index));
    const header = rows.slice(0, 8).flat().join(" ").replace(/&#(?:47|x2f);/gi, "/");
    const balance = /consolidated balance sheets?/i.test(header + " " + caption)
      && rows.some(([name]) => /^total assets$/i.test(name))
      && rows.some(([name]) => /^total liabilities and/i.test(name));
    const heading = balance ? header.replace(/(\b[A-Za-z]+ \d{1,2},? )([12]\d{3}) (20\d\d)\b/, "$1$2 $1$3") : header;
    const dates = heading.match(/(?:January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2},? 20\d\d|\b\d{1,2}\/\d{1,2}\/20\d\d\b/gi);
    if (!dates || dates.length !== 2 || (!balance && !/(?:three months|quarter) ended/i.test(header)) ||
        /year ended|(?:six|nine|twelve) months|constant currency|non-gaap/i.test(header)) continue;
    const [end, prior] = dates.map(date => Date.parse(date + " UTC"));
    const age = (Date.parse(filed) - end) / DAY_MS;
    const gap = (end - prior) / DAY_MS;
    if (!(age >= 0 && age <= 120 && (balance ? gap >= 70 && gap <= 380 : Math.abs(gap - 365) <= 8))) continue;
    const units = header.match(/in (millions|thousands)/i) ?? caption.match(/in (millions|thousands)/i);
    const balanceScale = units?.[1].toLowerCase() === "millions" ? 1e-3 : 1e-6;
    const period_end = new Date(end).toISOString().slice(0,10);
    for (const metric of history) {
      if (metric.label.endsWith(" (Annual)") || metric.unit === "percent" || metric.dates.includes(period_end)) continue;
      if (balance !== Object.hasOwn(concepts, metric.label)) continue;
      if (balance && (metric.unit !== "billions" || metric.currency !== "USD" || !units)) continue;
      const last = metric.values[metric.dates.indexOf(new Date(prior).toISOString().slice(0,10))];
      if (!(last > 0)) continue;
      const label = key(metric.label);
      const names = new Set([label, label.replace(/ (?:revenue|gross bookings|net sales)$/, ""), ...aliases[label] ?? []]);
      for (const [name, ...cells] of rows) {
        if (!name || !names.has(key(name))) continue;
        const pair = cells.filter(cell => !/^[$€£]$/.test(cell)).map(cell => cell.replace(/[,$€£]/g, ""));
        if (balance && /change/i.test(header) && pair.length === 4 && pair.at(-1) === "%") pair.splice(2);
        if (pair.length !== 2 || !pair.every(v => /^\d+(?:\.\d+)?$/.test(v))) continue;
        const scales = balance ? [balanceScale] : metric.unit === "units" ? [1] : [1, 1e-3, 1e-6, 1e-9];
        const scale = scales.find(s => Math.abs(Number(pair[1]) * s - last) <= last * 1e-6);
        if (!scale || !Number.isFinite(Number(pair[0]))) continue;
        const value = Number(pair[0]) * scale;
        const id = label + period_end;
        matches.set(id, matches.has(id) && matches.get(id)?.value !== value ? null : {
          ticker, metric_name: metric.label, period_end, filed_on: filed, value,
          unit: metric.unit, currency: metric.currency, source_locator: name,
          source_name: "SEC earnings release", source_url: url,
        });
      }
    }
  }
  return [...matches.values()].filter((row): row is AdvancedRow => row !== null);
}

export function reportedFlowRows(ticker: string, facts: CompanyFacts, filing: {date: string; accession: string},
  history: CompanyKpiHistory[]) {
  const tags: Record<string,string> = {
    "Net Premiums Earned": "PremiumsEarnedNet",
    "Net Interest Income": "InterestIncomeExpenseNet",
  };
  const rows: AdvancedRow[] = [];
  for (const metric of history) {
    const tag = tags[metric.label.replace(/ \(Annual\)$/, "")];
    if (!tag || !metric.currency || metric.unit !== "billions") continue;
    const annual = metric.label.endsWith(" (Annual)");
    const points = (facts.facts?.["us-gaap"]?.[tag]?.units?.[metric.currency] ?? []).filter(p => {
      const days = (Date.parse(p.end) - Date.parse(p.start ?? "")) / DAY_MS;
      return annual ? days >= 350 && days <= 380 : days >= 77 && days <= 100;
    });
    const prior = metric.dates[0];
    if (Math.abs((Date.parse(filing.date) - Date.parse(prior)) / DAY_MS - 365) > 8 ||
      !points.some(p => p.end === prior && p.val / 1e9 === metric.values[0])) continue;
    const current = points.filter(p => p.accn === filing.accession && p.end === filing.date);
    const point = current[0];
    if (!point?.filed || !Number.isFinite(point.val) || current.some(p => p.val !== point.val)) continue;
    rows.push({ ticker, metric_name: metric.label, period_end: point.end, filed_on: point.filed,
      unit: metric.unit, currency: metric.currency, value: point.val / 1e9,
      source_name: "SEC EDGAR Company Facts", source_locator: "us-gaap:" + tag,
      source_url: `https://www.sec.gov/Archives/edgar/data/${facts.cik}/${filing.accession.replaceAll("-", "")}/${filing.accession}-index.htm` });
  }
  return rows;
}

// vercel.json runs edgar-live 12 times/hour, 00–03 and 10–23 UTC.
// Shift the start each day so a missed run doesn't starve the same tickers.
export function advancedRotation<T>(issuers: T[], startedAt: number): T[] {
  const now = new Date(startedAt);
  const hour = now.getUTCHours();
  const slot = (hour >= 10 ? hour - 6 : hour) * 12 + Math.floor(now.getUTCMinutes() / 5);
  const batch = Math.ceil(issuers.length / (18 * 12));
  const offset = (slot + Math.floor(startedAt / DAY_MS)) * batch;
  return Array.from({length: batch}, (_, i) => issuers[(offset + i) % issuers.length]);
}
