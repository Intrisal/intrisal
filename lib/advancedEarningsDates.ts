import releases from "@/data/advanced-earnings-releases.json";
import type { FinancialFiling } from "@/lib/edgar";
import type { CompanyKpiHistory } from "@/lib/stockStore";

// The 8-K cover date reflects an earlier event. The attached release is dated October 21.
// https://www.sec.gov/Archives/edgar/data/1326801/000162828026066700/meta-09302026xexhibit991.htm
export function earningsAnnouncementDate(filing: FinancialFiling) {
  // FactSet's cover date precedes the dated press release by one day.
  // https://www.sec.gov/Archives/edgar/data/1013237/000162828026079909/fdsq12027earningsrelease.htm
  if (filing.accession === "0001628280-26-079909") return "2026-12-17";
  return filing.accession === "0001628280-26-066700" ? "2026-10-21" : filing.date;
}

// Issuer releases verified independently of the SEC posting timestamp.
const issuerDates: Record<string, Record<string, string>> = {
  FDS: { "2026-11-30": "2026-12-17" },
  ASML: {
    // Q4 results, SEC 6-K accessions 0000937966-{17,18,19}-000003.
    "2016-12-31": "2017-01-18",
    "2017-12-31": "2018-01-17",
    "2018-12-31": "2019-01-23",
  },
  MS: {
    // https://www.morganstanley.com/content/dam/msdotcom/en/about-us-ir/shareholder/2q2019.pdf
    "2019-06-30": "2019-07-18",
  },
  META: {
    // https://investor.atmeta.com/investor-news/press-release-details/2012/Facebook-Reports-Second-Quarter-2012-Results/default.aspx
    "2012-06-30": "2012-07-26",
    // https://investor.atmeta.com/investor-news/press-release-details/2013/Facebook-Reports-Fourth-Quarter-and-Full-Year-2012-Results/default.aspx
    "2012-12-31": "2013-01-30",
    // https://investor.atmeta.com/investor-news/press-release-details/2013/Facebook-Reports-First-Quarter-2013-Results/default.aspx
    "2013-03-31": "2013-05-01",
    // https://investor.atmeta.com/investor-news/press-release-details/2013/Facebook-Reports-Third-Quarter-2013-Results/default.aspx
    "2013-09-30": "2013-10-30",
    // https://investor.atmeta.com/investor-news/press-release-details/2014/Facebook-Reports-Fourth-Quarter-and-Full-Year-2013-Results/default.aspx
    "2013-12-31": "2014-01-29",
    // https://investor.atmeta.com/investor-news/press-release-details/2014/Facebook-Reports-First-Quarter-2014-Results/default.aspx
    "2014-03-31": "2014-04-23",
    // https://investor.atmeta.com/investor-news/press-release-details/2014/Facebook-Reports-Third-Quarter-2014-Results/default.aspx
    "2014-09-30": "2014-10-28",
    // https://investor.atmeta.com/investor-news/press-release-details/2015/Facebook-Reports-Second-Quarter-2015-Results/default.aspx
    "2015-06-30": "2015-07-29",
    // https://investor.atmeta.com/investor-news/press-release-details/2017/Facebook-Reports-Fourth-Quarter-and-Full-Year-2016-Results/default.aspx
    "2016-12-31": "2017-02-01",
    // https://investor.atmeta.com/investor-news/press-release-details/2019/Facebook-Reports-Third-Quarter-2019-Results/default.aspx
    "2019-09-30": "2019-10-30",
  },
  MSFT: {
    // https://www.microsoft.com/en-us/investor/earnings/fy-2015-q4/press-release-webcast
    "2015-06-30": "2015-07-21",
  },
};

export function issuerEarningsDate(ticker: string, period: string) {
  const backfilled: Record<string, Record<string, { date: string; source: string }>> = releases;
  return issuerDates[ticker]?.[period] ?? backfilled[ticker]?.[period]?.date;
}

export function matchAdvancedEarningsDates(ticker: string, metrics: CompanyKpiHistory[], filings: FinancialFiling[], includeBackfill = true) {
  const releases = filings.filter(filing => filing.earningsRelease && filing.filed && filing.date <= filing.filed);
  const byAccession = new Map(releases.map(filing => [filing.accession.replaceAll("-", ""), earningsAnnouncementDate(filing)]));
  const direct: Record<string, string> = {};
  const inferred: Record<string, string> = {};

  for (const metric of metrics) {
    metric.sources?.forEach((source, index) => {
      const period = metric.dates[index];
      const accession = source.url.match(/^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/\d+\/(\d{18})\//i)?.[1];
      const date = source.release && accession ? byAccession.get(accession) : undefined;
      if (date && date >= period && Date.parse(date) - Date.parse(period) <= 120 * 86_400_000
        && (!direct[period] || date < direct[period])) direct[period] = date;
    });
  }

  const periods = new Set(metrics.flatMap(metric => metric.dates));
  for (const report of filings) {
    if (report.earningsRelease || report.sixK || !report.filed || !periods.has(report.date) || direct[report.date]) continue;
    const reportDay = Date.parse(report.filed);
    // Keep the original adjacent-release match. For companies filing weeks
    // later, widen only when there is a single Item 2.02 in the cycle.
    const end = Date.parse(report.date);
    const cycle = new Set(releases.map(earningsAnnouncementDate).filter(date => date > report.date
      && Date.parse(date) <= reportDay));
    const adjacent = [...cycle].filter(date => Date.parse(date) >= reportDay - 86_400_000);
    const [only] = cycle;
    const unambiguous = cycle.size === 1 && reportDay - end <= 90 * 86_400_000
      && Date.parse(only) - end >= 7 * 86_400_000;
    const date = adjacent.length === 1 ? adjacent[0] : unambiguous ? only : undefined;
    if (date && (!inferred[report.date] || date < inferred[report.date])) inferred[report.date] = date;
  }
  for (const period of periods) {
    const date = includeBackfill ? issuerEarningsDate(ticker, period) : issuerDates[ticker]?.[period];
    if (date) {
      direct[period] = date;
      delete inferred[period];
    }
  }
  return { direct, inferred, dates: { ...inferred, ...direct } };
}
