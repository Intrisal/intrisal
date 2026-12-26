import { NextResponse } from "next/server";
import { getSession, readOnboardingProgress, writeOnboardingProgress } from "@/lib/auth";
import { clearSessionOnboarding, SESSION_COOKIE, sessionCookieOptions } from "@/lib/authSession";
import { isOnboardingProgress } from "@/lib/onboardingProgress";
import { readBoundedJson, RequestBodyError } from "@/lib/requestGuards";

export const dynamic = "force-dynamic";

function sessionCookie(session: NonNullable<Awaited<ReturnType<typeof getSession>>>, token: string) {
  const remainingSeconds = Math.max(0, session.exp - Math.floor(Date.now() / 1000));
  return { name: SESSION_COOKIE, value: token, options: sessionCookieOptions(remainingSeconds) };
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in required" }, { status: 401 });

  let body: { progress?: unknown; complete?: unknown } | null = null;
  try {
    body = (await readBoundedJson(request)) as { progress?: unknown; complete?: unknown } | null;
  } catch (error) {
    if (error instanceof RequestBodyError && (error.status === 400 || error.status === 415)) body = null;
    else if (error instanceof RequestBodyError) return NextResponse.json({ error: error.message }, { status: error.status });
    else throw error;
  }

  const stored = await readOnboardingProgress(session.sub).catch(() => ({ available: false, progress: null }));
  const unfinished = stored.available
    ? stored.progress !== null || session.onboardingPending === true
    : session.onboardingPending === true;

  if (body && isOnboardingProgress(body.progress)) {
    if (!unfinished) return NextResponse.json({ userId: session.sub, progress: null });
    await writeOnboardingProgress(session.sub, body.progress).catch((error) => {
      console.error("Failed to save onboarding progress", error);
    });
    return NextResponse.json({ userId: session.sub, progress: body.progress });
  }

  // Older clients posted an empty body when a walkthrough started. Keep setup open.
  if (!body || body.complete !== true) {
    return NextResponse.json({ userId: session.sub, progress: stored.progress });
  }

  if (unfinished) {
    await writeOnboardingProgress(session.sub, null).catch((error) => {
      console.error("Failed to finish onboarding", error);
    });
  }

  const response = NextResponse.json({ userId: session.sub, progress: null });
  if (session.onboardingPending) {
    const cookie = sessionCookie(session, await clearSessionOnboarding(session));
    response.cookies.set(cookie.name, cookie.value, cookie.options);
  }
  return response;
}
