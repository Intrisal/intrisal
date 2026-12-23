/** Watchlist sort preference shared by the client and the account API. */

export const WATCH_SORT_KEYS = ["signal", "value", "risk", "pe", "change"] as const;
export type WatchSortKey = (typeof WATCH_SORT_KEYS)[number];
export type WatchSort = { key: WatchSortKey; descending: boolean };

export const DEFAULT_WATCH_SORT: WatchSort = { key: "value", descending: false };

export function normalizeWatchSort(value: unknown): WatchSort | null {
  if (!value || typeof value !== "object") return null;
  const { key, descending } = value as Record<string, unknown>;
  if (typeof descending !== "boolean") return null;
  if (key === "revenue") return DEFAULT_WATCH_SORT;
  if (typeof key !== "string" || !(WATCH_SORT_KEYS as readonly string[]).includes(key)) return null;
  return { key: key as WatchSortKey, descending };
}
