import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { getSession, readSignalAlerts, writeSignalAlerts } from "@/lib/auth";
import { displayCompanyName } from "@/lib/market";
import {
  normalizeSignalAlerts,
  type AlertNotification,
} from "@/lib/signalAlerts";
import { adminData, AdminDataError } from "@/lib/adminData";
import type { StockSignal } from "@/lib/stockSignal";
import { hasStockStore, readSignalHistories, readTickerNames } from "@/lib/stockStore";
import { readUserWatchlist } from "@/lib/watchlistStore";
import { readBoundedJson } from "@/lib/requestGuards";

export const dynamic = "force-dynamic";

const json = (body: object, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });

// Only remember schema availability. Notification data always belongs to the current session.
let retryEventTableAt = 0;

function alertVersion(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("base64url");
}

export async function GET() {
  const session = await getSession();
  if (!session) return json({ error: "Sign in required." }, 401);

  const [read, watchlist] = await Promise.all([
    readSignalAlerts(session.sub).then(raw => ({ raw })).catch(() => null),
    readUserWatchlist(session.sub).catch(() => []),
  ]);
  if (!read) return json({ error: "Could not load signal alerts." }, 503);
  const state = normalizeSignalAlerts(read.raw);
  const rules = new Map(state.rules.map(rule => [rule.ticker, rule]));
  const watched = new Set(watchlist);
  const allTickers = [...new Set([...rules.keys(), ...watched])]
    .filter(ticker => /^[A-Z][A-Z0-9]{0,7}(?:[.-][A-Z0-9]{1,3})?$/.test(ticker));

  const notifications: AlertNotification[] = [];

  if (allTickers.length && hasStockStore()) {
    const events = Date.now() < retryEventTableAt ? null : await adminData<{
      id: number; ticker: string; previous_signal: StockSignal; signal: StockSignal; published_at: string;
    }[]>("signal_notification_events", { query: {
      select: "id,ticker,previous_signal,signal,published_at",
      ticker: "in.(" + allTickers.join(",") + ")",
      published_at: "gte." + new Date(Date.now() - 14 * 86_400_000).toISOString(),
      order: "published_at.desc,id.desc",
      limit: "1000",
    } }).catch(error => {
      if (!(error instanceof AdminDataError) || error.status !== 404) return undefined;
      retryEventTableAt = Date.now() + 60_000;
      return null;
    });
    if (events === undefined) return json({ error: "Could not load signal notifications." }, 503);
    if (events) {
      const relevant = events.flatMap(event => {
        const rule = rules.get(event.ticker);
        const matches = rule?.signals.includes(event.signal) && Date.parse(event.published_at) >= Date.parse(rule.updatedAt);
        return matches || watched.has(event.ticker) ? [{ event, matches }] : [];
      }).slice(0, 20);
      const names = await readTickerNames([...new Set(relevant.map(({ event }) => event.ticker))]).catch(() => ({} as Record<string, string>));
      for (const { event, matches } of relevant) {
        notifications.push({
          id: `event:${event.id}`,
          ticker: event.ticker,
          name: displayCompanyName(event.ticker, names[event.ticker]),
          kind: matches ? "rule" : "change",
          signal: event.signal,
          from: event.previous_signal,
          publishedAt: event.published_at,
          unread: !state.lastReadAt || Date.parse(event.published_at) > Date.parse(state.lastReadAt),
        });
      }
    } else {
      // During a rolling deployment, the event table may not have been created yet.
      const histories = await readSignalHistories(allTickers).catch(() => null);
      if (!histories) return json({ error: "Could not load signal notifications." }, 503);
      const since = new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10);
      const historical = allTickers.flatMap(ticker => {
        const rule = rules.get(ticker);
        return (histories[ticker] ?? []).flatMap(change => {
          if (!change.date || change.date < since) return [];
          const matches = rule?.signals.includes(change.to);
          if (!matches && !watched.has(ticker)) return [];
          return [{ ticker, change, matches }];
        });
      }).sort((a, b) => b.change.date.localeCompare(a.change.date)).slice(0, 20);
      const names = await readTickerNames([...new Set(historical.map(row => row.ticker))]).catch(() => ({} as Record<string, string>));
      for (const { ticker, change, matches } of historical) {
        notifications.push({
          id: `history:${ticker}:${change.date}:${change.from}:${change.to}`,
          ticker, name: displayCompanyName(ticker, names[ticker]),
          kind: matches ? "rule" : "change", signal: change.to, from: change.from,
          publishedAt: change.date, historicalDate: true,
          unread: !state.lastReadAt || change.date > state.lastReadAt.slice(0, 10),
        });
      }
    }
  }

  return json({
    rules: state.rules,
    lastReadAt: state.lastReadAt,
    notifications,
    version: alertVersion(read.raw),
  });
}

export async function PUT(request: Request) {
  const session = await getSession();
  if (!session) return json({ error: "Sign in required." }, 401);
  if (
    request.headers.get("sec-fetch-site") === "cross-site" ||
    !request.headers.get("content-type")?.startsWith("application/json")
  ) {
    return json({ error: "Invalid request." }, 400);
  }
  let body: { rules?: unknown; version?: unknown } | null = null;
  try {
    body = await readBoundedJson(request, 32768) as { rules?: unknown; version?: unknown };
  } catch {
    return json({ error: "Invalid alert settings." }, 400);
  }
  if (!body || !Array.isArray(body.rules)) return json({ error: "Invalid alert settings." }, 400);
  const state = normalizeSignalAlerts(body);
  try {
    const raw = await readSignalAlerts(session.sub);
    if (body.version !== alertVersion(raw)) return json({ error: "Alert settings changed elsewhere." }, 409);
    const saved = await writeSignalAlerts(session.sub, state, raw);
    return saved ? json({ ...state, version: alertVersion(saved) })
      : json({ error: "Alert settings changed elsewhere." }, 409);
  } catch {
    return json({ error: "Could not save signal alerts." }, 503);
  }
}
