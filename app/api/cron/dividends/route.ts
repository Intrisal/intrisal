import { NextResponse } from "next/server";
import { authorizedCron } from "@/lib/cronAuth";
import { backfillDividendPayments, dueDividendTickers } from "@/lib/dividendHistory";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!authorizedCron(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const offset = Number(params.get("offset") ?? 0);
  const limit = Number(params.get("limit") ?? 120);
  const symbols = params.get("symbols")?.split(",").map((ticker) => ticker.trim().toUpperCase()).filter(Boolean);
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 120) {
    return NextResponse.json({ error: "Invalid offset or limit" }, { status: 400 });
  }
  try {
    if (symbols && (symbols.length > 400 || symbols.some((ticker) => !/^[A-Z0-9][A-Z0-9.-]{0,14}$/.test(ticker)))) {
      return NextResponse.json({ error: "Invalid symbols" }, { status: 400 });
    }
    const selected = symbols ?? (params.has("offset") ? undefined : await dueDividendTickers(limit));
    if (selected?.length === 0) return NextResponse.json({ completed: 0, failed: 0, done: true });
    return NextResponse.json(await backfillDividendPayments(offset, limit, 240_000, selected));
  } catch (error) {
    console.error("Dividend backfill batch failed", error);
    return NextResponse.json({ error: "Dividend backfill failed" }, { status: 503 });
  }
}
