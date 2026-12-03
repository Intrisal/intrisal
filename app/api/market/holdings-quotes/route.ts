import { unstable_cache } from "next/cache";
import { NextResponse } from "next/server";
import { listSignalHistoryTickers, readStoredQuotes } from "@/lib/stockStore";

const quoteCatalog = unstable_cache(async () => {
  const tickers = await listSignalHistoryTickers();
  const batches = [];
  for (let i = 0; i < tickers.length; i += 300) batches.push(readStoredQuotes(tickers.slice(i, i + 300), true));
  const results = await Promise.all(batches);
  return {
    quotes: Object.assign({}, ...results.map(result => result.quotes)),
    names: Object.assign({}, ...results.map(result => result.names)),
  };
}, ["holdings-quote-catalog-v1"], { revalidate: 300 });

export async function GET() {
  try {
    return NextResponse.json(await quoteCatalog(), { headers: { "Cache-Control": "private, max-age=120" } });
  } catch {
    return NextResponse.json({ error: "Closing prices are unavailable." }, { status: 502 });
  }
}
