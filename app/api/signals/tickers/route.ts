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
  } catch {
    return NextResponse.json({ error: "Failed to list tickers" }, { status: 502 });
  }
}
