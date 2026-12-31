import { adminData } from "@/lib/adminData";
import { NextResponse } from "next/server";
import {
  createSessionValue,
  onboardingPendingForUser,
  publicUser,
  sessionCookieOptions,
  SESSION_COOKIE,
} from "@/lib/auth";
import { checkRateLimit, clientIp } from "@/lib/authRateLimit";
import { readBoundedJson, RequestBodyError } from "@/lib/requestGuards";
import { InvalidResetToken, resetPasswordWithToken } from "@/lib/passwordReset";

export const dynamic = "force-dynamic";

const RESET_IP_LIMIT = { limit: 12, windowMs: 60 * 60 * 1000 } as const;

export async function POST(request: Request) {
  const ip = clientIp(request);
  const ipLimit = await checkRateLimit(`reset:ip:${ip}`, RESET_IP_LIMIT.limit, RESET_IP_LIMIT.windowMs);
  if (!ipLimit.ok) {
    return NextResponse.json(
      { error: ipLimit.status === 503 ? "Authentication temporarily unavailable." : "Too many reset attempts. Try again later." },
      { status: ipLimit.status, headers: { "Retry-After": String(ipLimit.retryAfterSec) } },
    );
  }

  try {
    const body = await readBoundedJson(request) as { token?: unknown; password?: unknown } | null;
    if (typeof body?.token !== "string" || typeof body.password !== "string"
      || body.password.length < 8 || body.password.length > 1024) {
      return NextResponse.json({ error: "Enter a valid reset link and password" }, { status: 400 });
    }
    const user = await resetPasswordWithToken(body.token, body.password);
    const [account] = await adminData<{ email_verification_enabled: boolean }[]>("app_users", {
      query: { id: "eq." + user.id, select: "email_verification_enabled" },
    }).catch(() => []);
    if (!account || account.email_verification_enabled) return NextResponse.json({ requiresLogin: true });
    const response = NextResponse.json({ user: publicUser(user) });
    response.cookies.set(
      SESSION_COOKIE,
      await createSessionValue(user, await onboardingPendingForUser(user.id)),
      sessionCookieOptions(),
    );
    return response;
  } catch (error) {
    if (error instanceof RequestBodyError || error instanceof InvalidResetToken) {
      return NextResponse.json({ error: error.message }, {
        status: error instanceof RequestBodyError ? error.status : 400,
      });
    }
    console.error("Password reset storage unavailable");
    return NextResponse.json({ error: "Could not reset password. Try again shortly." }, { status: 503 });
  }
}
