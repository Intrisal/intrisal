import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_WATCH_SORT, normalizeWatchSort, type WatchSort } from "@/lib/watchlistSort";

// Browser copy keyed by account: shows the last sort instantly and covers a missing server value.
const localKey = (ownerId: string) => `intrisal-watch-sort:${ownerId}`;

function readLocalSort(ownerId?: string): WatchSort {
  if (!ownerId || typeof window === "undefined") return DEFAULT_WATCH_SORT;
  try {
    return normalizeWatchSort(JSON.parse(window.localStorage.getItem(localKey(ownerId)) ?? "null")) ?? DEFAULT_WATCH_SORT;
  } catch {
    return DEFAULT_WATCH_SORT;
  }
}

function writeLocalSort(ownerId: string, sort: WatchSort) {
  try {
    window.localStorage.setItem(localKey(ownerId), JSON.stringify(sort));
  } catch {
    // Storage can be full or disabled; the server copy still applies.
  }
}

/** Watchlist sort saved per account. Sign-in restores it; each change is saved. */
export function useAccountWatchSort(ownerId?: string) {
  const [sort, setSortState] = useState<WatchSort>(() => readLocalSort(ownerId));
  const sortRef = useRef(sort);
  const changedHere = useRef(false);

  useEffect(() => {
    changedHere.current = false;
    const local = readLocalSort(ownerId);
    sortRef.current = local;
    setSortState(local);
    if (!ownerId) return;
    const controller = new AbortController();
    fetch("/api/watchlist/sort", { cache: "no-store", signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((body: { sort?: unknown } | null) => {
        const saved = normalizeWatchSort(body?.sort);
        // Ignore the server copy if the user already changed the sort while it was loading.
        if (!saved || changedHere.current) return;
        sortRef.current = saved;
        writeLocalSort(ownerId, saved);
        setSortState(saved);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [ownerId]);

  const setSort = useCallback((update: WatchSort | ((previous: WatchSort) => WatchSort)) => {
    const next = typeof update === "function" ? update(sortRef.current) : update;
    sortRef.current = next;
    changedHere.current = true;
    setSortState(next);
    if (!ownerId) return;
    writeLocalSort(ownerId, next);
    void fetch("/api/watchlist/sort", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(next),
    }).catch(() => undefined);
  }, [ownerId]);

  return [sort, setSort] as const;
}
