import type { StockSignal } from "@/lib/stockSignal";

export const ALERT_SIGNALS: readonly StockSignal[] = ["Strong Buy", "Buy", "Hold", "Sell"];

export type SignalAlertRule = {
  ticker: string;
  signals: StockSignal[];
  updatedAt: string;
};

export type SignalAlertState = {
  rules: SignalAlertRule[];
  lastReadAt: string | null;
};

export type AlertNotification = {
  id: string;
  ticker: string;
  name: string;
  kind: "rule" | "change";
  signal: StockSignal;
  from?: StockSignal;
  publishedAt: string;
  historicalDate?: true;
  unread: boolean;
};

export const EMPTY_ALERT_STATE: SignalAlertState = {
  rules: [],
  lastReadAt: null,
};

const VALID_SIGNALS = new Set<string>(ALERT_SIGNALS);

export function normalizeSignalAlerts(value: unknown): SignalAlertState {
  if (!value || typeof value !== "object") return EMPTY_ALERT_STATE;
  const raw = value as Record<string, unknown>;
  const lastReadAt = typeof raw.lastReadAt === "string" ? raw.lastReadAt : null;
  const rawRules = Array.isArray(raw.rules) ? raw.rules : [];
  const seen = new Set<string>();
  const rules: SignalAlertRule[] = [];

  for (const item of rawRules) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const ticker = typeof obj.ticker === "string" ? obj.ticker.trim().toUpperCase() : "";
    if (!ticker || seen.has(ticker)) continue;
    const rawSignals = Array.isArray(obj.signals) ? obj.signals : [];
    const signals = ALERT_SIGNALS.filter((s) => rawSignals.includes(s) && VALID_SIGNALS.has(s));
    if (!signals.length) continue;
    seen.add(ticker);
    rules.push({
      ticker,
      signals,
      updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : new Date().toISOString(),
    });
    if (rules.length >= 60) break;
  }

  return { rules, lastReadAt };
}
