import { createHash } from "node:crypto";
import type { StockHistory } from "@/lib/marketstack";
import { priceSplits } from "@/lib/valuationReview";

export function valuationInputHash(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

export function pricePrefixHash(history: StockHistory, count: number) {
  return valuationInputHash([history.dates.slice(0, count), history.closes.slice(0, count), history.rawCloses?.slice(0, count)]);
}

export function canAppendValuation(history: StockHistory, previous: { asOf: string; priceHash: string }) {
  const next = history.dates.findIndex(date => date > previous.asOf);
  return next > 0 && history.dates[next - 1] === previous.asOf
    && pricePrefixHash(history, next) === previous.priceHash
    && !priceSplits(history).some(split => split.date > previous.asOf);
}
