import { unstable_cache } from "next/cache";
import { NextResponse } from "next/server";
import { resolveCik, secFetch } from "@/lib/edgar";
import { normalizeTicker } from "@/lib/market";
import { getFilingSummary } from "@/lib/edgarFilingSummaries";
import type { Filing, FilingFeed, FilingSummaries } from "@/lib/filingTypes";

export const maxDuration = 45;

type SubmissionRows = {
  accessionNumber: string[];
  form: string[];
  filingDate: string[];
  acceptanceDateTime?: string[];
  items?: string[];
  primaryDocDescription?: string[];
  reportDate?: string[];
  primaryDocument?: string[];
};

type Feed = FilingFeed & { checkedAt: string };

const cached = new Map<number, Feed>();
const pending = new Map<number, Promise<Feed>>();
const maxCacheEntries = 256;
const periodicEarningsForms = new Set(["10-Q", "10-K", "20-F", "40-F"]);

async function loadFeed(cik: number): Promise<Feed> {
  const response = await secFetch(`https://data.sec.gov/submissions/CIK${String(cik).padStart(10, "0")}.json`);
  const { filings: { recent } } = await response.json() as { filings: { recent: SubmissionRows } };
  const ranked = recent.accessionNumber.flatMap((accession, index) => {
    const date = recent.filingDate[index];
    const form = recent.form[index];
    if (!/^\d{10}-\d{2}-\d{6}$/.test(accession) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !form) return [];
    const url = `https://www.sec.gov/Archives/edgar/data/${cik}/${accession.replaceAll("-", "")}/${accession}-index.htm`;
    const base = form.replace(/\/A$/, "");
    const earningsRelease = (base === "8-K" && /\b2\.02\b/.test(recent.items?.[index] ?? "")) ||
      (base === "6-K" && /\b(?:earnings release|financial results|quarterly results|interim results|half.year results|annual results)\b/i.test(recent.primaryDocDescription?.[index] ?? ""));
    return [{ base, acceptedAt: recent.acceptanceDateTime?.[index] ?? "",
      filing: { accession, form, date, url, reportDate: recent.reportDate?.[index],
        document: recent.primaryDocument?.[index], ...(earningsRelease && { earningsRelease }) } satisfies Filing }];
  }).sort((a, b) => b.filing.date.localeCompare(a.filing.date) || b.acceptedAt.localeCompare(a.acceptedAt));
  const latestMatching = (predicate: (row: typeof ranked[number]) => boolean) =>
    ranked.filter(predicate).slice(0, 5).map(row => row.filing);
  const releases = ranked.filter(({ filing }) => filing.earningsRelease && !filing.form.endsWith("/A"))
    .slice(0, 20).map(({ filing }) => filing);
  const reports = ranked
    .map(({ filing }) => filing)
    .filter(({ form }) => periodicEarningsForms.has(form))
    .sort((a, b) => reportPeriod(b).localeCompare(reportPeriod(a)));
  const latestReport = reports[0];
  // Prefer the results release when it covers the latest reported period or a newer one.
  const latestRelease = releases[0];
  const latestEarnings = latestRelease && (!latestReport || latestRelease.date >= reportPeriod(latestReport))
    ? latestRelease : latestReport ?? null;
  // Use report filings only when we don't have a release for that reporting period.
  const reportDates = reports.slice(0, 20).filter(report =>
    !releases.some(release => release.date >= reportPeriod(report) && release.date <= report.date),
  ).map(report => report.date);
  const earningsDates = [...new Set([...releases.map(release => release.date), ...reportDates])].sort();
  return {
    checkedAt: new Date().toISOString(),
    filings: ranked.slice(0, 5).map(row => row.filing),
    latestEarnings,
    earningsDates,
    categories: {
      earnings: latestMatching(({ base, filing }) =>
        !!filing.earningsRelease || periodicEarningsForms.has(base)),
      insider: latestMatching(({ base }) => base === "4" || base === "5"),
      updates: latestMatching(({ base }) => base === "8-K" || base === "6-K"),
      proxy: latestMatching(({ base }) => /^(?:DEF|PRE|DEFA|DEFM|PREM) ?14A$/.test(base)),
      ownership: latestMatching(({ base }) => /^(?:SC )?13[DG]$/.test(base) || base === "3" || base === "144"),
    },
  };
}

const readSharedFeed = unstable_cache(loadFeed, ["edgar-filing-feed-v1"], { revalidate: 60 });

function rememberFeed(cik: number, feed: Feed) {
  cached.delete(cik);
  cached.set(cik, feed);
  if (cached.size > maxCacheEntries) {
    const oldest = cached.keys().next().value;
    if (oldest !== undefined) cached.delete(oldest);
  }
  return feed;
}

function reportPeriod({ reportDate, date }: Filing) {
  return reportDate && /^\d{4}-\d{2}-\d{2}$/.test(reportDate) && reportDate <= date ? reportDate : date;
}

async function summarize(cik: number, feed: Feed) {
  const eligible = [...(feed.categories?.earnings ?? []), ...(feed.categories?.insider ?? []),
    ...(feed.categories?.updates.filter(filing => filing.earningsRelease) ?? [])];
  const filings = new Map(eligible.map(filing => [filing.accession, filing]));
  const summaries: FilingSummaries = Object.fromEntries(await Promise.all([...filings.values()].map(async filing => {
    try {
      return [filing.accession, await getFilingSummary(cik, filing)] as const;
    } catch {
      return [filing.accession, null] as const;
    }
  })));
  return NextResponse.json({ summaries });
}

export async function GET(request: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const ticker = normalizeTicker((await params).ticker);
  if (!/^[A-Z0-9][A-Z0-9.-]{0,14}$/.test(ticker)) {
    return NextResponse.json({ error: "Invalid ticker" }, { status: 400 });
  }
  try {
    const summariesOnly = new URL(request.url).searchParams.get("summaries") === "1";
    const cik = await resolveCik(ticker);
    if (cik === null) return NextResponse.json(summariesOnly ? { summaries: {} } : { filings: [], checkedAt: null, noIssuer: true });
    const respond = (feed: Feed) => summariesOnly ? summarize(cik, feed) : NextResponse.json(feed);
    const previous = cached.get(cik);
    if (previous && Date.now() - Date.parse(previous.checkedAt) < 55_000) return await respond(previous);
    let refresh = pending.get(cik);
    if (!refresh) {
      refresh = readSharedFeed(cik).then((feed) => rememberFeed(cik, feed)).finally(() => pending.delete(cik));
      pending.set(cik, refresh);
    }
    try {
      return await respond(await refresh);
    } catch (error) {
      if (previous) return await respond({ ...previous, stale: true });
      throw error;
    }
  } catch {
    return NextResponse.json({ error: "SEC filings are temporarily unavailable" }, { status: 503 });
  }
}
