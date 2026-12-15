import { unstable_cache } from "next/cache";
import { NextResponse } from "next/server";
import { adminData } from "@/lib/adminData";
import { normalizeTicker } from "@/lib/market";

const maxSymbols = 12;
type SimulationHistory = { ticker: string; dates: string[]; closes: number[] };

const readHistories = unstable_cache(async (symbols: string[]) => {
  const rows = await adminData<SimulationHistory[]>("rpc/audit_simulation_prices", {
    body: { p_symbols: symbols },
  });
  return Object.fromEntries(rows.map(row => [row.ticker, row]));
}, ["simulation-prices-v1"], { revalidate: 300, tags: ["stock-prices"] });

export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("symbols") ?? "";
  const symbols = [...new Set(raw.split(",").map(normalizeTicker))].sort();
  const headers = { "Cache-Control": "private, no-store" };
  if (raw.length > maxSymbols * 13 || symbols.length > maxSymbols
      || symbols.some(symbol => !/^[A-Z][A-Z0-9]{0,7}(?:[.-][A-Z0-9]{1,3})?$/.test(symbol))) {
    return NextResponse.json({ error: "Request one to twelve valid symbols" }, { status: 400, headers });
  }

  try {
    return NextResponse.json(await readHistories(symbols), { headers });
  } catch {
    return NextResponse.json({ error: "Could not load simulation prices" }, { status: 503, headers });
  }
}
