import catalog from "@/data/stock-sectors.json";
import { normalizeTicker } from "@/lib/market";
import type { StockClassification } from "@/lib/stockSectors";

const classifications: Readonly<Partial<Record<string, StockClassification>>> = catalog as Record<string, StockClassification>;

export function stockClassification(ticker: string) {
  const classification = classifications[normalizeTicker(ticker)];
  return { sector: classification?.sector ?? null, industry: classification?.industry ?? null };
}
