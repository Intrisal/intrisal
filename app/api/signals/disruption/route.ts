import { unstable_cache } from "next/cache";
import { NextResponse } from "next/server";
import { disruptionExposure, disruptionHistory, type DisruptionTicker } from "@/lib/disruptionWatch";
import { loadDisruptionQuarters } from "@/lib/edgar";
import { adminData } from "@/lib/adminData";
import type { MuseTag } from "@/lib/museDisruption";

const latest = unstable_cache(async (ticker: DisruptionTicker) =>
  disruptionHistory(await loadDisruptionQuarters(ticker)).at(-1) ?? null,
["disruption-watch-v1"], { revalidate: 3600 });

export async function GET(request: Request) {
  const ticker = new URL(request.url).searchParams.get("muse");
  if (ticker !== null) {
    if (!/^[A-Z0-9][A-Z0-9.-]{0,14}$/.test(ticker)) return NextResponse.json({ error: "Invalid ticker" }, { status: 400 });
    try {
      const snapshot = await adminData<{ tag: MuseTag; as_of: string; rubric_version: string } | null>(
        "rpc/read_muse_disruption", { body: { p_ticker: ticker } },
      );
      return NextResponse.json(
        { tag: snapshot?.tag ?? null, rubricVersion: snapshot?.rubric_version ?? null },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    } catch {
      return NextResponse.json({ error: "Stock context unavailable" }, { status: 503 });
    }
  }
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
