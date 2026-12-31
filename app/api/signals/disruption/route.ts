import { readFile } from "node:fs/promises";
import { unstable_cache } from "next/cache";
import { NextResponse } from "next/server";
import { disruptionExposure, disruptionHistory, type DisruptionTicker } from "@/lib/disruptionWatch";
import { loadDisruptionQuarters } from "@/lib/edgar";
import { adminData } from "@/lib/adminData";
import { businessModelRiskRubricVersion, isMuseArchiveTicker, parseMuseDelivery, type MuseTag } from "@/lib/museDisruption";

import { readRiskPrices } from "@/lib/stockStore";
import { listingExchange, isKnownFund } from "@/lib/market";
import { marketMetrics } from "@/lib/investMarketRisk";

const riskPrices = unstable_cache(readRiskPrices, ["outlook-prices-v1"], { revalidate: 3600 });

async function sensitivityData(ticker: string) {
  const benchmark = ["TSX", "TSXV", "CSE", "Cboe Canada"].includes(listingExchange(ticker) ?? "") ? "XIC" : "SPY";
  const [rows, index] = await Promise.all([riskPrices(ticker), riskPrices(benchmark)]);
  const date = rows.reduce((latest, row) => row.date > latest ? row.date : latest, "");
  return { benchmark, beta: marketMetrics(rows, index, date)?.beta ?? null };
}

const latest = unstable_cache(async (ticker: DisruptionTicker) =>
  disruptionHistory(await loadDisruptionQuarters(ticker)).at(-1) ?? null,
["disruption-watch-v1"], { revalidate: 3600 });

export async function GET(request: Request) {
  const ticker = new URL(request.url).searchParams.get("muse");
  if (ticker !== null) {
    if (!/^[A-Z0-9][A-Z0-9.-]{0,14}$/.test(ticker)) return NextResponse.json({ error: "Invalid ticker" }, { status: 400 });
    const stockSensitivity = !isKnownFund(ticker)
      ? sensitivityData(ticker).catch(() => null)
      : Promise.resolve(null);
    if (isMuseArchiveTicker(ticker)) {
      return NextResponse.json(
        { tag: null, rubricVersion: null, sensitivityData: await stockSensitivity },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }
    try {
      const previewFile = process.env.NODE_ENV === "development" ? process.env.MUSE_STOCK_CONTEXT_PREVIEW_FILE : undefined;
      if (previewFile) {
        const delivery = parseMuseDelivery(JSON.parse(await readFile(previewFile, "utf8")));
        if (!delivery || delivery.rubric_version !== businessModelRiskRubricVersion || delivery.kind !== "full") {
          return NextResponse.json({ error: "Invalid Risk Outlook preview" }, { status: 503 });
        }
        return NextResponse.json(
          { tag: delivery.tags.find(tag => tag.ticker === ticker) ?? null, rubricVersion: delivery.rubric_version, preview: true, sensitivityData: await stockSensitivity },
          { headers: { "Cache-Control": "private, no-store" } },
        );
      }
      const [snapshot, sensitivity] = await Promise.all([
        adminData<{ tag: MuseTag; as_of: string; rubric_version: string } | null>(
          "rpc/read_muse_disruption", { body: { p_ticker: ticker } },
        ),
        stockSensitivity,
      ]);
      return NextResponse.json(
        { tag: snapshot?.tag ?? null, rubricVersion: snapshot?.rubric_version ?? null, sensitivityData: sensitivity },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    } catch {
      return NextResponse.json({ error: "Risk Outlook unavailable" }, { status: 503 });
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


