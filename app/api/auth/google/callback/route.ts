import { after, NextResponse } from "next/server";
import {
  createSessionValue,
  onboardingPendingForUser,
  SESSION_COOKIE,
  sessionCookieOptions,
  upsertGoogleUser,
  GoogleSignupConsentRequired,
} from "@/lib/auth";
import { checkRateLimit, clientIp } from "@/lib/authRateLimit";
import { applyReferralOnSignup, getBillingStatusForUser, REFERRAL_COOKIE } from "@/lib/billing";
import { sendWelcomeEmail } from "@/lib/mail";
import {
  appOrigin,
  exchangeGoogleCode,
  GOOGLE_OAUTH_STATE_COOKIE,
  googleOAuthConfigured,
  oauthStateCookieOptions,
  oauthAcceptedTermsVersion,
  verifyOAuthState,
} from "@/lib/googleOAuth";

export const dynamic = "force-dynamic";

function failRedirect(message: string, path: "/login" | "/signup" = "/login") {
  const base = appOrigin() || "http://localhost:3000";
  const url = new URL(path, base);
  url.searchParams.set("error", message);
  const response = NextResponse.redirect(url);
  response.cookies.set(GOOGLE_OAUTH_STATE_COOKIE, "", { ...oauthStateCookieOptions(0), maxAge: 0 });
  return response;
}

export async function GET(request: Request) {
  const ip = clientIp(request);
  const limited = await checkRateLimit(`google:callback:${ip}`, 30, 15 * 60 * 1000);
  if (!limited.ok) return failRedirect(limited.status === 503
    ? "Authentication temporarily unavailable." : "Too many attempts. Try again later.");

  if (!googleOAuthConfigured()) return failRedirect("Google sign-in is not configured yet.");

  const url = new URL(request.url);
  const err = url.searchParams.get("error");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookieHeader = request.headers.get("cookie") ?? "";
  const cookieMatch = cookieHeader.match(/(?:^|;\s*)intrisal_oauth_state=([^;]+)/);
  const cookieState = cookieMatch?.[1] ?? "";
  const validState = Boolean(state && cookieState === state && verifyOAuthState(state));
  const acceptedTermsVersion = validState && state ? oauthAcceptedTermsVersion(state) : undefined;
  const returnPath = acceptedTermsVersion ? "/signup" : "/login";

  if (err) return failRedirect("Google sign-in was cancelled.", returnPath);

  if (!code || !state || !validState) {
    return failRedirect("Google sign-in could not be verified. Try again.", returnPath);
  }

  try {
    const profile = await exchangeGoogleCode(code);
    const { user, created } = await upsertGoogleUser(profile, acceptedTermsVersion);
    if (created) after(() => sendWelcomeEmail(user));
    const refMatch = cookieHeader.match(new RegExp(`(?:^|;\\s*)${REFERRAL_COOKIE}=([^;]+)`));
    const refCode = refMatch?.[1] ? decodeURIComponent(refMatch[1]) : null;
    const isFreshAccount = Date.now() - Date.parse(user.created_at) < 120_000;
    if (refCode && isFreshAccount) {
      await applyReferralOnSignup(user.id, refCode);
    }
    const base = appOrigin() || url.origin;
    let nextPath = "/pricing";
    try {
      const billing = await getBillingStatusForUser(user.id);
      if (billing.hasAccess) nextPath = "/home";
    } catch {
      nextPath = "/pricing";
    }
    const response = NextResponse.redirect(new URL(nextPath, base));
    response.cookies.set(
      SESSION_COOKIE,
      await createSessionValue(user, created || await onboardingPendingForUser(user.id)),
      sessionCookieOptions(),
    );
    response.cookies.set(GOOGLE_OAUTH_STATE_COOKIE, "", { ...oauthStateCookieOptions(0), maxAge: 0 });
    if (refCode) {
      response.cookies.set(REFERRAL_COOKIE, "", { path: "/", maxAge: 0 });
    }
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const safe = /^(Please agree to the Terms|Your Google email must be verified|Google did not return an email|An account with that email already exists|This email is already linked)/.test(message);
    return failRedirect(
      safe ? message : "Google sign-in failed.",
      error instanceof GoogleSignupConsentRequired ? "/signup" : returnPath,
    );
  }
}
