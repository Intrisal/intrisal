import { getSessionFromCookieHeader } from "@/lib/authSession";
import { hasProductEntitlement } from "@/lib/billing";
import { investSuggestions } from "@/lib/investSuggestions";
import { consumeProductBudget, requestBudget } from "@/lib/productRequestBudget";
import { readSessionAccount } from "@/lib/sessionAccount";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store" };

function failure(status: number, error: string, retry?: number) {
  return Response.json({ error }, {
    status, headers: retry ? { ...headers, "Retry-After": String(retry) } : headers,
  });
}

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  // /api/invest isn't in the signals proxy matcher. Apply the same session
  // revocation, billing and per-account research budget before reading the cache.
  try {
    const session = await getSessionFromCookieHeader(request.headers.get("cookie"));
    const account = session && await readSessionAccount(session);
    if (!session || !account) return failure(401, "Sign in required");
    if (!hasProductEntitlement(account)) return failure(403, "Platform access required");
    const budget = requestBudget("/api/signals/strong-buys", "GET", query);
    if (budget) {
      const retry = await consumeProductBudget(session.sub, budget);
      if (retry) return failure(429, "Too many requests", retry);
    }
  } catch {
    return failure(503, "Unable to verify platform access", 30);
  }

  const tiers = query.getAll("tier");
  if (tiers.length !== 1 || !/^[1-4]$/.test(tiers[0])) return failure(400, "Choose one tier from 1 to 4");
  try {
    return Response.json(await investSuggestions(Number(tiers[0])), { headers });
  } catch (error) {
    console.error("Invest suggestions unavailable", error);
    return failure(503, "Current stock suggestions unavailable", 60);
  }
}
