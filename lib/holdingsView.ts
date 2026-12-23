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

export const holdingColumns = ["Value", "Gain", "Weight", "Adjusted TTM P/E", "Target"] as const;
export const holdingBadges = ["Signals", "Business model risk"] as const;

// Keep the existing bits stable for saved View preferences.
export const holdingColumnBits = [1, 2, 4, 64, 8] as const;
export const holdingBadgeBits = [16, 32] as const;
const legacyColumnMask = 15;
const defaultColumnMask = holdingColumnBits.reduce<number>((mask, bit) => mask | bit, 0);
const defaultBadgeMask = holdingBadgeBits.reduce<number>((mask, bit) => mask | bit, 0);
export const allHoldingColumns = defaultColumnMask | defaultBadgeMask;
export const defaultHoldingColumns = legacyColumnMask | defaultBadgeMask;

const columnFallback = new Map<string, number>();

export function readHoldingColumns(owner: string): number {
  const fallbackMask = columnFallback.get(owner);
  if (fallbackMask !== undefined) return fallbackMask;
  try {
    const saved = localStorage.getItem(`intrisal.holdings.visibility.${owner}`);
    if (saved !== null && /^\d+$/.test(saved) && Number(saved) <= allHoldingColumns) return Number(saved);
    const legacy = localStorage.getItem(`intrisal.holdings.columns.${owner}`);
    if (legacy !== null && /^\d+$/.test(legacy) && Number(legacy) <= legacyColumnMask) {
      return Number(legacy) | defaultBadgeMask;
    }
  } catch { /* Storage is blocked. */ }
  return readHoldingsView(owner) === "simple" ? 3 | defaultBadgeMask : defaultHoldingColumns;
}

export function saveHoldingColumns(owner: string, columns: number) {
  try {
    localStorage.setItem(`intrisal.holdings.visibility.${owner}`, String(columns));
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
