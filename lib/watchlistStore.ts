/**
 * Server-side account watchlists in Supabase (service role).
 */

import { recordResponse } from "@/lib/workflowUsage";
import { normalizeTicker } from "@/lib/market";

const MAX_TICKERS = 100;

export function normalizeWatchlist(tickers: unknown): string[] {
  if (!Array.isArray(tickers)) return [];
  const seen = new Set<string>();
  const next: string[] = [];
  for (const item of tickers) {
    if (typeof item !== "string") continue;
    const ticker = normalizeTicker(item);
    if (!ticker || !/^[A-Z0-9.$-]{1,12}$/.test(ticker) || seen.has(ticker)) continue;
    seen.add(ticker);
    next.push(ticker);
    if (next.length >= MAX_TICKERS) break;
  }
  return next;
}

async function rest<T>(
  query: Record<string, string>,
  rows?: object | object[],
  method = rows ? "POST" : "GET",
  prefer = "return=representation",
): Promise<T> {
  const base = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw new Error("Supabase credentials are missing");
  const url = new URL("/rest/v1/user_watchlists", base);
  url.search = new URLSearchParams(query).toString();
  const response = await fetch(url, {
    method,
    headers: {
      apikey: key,
      Authorization: "Bearer " + key,
      "User-Agent": "Intrisal-server/1.0",
      ...(rows ? { "Content-Type": "application/json", Prefer: prefer } : {}),
    },
    body: rows ? JSON.stringify(rows) : undefined,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    if (response.status === 404 || detail.includes("PGRST205")) {
      throw new Error("Watchlist table is missing. Run supabase/watchlist-schema.sql in the Supabase SQL editor.");
    }
    throw new Error(`Supabase user_watchlists HTTP ${response.status}${detail ? ": " + detail.slice(0, 200) : ""}`);
  }
  // PostgREST upserts with return=minimal can respond with 201 and no body.
  if (response.status === 204 || prefer.includes("return=minimal")) return undefined as T;
  const body = await response.text();
  recordResponse("user_watchlists", body);
  return JSON.parse(body);
}

export async function readUserWatchlist(userId: string): Promise<string[]> {
  return (await readWatchlistVersion(userId)).tickers;
}

export async function readWatchlistVersion(userId: string) {
  const rows = await rest<{ tickers: string[] | null; updated_at: string }[]>({
    user_id: "eq." + userId,
    select: "tickers,updated_at",
    limit: "1",
  });
  return { tickers: normalizeWatchlist(rows[0]?.tickers), version: rows[0]?.updated_at ?? null };
}

export async function writeUserWatchlist(userId: string, tickers: string[], version: string | null) {
  const updatedAt = new Date(Math.max(Date.now(), version ? Date.parse(version) + 1 : 0)).toISOString();
  const row = { user_id: userId, tickers: normalizeWatchlist(tickers), updated_at: updatedAt };
  const rows = version
    ? await rest<typeof row[]>({ user_id: "eq." + userId, updated_at: "eq." + version, select: "tickers,updated_at" },
      row, "PATCH")
    : await rest<typeof row[]>({ on_conflict: "user_id", select: "tickers,updated_at" },
      row, "POST", "resolution=ignore-duplicates,return=representation");
  return rows.length ? { tickers: rows[0].tickers, version: rows[0].updated_at } : null;
}

/** Page all account watchlists that have at least one ticker (for signal email cron). */
export async function* streamNonEmptyWatchlists(pageSize = 200) {
  let cursor: string | undefined;
  for (;;) {
    const rows = await rest<{ user_id: string; tickers: string[] | null }[]>({
      select: "user_id,tickers",
      order: "user_id.asc",
      ...(cursor ? { user_id: "gt." + cursor } : {}),
      limit: String(pageSize),
    });
    for (const row of rows) {
      const tickers = normalizeWatchlist(row.tickers ?? []);
      if (tickers.length) yield { userId: row.user_id, tickers };
    }
    if (rows.length < pageSize) return;
    cursor = rows.at(-1)?.user_id;
  }
}
