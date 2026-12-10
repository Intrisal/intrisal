import { unstable_cache } from "next/cache";
import { NextResponse } from "next/server";
import { normalizeTicker } from "@/lib/market";
import { readFundamentalProjection } from "@/lib/stockStore";

export async function GET(request: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const ticker = normalizeTicker((await params).ticker);
  if (!/^[A-Z][A-Z0-9]{0,7}(?:[.-][A-Z0-9]{1,3})?$/.test(ticker)) {
    return NextResponse.json({ error: "Invalid ticker" }, { status: 400 });
  }
  const detail = new URL(request.url).searchParams.get("detail") === "1";
  const column = detail ? "quality_checks" : "quality_summary";
  try {
    const row = await unstable_cache(() => readFundamentalProjection(ticker, column),
      ["business-quality-v1", ticker, column], {
        revalidate: 300, tags: ["fundamental-projection:" + ticker],
      })();
    return NextResponse.json(row?.[column] ?? null);
  } catch {
    return NextResponse.json(null, { status: 503 });
  }
}
