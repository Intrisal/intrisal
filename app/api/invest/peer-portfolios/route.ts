import { NextResponse } from "next/server";
import { adminData } from "@/lib/adminData";
import { getSessionFromCookieHeader } from "@/lib/authSession";
import { hasProductEntitlement } from "@/lib/billing";
import { consumeProductBudget } from "@/lib/productRequestBudget";
import { readSessionAccount } from "@/lib/sessionAccount";
import { peerPortfolios } from "@/lib/thirteenF/catalog";

export const dynamic = "force-dynamic";

const json = (body: object, status = 200, extra: Record<string, string> = {}) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store", ...extra } });

export async function GET(request: Request) {
  try {
    const session = await getSessionFromCookieHeader(request.headers.get("cookie"));
    const account = session && await readSessionAccount(session);
    if (!session || !account) return json({ error: "Sign in required" }, 401);
    if (!hasProductEntitlement(account)) return json({ error: "Platform access required" }, 403);
    const retry = await consumeProductBudget(session.sub, { group: "bulk", limit: 180, weight: 6 });
    if (retry) return json({ error: "Too many requests" }, 429, { "Retry-After": String(retry) });
  } catch {
    return json({ error: "Unable to verify platform access" }, 503);
  }

  // Only portfolio storage can fall back. Never fall back on an account or entitlement failure.
  const rows = await adminData<{ snapshot: unknown }[]>("thirteen_f_portfolios", {
    query: { select: "snapshot", snapshot: "not.is.null" },
  }).catch(() => []);
  const managers = peerPortfolios(rows.map(row => row.snapshot));
  return managers.length ? json({ managers }) : json({ managers: [], error: "No recent verified holdings" }, 503);
}
