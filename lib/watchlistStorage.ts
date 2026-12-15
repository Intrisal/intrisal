/**
 * Browser helpers for account watchlists.
 * Source of truth is Supabase via /api/watchlist; localStorage is only a one-time migrate cache.
 */

const PREFIX = "intrisal-watchlist:";
const MIGRATED_PREFIX = "intrisal-watchlist-migrated:";

function storageKey(userId: string) {
  return PREFIX + userId;
}

function migratedKey(userId: string) {
  return MIGRATED_PREFIX + userId;
}

export function readLocalWatchlist(userId: string): string[] {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
  } catch {
    return [];
  }
}

export function clearLocalWatchlist(userId: string) {
  try {
    localStorage.removeItem(storageKey(userId));
  } catch {
    /* ignore */
  }
}

export function hasMigratedLocalWatchlist(userId: string) {
  try {
    return localStorage.getItem(migratedKey(userId)) === "1";
  } catch {
    return false;
  }
}

export function markLocalWatchlistMigrated(userId: string) {
  try {
    localStorage.setItem(migratedKey(userId), "1");
  } catch {
    /* ignore */
  }
}

type WatchlistVersion = { tickers: string[]; version: string | null };

function isWatchlistVersion(body: unknown): body is WatchlistVersion {
  if (!body || typeof body !== "object") return false;
  const { tickers, version } = body as Partial<WatchlistVersion>;
  return Array.isArray(tickers) && tickers.every(ticker => typeof ticker === "string")
    && (version === null || typeof version === "string");
}

export async function fetchAccountWatchlist(): Promise<WatchlistVersion> {
  const response = await fetch("/api/watchlist", { cache: "no-store" });
  const body = (await response.json().catch(() => null)) as { tickers?: string[]; error?: string } | null;
  if (!response.ok) {
    throw new Error(body?.error || "Could not load watchlist");
  }
  if (!isWatchlistVersion(body)) throw new Error("Invalid watchlist response");
  return body;
}

export function readSavedWatchlist(userId: string): string[] {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem("intrisal-saved-watchlist:" + userId) ?? "null");
    return Array.isArray(value) ? value.filter((ticker): ticker is string => typeof ticker === "string") : [];
  } catch {
    return [];
  }
}

export function rememberSavedWatchlist(userId: string, tickers: string[]) {
  try { sessionStorage.setItem("intrisal-saved-watchlist:" + userId, JSON.stringify(tickers)); } catch { /* optional cache */ }
}

export async function saveAccountWatchlist(tickers: string[], version: string | null): Promise<WatchlistVersion> {
  const response = await fetch("/api/watchlist", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tickers, version }),
  });
  const body = (await response.json().catch(() => null)) as { tickers?: string[]; error?: string } | null;
  if (!response.ok) {
    throw Object.assign(new Error(body?.error || "Could not save watchlist"), { status: response.status });
  }
  if (!isWatchlistVersion(body)) throw new Error("Invalid watchlist response");
  return body;
}
