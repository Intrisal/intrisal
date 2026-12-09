import { unstable_cache } from "next/cache";

export const valuationCacheTag = (ticker: string) => `stock-valuations:${ticker}`;
export const valuationFilingsTag = (ticker: string) => `valuation-filings:${ticker}`;

/** Share public valuation results across routes and deduplicate concurrent cache misses. */
export function cacheStockValuation<T>(key: string, load: (ticker: string) => Promise<T>) {
  const pending = new Map<string, Promise<T>>();
  return (ticker: string) => {
    const existing = pending.get(ticker);
    if (existing) return existing;
    const cached = unstable_cache(load, [key], {
      revalidate: 3600,
      tags: ["stock-valuations", valuationCacheTag(ticker)],
    });
    const request = cached(ticker).finally(() => pending.delete(ticker));
    pending.set(ticker, request);
    return request;
  };
}
