import { normalizedRate } from "@/lib/capitalReturns";
import { continuousDailyHistory, type DailyValuationHistory } from "@/lib/dailyValuation";
import { latestFinancialFiling, listFinancialFilings, loadCompanyFacts, loadFormalFilingFacts, type CompanyFacts, type EdgarFundamentals, type FactPoint, type ReportingCurrency } from "@/lib/edgar";
import { DAY_MS, isFiscalQuarterGap } from "@/lib/fiscalQuarter";
import { loadUsdSpotRates } from "@/lib/fundamentalsFx";
import type { StockHistory } from "@/lib/marketstack";
import { readCachedPrices, readMarketSessions, readQuarterlyFundamentals, readTicker } from "@/lib/stockStore";
import { cacheStockValuation } from "@/lib/valuationCache";
import { rawPriceSplitFactor, type DailyValuation } from "@/lib/valuationReview";

/**
 * EV/NOPAT for issuers the USD, quarterly calculation cannot cover.
 *
 * The U.S. price is converted into the issuer's reporting currency at the Federal
 * Reserve H.10 rate for that day, so the multiple never mixes currencies. Annual
 * filers use the figures from each year's own annual report, never a later restatement.
 * Display only: ratings and signals do not read this history.
 */
type Split = { date: string; factor: number };
type Profile = {
  cik: number;
  currency: ReportingCurrency;
  frequency: "annual" | "quarterly";
  /** Ordinary shares per listed security, by the filing date from which each ratio applies. */
  ratio: { from: string; shares: number }[];
  /** Annual report or 10-K whose cover states the current ratio or direct listing. */
  source: string;
  /** Earliest fiscal period with a comparable, verified share basis. */
  since?: string;
  splits?: Split[];
  /** Filer scale errors in the tagged average share count, by fiscal year end. */
  shareScale?: Record<string, number>;
  /** A limitation readers need to know about this issuer. */
  caveat?: string;
  /** Days after quarter end when results count as public, where filing dates cannot establish it. */
  availableAfterDays?: number;
};

const archive = "https://www.sec.gov/Archives/edgar/data/";
const oneToOne = [{ from: "", shares: 1 }];

export const FOREIGN_VALUATIONS: Partial<Record<string, Profile>> = {
  // The FY2021 and FY2022 reports tag the share count, stated in millions, without its scale.
  AMX: { cik: 1129137, currency: "MXN", frequency: "annual", ratio: [{ from: "", shares: 20 }],
    shareScale: { "2021-12-31": 1e6, "2022-12-31": 1e6 }, source: archive + "1129137/000114036126017486/ef20060642_20f.htm" },
  BHP: { cik: 811809, currency: "USD", frequency: "annual", ratio: [{ from: "", shares: 2 }],
    caveat: "Before the January 2022 unification, BHP Group Plc shares are valued at the BHP Group Limited price.", source: archive + "811809/000119312526354647/bhp-20260630.htm" },
  BTI: { cik: 1303523, currency: "GBP", frequency: "annual", ratio: oneToOne, source: archive + "1303523/000130352326000017/bti-20251231.htm" },
  E: { cik: 1002242, currency: "EUR", frequency: "annual", ratio: [{ from: "", shares: 2 }], source: archive + "1002242/000155485526000390/e-20251231.htm" },
  NOK: { cik: 924613, currency: "EUR", frequency: "annual", ratio: oneToOne, source: archive + "924613/000162828026015034/nok-20251231.htm" },
  NVO: { cik: 353278, currency: "DKK", frequency: "annual", ratio: oneToOne, source: archive + "353278/000035327826000012/nvo-20251231.htm",
    splits: [{ date: "2023-09-20", factor: 2 }] },
  RACE: { cik: 1648416, currency: "EUR", frequency: "annual", ratio: oneToOne, source: archive + "1648416/000164841626000024/race-20251231.htm" },
  RELX: { cik: 929869, currency: "GBP", frequency: "annual", ratio: oneToOne, source: archive + "929869/000110465926017277/relx-20251231x20f.htm" },
  RIO: { cik: 863064, currency: "USD", frequency: "annual", ratio: oneToOne,
    caveat: "Rio Tinto Limited shares are valued at the Rio Tinto plc price.", source: archive + "863064/000162828026009531/rio-20251231.htm" },
  SAP: { cik: 1000184, currency: "EUR", frequency: "annual", ratio: oneToOne, source: archive + "1000184/000110465926020058/sap-20251231x20f.htm" },
  // The FY2018 average count predates most of the shares issued for Shire.
  TAK: { cik: 1395064, currency: "JPY", frequency: "annual", ratio: [{ from: "", shares: 0.5 }], since: "2020-03-31", source: archive + "1395064/000139506426000177/tak-20260331.htm" },
  // Toyota split its shares 5-for-1 on October 1, 2021 and moved from 2 to 10 shares per ADS. The ADS price did not split.
  TM: { cik: 1094517, currency: "JPY", frequency: "annual", ratio: [{ from: "", shares: 2 }, { from: "2021-10-01", shares: 10 }],
    caveat: "Enterprise value includes debt that funds Toyota's financing business.", since: "2021-03-31", source: archive + "1094517/000119312526264811/d101983d20f.htm" },
  // The stored share counts adopt the 2021 split basis from this quarter.
  CP: { cik: 16875, currency: "CAD", frequency: "quarterly", ratio: oneToOne, since: "2019-12-31", source: archive + "16875/000001687526000008/cp-20251231.htm" },
  ENB: { cik: 895728, currency: "CAD", frequency: "quarterly", ratio: oneToOne, source: archive + "895728/000119312526049810/enb-20251231.htm" },
  // Stored counts are already ADS equivalents (five shares each). TSMC's first 6-K after a quarter
  // is a monthly revenue notice, so its date cannot show when quarterly earnings became public.
  TSM: { cik: 1046179, currency: "TWD", frequency: "quarterly", ratio: oneToOne, availableAfterDays: 45, source: archive + "1046179/000162828026025362/tsm-20251231.htm" },
};

export type ForeignInput = {
  end: string;
  /** Results count from the first close after this date. */
  available: string;
  operatingIncome: number | null;
  tax: number | null;
  pretax: number | null;
  cash: number | null;
  debt: number | null;
  sti?: number | null;
  /** Listed-security equivalents in billions, on the current split basis. */
  shares: number | null;
};

const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY_MS;
const addDays = (date: string, count: number) => new Date(Date.parse(date) + count * DAY_MS).toISOString().slice(0, 10);

/** Read each fiscal year from its own annual report. Conflicting or partial amounts stay missing. */
export function annualForeignInputs(facts: CompanyFacts, profile: Profile): ForeignInput[] {
  const points = (tag: string, unit: string): FactPoint[] => (["ifrs-full", "us-gaap"] as const)
    .flatMap(taxonomy => facts.facts?.[taxonomy]?.[tag]?.units?.[unit] ?? [])
    .filter(point => /^(?:20-F|40-F)$/.test(point.form ?? "") && Number.isFinite(point.val));
  const fullYear = (point: FactPoint) => {
    const length = point.start ? days(point.start, point.end) : 0;
    return length >= 350 && length <= 380;
  };

  const reports = new Map<string, { end: string; filed: string }>();
  for (const point of points("ProfitLossFromOperatingActivities", profile.currency)) {
    if (!point.accn || !point.filed || !fullYear(point)) continue;
    const report = reports.get(point.accn);
    if (!report || point.end > report.end) reports.set(point.accn, { end: point.end, filed: point.filed });
  }
  const original = new Map<string, { accession: string; filed: string }>();
  for (const [accession, { end, filed }] of reports) {
    const prior = original.get(end);
    if (days(end, filed) > 0 && days(end, filed) <= 200 && (!prior || filed < prior.filed)) original.set(end, { accession, filed });
  }

  return [...original].sort(([a], [b]) => a.localeCompare(b)).flatMap(([end, { accession, filed }]) => {
    if (profile.since && end < profile.since) return [];
    const read = (tag: string, annual: boolean, unit: string = profile.currency) => {
      const values = new Set(points(tag, unit).filter(point => point.accn === accession && point.end === end
        && (annual ? fullYear(point) : !point.start)).map(point => point.val));
      return values.size === 1 ? [...values][0] / 1e9 : null;
    };
    const total = read("Borrowings", false);
    const noncurrent = read("LongtermBorrowings", false);
    const allCurrent = read("CurrentBorrowingsAndCurrentPortionOfNoncurrentBorrowings", false);
    const combined = noncurrent != null && allCurrent != null ? noncurrent + allCurrent : null;
    // Some issuers tag net debt as Borrowings. A total below its own components is not a total.
    const debt = total != null && total >= Math.max(noncurrent ?? 0, (combined ?? 0) * 0.98) ? total : combined;
    const tagged = read("WeightedAverageShares", true, "shares");
    const average = tagged == null ? null : tagged * (profile.shareScale?.[end] ?? 1);
    const ratio = profile.ratio.findLast(({ from }) => from <= filed)?.shares;
    const factor = (profile.splits ?? []).reduce((product, split) => filed < split.date ? product * split.factor : product, 1);
    return [{
      end, available: filed,
      operatingIncome: read("ProfitLossFromOperatingActivities", true),
      tax: read("IncomeTaxExpenseContinuingOperations", true),
      pretax: read("ProfitLossBeforeTax", true),
      cash: read("CashAndCashEquivalents", false),
      debt, shares: average != null && average > 0 && ratio ? average / ratio * factor : null,
    }];
  });
}

/** Match stored quarters to the date each result became public. */
export function quarterlyForeignInputs(
  edgar: EdgarFundamentals, profile: Profile, filings: { date: string; filed?: string; form?: string }[],
): ForeignInput[] {
  const filed = new Map<string, string>();
  for (const filing of filings) {
    if (!filing.filed || filing.filed <= filing.date || !/^10-[QK]$/.test(filing.form ?? "")) continue;
    const prior = filed.get(filing.date);
    if (!prior || filing.filed < prior) filed.set(filing.date, filing.filed);
  }
  const at = (series: { ends: string[]; values: number[] }) => new Map(series.ends.map((end, index) => [end, series.values[index]]));
  const [tax, pretax] = [at(edgar.tax), at(edgar.pretax)];
  return edgar.operatingIncome.ends.flatMap((end, index) => {
    const available = profile.availableAfterDays ? addDays(end, profile.availableAfterDays) : filed.get(end);
    if (!available || (profile.since && end < profile.since)) return [];
    const balance = edgar.balances[end];
    return [{
      end, available, operatingIncome: edgar.operatingIncome.values[index],
      tax: tax.get(end) ?? null, pretax: pretax.get(end) ?? null, cash: balance?.cash ?? null,
      debt: balance?.debtStatus === "confirmed_zero" ? 0 : balance?.debtStatus === "reported" ? balance.debt : null,
      sti: balance?.sti, shares: balance?.reportedShares ?? balance?.shares ?? null,
    }];
  });
}

// Above this, operating profit is too close to zero for the ratio to describe value.
const MAX_MEANINGFUL_MULTIPLE = 200;

type Period = { end: string; available: string } & (
  | { reason: string }
  | { reason?: undefined; nopat: number; netDebt: number; shares: number });

function valuationPeriods(inputs: ForeignInput[], annual: boolean, annualRates: ForeignInput[]): Period[] {
  const amounts = (rows: ForeignInput[], key: "tax" | "pretax") =>
    new Map(rows.flatMap(row => row[key] == null ? [] : [[row.end, row[key]] as [string, number]]));
  const ends = inputs.map(({ end }) => end);
  const [tax, pretax] = [amounts(inputs, "tax"), amounts(inputs, "pretax")];
  const yearEnds = annualRates.map(({ end }) => end);
  const [yearTax, yearPretax] = [amounts(annualRates, "tax"), amounts(annualRates, "pretax")];

  // The latest reported rate, or the issuer's own last usable one within two years.
  function taxRate(index: number) {
    for (let i = index; i >= 0 && days(ends[i], ends[index]) <= 740; i--) {
      const rate = normalizedRate(ends, i, tax, pretax, annual);
      if (rate != null) return rate;
    }
    for (let i = yearEnds.length - 1; i >= 0; i--) {
      if (annualRates[i].available > inputs[index].available || days(yearEnds[i], ends[index]) > 740) continue;
      const rate = normalizedRate(yearEnds, i, yearTax, yearPretax, true);
      if (rate != null) return rate;
    }
    return null;
  }

  return inputs.map((input, index): Period => {
    const { end, available, cash, debt, sti, shares } = input;
    const unavailable = (reason: string) => ({ end, available, reason });
    const window = annual ? [input] : inputs.slice(Math.max(0, index - 3), index + 1);
    if (!annual && (window.length < 4 || window.slice(1).some((row, i) => !isFiscalQuarterGap(days(window[i].end, row.end))))) {
      return unavailable("nonconsecutive operating quarters");
    }
    if (window.some(row => row.operatingIncome == null || !Number.isFinite(row.operatingIncome))) return unavailable("invalid NOPAT data");
    const operating = window.reduce((sum, row) => sum + row.operatingIncome!, 0);
    if (operating <= 0) return unavailable("nonpositive NOPAT");
    const rate = taxRate(index);
    if (rate == null) return unavailable("missing tax rate");
    if (cash == null || cash < 0) return unavailable("missing cash");
    if (debt == null || debt < 0) return unavailable("missing debt");
    if (shares == null || shares <= 0) return unavailable("missing usable shares");
    // A jump this large without a recorded split means the share basis changed.
    const prior = inputs[index - 1]?.shares;
    if (prior && Math.max(prior, shares) / Math.min(prior, shares) > 1.45) return unavailable("unverified share count");
    return { end, available, nopat: operating * (1 - rate), netDebt: debt - cash - (sti ?? 0), shares };
  });
}

export function foreignDailyHistory(
  inputs: ForeignInput[], history: StockHistory, usdPerLocal: (date: string) => number | null,
  options: { annual: boolean; splits?: Split[]; annualRates?: ForeignInput[] },
): DailyValuation[] {
  const periods = valuationPeriods(inputs, options.annual, options.annualRates ?? [])
    .sort((a, b) => a.available.localeCompare(b.available) || a.end.localeCompare(b.end));
  // Shares are on the current basis. Put any older, unadjusted closes on the same one.
  const splits = (options.splits ?? []).filter(({ date }) => date > history.dates[0] && date <= history.asOf)
    .map(split => ({ ...split, inPrices: rawPriceSplitFactor(history, split) }));
  // Annual reports arrive about once a year. Quarterly results keep the existing limit.
  const maxAge = options.annual ? 400 : 185;
  let next = 0;
  let period: Period | undefined;
  return history.dates.flatMap<DailyValuation>((date, index) => {
    while (periods[next] && periods[next].available < date) {
      const candidate = periods[next++];
      if (!period || candidate.end >= period.end) period = candidate;
    }
    if (!period) return [];
    const result = (reason: string) => [{ date, filed: period!.available, point: null, reason }];
    if (days(period.available, date) > maxAge) return result("outdated financial filing");
    if (period.reason !== undefined) return result(period.reason);
    const raw = history.rawCloses?.[index];
    if (raw == null || !Number.isFinite(raw) || raw <= 0) return result("missing usable closing price");
    if (splits.some(split => date < split.date && split.inPrices == null)) return result("unverified share count");
    const close = raw / splits.reduce((product, split) => date < split.date ? product * split.inPrices! : product, 1);
    const rate = usdPerLocal(date);
    if (rate == null || rate <= 0) return result("missing exchange rate");
    const ev = close / rate * period.shares + period.netDebt;
    if (!Number.isFinite(ev) || ev <= 0) return result("nonpositive or invalid EV");
    if (ev / period.nopat > MAX_MEANINGFUL_MULTIPLE) return result("near-zero NOPAT");
    return [{ date, filed: period.available, point: { quarter: period.end, close, ev, nopat: period.nopat, ev_nopat: ev / period.nopat } }];
  });
}

async function annualFacts(cik: number) {
  const latest = await latestFinancialFiling(cik).catch(() => undefined);
  if (!latest || !/^(?:20-F|40-F)$/.test(latest.form)) return loadCompanyFacts(cik);
  // Company Facts can lag new annual reports, so read the filing itself when needed.
  return loadFormalFilingFacts(cik, latest).catch(() => loadCompanyFacts(cik));
}

export async function buildForeignValuationHistory(ticker: string, prices = readCachedPrices(ticker, true)): Promise<DailyValuationHistory | null> {
  const profile = FOREIGN_VALUATIONS[ticker];
  if (!profile) return null;
  const annual = profile.frequency === "annual";
  const [history, sessions] = await Promise.all([prices, readMarketSessions()]);
  if (!history?.dates.length) return { daily: [], unavailable: { reason: "Daily closing prices are missing." } };

  let inputs: ForeignInput[];
  let annualRates: ForeignInput[] = [];
  if (annual) {
    inputs = annualForeignInputs(await annualFacts(profile.cik), profile);
  } else {
    const stored = await readTicker(ticker);
    const edgar = stored && await readQuarterlyFundamentals({ ...stored, cik: stored.cik ?? profile.cik }, profile.currency);
    if (!edgar) return { daily: [], unavailable: { reason: "Company financial filings are missing." } };
    const [filings, facts] = await Promise.all([
      profile.availableAfterDays ? [] : listFinancialFilings(profile.cik, "2015-01-01"),
      ticker === "TSM" ? annualFacts(profile.cik) : null,
    ]);
    inputs = quarterlyForeignInputs(edgar, profile, filings);
    if (facts) annualRates = annualForeignInputs(facts, profile);
  }
  // Every listing covered here trades in New York in U.S. dollars.
  const sameCurrency = profile.currency === "USD";
  const usdPerLocal = sameCurrency ? () => 1 : await loadUsdSpotRates(profile.currency, history.asOf);
  if (!usdPerLocal) return { daily: [], unavailable: { reason: "Exchange rates are unavailable for this company's reporting currency." } };

  const daily = foreignDailyHistory(inputs, history, usdPerLocal, { annual, splits: profile.splits, annualRates });
  const result = continuousDailyHistory(daily, history.asOf, sessions.filter(date => date <= history.asOf), history.dates[0], true);
  if (!result.daily.length) {
    // The shared explanation describes quarterly filers.
    return annual && result.unavailable?.reason.includes("four reported operating quarters")
      ? { daily: [], unavailable: { ...result.unavailable, reason: "Earlier trading dates have no matching annual report in SEC structured data." } }
      : result;
  }
  const latest = result.daily.at(-1)!.point!.quarter;
  return { ...result, basis: { currency: profile.currency, frequency: profile.frequency,
    note: [annual ? `Uses SEC annual reports, latest fiscal year ended ${latest}.` : "Uses trailing 12-month results from SEC filings.",
      sameCurrency ? "" : `Prices are converted to ${profile.currency} at Federal Reserve H.10 rates.`,
      profile.caveat ?? "", "Not included in the stock's signal."].filter(Boolean).join(" ") } };
}

export const loadForeignValuationHistory = cacheStockValuation("foreign-valuation-v2", (ticker: string) => buildForeignValuationHistory(ticker));
