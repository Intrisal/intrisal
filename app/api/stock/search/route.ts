import { unstable_cache } from "next/cache";
import { NextResponse } from "next/server";
import { searchEdgarTickers } from "@/lib/edgar";
import { displayCompanyName, isCanadianFund, isSearchableTicker, searchMatchScore } from "@/lib/market";
import { readStoredTickerDirectory, readTickersWithStoredPrices } from "@/lib/stockStore";

const readSearchDirectory = unstable_cache(() => readStoredTickerDirectory(), ["stock-search-directory"], { revalidate: 300 });
const readFundDirectory = unstable_cache(() => readStoredTickerDirectory(true), ["fund-search-directory"], { revalidate: 300 });
const readPricedTickers = unstable_cache(() => readTickersWithStoredPrices(), ["stock-priced-tickers"], { revalidate: 300 });

/**
 * Preferred shares (-P, -PA..-PZ, -PR*), warrants (-W, -WS, -WT*), units (-U, -UN),
 * and rights (-R, -RT). Preserves multi-class common stocks like BRK-B and BF-B.
 */
function isPreferredOrDerivativeTicker(ticker: string) {
  return /-(?:P[A-Z0-9]*|W[A-Z0-9]*|UN?|RT?)$/i.test(ticker);
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  if (params.get("directory") === "1") {
    try {
      const stored = await readSearchDirectory();
      return NextResponse.json(stored.filter(([ticker]) => isSearchableTicker(ticker)), {
        headers: { "Cache-Control": "private, max-age=300" },
      });
    } catch {
      return NextResponse.json([], { status: 503 });
    }
  }
  if (params.get("priced") === "1") {
    try {
      const priced = await readPricedTickers();
      return NextResponse.json(priced.filter(ticker => isSearchableTicker(ticker)), {
        headers: { "Cache-Control": "private, max-age=300" },
      });
    } catch {
      return NextResponse.json([], { status: 503 });
    }
  }
  const query = params.get("q")?.trim() ?? "";
  if (query.length < 2 || query.length > 80) return NextResponse.json([]);
  const includeDerivatives = query.includes("-");
  const fundsOnly = params.get("kind") === "etf";
  const [stored, edgar] = await Promise.allSettled([
    fundsOnly ? readFundDirectory() : readSearchDirectory(),
    fundsOnly ? Promise.resolve([]) : searchEdgarTickers(query),
  ]);
  if (stored.status === "rejected" && (fundsOnly || edgar.status === "rejected")) {
    return NextResponse.json([], { status: 503 });
  }
  const matches = new Map<string, string>(
    edgar.status === "fulfilled" ? edgar.value.filter(([ticker]) => !isCanadianFund(ticker)) : [],
  );
  if (stored.status === "fulfilled") {
    for (const [ticker, name] of stored.value) {
      if (isSearchableTicker(ticker)) matches.set(ticker, name);
    }
  }
  if (!fundsOnly && "ALPHABET".startsWith(query.toUpperCase())) {
    matches.set("GOOG", "Google");
    matches.set("GOOGL", "Google");
  }
  const ranked = [...matches]
    .filter(([ticker]) => includeDerivatives || !isPreferredOrDerivativeTicker(ticker))
    .map(([ticker, rawName]) => {
      const name = displayCompanyName(ticker, rawName);
      return { ticker, name, score: searchMatchScore(query, ticker, name) };
    })
    .filter(({ score }) => Number.isFinite(score))
    .sort((a, b) => a.score - b.score || a.ticker.localeCompare(b.ticker))
    .slice(0, 8).map(({ ticker, name }) => [ticker, name]);
  return NextResponse.json(ranked, {
    headers: { "Cache-Control": stored.status === "fulfilled" && edgar.status === "fulfilled"
      ? "private, max-age=300" : "no-store" },
  });
}
