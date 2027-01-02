import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { requestStrongBuysRefresh } from "@/lib/stockStore";
import { monitoredCron } from "@/lib/monitoredCron";
import {
  fetchBatchLatestEod,
  hasMarketstackKey,
  marketstackRequestsPaused,
  marketstackSymbol,
  MarketstackQuotaError,
} from "@/lib/marketstack";
import {
  hasStockStore,
  readRecentPriceRows,
  saveMissingBatchPrices,
  saveVolumes,
} from "@/lib/stockStore";
import universe from "@/lib/marketstackUniverse.json";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MARKETSTACK_PRICE_TICKERS = new Set([...universe.stocks, ...universe.etfs, ...universe.canadianEtfs]);
// https://www.nyse.com/trade/hours-calendars
const US_MARKET_HOLIDAYS = new Set([
  "2026-01-01", "2026-01-19", "2026-02-16", "2026-04-03", "2026-05-25",
  "2026-06-19", "2026-07-03", "2026-09-07", "2026-11-26", "2026-12-25",
  "2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31",
  "2027-06-18", "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24",
  "2028-01-17", "2028-02-21", "2028-04-14", "2028-05-29", "2028-06-19",
  "2028-07-04", "2028-09-04", "2028-11-23", "2028-12-25",
]);
// TSX regular closures. Early closes still have an end-of-day bar.
const TSX_MARKET_HOLIDAYS = new Set([
  "2026-01-01", "2026-02-16", "2026-04-03", "2026-05-18", "2026-07-01",
  "2026-08-03", "2026-09-07", "2026-10-12", "2026-12-25", "2026-12-28",
  "2027-01-01", "2027-02-15", "2027-03-26", "2027-05-24", "2027-07-01",
  "2027-08-02", "2027-09-06", "2027-10-11", "2027-12-27", "2027-12-28",
]);
const easternClock = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
});

function isTradingSession(date: string, holidays: Set<string>) {
  const weekday = new Date(date).getUTCDay();
  return weekday !== 0 && weekday !== 6 && !holidays.has(date);
}

function latestExpectedClose(now: Date, holidays: Set<string>) {
  const parts = Object.fromEntries(easternClock.formatToParts(now).map(({ type, value }) => [type, value]));
  const day = new Date(`${parts.year}-${parts.month}-${parts.day}T00:00:00Z`);
  if (Number(parts.hour) < 17) day.setUTCDate(day.getUTCDate() - 1);
  while (!isTradingSession(day.toISOString().slice(0, 10), holidays)) day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

function daysAgoIso(now: Date, days: number) {
  const d = new Date(now.getTime() - days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

async function run(request: Request) {
  if (marketstackRequestsPaused()) {
    return NextResponse.json({ paused: true, updated: 0, valuationsRefreshed: 0 });
  }
  if (!hasStockStore() || !hasMarketstackKey()) {
    return NextResponse.json({ error: "Price refresh is not configured" }, { status: 503 });
  }

  const now = new Date();
  const fetchedAt = now.toISOString();
  const expectedClose = latestExpectedClose(now, US_MARKET_HOLIDAYS);
  const tsxClose = latestExpectedClose(now, TSX_MARKET_HOLIDAYS);
  const dateTo = expectedClose > tsxClose ? expectedClose : tsxClose;
  const onTsx = (ticker: string) => marketstackSymbol(ticker).endsWith(".TO");
  const expectedFor = (ticker: string) => onTsx(ticker) ? tsxClose : expectedClose;
  const backfillFrom = new URL(request.url).searchParams.get("from");
  if (backfillFrom !== null &&
    (!/^\d{4}-\d{2}-\d{2}$/.test(backfillFrom) || !Number.isFinite(Date.parse(backfillFrom)) ||
      new Date(backfillFrom).toISOString().slice(0, 10) !== backfillFrom ||
      backfillFrom < daysAgoIso(now, 366) || backfillFrom > dateTo)) {
    return NextResponse.json({ error: "Provide a valid start date within the last 366 days" }, { status: 400 });
  }

  const allTickers = [...MARKETSTACK_PRICE_TICKERS];
  const latestDates = new Map<string, string>();
  const missingFrom = new Map<string, string>();
  // Retries recover trailing closes. The nightly run also fills recent internal gaps.
  const retry = new URL(request.url).pathname.endsWith("/retry");
  const recoveryStart = daysAgoIso(new Date(dateTo), 29);
  const pricesPerTicker = retry ? 1 : 30;
  // Keep each RPC result below PostgREST's 1,000-row response limit.
  const lookupBatchSize = Math.floor(1000 / pricesPerTicker);
  for (let offset = 0; offset < allTickers.length; offset += lookupBatchSize) {
    const symbols = allTickers.slice(offset, offset + lookupBatchSize);
    const stored = await readRecentPriceRows(symbols, pricesPerTicker, true);
    for (const ticker of symbols) {
      const rows = stored.get(ticker) ?? [];
      const latest = rows[0]?.date;
      if (latest) latestDates.set(ticker, latest);
      // Recover every missed session after the last stored close, including a pause longer than 30 days.
      if (!latest || latest < expectedFor(ticker)) {
        missingFrom.set(ticker, latest ?? (retry ? expectedFor(ticker) : recoveryStart));
        continue;
      }
      if (retry) continue;
      const start = rows.at(-1)?.date;
      const first = start && start > recoveryStart ? start : recoveryStart;
      const existing = new Set(rows.map(row => row.date));
      const holidays = onTsx(ticker) ? TSX_MARKET_HOLIDAYS : US_MARKET_HOLIDAYS;
      for (let day = first; day <= expectedFor(ticker); day = daysAgoIso(new Date(day), -1)) {
        if (isTradingSession(day, holidays) && !existing.has(day)) {
          missingFrom.set(ticker, day);
          break;
        }
      }
    }
  }
  const tickersToFetch = backfillFrom ? allTickers : [...missingFrom.keys()];
  const dateFrom = backfillFrom ?? [...missingFrom.values()].sort()[0] ?? dateTo;
  const { barsByTicker, failure } = await fetchBatchLatestEod(tickersToFetch, dateFrom, dateTo);
  const quotaReached = failure instanceof MarketstackQuotaError;
  if (failure && !quotaReached) console.error("Batch price refresh failed", failure);

  const newRows: { ticker: string; date: string; close: number; adjusted_close: number }[] = [];
  const newVolumes: { ticker: string; date: string; volume: number; high?: number; low?: number }[] = [];
  const updatedTickers: string[] = [];
  const touchedTickers: string[] = [];

  for (const ticker of tickersToFetch) {
    const lastDate = latestDates.get(ticker);
    const holidays = onTsx(ticker) ? TSX_MARKET_HOLIDAYS : US_MARKET_HOLIDAYS;
    const freshBars = (barsByTicker.get(ticker) ?? []).filter(bar =>
      bar.date >= (backfillFrom ?? missingFrom.get(ticker) ?? dateFrom)
      && bar.date <= expectedFor(ticker) && isTradingSession(bar.date, holidays));
    if (!freshBars.length) continue;
    touchedTickers.push(ticker);
    for (const bar of freshBars) {
      if (bar.volume) {
        const close = bar.rawClose;
        // Keep a range only when it holds the unadjusted close.
        const ranged = close != null && bar.low > 0 && bar.low <= close * 1.001 && bar.high >= close * 0.999;
        newVolumes.push({ ticker, date: bar.date, volume: bar.volume, ...(ranged ? { high: bar.high, low: bar.low } : {}) });
      }
      if (bar.rawClose != null) {
        newRows.push({ ticker, date: bar.date, close: bar.rawClose, adjusted_close: bar.close });
      }
    }
    if (!lastDate || freshBars.at(-1)!.date > lastDate) {
      updatedTickers.push(ticker);
    }
  }

  await saveMissingBatchPrices(newRows, touchedTickers, fetchedAt);
  if (newVolumes.length) {
    await saveVolumes(newVolumes).catch((error) => console.error("Could not save trading volume", error));
  }

  if (newRows.length) {
    revalidateTag("stock-prices", "max");
    revalidateTag("stock-valuations", "max");
    await requestStrongBuysRefresh().catch((error) => console.error("Could not mark Strong Buys stale", error));
  }

  const saved = await readRecentPriceRows(allTickers, 1, true);
  const missingLatestClose = allTickers.filter(ticker =>
    (saved.get(ticker)?.[0]?.date ?? "") < expectedFor(ticker));
  const summary = {
    expectedClose,
    tsxClose,
    ranAt: fetchedAt,
    total: allTickers.length,
    barsImported: newRows.length,
    updated: updatedTickers.length,
    valuationsQueued: updatedTickers.length,
    quotaReached,
    missingLatestClose,
  };
  if (failure || missingLatestClose.length) console.warn("Nightly close refresh incomplete", summary);
  else console.info("Nightly close refresh complete", summary);
  return NextResponse.json(summary, { status: quotaReached ? 429 : failure ? 502 : 200 });
}

export const GET = monitoredCron("prices", run);
