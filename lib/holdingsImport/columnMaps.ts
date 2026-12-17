import type { ColumnMapping } from "./types";

const STORAGE_KEY = "intrisal.holdings.import.columnMaps.v1";

function headerFingerprint(headers: string[]) {
  return headers.map(h => h.trim().toLowerCase()).sort().join("|");
}

type Store = Record<string, ColumnMapping>;

function readStore(): Store {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Store;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function loadSavedColumnMapping(headers: string[]): ColumnMapping | null {
  const store = readStore();
  return store[headerFingerprint(headers)] ?? null;
}

export function saveColumnMapping(headers: string[], mapping: ColumnMapping) {
  try {
    const store = readStore();
    store[headerFingerprint(headers)] = mapping;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    /* localStorage may be unavailable */
  }
}
