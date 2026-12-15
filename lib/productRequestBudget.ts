import { createHmac } from "node:crypto";
import { adminData } from "@/lib/adminData";

export type RequestBudget = { group: "search" | "research" | "bulk" | "mutations" | "checkout"; limit: number; weight: number };

export function requestBudget(path: string, method: string, query: URLSearchParams): RequestBudget | null {
  if (path === "/api/billing/checkout" || path === "/api/billing/start-trial" || path === "/api/billing/portal") {
    return method === "POST" ? { group: "checkout", limit: 12, weight: 1 } : null;
  }
  if (method !== "GET" && /^\/api\/(?:watchlist|holdings|alerts|digest\/preferences)(?:\/|$)/.test(path)) {
    return { group: "mutations", limit: 60, weight: 1 };
  }
  if (method !== "GET") return null;
  if (path === "/api/stock/search" || path === "/api/market/quotes") {
    return { group: "search", limit: 240, weight: 1 };
  }
  if (path === "/api/market/history" || path === "/api/market/simulation-history"
      || /^\/api\/stock\/[^/]+\/(?:valuation(?:-daily)?|adjusted-pe|etf-holdings|filings|kpis)$/.test(path)) {
    const symbolCount = path === "/api/market/simulation-history"
      ? Math.min(12, (query.get("symbols") ?? "").split(",").length) : 1;
    return { group: "bulk", limit: 180, weight: symbolCount };
  }
  if (/^\/api\/(?:market|stock|fundamentals|signals)(?:\/|$)/.test(path)) {
    return { group: "research", limit: 240, weight: 1 };
  }
  return null;
}

export async function consumeProductBudget(userId: string, budget: RequestBudget) {
  const mode = process.env.PRODUCT_RATE_LIMIT_MODE ?? (process.env.VERCEL ? "report" : "off");
  if (mode === "off") return 0;
  try {
    const secret = process.env.AUTH_SECRET?.trim() || process.env.CRON_SECRET?.trim();
    if (!secret) throw new Error("AUTH_SECRET is required for rate limiting");
    const key = createHmac("sha256", secret).update("product:" + budget.group + ":" + userId).digest("hex");
    const retry = await adminData<number>("rpc/audit_consume_request_budget", {
      body: { p_key: key, p_limit: budget.limit, p_weight: budget.weight },
    });
    if (!Number.isInteger(retry) || retry < 0) throw new Error("Invalid rate limit response");
    if (!retry) return 0;
    if (mode === "enforce") return retry;
    console.warn("product_request_budget_exceeded", { group: budget.group, retryAfter: retry });
    return 0;
  } catch {
    console.error("product_request_budget_unavailable", { group: budget.group });
    if (mode === "enforce") throw new Error("Request limit unavailable");
    return 0;
  }
}
