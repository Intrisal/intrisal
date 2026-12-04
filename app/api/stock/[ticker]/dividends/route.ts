import { NextResponse } from "next/server";
import { readDividendPayments, readStoredDividendPayments } from "@/lib/dividendHistory";
import { normalizeTicker } from "@/lib/market";

export const maxDuration = 60;

export async function GET(_request: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const ticker = normalizeTicker((await params).ticker);
  if (!/^[A-Z0-9][A-Z0-9.-]{0,14}$/.test(ticker)) {
    return NextResponse.json({ error: "Invalid ticker" }, { status: 400 });
  }
  try {
    const stored = await readStoredDividendPayments(ticker);
    const payments = stored.length ? stored : await readDividendPayments(ticker);
    return NextResponse.json({ payments });
  } catch {
    return NextResponse.json({ error: "Dividend history unavailable" }, { status: 503 });
  }
}
