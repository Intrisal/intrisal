import { createHash } from "node:crypto";
import { unstable_cache } from "next/cache";
import { NextResponse } from "next/server";
import { readQuoteCatalog } from "@/lib/quoteCatalog";
import { readStrongBuysCache } from "@/lib/stockStore";
import { currentHighBusinessRiskTickers } from "@/lib/currentBusinessRisk";
import { applyHighBusinessRiskSignal } from "@/lib/stockSignal";

const signalCatalog = unstable_cache(async () => {
  const snapshot = await readStrongBuysCache();
  return Object.fromEntries((snapshot?.rows ?? []).map(({ ticker, signal, caution }) =>
    [ticker, { signal, caution }]));
}, ["holdings-signal-catalog-v1"], { revalidate: 300 });

export async function GET(request: Request) {
  try {
    const [catalog, baseSignals, highRiskTickers] = await Promise.all([
      readQuoteCatalog(), signalCatalog().catch(() => undefined), currentHighBusinessRiskTickers(),
    ]);
    const signals = baseSignals && { ...baseSignals };
    if (signals) {
      for (const ticker of highRiskTickers) {
        signals[ticker] = applyHighBusinessRiskSignal(signals[ticker] ?? { signal: "Sell", caution: false }, true);
      }
    }
    const etag = '"' + createHash("sha256").update(catalog.etag).update(JSON.stringify(signals ?? null)).digest("base64url") + '"';
    const headers = { "Cache-Control": "private, no-cache", ETag: etag };
    if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
    return NextResponse.json({ quotes: catalog.quotes, names: catalog.names, signals }, { headers });
  } catch {
    return NextResponse.json({ error: "Closing prices are unavailable." }, { status: 502 });
  }
}
