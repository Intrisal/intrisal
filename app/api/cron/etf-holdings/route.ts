import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { monitoredCron } from "@/lib/monitoredCron";
import { etfAllocationTag, refreshEtfHoldings } from "@/lib/etfHoldings";
import universe from "@/lib/marketstackUniverse.json";

export const maxDuration = 120;

async function run(request: Request) {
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

export const GET = monitoredCron("etf-holdings", run);
