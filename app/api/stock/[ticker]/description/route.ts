import { NextResponse } from "next/server";
import { normalizeTicker } from "@/lib/market";
import { readCompanyDescription } from "@/lib/stockStore";

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const { ticker: rawTicker } = await params;
  const ticker = normalizeTicker(rawTicker);
  if (!ticker) return NextResponse.json({ error: "Invalid ticker" }, { status: 400 });

  try {
    const profile = await readCompanyDescription(ticker);
    const result = profile ? { ticker, ...profile } : { ticker, name: ticker, description: null, source: null, form: null, asOf: null };
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Company description could not be read for " + ticker, error);
    return NextResponse.json({ error: "Company description is temporarily unavailable" }, { status: 503 });
  }
}
