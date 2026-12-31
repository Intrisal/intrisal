import { verifyAccountCode } from "@/lib/accountCodes";
import { adminData } from "@/lib/adminData";
import { readBoundedJson, RequestBodyError } from "@/lib/requestGuards";
import { NextResponse } from "next/server";
import {
  authenticateUser,
  createSessionValue,
  normalizeEmail,
  onboardingPendingForUser,
  publicUser,
  sessionCookieOptions,
  SESSION_COOKIE,
} from "@/lib/auth";
import {
  checkRateLimit,
  clientIp,
  LOGIN_EMAIL_LIMIT,
  LOGIN_IP_LIMIT,
} from "@/lib/authRateLimit";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const ip = clientIp(request);
  const ipLimit = await checkRateLimit(`login:ip:${ip}`, LOGIN_IP_LIMIT.limit, LOGIN_IP_LIMIT.windowMs);
  if (!ipLimit.ok) {
    return NextResponse.json(
      { error: ipLimit.status === 503 ? "Authentication temporarily unavailable." : "Too many sign-in attempts. Try again later." },
      { status: ipLimit.status, headers: { "Retry-After": String(ipLimit.retryAfterSec) } },
    );
  }

  try {
    const body = (await readBoundedJson(request)) as { email?: string; password?: string; code?: string };
    if (typeof body?.email !== "string" || body.email.length > 254 ||
      typeof body.password !== "string" || body.password.length > 1024) {
      return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
    }
    const emailKey = normalizeEmail(body.email ?? "") || "missing";
    const emailLimit = await checkRateLimit(
      `login:email:${emailKey}`,
      LOGIN_EMAIL_LIMIT.limit,
      LOGIN_EMAIL_LIMIT.windowMs,
    );
    if (!emailLimit.ok) {
      return NextResponse.json(
        { error: emailLimit.status === 503 ? "Authentication temporarily unavailable." : "Too many sign-in attempts for this email. Try again later." },
        { status: emailLimit.status, headers: { "Retry-After": String(emailLimit.retryAfterSec) } },
      );
    }

    const user = await authenticateUser(body.email ?? "", body.password ?? "");
    const [settings] = await adminData<{ email_verification_enabled?: boolean }[]>("app_users", {
      query: { id: "eq." + user.id, select: "email_verification_enabled" },
    });
    if (!settings) throw new Error("Account unavailable");
    if (settings.email_verification_enabled) {
      const result = await verifyAccountCode(user.id, user.sessionVersion, user.email, "sign-in", body.code);
      if (result === "sent") return NextResponse.json({ requiresCode: true });
      if (result !== "verified") return NextResponse.json({ error: result === "limited"
        ? "Try again in 15 minutes." : "Invalid or expired code." }, { status: 401 });
    }
    const response = NextResponse.json({ user: publicUser(user) });
    response.cookies.set(
      SESSION_COOKIE,
      await createSessionValue(user, await onboardingPendingForUser(user.id)),
      sessionCookieOptions(),
    );
    return response;
  } catch (error) {
    if (error instanceof RequestBodyError) return NextResponse.json({ error: error.message }, { status: error.status });
    const message = error instanceof Error ? error.message : "";
    if (/^Invalid email or password$|^This email uses Google sign-in\./i.test(message)) {
      return NextResponse.json({ error: "Invalid email or password. If you signed up with Google, use Google sign-in." }, { status: 401 });
    }
    console.error("Sign-in storage unavailable");
    return NextResponse.json({ error: "Could not sign in. Try again shortly." }, { status: 503 });
  }
}
