export type HoldingsView = "simple" | "detailed";

const fallback = new Map<string, HoldingsView>();
const eventName = "intrisal:holdings-view";

export function readHoldingsView(owner: string): HoldingsView {
  for (const kind of ["choice", "default"]) {
    const key = `intrisal.holdings.view.${kind}.${owner}`;
    let value: string | null | undefined = fallback.get(key);
    try { value ??= localStorage.getItem(key); } catch { /* Storage is blocked. */ }
    if (value === "simple" || value === "detailed") return value;
  }
  return "detailed";
}

export function saveHoldingsView(owner: string, view: HoldingsView, kind: "choice" | "default" = "choice") {
  const key = `intrisal.holdings.view.${kind}.${owner}`;
  try {
    localStorage.setItem(key, view);
    fallback.delete(key);
  } catch {
    fallback.set(key, view);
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
