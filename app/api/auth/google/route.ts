import { NextResponse } from "next/server";
import { checkRateLimit, clientIp } from "@/lib/authRateLimit";
import { TERMS_VERSION } from "@/lib/legal";
import { isCrossOriginMutation, readBoundedBody } from "@/lib/requestGuards";
import {
  appOrigin,
  createOAuthState,
  googleAuthorizeUrl,
  googleOAuthConfigured,
  GOOGLE_OAUTH_STATE_COOKIE,
  oauthStateCookieOptions,
} from "@/lib/googleOAuth";

export const dynamic = "force-dynamic";

function startError(request: Request, path: "/login" | "/signup", message: string) {
  const url = new URL(path, request.url);
  url.searchParams.set("error", message);
  return NextResponse.redirect(url, 303);
}

async function startGoogleOAuth(request: Request, acceptedTermsVersion?: string) {
  const signup = acceptedTermsVersion === TERMS_VERSION;
  const errorPath = signup ? "/signup" : "/login";
  const ip = clientIp(request);
  const limited = await checkRateLimit(`google:start:${ip}`, 20, 15 * 60 * 1000);
  if (!limited.ok) {
    return startError(request, errorPath, limited.status === 503
      ? "Authentication temporarily unavailable." : "Too many attempts. Try again later.");
  }

  if (!googleOAuthConfigured()) {
    return startError(request, errorPath, "Google sign-in is not configured yet.");
  }

  const url = new URL(request.url);
  const callbackOrigin = new URL(appOrigin());
  const localHosts = ["localhost", "127.0.0.1"];
  // A host-only state cookie has to be set by the same local host as the callback.
  if (localHosts.includes(url.hostname) && localHosts.includes(callbackOrigin.hostname)
    && request.headers.get("host") !== callbackOrigin.host) {
    return NextResponse.redirect(new URL(signup ? "/signup" : url.pathname + url.search, callbackOrigin), 303);
  }

  const state = createOAuthState(acceptedTermsVersion);
  // Signup may force the account picker; sign-in reuses prior consent with no prompt.
  const authorizeUrl = googleAuthorizeUrl(
    state,
    signup ? { prompt: "select_account" } : undefined,
  );
  const response = NextResponse.redirect(authorizeUrl, 303);
  response.cookies.set(GOOGLE_OAUTH_STATE_COOKIE, state, oauthStateCookieOptions());
  return response;
}

/** Returning users can sign in without accepting terms again. */
export async function GET(request: Request) {
  if (new URL(request.url).searchParams.get("intent") === "signup") {
    return startError(request, "/signup", "Please agree to the Terms of Service and Privacy Policy to continue.");
  }
  return startGoogleOAuth(request);
}

/** Account creation requires explicit consent before starting Google OAuth. */
export async function POST(request: Request) {
  if (isCrossOriginMutation(request)) return NextResponse.json({ error: "Cross-origin request denied" }, { status: 403 });
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() === "application/x-www-form-urlencoded") {
    try {
      const body = new URLSearchParams(await readBoundedBody(request, 1024));
      if (body.get("acceptedTermsVersion") === TERMS_VERSION) return startGoogleOAuth(request, TERMS_VERSION);
    } catch { /* A missing or invalid acceptance goes back to signup. */ }
  }
  return startError(request, "/signup", "Please agree to the current Terms of Service and Privacy Policy.");
}
