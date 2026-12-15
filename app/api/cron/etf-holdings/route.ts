import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { authorizedCron } from "@/lib/cronAuth";
import { etfAllocationTag, refreshEtfHoldings } from "@/lib/etfHoldings";
import universe from "@/lib/marketstackUniverse.json";

export const maxDuration = 120;

export async function GET(request: Request) {
  if (!authorizedCron(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const universeTickers = [...universe.etfs, ...universe.canadianEtfs, "DRAM"];
  const requested = new URL(request.url).searchParams.getAll("ticker");
  if (requested.some(ticker => !universeTickers.includes(ticker))) {
    return NextResponse.json({ error: "Unknown refresh ticker" }, { status: 400 });
  }
  const tickers = requested.length ? [...new Set(requested)] : universeTickers;
  const results = [];
  for (let offset = 0; offset < tickers.length; offset += 8) {
    results.push(...await Promise.all(tickers.slice(offset, offset + 8).map(refreshEtfHoldings)));
  }
  if (requested.length) {
    for (const ticker of tickers) revalidateTag(etfAllocationTag(ticker), "max");
  } else {
    revalidateTag("etf-allocations", "max");
  }
  return NextResponse.json({ results }, { status: results.some((result) => result.holdingsError) ? 502 : 200 });
}
