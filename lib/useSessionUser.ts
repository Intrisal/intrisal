"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  onboardingPending: boolean;
};

let pendingSession: Promise<SessionUser | null> | undefined;
let resolvedSession: SessionUser | null | undefined;
const sessionListeners = new Set<() => void>();

function subscribeToResolvedSession(listener: () => void) {
  sessionListeners.add(listener);
  return () => { sessionListeners.delete(listener); };
}

function getResolvedSession() {
  return resolvedSession;
}

function getServerSession() {
  return undefined;
}

function readSessionUser() {
  pendingSession ??= fetch("/api/auth/me", { cache: "no-store" })
    .then(async (response) => {
      if (response.status === 401) return null;
      if (!response.ok) throw new Error("Session temporarily unavailable");
      const body = await response.json() as { user?: SessionUser | null };
      if (body.user === undefined) throw new Error("Invalid session response");
      return body.user ?? null;
    })
    .then(user => {
      resolvedSession = user;
      for (const listener of sessionListeners) listener();
      return user;
    })
    .finally(() => { pendingSession = undefined; });
  return pendingSession;
}

/** Shared signed-in user lookup for landing + platform chrome. */
export function useSessionUser({ reuseResolvedSession = false } = {}) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const previousSession = useSyncExternalStore(subscribeToResolvedSession, getResolvedSession, getServerSession);

  useEffect(() => {
    let cancelled = false;
    let retry: number | undefined;
    let delay = 2000;
    function load() {
      void readSessionUser().then(result => {
        if (cancelled) return;
        setUser(result);
        setLoading(false);
      }).catch(() => {
        if (cancelled) return;
        const known = getResolvedSession();
        if (known !== undefined) {
          setUser(known);
          setLoading(false);
        }
        retry = window.setTimeout(load, delay);
        delay = Math.min(delay * 2, 30_000);
      });
    }
    load();
    return () => {
      cancelled = true;
      window.clearTimeout(retry);
    };
  }, []);

  if (reuseResolvedSession && loading && previousSession !== undefined) {
    return { user: previousSession, loading: false };
  }
  return { user, loading };
}

export async function signOutAndReload() {
  try {
    const { forgetHoldingsUnlock } = await import("@/lib/holdingsUnlock");
    await forgetHoldingsUnlock();
  } catch {
    /* still sign out */
  }
  try {
    await fetch("/api/auth/logout", { method: "POST" });
  } catch {
    /* still clear local view */
  }
  window.location.assign("/");
}
