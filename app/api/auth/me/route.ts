import { NextResponse } from "next/server";
import { getSession, readOnboardingProgress } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ user: null });
  const stored = await readOnboardingProgress(session.sub).catch(() => ({ available: false, progress: null }));
  const pending = stored.available
    ? stored.progress !== null || session.onboardingPending === true
    : session.onboardingPending === true;
  return NextResponse.json({
    user: {
      id: session.sub,
      email: session.email,
      name: session.name,
      onboardingPending: pending,
      onboardingProgress: stored.progress ?? (pending ? "appearance" : null),
    },
  });
}
