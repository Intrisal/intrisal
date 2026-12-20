/**
 * Assemble watchlist signal changes from cached signal_history rows.
 * The in-app digest covers 7 days. Signal emails use one New York market date.
 */

import { createHmac, timingSafeEqual } from "crypto";
import { unstable_cache } from "next/cache";
import { computeSignalHistory } from "@/lib/buildSignalHistory";
import { readBusinessRiskHistory } from "@/lib/businessRiskHistory";
import { displayCompanyName, isKnownFund } from "@/lib/market";
import { riskRuleAsOf, type BusinessRiskChange, type SignalChange } from "@/lib/signalHistory";
import { signalWithRiskOutlook, type StockSignal } from "@/lib/stockSignal";
import { authSecretOrEmpty } from "@/lib/authSecret";
import {
  hasStockStore, isStoredFund, readCurrentStockRatings, readSignalHistoryRows, readTickerIdentities, readTickerNames,
} from "@/lib/stockStore";

export const DIGEST_WINDOW_DAYS = 7;
export const DIGEST_MAX_CHANGES = 20;
export const SIGNAL_EMAIL_LOOKBACK_DAYS = 4;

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

export type SignalEmailStock = {
  ticker: string;
  name: string;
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
  return authSecretOrEmpty();
}

function toDateOnly(d: Date) {
  return d.toISOString().slice(0, 10);
}

function daysAgoDateOnly(days: number) {
  return toDateOnly(new Date(Date.now() - days * 86_400_000));
}

/** Market date used for same-day signal emails. */
export function watchlistSignalReportDate(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function digestReasons(change: SignalChange): string[] {
  if (!change.reasons?.length) return ["The signal changed, but its original factors were not recorded."];
  const simplified = new Set(change.reasons.map(reason => {
    if (reason.startsWith("Historical review:")) {
      return change.to === "Sell" ? "Business Model Risk was rated High." : "Business Model Risk was no longer rated High.";
    }
    return reason.replace(/^Historical filing replay: /, "").replace(
      /its (?:50|200)-day moving average\./g, "a moving average.",
    );
  }));
  const above = "The stock moved above a moving average.";
  const below = "The stock fell below a moving average.";
  if (simplified.has(above) && simplified.has(below)) {
    simplified.delete(above);
    simplified.delete(below);
    simplified.add("The stock crossed its moving averages in different directions.");
  }
  return [...simplified];
}

function changeKey(change: SignalChange) {
  return [change.date, change.from, change.to].join(":");
}

/** Add evidence only when the dated transition agrees, preserving published changes. */
export function digestSignalChanges(
  stored: SignalChange[], recorded: SignalChange[], replayed: SignalChange[],
  risk: BusinessRiskChange[], sinceDate: string,
) {
  const recordedByKey = new Map(recorded.map(change => [changeKey(change), change]));
  const replayedByKey = new Map(replayed.map(change => [changeKey(change), change]));
  const changes = new Map<string, SignalChange>();
  const storedDates = new Set(stored.map(change => change.date));
  for (const raw of stored) {
    const recordedChange = recordedByKey.get(changeKey(raw));
    let change = raw;
    // The rating publication trigger records the base signal before the Risk Outlook overlay.
    if (!raw.reasons?.length) {
      const rule = riskRuleAsOf(risk, raw.date);
      const from = signalWithRiskOutlook(raw.from, rule);
      const to = signalWithRiskOutlook(raw.to, rule);
      if (from === to) continue;
      change = { ...raw, from, to };
    }
    const replay = replayedByKey.get(changeKey(change));
    const reasons = raw.reasons?.length ? raw.reasons : recordedChange?.reasons?.length
      ? recordedChange.reasons : replay?.reasons;
    changes.set(changeKey(change), { ...change, reasons });
  }
  // Risk assessments can publish independently of a closing price or base rating change.
  const riskDates = new Set(risk.map(change => change.publishedDate));
  for (const replay of replayed) {
    if (replay.date < sinceDate) continue;
    if (!storedDates.has(replay.date) || riskDates.has(replay.date)) {
      if (!changes.has(changeKey(replay))) changes.set(changeKey(replay), replay);
    }
  }
  return [...changes.values()].sort((a, b) => b.date.localeCompare(a.date));
}

const replayDigestHistory = unstable_cache(
  (ticker: string, _computedAt: string, _date: string, risk: BusinessRiskChange[]) => computeSignalHistory(ticker, 30, risk),
  ["digest-signal-reasons-v1"], { revalidate: 900, tags: ["fundamental-ratios", "stock-prices"] },
);

/** Build digest payload for a set of watchlist tickers. */
export async function buildWatchlistDigest(
  tickers: string[],
  windowDays = DIGEST_WINDOW_DAYS,
  onDate?: string,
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

  const [storedRows, names, identities, ratings] = await Promise.all([
    readSignalHistoryRows(unique),
    readTickerNames(unique),
    readTickerIdentities(unique),
    readCurrentStockRatings(unique).catch(() => []),
  ]);
  const byTicker = new Map(storedRows.map(row => [row.ticker, row]));
  const ratingsByTicker = new Map(ratings.map(row => [row.ticker, row]));
  const funds = new Set(identities.filter(isStoredFund).map(row => row.ticker));
  const histories = new Map<string, SignalChange[]>();
  const risks = new Map<string, BusinessRiskChange[]>();
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(3, unique.length) }, async () => {
    while (cursor < unique.length) {
      const ticker = unique[cursor++]!;
      const stored = byTicker.get(ticker);
      const rows = stored?.changes ?? [];
      const recorded = ratingsByTicker.get(ticker)?.rating?.recentSignalChanges ?? [];
      const isFund = isKnownFund(ticker) || funds.has(ticker);
      let risk: BusinessRiskChange[] = [];
      let replayed: SignalChange[] = [];
      try {
        if (!isFund) risk = await readBusinessRiskHistory(ticker);
        const missing = rows.some(change => {
          if (change.date < sinceDate || change.reasons?.length) return false;
          const rule = riskRuleAsOf(risk, change.date);
          return signalWithRiskOutlook(change.from, rule) !== signalWithRiskOutlook(change.to, rule) &&
            !recorded.some(entry => changeKey(entry) === changeKey(change) && entry.reasons?.length);
        });
        if (missing || !stored || risk.some(change => change.publishedDate >= sinceDate)) {
          replayed = await replayDigestHistory(ticker, stored?.computed_at ?? "", untilDate, risk);
        }
      } catch (error) {
        console.error("Could not reconstruct digest signals for " + ticker, error);
      }
      risks.set(ticker, risk);
      histories.set(ticker, digestSignalChanges(rows, recorded, replayed, risk, sinceDate));
    }
  }));

  const changes: DigestChangeRow[] = [];
  const currentSignals: DigestCurrentRow[] = [];

  for (const ticker of unique) {
    const rows = histories.get(ticker) ?? [];
    const label = displayCompanyName(ticker, names[ticker]);

    for (const change of rows) {
      if (!change?.date || change.date < sinceDate) continue;
      if (onDate && change.date !== onDate) continue;
      changes.push({
        ticker,
        name: label,
        date: change.date,
        from: change.from,
        to: change.to,
        reasons: digestReasons(change),
      });
    }

    const currentRating = ratingsByTicker.get(ticker)?.rating?.signal;
    const latest = rows[0]?.to;
    const current = signalWithRiskOutlook(currentRating ?? latest, riskRuleAsOf(risks.get(ticker), untilDate));
    if (current) {
      currentSignals.push({ ticker, name: label, signal: current });
    }
  }

  changes.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.ticker.localeCompare(b.ticker)));
  const capped = onDate ? changes : changes.slice(0, DIGEST_MAX_CHANGES);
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

/** Stocks on a watchlist whose signal changed on one market date. */
export async function stocksWithSignalChangesOn(tickers: string[], reportDate: string): Promise<SignalEmailStock[]> {
  const digest = await buildWatchlistDigest(tickers, SIGNAL_EMAIL_LOOKBACK_DAYS, reportDate);
  const seen = new Set<string>();
  const stocks: SignalEmailStock[] = [];
  for (const change of digest.changes) {
    if (seen.has(change.ticker)) continue;
    seen.add(change.ticker);
    stocks.push({ ticker: change.ticker, name: change.name });
  }
  return stocks.sort((a, b) => a.name.localeCompare(b.name) || a.ticker.localeCompare(b.ticker));
}

export function createDigestUnsubscribeToken(userId: string) {
  const secret = authSecret();
  if (!secret) throw new Error("AUTH_SECRET is required for digest unsubscribe links");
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
