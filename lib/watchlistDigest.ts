/**
 * Assemble a 7-day watchlist signal digest from cached signal_history rows.
 */

import { createHmac, timingSafeEqual } from "crypto";
import { rebuildSignalHistory } from "@/lib/buildSignalHistory";
import { displayCompanyName } from "@/lib/market";
import type { SignalChange } from "@/lib/signalHistory";
import type { StockSignal } from "@/lib/stockSignal";
import {
  hasStockStore, readSignalHistories, readSignalHistoryRows, readTickerNames,
} from "@/lib/stockStore";

export const DIGEST_WINDOW_DAYS = 7;
export const DIGEST_MAX_CHANGES = 20;
export const DIGEST_SEND_COOLDOWN_DAYS = 5;
/** Rebuild watchlist histories older than this before assembling the digest. */
const HISTORY_STALE_MS = 18 * 60 * 60 * 1000;

export type DigestChangeRow = {
  ticker: string;
  name: string;
  date: string;
  from: StockSignal;
  to: StockSignal;
  reasons: string[];
};

export type DigestCurrentRow = {
  ticker: string;
  name: string;
  signal: StockSignal;
};

export type WatchlistDigest = {
  sinceDate: string;
  untilDate: string;
  tickerCount: number;
  changes: DigestChangeRow[];
  /** Present when there were no changes in the window (quiet week snapshot). */
  currentSignals: DigestCurrentRow[];
  quietWeek: boolean;
};

function authSecret() {
  return process.env.AUTH_SECRET?.trim() || process.env.CRON_SECRET?.trim() || "";
}

function toDateOnly(d: Date) {
  return d.toISOString().slice(0, 10);
}

function daysAgoDateOnly(days: number) {
  return toDateOnly(new Date(Date.now() - days * 86_400_000));
}

function digestReasons(reasons: string[] | undefined): string[] {
  if (!reasons?.length) return ["A reason is unavailable for this change."];
  const simplified = new Set(reasons.map(reason => reason.replace(
    /its (?:50|200)-day moving average\./g, "a moving average.",
  )));
  const above = "The stock moved above a moving average.";
  const below = "The stock fell below a moving average.";
  if (simplified.has(above) && simplified.has(below)) {
    simplified.delete(above);
    simplified.delete(below);
    simplified.add("The stock crossed its moving averages in different directions.");
  }
  return [...simplified];
}

/** Rebuild signal_history for watchlist names that are missing or older than 18h. */
async function refreshStaleWatchlistHistories(tickers: string[], sinceDate: string) {
  if (!tickers.length) return;
  const rows = await readSignalHistoryRows(tickers).catch(() => []);
  const byTicker = new Map(rows.map(row => [row.ticker, row]));
  const stale = tickers.filter((ticker) => {
    const row = byTicker.get(ticker);
    const stamp = row?.computed_at;
    if (!stamp) return true;
    if (row.changes?.some(change => change.date >= sinceDate && !change.reasons?.length)) return true;
    const age = Date.now() - Date.parse(stamp);
    return !Number.isFinite(age) || age > HISTORY_STALE_MS;
  });
  if (!stale.length) return;

  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(3, stale.length) }, async () => {
    while (cursor < stale.length) {
      const ticker = stale[cursor++]!;
      try {
        await rebuildSignalHistory(ticker, 5);
      } catch (error) {
        console.error("Watchlist digest history refresh failed for " + ticker, error);
      }
    }
  }));
}

/** Build digest payload for a set of watchlist tickers. */
export async function buildWatchlistDigest(
  tickers: string[],
  windowDays = DIGEST_WINDOW_DAYS,
): Promise<WatchlistDigest> {
  const unique = [...new Set(tickers.map((t) => t.trim().toUpperCase()).filter(Boolean))];
  const untilDate = toDateOnly(new Date());
  const sinceDate = daysAgoDateOnly(windowDays);

  if (!unique.length || !hasStockStore()) {
    return {
      sinceDate,
      untilDate,
      tickerCount: unique.length,
      changes: [],
      currentSignals: [],
      quietWeek: true,
    };
  }

  // Weekly Digest reads signal_history. Refresh stale rows so recent Graph Analysis
  // flips (e.g. META Strong Buy → Buy) show up without waiting for a manual backfill.
  await refreshStaleWatchlistHistories(unique, sinceDate);

  const [histories, names] = await Promise.all([
    readSignalHistories(unique),
    readTickerNames(unique),
  ]);

  const changes: DigestChangeRow[] = [];
  const currentSignals: DigestCurrentRow[] = [];

  for (const ticker of unique) {
    const rows = (histories[ticker] ?? []) as SignalChange[];
    const label = displayCompanyName(ticker, names[ticker]);

    for (const change of rows) {
      if (!change?.date || change.date < sinceDate) continue;
      changes.push({
        ticker,
        name: label,
        date: change.date,
        from: change.from,
        to: change.to,
        reasons: digestReasons(change.reasons),
      });
    }

    const latest = rows[0];
    if (latest?.to) {
      currentSignals.push({ ticker, name: label, signal: latest.to });
    }
  }

  changes.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.ticker.localeCompare(b.ticker)));
  const capped = changes.slice(0, DIGEST_MAX_CHANGES);
  const quietWeek = capped.length === 0;

  return {
    sinceDate,
    untilDate,
    tickerCount: unique.length,
    changes: capped,
    currentSignals: quietWeek ? currentSignals.slice(0, 12) : [],
    quietWeek,
  };
}

export function createDigestUnsubscribeToken(userId: string) {
  const secret = authSecret();
  if (!secret) throw new Error("AUTH_SECRET (or CRON_SECRET) is required for digest unsubscribe links");
  const sig = createHmac("sha256", secret).update(`digest-unsub:${userId}`).digest("base64url");
  return `${userId}.${sig}`;
}

export function verifyDigestUnsubscribeToken(token: string): string | null {
  const secret = authSecret();
  if (!secret || !token) return null;
  const [userId, sig] = token.split(".");
  if (!userId || !sig) return null;
  const expected = createHmac("sha256", secret).update(`digest-unsub:${userId}`).digest("base64url");
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    return userId;
  } catch {
    return null;
  }
}

export function formatDigestChangeDate(date: string) {
  const parsed = Date.parse(date + "T00:00:00Z");
  if (!Number.isFinite(parsed)) return date;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(parsed));
}
