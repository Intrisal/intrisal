import { NextResponse } from "next/server";
import { isKnownFund } from "@/lib/market";
import { listSignalHistoryTickers } from "@/lib/stockStore";

export const dynamic = "force-dynamic";

/** Universe of non-fund tickers for Strong Buys scanning. */
export async function GET() {
  try {
    const tickers = (await listSignalHistoryTickers()).filter((ticker) => !isKnownFund(ticker));
    return NextResponse.json(
      { tickers },
      { headers: { "Cache-Control": "private, max-age=300, must-revalidate" } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to list tickers";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
