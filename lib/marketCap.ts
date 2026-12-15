import type { EdgarFundamentals } from "@/lib/edgar";

export function currentMarketCap(ticker: string, filing: EdgarFundamentals, close: number | null) {
  if (close == null || !Number.isFinite(close) || close <= 0) return null;
  const end = filing.revenue.ends.at(-1) ?? "";
  let shares = filing.sharesOutstandingBillions;
  // The 2026 Q3 cover discloses both Mastercard common classes. The stored
  // fact is a subset, so use the verified consolidated share count for Q3.
  // https://www.sec.gov/Archives/edgar/data/1141391/000114139126000124/ma-20260930.htm
  if (ticker === "MA" && end === "2026-09-30") shares = (864_657_109 + 6_519_005) / 1e9;
  // These legacy snapshots have unverified class-level counts. A single class
  // price must not be multiplied by a different class's share count.
  if (end <= "2026-09-30" && ["V", "BRK.B", "FOX", "FOXA", "SPG", "IBKR"].includes(ticker)) return null;
  const basis = filing.balances[end]?.reportedShares ?? filing.balances[end]?.shares;
  if (shares == null || !Number.isFinite(shares) || shares <= 0) return null;
  if (basis && Math.max(shares, basis) / Math.min(shares, basis) > 2) return null;
  return close * shares;
}
