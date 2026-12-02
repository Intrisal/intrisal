import { unstable_cache } from "next/cache";
import { NextResponse } from "next/server";
import { normalizeTicker } from "@/lib/market";
import { readCompanyDescription } from "@/lib/stockStore";

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const { ticker: rawTicker } = await params;
  const ticker = normalizeTicker(rawTicker);
  if (!ticker) return NextResponse.json({ error: "Invalid ticker" }, { status: 400 });

  const load = unstable_cache(
    async () => {
      const profile = await readCompanyDescription(ticker);
      return profile ? { ticker, ...profile } : { ticker, name: ticker, description: null, source: null, form: null, asOf: null };
    },
    // v4: readable grammar polish + short flowing summaries.
    ["company-description-v4", ticker],
    { revalidate: 21_600, tags: ["company-description", "company-description:" + ticker] },
  );
  try {
    return NextResponse.json(await load(), { headers: { "Cache-Control": "private, max-age=0, must-revalidate" } });
  } catch (error) {
    console.error("Company description could not be read for " + ticker, error);
    return NextResponse.json({ error: "Company description is temporarily unavailable" }, { status: 503 });
  }
}
