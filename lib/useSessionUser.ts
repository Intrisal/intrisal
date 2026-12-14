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
      if (!response.ok) return null;
      const body = await response.json() as { user?: SessionUser | null };
      return body.user ?? null;
    })
    .catch(() => null)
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

  if (reuseResolvedSession && loading && previousSession !== undefined) {
    return { user: previousSession, loading: false };
  }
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
