"use client";

import { useEffect, useState } from "react";

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  onboardingPending: boolean;
};

let pendingSession: Promise<SessionUser | null> | undefined;

function readSessionUser() {
  pendingSession ??= fetch("/api/auth/me", { cache: "no-store" })
    .then(async (response) => {
      if (!response.ok) return null;
      const body = await response.json() as { user?: SessionUser | null };
      return body.user ?? null;
    })
    .catch(() => null)
    .finally(() => { pendingSession = undefined; });
  return pendingSession;
}

/** Shared signed-in user lookup for landing + platform chrome. */
export function useSessionUser() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    readSessionUser()
      .then((result) => {
        if (!cancelled) setUser(result);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { user, loading };
}

export async function signOutAndReload() {
  try {
    await fetch("/api/auth/logout", { method: "POST" });
  } catch {
    /* still clear local view */
  }
  window.location.assign("/");
}
