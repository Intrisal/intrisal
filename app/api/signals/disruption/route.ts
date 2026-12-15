import { readFile } from "node:fs/promises";
import { unstable_cache } from "next/cache";
import { NextResponse } from "next/server";
import { disruptionExposure, disruptionHistory, type DisruptionTicker } from "@/lib/disruptionWatch";
import { loadDisruptionQuarters } from "@/lib/edgar";
import { adminData } from "@/lib/adminData";
import { businessModelRiskRubricVersion, isMuseArchiveTicker, parseMuseDelivery, type MuseTag } from "@/lib/museDisruption";

const latest = unstable_cache(async (ticker: DisruptionTicker) =>
  disruptionHistory(await loadDisruptionQuarters(ticker)).at(-1) ?? null,
["disruption-watch-v1"], { revalidate: 3600 });

export async function GET(request: Request) {
  const ticker = new URL(request.url).searchParams.get("muse");
  if (ticker !== null) {
    if (!/^[A-Z0-9][A-Z0-9.-]{0,14}$/.test(ticker)) return NextResponse.json({ error: "Invalid ticker" }, { status: 400 });
    if (isMuseArchiveTicker(ticker)) {
      return NextResponse.json({ tag: null, rubricVersion: null }, { headers: { "Cache-Control": "private, no-store" } });
    }
    try {
      const previewFile = process.env.NODE_ENV === "development" ? process.env.MUSE_STOCK_CONTEXT_PREVIEW_FILE : undefined;
      if (previewFile) {
        const delivery = parseMuseDelivery(JSON.parse(await readFile(previewFile, "utf8")));
        if (!delivery || delivery.rubric_version !== businessModelRiskRubricVersion || delivery.kind !== "full") {
          return NextResponse.json({ error: "Invalid Stock Context preview" }, { status: 503 });
        }
        return NextResponse.json(
          { tag: delivery.tags.find(tag => tag.ticker === ticker) ?? null, rubricVersion: delivery.rubric_version, preview: true },
          { headers: { "Cache-Control": "private, no-store" } },
        );
      }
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
