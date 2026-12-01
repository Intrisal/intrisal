import { NextResponse } from "next/server";
import { normalizeTicker } from "@/lib/market";
import { readCompanyKpiSeries } from "@/lib/stockStore";

export async function GET(_request: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const ticker = normalizeTicker((await params).ticker);
  try {
    return NextResponse.json({ metrics: await readCompanyKpiSeries(ticker) });
  } catch {
    return NextResponse.json({ error: "KPI data unavailable" }, { status: 503 });
  }
}
