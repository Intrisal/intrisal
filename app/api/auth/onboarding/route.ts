import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { clearSessionOnboarding, SESSION_COOKIE, sessionCookieOptions } from "@/lib/authSession";

export async function POST() {
  const session = await getSession();
  if (!session?.onboardingPending) return NextResponse.json({ userId: null });

  const response = NextResponse.json({ userId: session.sub });
  const remainingSeconds = Math.max(0, session.exp - Math.floor(Date.now() / 1000));
  response.cookies.set(SESSION_COOKIE, await clearSessionOnboarding(session), sessionCookieOptions(remainingSeconds));
  return response;
}
