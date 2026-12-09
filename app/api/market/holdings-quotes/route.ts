import { unstable_cache } from "next/cache";
import { NextResponse } from "next/server";
import { listSignalHistoryTickers, readStoredQuotes, readStrongBuysCache } from "@/lib/stockStore";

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

const signalCatalog = unstable_cache(async () => {
  const snapshot = await readStrongBuysCache();
  return Object.fromEntries((snapshot?.rows ?? []).map(({ ticker, signal, caution }) =>
    [ticker, { signal, caution }]));
}, ["holdings-signal-catalog-v1"], { revalidate: 300 });

export async function GET() {
  try {
    const [quotes, signals] = await Promise.all([quoteCatalog(), signalCatalog().catch(() => undefined)]);
    return NextResponse.json({ ...quotes, signals }, { headers: { "Cache-Control": "private, max-age=120" } });
  } catch {
    return NextResponse.json({ error: "Closing prices are unavailable." }, { status: 502 });
  }
}
