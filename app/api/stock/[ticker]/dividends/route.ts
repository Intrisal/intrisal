import { after, NextResponse } from "next/server";
import { chartDividends, canRefreshDividendHistory, readDividendPayments, readStoredDividendPayments } from "@/lib/dividendHistory";
import { normalizeTicker } from "@/lib/market";

export const maxDuration = 60;

export async function GET(request: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const ticker = normalizeTicker((await params).ticker);
  if (!/^[A-Z0-9][A-Z0-9.-]{0,14}$/.test(ticker)) {
    return NextResponse.json({ error: "Invalid ticker" }, { status: 400 });
  }
  try {
    const stored = await readStoredDividendPayments(ticker);
    const params = new URL(request.url).searchParams;
    const storedOnly = params.get("storedOnly") === "1";
    const due = !storedOnly && await canRefreshDividendHistory(ticker).catch(() => false);
    if (due && (params.get("refresh") === "1" || !stored.length)) {
      const payments = await readDividendPayments(ticker).catch(() => stored);
      return NextResponse.json({ payments: chartDividends(ticker, payments) }, { headers: { "Cache-Control": "private, no-store" } });
    }
    if (due && stored.length) {
      after(() => readDividendPayments(ticker).then(() => undefined).catch(error => {
        console.error("Could not refresh dividend history for " + ticker, error);
      }));
    }
    return NextResponse.json({ payments: chartDividends(ticker, stored) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Dividend history unavailable" }, { status: 503 });
  }
}
