import { NextResponse } from "next/server";
import { normalizeTicker } from "@/lib/market";
import { readBoundedJson } from "@/lib/requestGuards";

export const dynamic = "force-dynamic";

// Previously called by Graph Analysis. Signal changes now publish with the rating.
export async function POST(request: Request) {
  const body = await readBoundedJson(request, 1024).catch(() => null) as { ticker?: unknown } | null;
  const ticker = typeof body?.ticker === "string" ? normalizeTicker(body.ticker) : "";
  if (!/^[A-Z][A-Z0-9]{0,7}(?:[.-][A-Z0-9]{1,3})?$/.test(ticker)) {
    return NextResponse.json({ error: "Invalid ticker" }, { status: 400 });
  }
  return new Response(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
}
