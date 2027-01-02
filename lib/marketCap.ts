import type { EdgarFundamentals } from "@/lib/edgar";
import { VERIFIED_SHARE_SPLITS } from "@/lib/shareSplits";
import listedCounts from "@/data/listed-share-counts.json";

const MAX_COUNT_AGE = 550 * 86400000;
// Each listed line has its own price, so the whole company is valued at the line being shown.
const counts: Record<string, { shares: number; perListedShare: number; date: string; source: string }> = listedCounts;

/** Reviewed ordinary shares from a foreign issuer's annual report, in units of the listed security. */
export function reviewedListedShares(ticker: string, now = Date.now()) {
  const count = counts[ticker];
  if (!count || now - Date.parse(count.date) > MAX_COUNT_AGE) return null;
  return { billions: count.shares / count.perListedShare / 1e9, date: count.date, source: count.source };
}

/** Shares per share counted in the latest filing, when a split has taken effect since. */
function splitSince(ticker: string, date: string, now: number) {
  return (VERIFIED_SHARE_SPLITS[ticker] ?? []).filter((split) => date && split.date > date && Date.parse(split.date) <= now)
    .reduce((product, split) => product * split.factor, 1);
}

export function currentMarketCap(ticker: string, filing: EdgarFundamentals, close: number | null, now = Date.now()) {
  if (close == null || !Number.isFinite(close) || close <= 0) return null;
  const end = filing.revenue.ends.at(-1) ?? "";
  const reviewed = reviewedListedShares(ticker, now);
  if (reviewed && reviewed.date > (filing.sharesOutstandingAsOf ?? "")) return close * reviewed.billions;
  const shares = filing.sharesOutstandingBillions;
  if (shares == null || !Number.isFinite(shares) || shares <= 0) return null;
  // A count read from the cover of the latest filing includes every share class.
  if (filing.sharesOutstandingAsOf && filing.sharesOutstandingAsOf >= end) return close * shares * splitSince(ticker, filing.sharesOutstandingAsOf, now);
  // These legacy snapshots have unverified class-level counts. A single class
  // price must not be multiplied by a different class's share count.
  if (end <= "2026-09-30" && ["V", "BRK.A", "BRK.B", "FOX", "FOXA", "SPG", "IBKR"].includes(ticker)) return null;
  const basis = filing.balances[end]?.reportedShares ?? filing.balances[end]?.shares;
  if (basis && Math.max(shares, basis) / Math.min(shares, basis) > 2) return null;
  return close * shares * splitSince(ticker, end, now);
}
