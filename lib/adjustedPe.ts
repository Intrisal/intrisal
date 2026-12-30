import recoveredEps from "../data/valuation-sec-eps.json";
import { cacheStockValuation } from "@/lib/valuationCache";
import { refreshAsmlAdjustedEps } from "@/lib/asmlAdjustedEps";
import { CONTINUING_EPS_TICKERS, EPS_SHARE_CLASSES, listFinancialFilings, loadCompanyFacts, loadRecentEarningsIndexes, secFetch, splitAdjustedEps, type CompanyFacts, type FactPoint, type FinancialFiling, type ReportingCurrency } from "@/lib/edgar";
import { mergeInlineFilingFacts } from "@/lib/inlineFilingFacts";
import { DAY_MS, isFiscalQuarterGap } from "@/lib/fiscalQuarter";
import { insertAdjustedEps, readAdjustedEps, readAdjustedEpsAccessionsSince, readAdjustedEpsIssuers, readIncompleteAdjustedEps, readCachedPrices, type AdjustedEpsRecord } from "@/lib/stockStore";
import { priceSplits } from "@/lib/valuationReview";
import { valuationInputHash } from "@/lib/valuationAppend";
import { loadUsdFlowRates } from "@/lib/fundamentalsFx";

const GOOGLE_SPLIT = "2022-07-18";
const AMAZON_SPLIT = "2022-06-06";

const FALLBACK_TAX_RATE = 0.21;
const GOOGLE_Q1_2018_RELEASE = "https://www.sec.gov/Archives/edgar/data/1652044/000165204418000011/googexhibit991q12018.htm";
const EPS_CURRENCY: Partial<Record<string, ReportingCurrency>> = {
  BCS: "GBP", BMO: "CAD", BNS: "CAD", BTI: "GBP", CM: "CAD", CNI: "CAD", CNQ: "CAD", CP: "CAD",
  ENB: "CAD", GSK: "GBP", MFC: "CAD", NGG: "GBP", NOK: "EUR", NVO: "DKK", RACE: "EUR",
  RELX: "GBP", RY: "CAD", SAN: "EUR", SAP: "EUR", SPOT: "EUR", SU: "CAD", TD: "CAD", TU: "CAD", "T.TO": "CAD",
};
const ADS_SHARE_BASIS: Record<string, { shares: number; source: string }> = {
  BHP: { shares: 2, source: "https://www.sec.gov/Archives/edgar/data/811809/000119312526354647/bhp-ex2_1.htm" },
  BCS: { shares: 4, source: "https://www.sec.gov/Archives/edgar/data/312069/000031206926000004/bcs-20251231.htm" },
  GSK: { shares: 2, source: "https://www.sec.gov/Archives/edgar/data/1131399/000119312526420025/R2.htm" },
  NGG: { shares: 5, source: "https://www.sec.gov/Archives/edgar/data/1004315/000119312526083208/d852920dex42.htm" },
};

/** Match filed earnings to the listed security and quote currency. */
export async function listedShareAdjustedEps(ticker: string, records: AdjustedEpsRecord[]) {
  const basis = ADS_SHARE_BASIS[ticker];
  if (basis) {
    const toAds = (value: number | null) => value == null ? null : basis.shares * value;
    records = records.map(record => ({ ...record, reported_quarter_eps: toAds(record.reported_quarter_eps),
      adjusted_quarter_eps: toAds(record.adjusted_quarter_eps), reported_ttm_eps: toAds(record.reported_ttm_eps),
      adjusted_ttm_eps: toAds(record.adjusted_ttm_eps),
      inputs: record.inputs ? { ...record.inputs, adjustmentSource: basis.source } : null }));
  }
  const currency = EPS_CURRENCY[ticker];
  if (!currency || ticker === "T.TO") return records;
  const rates = await loadUsdFlowRates(currency, records.map(record => record.source_quarter));
  if (!rates) return [];
  const prior = new Map<string, { reported: number | null; adjusted: number | null; rate: number }>();
  const convert = (value: number | null, rate: number | null) => value == null || rate == null ? null : value * rate;
  return records.map(record => {
    const rate = rates(day(record.source_quarter));
    const reported = convert(record.reported_quarter_eps, rate);
    const adjusted = convert(record.adjusted_quarter_eps, rate);
    if (rate != null) prior.set(record.source_quarter, { reported, adjusted, rate });
    const window = [...prior.entries()].filter(([date]) => date <= record.ttm_quarter).sort(([a], [b]) => a.localeCompare(b)).slice(-4);
    const sum = (key: "reported" | "adjusted") => window.length === 4 && window.at(-1)?.[0] === record.ttm_quarter &&
      window.every(([date, entry], index) => entry[key] != null && (index === 0 || isFiscalQuarterGap(day(date) - day(window[index - 1][0]))))
      ? window.reduce((total, [, entry]) => total + entry[key]!, 0) : null;
    const annualRate = record.inputs?.annual ? rates(day(record.ttm_quarter), 12) : null;
    return { ...record, reported_quarter_eps: reported, adjusted_quarter_eps: adjusted,
      reported_ttm_eps: sum("reported") ?? convert(record.reported_ttm_eps, annualRate),
      adjusted_ttm_eps: sum("adjusted") ?? convert(record.adjusted_ttm_eps, annualRate),
      inputs: record.inputs ? { ...record.inputs, currency,
        quarterFx: Object.fromEntries(window.map(([date, entry]) => [date, entry.rate])) } : null };
  });
}

export type AdjustedPeDay = {
  date: string;
  quarter: string;
  close: number;
  adjustedEps: number | null;
  reportedEps: number | null;
  pe: number | null;
};

export type AdjustedPeHistory = { daily: AdjustedPeDay[]; latestUnavailable?: string };

type EpsPeriod = {
  quarter: string;
  reported: number | null;
  adjusted: number | null;
  unusual?: Record<string, number>;
  unusualPerShare?: number;
  fiscalYearReported?: number | null;
  fiscalYearAdjusted?: number | null;
};

const day = (date: string) => Date.parse(date) / DAY_MS;
const duration = ({ start, end }: FactPoint) => start ? day(end) - day(start) + 1 : 0;
const annual = (point: FactPoint) => duration(point) >= 350 && duration(point) <= 380;
export function buildAdjustedEps(ticker: string, filings: FinancialFiling[], facts: Awaited<ReturnType<typeof loadCompanyFacts>>, currency: ReportingCurrency = "USD") {
  // Share classes of the same issuer use the same consolidated earnings.
  const alphabet = ticker === "GOOG" || ticker === "GOOGL";
  const amazon = ticker === "AMZN";
  const pilot = amazon || alphabet;
  const gaap = facts.facts?.["us-gaap"];
  const ifrs = facts.facts?.["ifrs-full"];
  const perShare = currency + "/shares";
  const eps = [...(gaap?.EarningsPerShareDiluted?.units?.[perShare] ?? [])];
  if (!pilot) {
    const keys = new Set(eps.map(({ accn, start, end }) => `${accn}:${start}:${end}`));
    const alternate = [
      ifrs?.DilutedEarningsLossPerShare, gaap?.EarningsPerShareBasicAndDiluted,
      gaap?.NetIncomeLossNetOfTaxPerOutstandingLimitedPartnershipUnitDiluted,
      CONTINUING_EPS_TICKERS.has(ticker) ? gaap?.IncomeLossFromContinuingOperationsPerDilutedShare : undefined,
      ticker === "NTRS" ? gaap?.EarningsPerShareDilutedUndistributed : undefined,
    ];
    for (const tag of alternate) for (const point of tag?.units?.[perShare] ?? []) {
      const key = `${point.accn}:${point.start}:${point.end}`;
      if (!keys.has(key)) {
        eps.push(point);
        keys.add(key);
      }
    }
  }
  const factorAtFiling = splitAdjustedEps(facts, eps).factorAtFiling;
  const shares = gaap?.WeightedAverageNumberOfDilutedSharesOutstanding?.units?.shares ??
    ifrs?.DilutedWeightedAverageNumberOfOrdinarySharesOutstanding?.units?.shares ?? [];
  const gains = gaap?.EquitySecuritiesFvNiGainLoss?.units?.[currency] ?? [];
  const marketable = gaap?.MarketableSecuritiesUnrealizedGainLoss?.units?.[currency] ?? [];
  const privateEquity = gaap?.EquitySecuritiesWithoutReadilyDeterminableFairValueUpwardPriceAdjustmentAnnualAmount?.units?.[currency] ?? [];
  const netIncome = gaap?.NetIncomeLoss?.units?.[currency] ?? ifrs?.ProfitLossAttributableToOwnersOfParent?.units?.[currency] ?? [];
  const taxes = gaap?.IncomeTaxExpenseBenefit?.units?.[currency] ?? ifrs?.IncomeTaxExpenseContinuingOperations?.units?.[currency] ?? [];
  const pretax = gaap?.IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest?.units?.[currency] ??
    ifrs?.ProfitLossBeforeTax?.units?.[currency] ?? [];
  const disclosures = filings.filter((filing): filing is FinancialFiling & { filed: string } => Boolean(filing.filed))
    .sort((a, b) => a.filed.localeCompare(b.filed) || a.date.localeCompare(b.date) || a.accession.localeCompare(b.accession));
  const availableQuarters = new Map<string, EpsPeriod>();
  const records: AdjustedEpsRecord[] = [];
  const fact = (points: FactPoint[], accn: string, start: string, end: string) =>
    points.find((point) => point.accn === accn && point.end === end && point.start === start && Number.isFinite(point.val))?.val;

  function disclosedGains(accession: string, start: string, end: string) {
    if (amazon && end >= "2021-01-01") {
      const publicGain = fact(marketable, accession, start, end);
      const privateGain = fact(privateEquity, accession, start, end);
      return publicGain != null && privateGain != null ? publicGain + privateGain : undefined;
    }
    if (alphabet && start === "2018-01-01" && end === "2018-03-31") return 3_031_000_000;
    return fact(gains, accession, start, end) ?? (!pilot ? fact(marketable, accession, start, end) : undefined);
  }

  function readPeriod(filing: FinancialFiling & { filed: string }, reported: FactPoint, annualFact?: FactPoint) {
    const { accession, date: quarter, filed } = filing;
    const start = reported.start!;
    const samePeriod = (points: FactPoint[]) => fact(points, accession, start, quarter);
    const earnings = samePeriod(netIncome);
    const reportedShares = samePeriod(shares);
    const inferredShares = !amazon && earnings != null && reported.val !== 0 && earnings / reported.val > 0
      ? earnings / reported.val : undefined;
    // Some older SEC facts expose the filing's thousands/millions scale as
    // a raw share count. Only correct that scale when earnings and EPS agree.
    const correctedShares = reportedShares && inferredShares
      ? [1_000, 1_000_000].map(scale => reportedShares * scale)
        .find(candidate => Math.abs(candidate / inferredShares - 1) < 0.15)
      : undefined;
    const dilutedShares = correctedShares ?? reportedShares ?? inferredShares;
    let equityGains = disclosedGains(accession, start, quarter);
    if (equityGains == null && !annual(reported) && annualFact?.start) {
      const fiscalStart = annualFact.start;
      const prior = disclosures.findLast((item) => item.date >= fiscalStart &&
        isFiscalQuarterGap(day(quarter) - day(item.date)) && item.filed <= filed &&
        disclosedGains(item.accession, fiscalStart, item.date) != null);
      const yearGains = disclosedGains(accession, fiscalStart, quarter);
      const nineMonthGains = prior ? disclosedGains(prior.accession, fiscalStart, prior.date) : undefined;
      if (yearGains != null && nineMonthGains != null) equityGains = yearGains - nineMonthGains;
    }
    const pretaxIncome = samePeriod(pretax);
    const taxExpense = samePeriod(taxes);
    const effectiveRate = pretaxIncome != null && pretaxIncome > 0 && taxExpense != null ? taxExpense / pretaxIncome : NaN;
    const hasEffectiveRate = effectiveRate >= 0 && effectiveRate <= 1;
    const taxRate = hasEffectiveRate ? effectiveRate : FALLBACK_TAX_RATE;
    const knownSplit = amazon ? AMAZON_SPLIT : alphabet ? GOOGLE_SPLIT : undefined;
    // Keep the established pilot split basis when SEC tags for that split are absent.
    const detectedFactor = factorAtFiling(filed);
    const factor = detectedFactor === 1 && knownSplit && filed < knownSplit ? 20 : detectedFactor;
    const reportedEps = reported.val / factor;
    // Only after-tax amounts from the same statement and period. Exclude OCI,
    // pro-forma figures and generic restructuring expenses. Never change GAAP EPS.
    const unusual: Record<string, number> = {};
    if (!pilot && reportedShares && !correctedShares && reportedShares > 0 && earnings != null
        && Math.abs(earnings / reportedShares - reported.val) <= Math.max(.015, Math.abs(reported.val)*.01)) {
      const impairment = samePeriod(gaap?.GoodwillImpairmentLossNetOfTax?.units?.[currency] ?? []);
      const disposal = samePeriod(gaap?.DiscontinuedOperationGainLossOnDisposalOfDiscontinuedOperationNetOfTax?.units?.[currency] ?? []);
      if (impairment && impairment > 0) unusual.goodwill = impairment;
      if (disposal && !CONTINUING_EPS_TICKERS.has(ticker)) unusual.disposal = -disposal;
      // Vertex's nondeductible Alpine charge. Do not add back other acquired R&D.
      if (Number(facts.cik) === 875320 && currency === "USD" &&
          ((accession === "0000875320-24-000198" && start === "2024-04-01" && quarter === "2024-06-30")
          || (accession === "0000875320-25-000053" && start === "2024-01-01" && quarter === "2024-12-31"))) {
        unusual.alpine = 4_400_000_000;
      }
    }
    const normalizedShares = dilutedShares != null && dilutedShares > 0 ? dilutedShares * factor : null;
    const extra = Object.values(unusual).reduce((s,v)=>s+v,0);
    const base = equityGains === 0 || (equityGains == null && !pilot) ? reportedEps
      : normalizedShares != null && equityGains != null ? reportedEps - equityGains * (1-taxRate)/normalizedShares : null;
    return {
      unusual, unusualPerShare: normalizedShares ? extra / normalizedShares : 0,
      reported: reportedEps,
      adjusted: base != null && extra && normalizedShares ? base + extra / normalizedShares : base,
      inputs: {
        ...(extra && { unusualItems: unusual }),
        periodStart: start, dilutedShares: normalizedShares, equityGains: equityGains ?? null,
        taxRate, taxRateMethod: hasEffectiveRate ? "effective" as const : "fallback" as const,
        sharesEstimated: reportedShares == null && normalizedShares != null,
        adjustmentSource: alphabet && start === "2018-01-01" && quarter === "2018-03-31"
          ? GOOGLE_Q1_2018_RELEASE : undefined,
        annual: annual(reported),
      },
    };
  }

  const trailingTotal = (quarters: EpsPeriod[], key: "reported" | "adjusted") =>
    quarters.length === 4 && quarters.every((period, i) => period[key] != null &&
      (i === 0 || isFiscalQuarterGap(day(period.quarter) - day(quarters[i - 1].quarter))))
      ? quarters.reduce((sum, period) => sum + period[key]!, 0) : null;

  for (const filing of disclosures) {
    const { accession, date: quarter, filed, amendment } = filing;
    const filingEps = eps.filter((point) => point.accn === accession && point.end === quarter &&
      point.start && Number.isFinite(point.val));
    const annualFact = filingEps.find(annual);
    const quarterFact = filingEps.find((point) => isFiscalQuarterGap(duration(point)));
    if (!annualFact && !quarterFact) continue;
    const fullYear = annualFact ? readPeriod(filing, annualFact) : null;
    const quarterValues = quarterFact ? readPeriod(filing, quarterFact, annualFact) : null;
    const prior = annualFact ? [...availableQuarters.values()].filter((period) =>
      period.quarter >= annualFact.start! && period.quarter < quarter) : [];
    const subtractPrior = (key: "reported" | "adjusted") =>
      fullYear?.[key] != null && prior.length === 3 && prior.every((item) => item[key] != null)
        ? fullYear[key] - prior.reduce((sum, item) => sum + item[key]!, 0) : null;
    // An annual charge already assigned to Q1-Q3 cannot reappear as a
    // reversing entry in Q4 when the share count or disclosure changes.
    const priorItems = prior.flatMap(p => Object.entries(p.unusual ?? {}));
    const annualItems = Object.entries(fullYear?.unusual ?? {});
    const priorDelta = prior.reduce((s,p)=>s+(p.unusualPerShare ?? 0),0);
    const remaining = annualItems.reduce((sum,[key,value]) => {
      const assigned = priorItems.reduce((s,[k,v]) => k===key ? s+v : s,0);
      // A lower annual impairment can reflect a restatement, not a Q4 gain.
      return sum + (key === "goodwill" ? Math.max(0,value-assigned) : value-assigned);
    },0);
    const inferred = subtractPrior("adjusted");
    const inferredAdjustment = priorDelta - (fullYear?.unusualPerShare ?? 0)
      + (fullYear?.inputs.dilutedShares ? remaining / fullYear.inputs.dilutedShares : 0);
    const period = {
      unusual: quarterValues?.unusual, unusualPerShare: quarterValues?.unusualPerShare,
      quarter,
      reported: quarterValues?.reported ?? subtractPrior("reported"),
      adjusted: quarterValues?.adjusted ?? (inferred == null ? null : inferred + inferredAdjustment),
      fiscalYearReported: fullYear?.reported,
      fiscalYearAdjusted: fullYear?.adjusted,
    };
    // Amendments without replacement EPS and investment inputs leave the prior filing intact.
    if (!amendment || period.adjusted != null || period.fiscalYearAdjusted != null) {
      availableQuarters.set(quarter, period);
    }
    const window = [...availableQuarters.values()].sort((a, b) => a.quarter.localeCompare(b.quarter)).slice(-4);
    const latest = window.at(-1);
    if (!latest) continue;
    records.push({
      ticker, source_accession: accession, filed_on: filed, source_quarter: quarter, ttm_quarter: latest.quarter,
      reported_quarter_eps: period.reported, adjusted_quarter_eps: period.adjusted,
      reported_ttm_eps: latest.fiscalYearReported ?? trailingTotal(window, "reported"),
      adjusted_ttm_eps: latest.fiscalYearAdjusted ?? trailingTotal(window, "adjusted"),
      inputs: (quarterValues?.adjusted != null ? quarterValues.inputs : fullYear?.inputs ?? quarterValues?.inputs) ?? null,
    });
  }
  return records;
}

/** Recover consolidated EPS from the original report when Company Facts has not indexed it. */
export async function loadAdjustedEpsFilingFacts(cik: number, filings: FinancialFiling[], targets: ReadonlySet<string>, ticker?: string, currency: ReportingCurrency = "USD") {
  const facts = await loadCompanyFacts(cik, true).catch(() => ({ cik }) as CompanyFacts);
  const periods = filings.filter(filing => targets.has(filing.accession));
  for (const filing of filings) {
    if (!filing.filed || !filing.form || !/^\d{10}-\d{2}-\d{6}$/.test(filing.accession) ||
        !/^[\w.-]+\.html?$/i.test(filing.document)) continue;
    if (!periods.some(target => filing.date <= target.date && day(target.date) - day(filing.date) <= 400 &&
        filing.filed! <= (target.filed ?? target.date))) continue;
    const taxonomies = [facts.facts?.["us-gaap"], facts.facts?.["ifrs-full"]];
    const concepts = ["EarningsPerShareDiluted", "EarningsPerShareBasicAndDiluted",
      "DilutedEarningsLossPerShare", "NetIncomeLossNetOfTaxPerOutstandingLimitedPartnershipUnitDiluted"];
    if (CONTINUING_EPS_TICKERS.has(ticker ?? "")) concepts.push("IncomeLossFromContinuingOperationsPerDilutedShare");
    if (ticker === "NTRS") concepts.push("EarningsPerShareDilutedUndistributed");
    const indexed = taxonomies.some(taxonomy => concepts.some(concept =>
      taxonomy?.[concept]?.units?.[currency + "/shares"]?.some(point => point.accn === filing.accession &&
        point.end === filing.date && point.start && Number.isFinite(point.val) &&
        (isFiscalQuarterGap(duration(point)) || annual(point)))));
    if (indexed && !EPS_SHARE_CLASSES[ticker ?? ""]) continue;
    const filingCik = filing.cik ?? cik;
    const url = "https://www.sec.gov/Archives/edgar/data/" + filingCik + "/" +
      filing.accession.replaceAll("-", "") + "/" + filing.document;
    try {
      mergeInlineFilingFacts(facts, await (await secFetch(url)).text(), {
        cik: filingCik, accession: filing.accession, periodEnd: filing.date, filed: filing.filed, form: filing.form,
      }, undefined, EPS_SHARE_CLASSES[ticker ?? ""]);
    } catch (error) {
      console.warn("Could not recover adjusted EPS filing " + filing.accession, error);
    }
  }
  return facts;
}

async function refreshAdjustedEps(cik: number, targets: { ticker: string; accessions: Set<string> }[], since: string) {
  const asml = targets.find(({ ticker }) => ticker === "ASML");
  if (asml) return [await refreshAsmlAdjustedEps(asml.accessions, since)];
  const filings = await listFinancialFilings(cik, since, true, { includeForeignAnnual: true, recentOnly: true });
  const pending = new Set(filings.filter(({ filed, accession }) =>
    filed && targets.some(({ accessions }) => accessions.has(accession))).map(({ accession }) => accession));
  if (!pending.size) return targets.map(({ ticker }) => ({ ticker, status: "awaiting-submissions", rows: 0 }));

  const currency = EPS_CURRENCY[targets[0]?.ticker] ?? "USD";
  const facts = await loadAdjustedEpsFilingFacts(cik, filings, pending, targets[0]?.ticker, currency);
  return Promise.all(targets.map(async ({ ticker, accessions }) => {
    const records = (await listedShareAdjustedEps(ticker, buildAdjustedEps(ticker, filings, facts, currency))).filter((record) => accessions.has(record.source_accession) &&
      (record.reported_quarter_eps != null || record.reported_ttm_eps != null));
    const rows = await insertAdjustedEps(records);
    return { ticker, status: records.length < accessions.size ? "awaiting-facts" : rows ? "updated" : "unchanged", rows };
  }));
}

export async function refreshBackfilledAdjustedEps(
  startedAt: number,
  recentIndexes: ReturnType<typeof loadRecentEarningsIndexes>,
) {
  const [issuers, { filings, indexErrors }, seen, incomplete] = await Promise.all([
    readAdjustedEpsIssuers(),
    recentIndexes,
    recentIndexes.then(({ since }) => readAdjustedEpsAccessionsSince(since)),
    readIncompleteAdjustedEps(new Date(startedAt - 225 * DAY_MS).toISOString().slice(0, 10)),
  ]);
  const tickersByCik = new Map<number, string[]>();
  for (const { cik, ticker } of issuers) {
    const tickers = tickersByCik.get(cik) ?? [];
    tickers.push(ticker);
    tickersByCik.set(cik, tickers);
  }
  const pending = new Map<number, Map<string, Set<string>>>();
  function queue(cik: number, ticker: string, accession: string) {
    const byTicker = pending.get(cik) ?? new Map<string, Set<string>>();
    const accessions = byTicker.get(ticker) ?? new Set<string>();
    accessions.add(accession);
    byTicker.set(ticker, accessions);
    pending.set(cik, byTicker);
  }
  for (const { cik, accession } of filings) {
    for (const ticker of tickersByCik.get(cik) ?? []) {
      if (seen.has(ticker + ":" + accession)) continue;
      queue(cik, ticker, accession);
    }
  }
  const issuerByTicker = new Map(issuers.map(({ ticker, cik }) => [ticker, cik]));
  for (const { ticker, source_accession } of incomplete) {
    const cik = issuerByTicker.get(ticker);
    if (cik != null) queue(cik, ticker, source_accession);
  }

  const since = new Date(startedAt - 730 * DAY_MS).toISOString().slice(0, 10);
  const results: { ticker: string; status: string; rows: number }[] = [];
  // Leave room for SEC requests and the Supabase write before the cron's 60-second limit.
  const deadline = startedAt + 28_000;
  const candidates = [...pending];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(4, candidates.length) }, async () => {
    while (next < candidates.length && Date.now() < deadline) {
      const [cik, byTicker] = candidates[next++];
      const targets = Array.from(byTicker, ([ticker, accessions]) => ({ ticker, accessions }));
      try {
        results.push(...await refreshAdjustedEps(cik, targets, since));
      } catch (error) {
        console.error("Cron adjusted EPS refresh failed for SEC issuer " + cik, error);
        results.push(...targets.map(({ ticker }) => ({ ticker, status: "error", rows: 0 })));
      }
    }
  }));
  return { results, indexErrors, enrolled: issuers.length, deferredIssuers: candidates.length - next };
}

export type AdjustedPeProjection = AdjustedPeHistory & { earningsHash?: string };

export function verifiedAdjustment(adjusted: number | null, reported: number | null) {
  if (adjusted == null || !Number.isFinite(adjusted)) return null;
  // Quarantine large discrepancies for source reconciliation. A large loss
  // by itself is valid when the reported and adjusted amounts agree.
  if (reported != null && Number.isFinite(reported) && Math.abs(adjusted - reported) > Math.max(50, 4 * Math.abs(reported))) return null;
  return adjusted;
}

// SEC backfill computed by buildAdjustedEps on the original filing basis.
// Only repair blank observations in previously published chart projections.
export function chartPeDays(ticker: string, days: AdjustedPeDay[]) {
  const reports = recoveredEps.filter(row => row.ticker === ticker);
  if (!reports.length) return days;
  return days.map(point => {
    const report = reports.find(row => row.quarter === point.quarter);
    if (!report || point.reportedEps != null || point.adjustedEps != null || point.pe != null
      || point.date <= report.filed || day(point.date) - day(point.quarter) > 225 || !(point.close > 0)) return point;
    return { ...point, reportedEps: report.reported, adjustedEps: report.adjusted, pe: point.close / report.adjusted };
  });
}

export async function buildAdjustedPeHistory(
  ticker: string, prices = readCachedPrices(ticker), prior?: { asOf: string; adjustedPe: AdjustedPeProjection },
): Promise<AdjustedPeProjection> {
  const [history, periods] = await Promise.all([prices, readAdjustedEps(ticker)]);
  if (!history?.dates.length) return {
    daily: [],
    latestUnavailable: periods.length ? "Daily closing prices are missing." : "Daily closing prices and adjusted EPS records are missing.",
  };
  if (!periods.length) return { daily: [], latestUnavailable: "No adjusted EPS records are available for this stock." };

  // Stored EPS is on the latest share basis. Only adjust closes for splits
  // that are still present in the raw price series, excluding dividends.
  const marketSplits = priceSplits(history);
  // GRPN moved more than the automatic split detector's daily threshold.
  // PMCB's 1-for-19 is outside its usual ratios. Verify both close series
  // before converting to the share basis used by the SEC earnings records.
  const reverse = ticker === "GRPN" ? { date: "2020-06-11", ratio: 20 }
    : ticker === "PMCB" ? { date: "2026-11-13", ratio: 19 } : null;
  if (reverse && !marketSplits.some(split => split.date === reverse.date)) {
    const i = history.dates.indexOf(reverse.date);
    const before = history.rawCloses?.[i - 1], after = history.rawCloses?.[i];
    if (before && after && Math.abs(history.closes[i - 1] / before * after / history.closes[i] - reverse.ratio) < 0.01) {
      marketSplits.push({ date: reverse.date, factor: 1 / reverse.ratio });
    }
  }
  const earningsHash = valuationInputHash(["audit-adjustment-v2", periods]);
  const canAppend = prior && prior.adjustedPe.earningsHash === earningsHash && prior.adjustedPe.daily.length > 0;
  const cutoff = new Date(history.asOf);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 10);
  const startDate = cutoff.toISOString().slice(0, 10);

  let active: typeof periods[number] | undefined;
  let next = 0;
  const tail = history.dates.flatMap<AdjustedPeDay>((date, index) => {
    if (date < startDate || (canAppend && date <= prior.asOf)) return [];
    // Use the next trading close so after-hours filings never change an earlier close.
    while (periods[next] && periods[next].filed_on < date) active = periods[next++];
    const close = history.rawCloses?.[index];
    if (!active || close == null || !Number.isFinite(close) || close <= 0) return [];
    const fresh = day(date) - day(active.ttm_quarter) <= 225;
    const adjustedEps = fresh ? verifiedAdjustment(active.adjusted_ttm_eps, active.reported_ttm_eps) : null;
    const factor = marketSplits.reduce((product, split) => date < split.date ? product * split.factor : product, 1);
    const normalizedClose = close / factor;
    const pe = adjustedEps != null && adjustedEps > 0 ? normalizedClose / adjustedEps : null;
    return [{ date, quarter: active.ttm_quarter, close: normalizedClose, adjustedEps,
      reportedEps: active.reported_ttm_eps,
      pe: pe != null && Number.isFinite(pe) ? pe : null }];
  });
  const daily = canAppend ? [...prior.adjustedPe.daily.filter(point => point.date >= startDate), ...tail] : tail;
  const latest = daily.at(-1);
  if (latest?.date === history.asOf && latest.pe != null) return { daily, earningsHash };
  if (!active) return { daily, latestUnavailable: "No adjusted EPS filing predates the available trading dates." };
  if (latest?.date !== history.asOf) return { daily, latestUnavailable: "A usable closing price is missing for the latest trading date." };
  if (day(history.asOf) - day(active.ttm_quarter) > 225) {
    return { daily, latestUnavailable: "The latest earnings period is too old to calculate a current trailing P/E." };
  }
  if (latest.adjustedEps == null) return { daily, latestUnavailable: active.adjusted_ttm_eps != null
    ? "The latest adjusted EPS needs verification against the filing."
    : "Adjusted EPS is missing for the latest trailing 12-month period." };
  if (latest.adjustedEps <= 0) return { daily, latestUnavailable: "Trailing 12-month adjusted EPS is zero or negative." };
  return { daily, latestUnavailable: "Adjusted P/E could not be calculated from the latest price and EPS." };
}

export const loadAdjustedPeHistory = cacheStockValuation("adjusted-pe-stored-eps-v8", buildAdjustedPeHistory);

export async function loadAdjustedPe(ticker: string, prices?: Parameters<typeof buildAdjustedPeHistory>[1]) {
  return (await (prices ? buildAdjustedPeHistory(ticker, prices) : loadAdjustedPeHistory(ticker))).daily;
}
