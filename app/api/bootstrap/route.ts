import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getSession, readOnboardingProgress, readSignalAlerts } from "@/lib/auth";
import { getBillingStatusForUser } from "@/lib/billing";
import { normalizeSignalAlerts } from "@/lib/signalAlerts";
import { readUserWatchlist } from "@/lib/watchlistStore";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store" };

function alertVersion(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("base64url");
}

/** One authenticated boot payload: session, billing, watchlist, alert version. */
export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ user: null, billing: null, watchlist: [], alerts: null }, { headers });
  }

  const [billingResult, watchlistResult, alertsResult, onboardingResult] = await Promise.allSettled([
    getBillingStatusForUser(session.sub),
    readUserWatchlist(session.sub),
    readSignalAlerts(session.sub),
    readOnboardingProgress(session.sub),
  ]);

  const stored = onboardingResult.status === "fulfilled"
    ? onboardingResult.value
    : { available: false, progress: null };
  const pending = stored.available
    ? stored.progress !== null || session.onboardingPending === true
    : session.onboardingPending === true;
  const user = {
    id: session.sub,
    email: session.email,
    name: session.name,
    onboardingPending: pending,
    onboardingProgress: stored.progress ?? (pending ? "appearance" : null),
  };

  const billing = billingResult.status === "fulfilled" ? billingResult.value : null;
  const billingError = billingResult.status === "rejected";
  const watchlist = watchlistResult.status === "fulfilled" ? watchlistResult.value : [];
  const watchlistError = watchlistResult.status === "rejected";

  let alerts: { rules: unknown; lastReadAt: unknown; version: string } | null = null;
  if (alertsResult.status === "fulfilled") {
    const state = normalizeSignalAlerts(alertsResult.value);
    alerts = {
      rules: state.rules,
      lastReadAt: state.lastReadAt,
      version: alertVersion(state),
    };
  }

  return NextResponse.json(
    {
      user,
      billing,
      billingError,
      watchlist,
      watchlistError,
      alerts,
    },
    { headers },
  );
}
