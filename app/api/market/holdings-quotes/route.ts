import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { readQuoteCatalog, readRatingCatalog } from "@/lib/quoteCatalog";
import { currentRiskSignalRules } from "@/lib/currentBusinessRisk";
import { applyRiskOutlookSignal } from "@/lib/stockSignal";

export async function GET(request: Request) {
  try {
    const [catalog, ratings, riskRules] = await Promise.all([
      readQuoteCatalog(), readRatingCatalog().catch(() => undefined), currentRiskSignalRules(),
    ]);
    const signals = ratings && { ...ratings.signals };
    if (signals) {
      for (const [ticker, rule] of riskRules) {
        if (signals[ticker] || rule === "force-sell") {
          signals[ticker] = applyRiskOutlookSignal(signals[ticker] ?? { signal: "Sell", caution: false }, rule);
        }
      }
    }
    const metrics = { signals, adjustedPe: ratings?.adjustedPe };
    const etag = '"' + createHash("sha256").update(catalog.etag).update(JSON.stringify(metrics)).digest("base64url") + '"';
    const headers = { "Cache-Control": "private, no-cache", ETag: etag };
    if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
    return NextResponse.json({ quotes: catalog.quotes, names: catalog.names, ...metrics }, { headers });
  } catch {
    return NextResponse.json({ error: "Closing prices are unavailable." }, { status: 502 });
  }
}
