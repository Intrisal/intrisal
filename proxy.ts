import { NextResponse, type NextRequest } from "next/server";
import { getSessionFromCookieHeader } from "@/lib/authSession";
import { hasProductEntitlement } from "@/lib/billing";

const paidDataRoute = /^\/api\/(?:stock(?:\/|$)|market(?:\/|$)|fundamentals(?:\/|$)|signals(?:\/|$))/;
const pendingAccess = new Map<string, Promise<boolean>>();

function checkAccess(userId: string) {
  const pending = pendingAccess.get(userId);
  if (pending) return pending;
  const request = hasProductEntitlement(userId).finally(() => pendingAccess.delete(userId));
  pendingAccess.set(userId, request);
  return request;
}

/**
 * Gate the product surface and its data APIs.
 * Signed-in users may still visit the landing page; auth pages send them to pricing
 * (pricing sends people with access into the platform).
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const session = await getSessionFromCookieHeader(request.headers.get("cookie"));

  if (
    session &&
    (pathname === "/login" ||
      pathname === "/signup" ||
      pathname === "/forgot-password" ||
      pathname === "/reset-password")
  ) {
    const pricing = request.nextUrl.clone();
    pricing.pathname = "/pricing";
    pricing.search = "";
    return NextResponse.redirect(pricing);
  }

  const needsAuth =
    pathname.startsWith("/home") ||
    pathname.startsWith("/learn") ||
    pathname.startsWith("/simulation") ||
    pathname.startsWith("/watchlist") ||
    pathname.startsWith("/mystocks") ||
    pathname.startsWith("/strong-buys") ||
    pathname.startsWith("/api/stock") ||
    pathname.startsWith("/api/market") ||
    pathname.startsWith("/api/fundamentals") ||
    pathname.startsWith("/api/signals") ||
    pathname.startsWith("/api/watchlist") ||
    pathname.startsWith("/api/holdings/");

  if (session && paidDataRoute.test(pathname)) {
    const headers = { "Cache-Control": "private, no-store" };
    try {
      if (!await checkAccess(session.sub)) {
        return NextResponse.json({ error: "Platform access required" }, { status: 403, headers });
      }
    } catch {
      return NextResponse.json({ error: "Unable to verify platform access" }, { status: 503, headers });
    }
  }
  if (!needsAuth || session) return NextResponse.next();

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
    "/mystocks/:path*",
    "/strong-buys",
    "/strong-buys/:path*",
    "/api/stock/:path*",
    "/api/market/:path*",
    "/api/fundamentals",
    "/api/signals/:path*",
    "/api/watchlist",
    "/api/holdings/:path*",
  ],
};
