import { NextResponse, type NextRequest } from "next/server";
import { getSessionFromCookieHeader } from "@/lib/authSession";
import { hasProductEntitlement } from "@/lib/billing";
import { readSessionAccount, type SessionAccount } from "@/lib/sessionAccount";
import { consumeProductBudget, requestBudget } from "@/lib/productRequestBudget";
import { API_IP_LIMIT, CRON_IP_LIMIT, checkRateLimit, clientIp } from "@/lib/authRateLimit";
import { isCrossOriginMutation } from "@/lib/requestGuards";
import type { SessionPayload } from "@/lib/authSession";

const paidDataRoute = /^\/api\/(?:stock(?:\/|$)|market(?:\/|$)|fundamentals(?:\/|$)|signals(?:\/|$)|alerts(?:\/|$)|digest\/watchlist(?:\/|$)|invest(?:\/|$))/;
const pendingAccess = new Map<string, Promise<SessionAccount | null>>();

function checkSession(session: SessionPayload) {
  const key = session.sub + ":" + (session.version ?? 0);
  const pending = pendingAccess.get(key);
  if (pending) return pending;
  const request = readSessionAccount(session).finally(() => pendingAccess.delete(key));
  pendingAccess.set(key, request);
  return request;
}

/**
 * Gate the product surface and its data APIs.
 * Signed-in users may still visit the landing page; auth pages send them to pricing
 * (pricing sends people with access into the platform).
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const jsonHeaders = { "Cache-Control": "private, no-store" };
  if (pathname.startsWith("/api/")) {
    const ip = clientIp(request);
    const cron = pathname.startsWith("/api/cron/");
    const limited = await checkRateLimit(
      cron ? `cron:ip:${ip}` : `api:ip:${ip}`,
      cron ? CRON_IP_LIMIT.limit : API_IP_LIMIT.limit,
      cron ? CRON_IP_LIMIT.windowMs : API_IP_LIMIT.windowMs,
    );
    if (!limited.ok) {
      return NextResponse.json(
        { error: limited.status === 503 ? "Unable to verify request limits" : "Too many requests" },
        { status: limited.status, headers: { ...jsonHeaders, "Retry-After": String(limited.retryAfterSec) } },
      );
    }
  }
  if (pathname.startsWith("/api/") && pathname !== "/api/billing/webhook" && isCrossOriginMutation(request)) {
    return NextResponse.json({ error: "Cross-origin request denied" }, { status: 403, headers: jsonHeaders });
  }
  const session = await getSessionFromCookieHeader(request.headers.get("cookie"));

  const needsAuth =
    pathname.startsWith("/home") ||
    pathname.startsWith("/learn") ||
    pathname.startsWith("/simulation") ||
    pathname === "/watchlist" ||
    pathname.startsWith("/watchlist/") ||
    pathname === "/holdings" ||
    pathname.startsWith("/holdings/") ||
    pathname.startsWith("/mystocks") ||
    pathname === "/research" ||
    pathname.startsWith("/api/stock") ||
    pathname.startsWith("/api/market") ||
    pathname.startsWith("/api/fundamentals") ||
    pathname.startsWith("/api/signals") ||
    pathname.startsWith("/api/alerts") ||
    pathname.startsWith("/api/digest/watchlist") ||
    pathname.startsWith("/api/watchlist") ||
    pathname.startsWith("/api/holdings/") ||
    pathname.startsWith("/api/invest/") ||
    (pathname.startsWith("/api/billing/") && pathname !== "/api/billing/webhook");

  const authPage = ["/login", "/signup", "/forgot-password", "/reset-password"].includes(pathname);
  const api = pathname.startsWith("/api/");
  const paid = paidDataRoute.test(pathname);
  const budget = requestBudget(pathname, request.method, request.nextUrl.searchParams);
  let authorized = Boolean(session);
  if (session) {
    try {
      // Account API handlers already validate the current session version. Paid
      // data handlers rely on this proxy, so check revocation and billing together.
      if (authPage || paid || (!api && needsAuth)) {
        const account = await checkSession(session);
        authorized = Boolean(account);
        if (account && paid && !hasProductEntitlement(account)) {
          return NextResponse.json({ error: "Platform access required" }, { status: 403, headers: jsonHeaders });
        }
      }
      if (authorized && budget) {
        const retry = await consumeProductBudget(session.sub, budget);
        if (retry) return NextResponse.json({ error: "Too many requests" }, {
          status: 429, headers: { ...jsonHeaders, "Retry-After": String(retry) },
        });
      }
    } catch {
      if (api) {
        return NextResponse.json({ error: "Unable to verify platform access" }, {
          status: 503, headers: { ...jsonHeaders, "Retry-After": "30" },
        });
      }
      return NextResponse.next();
    }
  }
  if (authPage && authorized) {
    const pricing = request.nextUrl.clone();
    pricing.pathname = "/pricing";
    pricing.search = "";
    return NextResponse.redirect(pricing);
  }
  if (!needsAuth || authorized) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const login = request.nextUrl.clone();
  login.pathname = "/login";
  login.searchParams.set("auth", "required");
  return NextResponse.redirect(login);
}

export const config = {
  matcher: [
    "/",
    "/login",
    "/signup",
    "/forgot-password",
    "/reset-password",
    "/home",
    "/home/:path*",
    "/learn",
    "/learn/:path*",
    "/simulation",
    "/simulation/:path*",
    "/watchlist",
    "/watchlist/:path*",
    "/holdings",
    "/holdings/:path*",
    "/mystocks/:path*",
    "/research",
    "/api/stock/:path*",
    "/api/market/:path*",
    "/api/fundamentals",
    "/api/signals/:path*",
    "/api/watchlist/:path*",
    "/api/auth/:path*",
    "/api/alerts",
    "/api/billing/:path*",
    "/api/digest/preferences",
    "/api/digest/watchlist",
    "/api/holdings/:path*",
    "/api/bootstrap",
    "/api/:path*",
  ],
};
