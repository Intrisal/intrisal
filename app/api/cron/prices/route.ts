import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { requestStrongBuysRefresh } from "@/lib/stockStore";
import { authorizedCron } from "@/lib/cronAuth";
import { refreshStoredValuations } from "@/lib/companyData";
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
  readTicker,
  saveMissingBatchPrices,
} from "@/lib/stockStore";
import { canReviewValuation } from "@/lib/valuationReview";
import universe from "@/lib/marketstackUniverse.json";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const TIME_BUDGET_MS = 48_000;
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

export async function GET(request: Request) {
  if (!authorizedCron(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (marketstackRequestsPaused()) {
    return NextResponse.json({ paused: true, updated: 0, valuationsRefreshed: 0 });
  }
  if (!hasStockStore() || !hasMarketstackKey()) {
    return NextResponse.json({ error: "Price refresh is not configured" }, { status: 503 });
  }

  const startedAt = Date.now();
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
      backfillFrom < daysAgoIso(now, 30) || backfillFrom > dateTo)) {
    return NextResponse.json({ error: "Provide a valid start date within the last 30 days" }, { status: 400 });
  }

  const dateFrom = backfillFrom ?? daysAgoIso(new Date(expectedClose), 7);
  const allTickers = [...MARKETSTACK_PRICE_TICKERS];
  const latestDates = new Map<string, string>();
  for (let offset = 0; offset < allTickers.length; offset += 100) {
    const stored = await readRecentPriceRows(allTickers.slice(offset, offset + 100), 2);
    for (const [ticker, rows] of stored) {
      if (rows[0]) latestDates.set(ticker, rows[0].date);
    }
  }
  const tickersToFetch = backfillFrom ? allTickers : allTickers.filter(ticker => (latestDates.get(ticker) ?? "") < expectedFor(ticker));
  let quotaReached = false;
  let barsByTicker = new Map<string, Awaited<ReturnType<typeof fetchBatchLatestEod>> extends Map<string, infer V> ? V : never>();

  try {
    barsByTicker = await fetchBatchLatestEod(tickersToFetch, dateFrom, dateTo);
  } catch (error) {
    if (error instanceof MarketstackQuotaError) {
      quotaReached = true;
    } else {
      console.error("Batch price refresh failed", error);
      return NextResponse.json({ error: "Batch price fetch failed" }, { status: 502 });
    }
  }

  const newRows: { ticker: string; date: string; close: number; adjusted_close: number }[] = [];
  const updatedTickers: string[] = [];
  const touchedTickers: string[] = [];

  for (const ticker of tickersToFetch) {
    const lastDate = latestDates.get(ticker);
    const holidays = onTsx(ticker) ? TSX_MARKET_HOLIDAYS : US_MARKET_HOLIDAYS;
    const freshBars = (barsByTicker.get(ticker) ?? []).filter(bar =>
      bar.date <= expectedFor(ticker) && isTradingSession(bar.date, holidays) && (backfillFrom || !lastDate || bar.date > lastDate));
    if (!freshBars.length) continue;
    touchedTickers.push(ticker);
    for (const bar of freshBars) {
      if (bar.rawClose != null) {
        newRows.push({ ticker, date: bar.date, close: bar.rawClose, adjusted_close: bar.close });
      }
    }
    if (!lastDate || freshBars.at(-1)!.date > lastDate) {
      updatedTickers.push(ticker);
    }
  }

  await saveMissingBatchPrices(newRows, touchedTickers, fetchedAt);

  // Recalculate valuations for tickers that received a new close (bounded by TIME_BUDGET_MS).
  let valuationsRefreshed = 0;
  for (let offset = 0; offset < updatedTickers.length; offset += 8) {
    if (Date.now() - startedAt > TIME_BUDGET_MS) break;
    const slice = updatedTickers.slice(offset, offset + 8);
    await Promise.all(slice.map(async (ticker) => {
      try {
        const stored = await readTicker(ticker);
        if (stored?.edgar_snapshot && canReviewValuation(ticker, stored.edgar_snapshot)) {
          await refreshStoredValuations(ticker, stored.edgar_snapshot);
          valuationsRefreshed++;
        }
      } catch (error) {
        console.error("Valuation refresh failed after price update for " + ticker, error);
      }
    }));
  }

  if (newRows.length) {
    revalidateTag("stock-prices", { expire: 0 });
    revalidateTag("stock-valuations", { expire: 0 });
    await requestStrongBuysRefresh().catch((error) => console.error("Could not mark Strong Buys stale", error));
  }

  return NextResponse.json({
    expectedClose,
    tsxClose,
    ranAt: fetchedAt,
    total: allTickers.length,
    barsImported: newRows.length,
    updated: updatedTickers.length,
    valuationsRefreshed,
    quotaReached,
    missingLatestClose: tickersToFetch.filter(ticker => !barsByTicker.get(ticker)?.some(bar => bar.date === expectedFor(ticker))),
  }, { status: quotaReached ? 429 : 200 });
}
