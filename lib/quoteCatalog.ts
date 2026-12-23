import { createHash } from "node:crypto";
import { unstable_cache } from "next/cache";
import { listSignalHistoryTickers, readHoldingsRatingCatalog, readStoredQuotes } from "@/lib/stockStore";

export const readRatingCatalog = unstable_cache(
  readHoldingsRatingCatalog, ["holdings-rating-catalog-v1"], { revalidate: 300 },
);

/** An account-independent catalog keeps encrypted holdings symbols off the server. */
export const readQuoteCatalog = unstable_cache(async () => {
  const tickers = await listSignalHistoryTickers();
  const batches = [];
  for (let offset = 0; offset < tickers.length; offset += 300) {
    batches.push(readStoredQuotes(tickers.slice(offset, offset + 300), true));
  }
  const results = await Promise.all(batches);
  const names: Record<string, string> = Object.assign({}, ...results.map(result => result.names));
  const catalog: Awaited<ReturnType<typeof readStoredQuotes>> = {
    quotes: Object.assign({}, ...results.map(result => result.quotes)),
    names: Object.fromEntries(tickers.flatMap(ticker => names[ticker] ? [[ticker, names[ticker]]] : [])),
  };
  const etag = '"' + createHash("sha256").update(JSON.stringify(catalog)).digest("base64url") + '"';
  return { ...catalog, etag };
}, ["quote-catalog-v2"], { revalidate: 300, tags: ["stock-prices"] });
