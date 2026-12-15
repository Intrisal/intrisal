import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { getSession, readSignalAlerts, writeSignalAlerts } from "@/lib/auth";
import { displayCompanyName } from "@/lib/market";
import {
  normalizeSignalAlerts,
  type AlertNotification,
} from "@/lib/signalAlerts";
import type { SignalChange } from "@/lib/signalHistory";
import { hasStockStore, readSignalHistories, readTickerNames } from "@/lib/stockStore";
import { readUserWatchlist } from "@/lib/watchlistStore";

export const dynamic = "force-dynamic";

const json = (body: object, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });

function daysAgoIso(days: number) {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
}

function alertVersion(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("base64url");
}

export async function GET() {
  const session = await getSession();
  if (!session) return json({ error: "Sign in required." }, 401);

  const read = await readSignalAlerts(session.sub).then(raw => ({ raw })).catch(() => null);
  if (!read) return json({ error: "Could not load signal alerts." }, 503);
  const state = normalizeSignalAlerts(read.raw);

  const watchlist = await readUserWatchlist(session.sub).catch(() => []);
  const ruleTickers = state.rules.map((r) => r.ticker);
  const allTickers = [...new Set([...ruleTickers, ...watchlist])];

  const notifications: AlertNotification[] = [];

  if (allTickers.length && hasStockStore()) {
    const [histories, names] = await Promise.all([
      readSignalHistories(allTickers).catch(() => ({} as Record<string, SignalChange[]>)),
      readTickerNames(allTickers).catch(() => ({} as Record<string, string>)),
    ]);

    const lastReadDate = state.lastReadAt ? state.lastReadAt.slice(0, 10) : null;
    const sinceDate = daysAgoIso(14);

    // 1. Evaluate custom alert rules against each ticker's latest signal.
    for (const rule of state.rules) {
      const rows = histories[rule.ticker] ?? [];
      const latest = rows.reduce<SignalChange | undefined>((current, row) =>
        !current || row.date > current.date ? row : current, undefined);
      const currentSignal = latest?.to;
      if (!currentSignal || !rule.signals.includes(currentSignal)) continue;
      const name = names[rule.ticker] || displayCompanyName(rule.ticker);
      const changeDate = latest?.date ?? undefined;
      const unread = !lastReadDate || !changeDate || changeDate >= lastReadDate;
      notifications.push({
        id: `rule:${rule.ticker}:${currentSignal}`,
        ticker: rule.ticker,
        name,
        kind: "rule",
        signal: currentSignal,
        from: latest?.from,
        date: changeDate,
        unread,
      });
    }

    // 2. Include recent 14-day signal changes for watchlist stocks (deduped against triggered rules).
    const triggeredKeys = new Set(notifications.map((n) => `${n.ticker}:${n.signal}`));
    const recentChanges: AlertNotification[] = [];

    for (const ticker of watchlist) {
      const rows = histories[ticker] ?? [];
      const name = names[ticker] || displayCompanyName(ticker);
      for (const change of rows) {
        if (!change?.date || change.date < sinceDate) continue;
        if (triggeredKeys.has(`${ticker}:${change.to}`)) continue;
        const unread = !lastReadDate || change.date > lastReadDate;
        recentChanges.push({
          id: `change:${ticker}:${change.date}:${change.to}`,
          ticker,
          name,
          kind: "change",
          signal: change.to,
          from: change.from,
          date: change.date,
          unread,
        });
      }
    }

    recentChanges.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
    notifications.push(...recentChanges.slice(0, 20));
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
  const body = await request.json().catch(() => null);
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
