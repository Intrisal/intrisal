type HoldingsView = "simple" | "detailed";

const eventName = "intrisal:holdings-view";

function readHoldingsView(owner: string): HoldingsView {
  for (const kind of ["choice", "default"]) {
    const key = `intrisal.holdings.view.${kind}.${owner}`;
    let value: string | null = null;
    try { value = localStorage.getItem(key); } catch { /* Storage is blocked. */ }
    if (value === "simple" || value === "detailed") return value;
  }
  return "detailed";
}

export const holdingColumns = ["Value", "Gain", "Weight", "Target"] as const;

export const defaultHoldingColumns = (1 << holdingColumns.length) - 1;

const columnFallback = new Map<string, number>();

export function readHoldingColumns(owner: string): number {
  const fallbackMask = columnFallback.get(owner);
  if (fallbackMask !== undefined) return fallbackMask;
  try {
    const saved = localStorage.getItem(`intrisal.holdings.columns.${owner}`);
    if (saved !== null && /^(?:[0-9]|1[0-5])$/.test(saved)) return Number(saved);
  } catch { /* Storage is blocked. */ }
  return readHoldingsView(owner) === "simple" ? 3 : defaultHoldingColumns;
}

export function saveHoldingColumns(owner: string, columns: number) {
  try {
    localStorage.setItem(`intrisal.holdings.columns.${owner}`, String(columns));
    columnFallback.delete(owner);
  } catch {
    columnFallback.set(owner, columns);
  }
  window.dispatchEvent(new Event(eventName));
}

export function subscribeHoldingsView(update: () => void) {
  window.addEventListener(eventName, update);
  window.addEventListener("storage", update);
  return () => {
    window.removeEventListener(eventName, update);
    window.removeEventListener("storage", update);
  };
}
