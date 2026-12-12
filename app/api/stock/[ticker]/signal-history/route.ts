import { NextResponse } from "next/server";
import { normalizeTicker } from "@/lib/market";
import { hasStockStore, readSignalHistory } from "@/lib/stockStore";

import { unstable_cache } from "next/cache";
import { computeSignalHistory } from "@/lib/buildSignalHistory";

const readRoicSignalHistory = unstable_cache(computeSignalHistory, ["roic-signal-history-v1"], {
  revalidate: 3600, tags: ["fundamental-ratios", "stock-prices"],
});

export async function GET(_request: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const ticker = normalizeTicker((await params).ticker);
  if (!/^[A-Z][A-Z0-9]{0,7}(?:[.-][A-Z0-9]{1,3})?$/.test(ticker)) {
    return NextResponse.json({ error: "Invalid ticker" }, { status: 400 });
  }
  if (!hasStockStore()) {
    return NextResponse.json({ changes: [] });
  }
  try {
    const stored = await readSignalHistory(ticker);
    const computed = stored.length >= 5 ? [] : await readRoicSignalHistory(ticker).catch(() => []);
    const changes = [...stored, ...computed].filter((entry, index, all) =>
      index === all.findIndex(other => entry.date === other.date && entry.from === other.from && entry.to === other.to))
      .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
    return NextResponse.json({ changes }, {
      headers: { "Cache-Control": "private, max-age=300" },
    });
  } catch (error) {
    console.error("Could not load signal history for " + ticker, error);
    return NextResponse.json({ error: "Signal history unavailable" }, { status: 503 });
  }
}
