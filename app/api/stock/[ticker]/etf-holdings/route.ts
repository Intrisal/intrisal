import { NextResponse } from "next/server";
import { readEtfOverview, startEtfOverview } from "@/lib/etfHoldings";
import { exchangeOf, isKnownFund, normalizeTicker } from "@/lib/market";
import { readStoredStockKind } from "@/lib/stockStore";

export const maxDuration = 30;

export async function GET(request: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const ticker = normalizeTicker((await params).ticker);
  if (!/^[A-Z][A-Z0-9]{0,7}(?:[.-][A-Z0-9]{1,3})?$/.test(ticker)) {
    return NextResponse.json({ error: "Invalid ticker" }, { status: 400 });
  }
  try {
    const isFund = isKnownFund(ticker) || (!exchangeOf(ticker) && await readStoredStockKind(ticker) === "fund");
    if (!isFund) return NextResponse.json({ error: "ETF not found" }, { status: 404 });
    if (!request.headers.get("accept")?.includes("application/x-ndjson")) {
      return NextResponse.json(await readEtfOverview(ticker));
    }

    const { holdings, facts } = startEtfOverview(ticker);
    const encoder = new TextEncoder();
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        function send(part: object) {
          if (!cancelled) controller.enqueue(encoder.encode(JSON.stringify(part) + "\n"));
        }
        try {
          await Promise.all([holdings.then(send), facts.then(value => send({ facts: value }))]);
          if (!cancelled) controller.close();
        } catch (error) {
          if (!cancelled) controller.error(error);
        }
      },
      cancel() { cancelled = true; },
    });
    return new Response(stream, { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "ETF holdings are temporarily unavailable" }, { status: 503 });
  }
}
