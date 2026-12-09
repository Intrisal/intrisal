import { NextResponse } from "next/server";
import { checkRateLimit, clientIp } from "@/lib/authRateLimit";
import {
  createOAuthState,
  googleAuthorizeUrl,
  googleOAuthConfigured,
  GOOGLE_OAUTH_STATE_COOKIE,
  oauthStateCookieOptions,
} from "@/lib/googleOAuth";

export const dynamic = "force-dynamic";

/** Start Google OAuth — used by both create-account and sign-in. */
export async function GET(request: Request) {
  const ip = clientIp(request);
  const limited = await checkRateLimit(`google:start:${ip}`, 20, 15 * 60 * 1000);
  if (!limited.ok) {
    const login = new URL("/login", request.url);
    login.searchParams.set("error", limited.status === 503
      ? "Authentication temporarily unavailable." : "Too many attempts. Try again later.");
    return NextResponse.redirect(login);
  }

  if (!googleOAuthConfigured()) {
    return NextResponse.redirect(
      new URL("/login?error=Google%20sign-in%20is%20not%20configured%20yet.", request.url),
    );
  }

  const intent = new URL(request.url).searchParams.get("intent");
  if (intent === "signup") {
    const cookieHeader = request.headers.get("cookie") ?? "";
    const termsMatch = cookieHeader.match(/(?:^|;\s*)intrisal_terms_ok=([^;]+)/);
    if (!termsMatch?.[1]) {
      return NextResponse.redirect(
        new URL("/signup?error=Please%20agree%20to%20the%20Terms%20and%20Privacy%20Policy%20first.", request.url),
      );
    }
  }

  const state = createOAuthState();
  // Signup may force the account picker; sign-in reuses prior consent with no prompt.
  const authorizeUrl = googleAuthorizeUrl(
    state,
    intent === "signup" ? { prompt: "select_account" } : undefined,
  );
  const response = NextResponse.redirect(authorizeUrl);
  response.cookies.set(GOOGLE_OAUTH_STATE_COOKIE, state, oauthStateCookieOptions());
  return response;
}
