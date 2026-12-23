import { loadAdvancedKpiDates } from "@/lib/advancedKpiProjection";
import { unstable_cache } from "next/cache";
import { advancedFactRows, comparativeRows, mercadoReleaseRows, reportedFlowRows } from "@/lib/advancedUpdates";
import { companyKpiTicker } from "@/lib/companyKpiMetrics";
import { listFinancialFilings, loadCompanyFacts, secFetch, type FinancialFiling } from "@/lib/edgar";
import { earningsExhibitUrls, parsePreliminaryEarnings } from "@/lib/preliminaryEarnings";
import { historicalMetrics } from "@/lib/secAdvanced";
import { readAdvancedComparatives, saveAdvancedRows, saveReleaseMetrics } from "@/lib/stockStore";

// Cache completed accessions only. A filing can appear on EDGAR before its
// Company Facts are available, so leave a lagging accession eligible for retry.
const refreshFacts = unstable_cache(async (ticker: string, cik: number, accession: string, date: string) => {
  const facts = await loadCompanyFacts(cik, true);
  if (Number(facts.cik) !== cik) throw new Error("Unexpected Company Facts registrant");
  const rows = advancedFactRows(ticker, facts);
  if (facts.facts?.["us-gaap"]?.InterestIncomeExpenseNet || facts.facts?.["us-gaap"]?.PremiumsEarnedNet) {
    rows.push(...reportedFlowRows(ticker, facts, { date, accession }, await readAdvancedComparatives(ticker, date)));
  }
  if (!Object.values(facts.facts ?? {}).some(ns => Object.values(ns).some(tag =>
    Object.values(tag.units ?? {}).some(points => points.some(p => p.accn === accession))))) {
    throw new Error("Awaiting matching SEC facts for " + accession);
  }
  if (await saveAdvancedRows(rows)) await loadAdvancedKpiDates(ticker);
  return true;
}, ["advanced-balances-v2"], { revalidate: 30 * 86400 });

const refreshExhibit = unstable_cache(async (ticker: string, cik: number, accession: string, filed: string, currency: string) => {
  const history = [...historicalMetrics(ticker), ...await readAdvancedComparatives(ticker, filed)];
  if (!history.length && ticker !== "MELI") return false;
  for (const url of await earningsExhibitUrls(cik, accession)) {
    const html = await (await secFetch(url)).text();
    const release = parsePreliminaryEarnings(html, url, filed, currency);
    if (release) await saveReleaseMetrics(ticker, release);
    const rows = ticker === "MELI" ? mercadoReleaseRows(html, filed, url)
      .filter(row => row.period_end > historicalMetrics(ticker).find(m => m.label === row.metric_name)!.dates.at(-1)!)
      : comparativeRows(ticker, html, filed, url, history);
    if (await saveAdvancedRows(rows) || release?.metrics && Object.keys(release.metrics).length) await loadAdvancedKpiDates(ticker);
  }
  return true;
}, ["advanced-exhibits-v3"], { revalidate: 30 * 86400 });

export async function refreshAdvancedReports(symbol: string, cik: number, filings: FinancialFiling[], currency: string) {
  let errors = 0;
  const ticker = companyKpiTicker(symbol);
  const latest = filings.filter(f => !f.earningsRelease && !f.sixK && f.cik === cik)
    .sort((a,b) => b.date.localeCompare(a.date))[0];
  if (latest && historicalMetrics(ticker).some(m => !m.sources?.[0]?.release && m.dates.at(-1)! < latest.date
      && (!m.label.endsWith(" (Annual)") || latest.form !== "10-Q"))) {
    await refreshFacts(ticker, cik, latest.accession, latest.date).catch(error => {
      errors++;
      console.warn("Advanced facts", ticker, error);
    });
  }
  const releases = filings.filter(f => (f.earningsRelease || f.sixK) && f.cik === cik && f.filed && Date.parse(f.filed) >= Date.now() - 200 * 86400000)
    .sort((a,b) => b.filed!.localeCompare(a.filed!)).slice(0,2);
  for (const f of releases.reverse()) {
    await refreshExhibit(ticker, cik, f.accession, f.filed!, currency)
      .catch(error => {
        errors++;
        console.warn("Advanced release", ticker, f.accession, error);
      });
  }
  return errors;
}

// Check new filings immediately, then sweep the tracked universe even when
// a filing fell out of the SEC's 100-entry feed or the feed was unavailable.
export const checkAdvancedIssuer = unstable_cache(async (ticker: string, cik: number, currency: string, _trigger: string) => {
  const since = new Date(Date.now() - 500 * 86400000).toISOString().slice(0, 10);
  const filings = await listFinancialFilings(cik, since, false, {
    recentOnly: true, includeForeignAnnual: true, includeSixK: true,
    includeEarningsReleases: true, includeDividendNotices: false,
  });
  return refreshAdvancedReports(ticker, cik, filings, currency);

}, ["advanced-issuer-v2"], { revalidate: 3600 });
