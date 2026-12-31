import pdd from "../data/pdd-6k.json";
import { asmlHistory } from "./asmlFundamentals";
import { asmlExhibits, parseAsmlStatement } from "./asmlAdjustedEps";
import { listAsmlEarningsFilings, secFetch, type EdgarFundamentals } from "./edgar";
import { DAY_MS, isFiscalQuarterGap } from "./fiscalQuarter";
import { loadUsdFlowRates, loadUsdSpotRates } from "./fundamentalsFx";
import { foreignIssuers, isBank, nextQuarter, parseQuarter, parseTsm, type ForeignTicker, type Quarter } from "./foreignQuarter";
import { markFilingsChecked, readQuarterlyFundamentals, readTicker, saveForeignSnapshot } from "./stockStore";

type Filing = { filed: string; accession: string; document: string; size: number };
const days = (a: string, b: string) => (Date.parse(a) - Date.parse(b)) / DAY_MS;
function source(cik: number, accession: string) {
  if (!/^\d{10}-\d{2}-\d{6}$/.test(accession)) throw new Error("Invalid filing accession");
  return "https://www.sec.gov/Archives/edgar/data/" + cik + "/" + accession.replaceAll("-", "") + "/" + accession + ".txt";
}

async function submissions(cik: number) {
  const response = await secFetch("https://data.sec.gov/submissions/CIK" + String(cik).padStart(10, "0") + ".json");
  const { filings: { recent }, cik: issuer } = await response.json() as { cik: string; filings: { recent: {
    form: string[]; accessionNumber: string[]; filingDate: string[]; primaryDocument: string[]; size: number[];
  } } };
  if (Number(issuer) !== cik) throw new Error("SEC issuer mismatch");
  return recent.form.flatMap((form, i): Filing[] => form !== "6-K" ? [] : [{
    filed: recent.filingDate[i], accession: recent.accessionNumber[i], document: recent.primaryDocument[i], size: recent.size[i],
  }]).reverse();
}

async function download(cik: number, filing: Filing) {
  const raw = await (await secFetch(source(cik, filing.accession))).text();
  if (!raw.startsWith("<SEC-DOCUMENT>" + filing.accession) || !/CONFORMED SUBMISSION TYPE:\s+6-K\s/.test(raw))
    throw new Error("Unexpected 6-K submission " + filing.accession);
  return raw;
}

export function appendQuarter(snapshot: EdgarFundamentals, end: string, filing: Pick<Filing, "filed" | "accession">, q: Quarter) {
  const last = snapshot.revenue.ends.at(-1);
  if ((last && nextQuarter(last) !== end) || !(days(filing.filed, end) >= 0 && days(filing.filed, end) <= 95)
    || !(q.revenue > 0) || !Number.isFinite(q.dilutedEps)) throw new Error("Invalid quarterly sequence " + end);
  const balance = q.balance ?? { cash: null, shares: null, debt: null };
  const next: EdgarFundamentals = {
    ...snapshot, asOf: filing.filed, filingAccession: filing.accession, lastReportEnd: end,
    periodFrequency: "quarterly", source: "edgar-6k", epsSplitBasisVersion: 5,
    epsSplitBasis: snapshot.epsSplitBasis || "listed-share-6k",
    balances: { ...snapshot.balances, [end]: { ...balance, debtSource: balance.debt == null ? null : source(snapshot.cik, filing.accession) } },
    cashBillions: balance.cash, debtBillions: balance.debt, sharesOutstandingBillions: balance.shares, equityBillions: null,
    exhibitFilings: [...(snapshot.exhibitFilings ?? []), { date: end, filed: filing.filed, accession: filing.accession }],
  };
  for (const key of ["revenue", "operatingIncome", "dilutedEps", "pretax", "tax", "freeCashFlow"] as const) {
    const value = q[key];
    if (value == null) continue;
    const old = snapshot[key];
    if (!Number.isFinite(value) || (old.ends.at(-1) ?? "") >= end) throw new Error("Conflicting " + key + " for " + end);
    next[key] = { ends: [...old.ends, end], values: [...old.values, value] };
  }
  return next;
}

// Legacy PDD values are trailing USD. Build the CNY series independently and
// store it alongside the untouched historical snapshot.
function pddBase(legacy: EdgarFundamentals) {
  const empty = { ends: [], values: [] };
  let snapshot: EdgarFundamentals = {
    ticker: "PDD", cik: foreignIssuers.PDD[0], entityName: legacy.entityName, source: "edgar-6k", reportingCurrency: "CNY",
    revenue: empty, dilutedEps: empty, operatingIncome: empty, pretax: empty, tax: empty, freeCashFlow: empty,
    balances: {}, asOf: "", lastReportEnd: null, equityBillions: null, cashBillions: null,
    sharesOutstandingBillions: null, debtBillions: null, dividendPerShare: null,
  };
  for (const row of pdd) snapshot = appendQuarter(snapshot, row.end, row, row);
  return snapshot;
}

export async function nextAsmlSnapshot(previous: EdgarFundamentals) {
  const end = previous.revenue.ends.at(-1)!;
  if (days(new Date(Date.now()).toISOString(), end) < 70) return null;
  const filings = await listAsmlEarningsFilings(previous.asOf.slice(0, 10));
  for (const filing of filings) {
    if (!filing.filed || filing.filed <= previous.asOf.slice(0,10)) continue;
    for await (const { source: url, html } of asmlExhibits(filing)) {
      const parsed = parseAsmlStatement(html, filing.filed);
      if (!parsed || parsed.end <= end) continue;
      if (!isFiscalQuarterGap(days(parsed.end, end))) throw new Error("ASML missing intervening quarter after " + end);
      const [flows, spots] = await Promise.all([loadUsdFlowRates("EUR", [end, parsed.end]), loadUsdSpotRates("EUR", parsed.end)]);
      const fx = flows?.(Date.parse(parsed.end) / DAY_MS), spot = spots?.(parsed.end);
      if (!fx || !spot) throw new Error("Missing ASML EUR/USD rates " + parsed.end);
      const asmlQuarters = [...(previous.asmlQuarters ?? []), { ...parsed, fx, spot, url, accession: filing.accession }];
      return asmlHistory({ asmlQuarters }).asmlSnapshot({
        ...previous, asmlQuarters,
      });
    }
    throw new Error("ASML financial statements could not be validated " + filing.accession);
  }
  if (days(new Date(Date.now()).toISOString(), end) > 150) throw new Error("ASML overdue after " + end);
  return null;
}

async function tsmQuarter(filings: Filing[], current: Filing, end: string) {
  const cik = foreignIssuers.TSM[0];
  const quarter = Number(end.slice(5, 7))/3;
  const prior = filings.find(f => /tsm-fs/i.test(f.document) && isFiscalQuarterGap(days(current.filed, f.filed)));
  const release = filings.find(f => /tsm-\d{8}x6k/i.test(f.document) && days(f.filed, end) > 0 && f.filed < current.filed);
  if ((quarter > 1 && !prior) || (quarter === 4 && !release)) return null;
  return parseTsm(await download(cik, current), end, quarter > 1 && prior ? await download(cik, prior) : undefined,
    quarter === 4 && release ? await download(cik, release) : undefined);
}

export async function nextForeignSnapshot(ticker: ForeignTicker, snapshot: EdgarFundamentals) {
  const [cik, currency] = foreignIssuers[ticker];
  if (ticker === "PDD" && snapshot.reportingCurrency === "USD" &&
    (snapshot.revenue.ends.at(-1) ?? "") > pdd.at(-1)!.end) throw new Error("Unexpected newer PDD legacy data");
  const previous = ticker === "PDD" && snapshot.reportingCurrency === "USD" ? pddBase(snapshot) : snapshot;
  if (previous.cik !== cik || previous.reportingCurrency !== currency || previous.periodFrequency === "annual")
    throw new Error("Unexpected issuer or currency for " + ticker);
  if (ticker === "ASML") return nextAsmlSnapshot(previous);
  const last = previous.revenue.ends.at(-1);
  if (!last) throw new Error("Missing quarterly baseline for " + ticker);
  const end = nextQuarter(last);
  if (end >= new Date(Date.now()).toISOString().slice(0,10)) return null;
  const filings = await submissions(cik);
  const candidates = filings.filter(f => days(f.filed, end) > 0 && days(f.filed, end) <= 95 &&
    (ticker === "TSM" ? /tsm-fs/i.test(f.document) : f.size >= (ticker === "PDD" ? 120000 : 250000) && f.size < 60_000_000));
  for (const f of candidates.slice(0, 6)) {
    const quarter = ticker === "TSM" ? await tsmQuarter(filings, f, end) : parseQuarter(ticker, await download(cik, f), end);
    if (quarter) return appendQuarter(previous, end, f, quarter);
  }
  if (days(new Date(Date.now()).toISOString(), end) > 65) throw new Error(ticker + " needs review for quarter " + end);
  return null;
}

export async function inspectForeignIssuer(ticker: ForeignTicker) {
  const row = await readTicker(ticker);
  if (!row || row.cik !== foreignIssuers[ticker][0]) throw new Error("Missing issuer " + ticker);
  const previous = isBank(ticker) || ticker === "TSM" ? await readQuarterlyFundamentals(row, foreignIssuers[ticker][1]) : row.edgar_snapshot;
  if (!previous) throw new Error("Missing baseline " + ticker);
  return { row, previous, next: await nextForeignSnapshot(ticker, previous) };
}

export async function refreshForeignIssuer(ticker: ForeignTicker) {
  const { row, next } = await inspectForeignIssuer(ticker);
  if (!next) {
    await markFilingsChecked(ticker);
    return "unchanged";
  }
  await saveForeignSnapshot(row, next);
  return "updated";
}
