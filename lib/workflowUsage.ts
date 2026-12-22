import { AsyncLocalStorage } from "node:async_hooks";

type Usage = { dbRequests: number; dbResponseBytes: number; priceBytes: number; valuationBytes: number };
export const workflowUsage = new AsyncLocalStorage<Usage>();

// Decoded response bytes, not wire billing. Never record URLs, bodies or credentials.
export function recordResponse(path: string, body: string) {
  const usage = workflowUsage.getStore();
  if (!usage) return;
  usage.dbRequests++;
  const size = Buffer.byteLength(body);
  usage.dbResponseBytes += size;
  if (path.includes("price")) usage.priceBytes += size;
  if (path.includes("valuation")) usage.valuationBytes += size;
}
