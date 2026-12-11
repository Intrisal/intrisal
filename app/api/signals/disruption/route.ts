import { unstable_cache } from "next/cache";
import { NextResponse } from "next/server";
import { disruptionExposure, disruptionHistory, type DisruptionTicker } from "@/lib/disruptionWatch";
import { loadDisruptionQuarters } from "@/lib/edgar";

const latest = unstable_cache(async (ticker: DisruptionTicker) =>
  disruptionHistory(await loadDisruptionQuarters(ticker)).at(-1) ?? null,
["disruption-watch-v1"], { revalidate: 3600 });

export async function GET() {
  const tickers = Object.keys(disruptionExposure) as DisruptionTicker[];
  const readings = new Map<string, ReturnType<typeof latest>>();
  const entries = await Promise.all(tickers.map(async ticker => {
    const source = disruptionExposure[ticker].source;
    let reading = readings.get(source);
    if (!reading) {
      reading = latest(ticker).catch(() => null);
      readings.set(source, reading);
    }
    return [ticker, await reading] as const;
  }));
  return NextResponse.json(Object.fromEntries(entries), {
    headers: { "Cache-Control": "private, max-age=300" },
  });
}
