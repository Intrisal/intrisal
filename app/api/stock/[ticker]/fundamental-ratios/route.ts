import { unstable_cache } from "next/cache";
import { NextResponse } from "next/server";
import { loadFundamentalRatios, REPORTING_CURRENCIES, type ReportingCurrency } from "@/lib/edgar";
import { normalizeTicker } from "@/lib/market";

import { marketstackSymbol } from "@/lib/marketstack";
import { readCachedPrices } from "@/lib/stockStore";

const readRatios = unstable_cache(async (ticker: string, currency: ReportingCurrency, frequency: string | null) => {
  const quoteCurrency = marketstackSymbol(ticker).endsWith(".TO") ? "CAD" : "USD";
  const history = currency === quoteCurrency
    ? await readCachedPrices(ticker, true).catch(() => null)
    : null;
  return loadFundamentalRatios(ticker, currency, true, frequency === "annual", history, frequency === "quarterly");
}, ["fundamental-ratios-v9"], {
  revalidate: 86400, tags: ["fundamental-ratios", "stock-prices"],
});

export async function GET(request: Request, { params }: { params: Promise<{ ticker: string }> }) {
  const ticker = normalizeTicker((await params).ticker);
  const requestedCurrency = new URL(request.url).searchParams.get("currency");
  const currency = REPORTING_CURRENCIES.find((value) => value === requestedCurrency);
  if (!currency || !/^[A-Z][A-Z0-9]{0,7}(?:[.-][A-Z0-9]{1,3})?$/.test(ticker)) {
    return NextResponse.json({ error: "Invalid ticker or currency" }, { status: 400 });
  }
  try {
    const frequency = new URL(request.url).searchParams.get("frequency");
    const ratios = await readRatios(ticker, currency, frequency === "annual" || frequency === "quarterly" ? frequency : null);
    return NextResponse.json(ratios);
  } catch {
    return NextResponse.json({ error: "Filing data unavailable" }, { status: 503 });
  }
}
