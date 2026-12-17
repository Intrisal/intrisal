import { readBoundedJson, RequestBodyError } from "@/lib/requestGuards";
import { after, NextResponse } from "next/server";
import {
  createSessionValue,
  createUser,
  publicUser,
  SESSION_COOKIE,
  sessionCookieOptions,
  type HearAbout,
} from "@/lib/auth";
import { checkRateLimit, clientIp, SIGNUP_LIMIT } from "@/lib/authRateLimit";
import { applyReferralOnSignup } from "@/lib/billing";
import { TERMS_VERSION } from "@/lib/legal";
import { formatSignupErrors, validateSignupFields } from "@/lib/authOptions";
import { sendWelcomeEmail } from "@/lib/mail";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const ip = clientIp(request);
  const limited = await checkRateLimit(`signup:ip:${ip}`, SIGNUP_LIMIT.limit, SIGNUP_LIMIT.windowMs);
  if (!limited.ok) {
    return NextResponse.json(
      { error: limited.status === 503 ? "Authentication temporarily unavailable." : "Too many signup attempts. Try again later." },
      { status: limited.status, headers: { "Retry-After": String(limited.retryAfterSec) } },
    );
  }

  try {
    const body = (await readBoundedJson(request)) as {
      name?: string;
      email?: string;
      password?: string;
      hearAbout?: HearAbout;
      hearAboutOther?: string;
      referralCode?: string | null;
      acceptedTermsVersion?: string;
    };

    if (!body || typeof body !== "object" || Array.isArray(body)
      || (body.name != null && (typeof body.name !== "string" || body.name.length > 100))
      || (body.email != null && (typeof body.email !== "string" || body.email.length > 254))
      || (body.password != null && (typeof body.password !== "string" || body.password.length > 1024))
      || (body.hearAbout != null && typeof body.hearAbout !== "string")
      || (body.hearAboutOther != null && (typeof body.hearAboutOther !== "string" || body.hearAboutOther.length > 500))
      || (body.referralCode != null && (typeof body.referralCode !== "string" || body.referralCode.length > 100))) {
      return NextResponse.json({ error: "Check your account details and try again." }, { status: 400 });
    }
    const errors = Object.values(validateSignupFields(body));
    if (body.acceptedTermsVersion !== TERMS_VERSION) errors.push("Please agree to the current Terms of Service and Privacy Policy.");
    if (errors.length) return NextResponse.json({ error: formatSignupErrors(errors), errors }, { status: 400 });

    const user = await createUser({
      name: body.name ?? "",
      email: body.email ?? "",
      password: body.password ?? "",
      hearAbout: body.hearAbout as HearAbout,
      hearAboutOther: body.hearAboutOther ?? null,
    });
    after(() => sendWelcomeEmail(user));

    if (body.referralCode) {
      await applyReferralOnSignup(user.id, body.referralCode);
    }

    // Auto sign-in, then client sends them to /pricing to start the free trial.
    const response = NextResponse.json({ user: publicUser(user) });
    response.cookies.set(SESSION_COOKIE, await createSessionValue(user, true), sessionCookieOptions());
    return response;
  } catch (error) {
    if (error instanceof RequestBodyError) return NextResponse.json({ error: error.message }, { status: error.status });
    const message = error instanceof Error ? error.message : "Could not create account";
    const status = /already exists|registered with Google/i.test(message)
      ? 409
      : /required|valid|characters|heard|Tell us/i.test(message)
        ? 400
        : 500;
    if (status >= 500 || /^Supabase|SQL editor|credentials/i.test(message)) {
      console.error("Signup storage unavailable");
      return NextResponse.json({ error: "Could not create account. Try again shortly." }, { status: 503 });
    }
    return NextResponse.json({ error: message }, { status });
  }
}
