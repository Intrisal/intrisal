import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  EMPTY_ALERT_STATE,
  normalizeSignalAlerts,
  type AlertNotification,
  type SignalAlertRule,
  type SignalAlertState,
} from "@/lib/signalAlerts";
import type { StockSignal } from "@/lib/stockSignal";

const localKey = (ownerId: string) => `intrisal-signal-alerts:${ownerId}`;

function readLocalAlerts(ownerId?: string): SignalAlertState {
  if (!ownerId || typeof window === "undefined") return EMPTY_ALERT_STATE;
  try {
    return normalizeSignalAlerts(
      JSON.parse(window.localStorage.getItem(localKey(ownerId)) ?? "null"),
    );
  } catch {
    return EMPTY_ALERT_STATE;
  }
}

function writeLocalAlerts(ownerId: string, state: SignalAlertState) {
  try {
    window.localStorage.setItem(localKey(ownerId), JSON.stringify(state));
  } catch {
    // Ignore storage quota errors.
  }
}

export type SignalAlertsApi = {
  rules: SignalAlertRule[];
  notifications: AlertNotification[];
  unreadCount: number;
  loading: boolean;
  getRule: (ticker: string) => StockSignal[];
  setRule: (ticker: string, signals: StockSignal[]) => void;
  markAllRead: () => void;
  refresh: () => void;
};

export function useSignalAlerts(ownerId?: string): SignalAlertsApi {
  const [state, setState] = useState<SignalAlertState>(() => readLocalAlerts(ownerId));
  const [notifications, setNotifications] = useState<AlertNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const stateRef = useRef(state);
  const changedHere = useRef(false);

  const loadFromServer = useCallback((id: string, signal?: AbortSignal) => {
    setLoading(true);
    fetch("/api/alerts", { cache: "no-store", signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { rules?: unknown; lastReadAt?: unknown; notifications?: AlertNotification[] } | null) => {
        if (!body) return;
        if (Array.isArray(body.notifications)) {
          setNotifications(body.notifications);
        }
        if (!changedHere.current) {
          const serverState = normalizeSignalAlerts({
            rules: body.rules,
            lastReadAt: body.lastReadAt,
          });
          // Only overwrite local state if server returned rules or lastReadAt (covers pre-migration gracefully).
          if (serverState.rules.length > 0 || serverState.lastReadAt) {
            stateRef.current = serverState;
            writeLocalAlerts(id, serverState);
            setState(serverState);
          }
        }
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    changedHere.current = false;
    const local = readLocalAlerts(ownerId);
    stateRef.current = local;
    setState(local);
    setNotifications([]);
    if (!ownerId) return;
    const controller = new AbortController();
    loadFromServer(ownerId, controller.signal);
    return () => controller.abort();
  }, [ownerId, loadFromServer]);

  const persist = useCallback(
    (next: SignalAlertState) => {
      stateRef.current = next;
      changedHere.current = true;
      setState(next);
      if (!ownerId) return;
      writeLocalAlerts(ownerId, next);
      void fetch("/api/alerts", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      })
        .then((res) => {
          if (res.ok) loadFromServer(ownerId);
        })
        .catch(() => undefined);
    },
    [ownerId, loadFromServer],
  );

  const getRule = useCallback(
    (ticker: string): StockSignal[] => {
      const upper = ticker.trim().toUpperCase();
      return state.rules.find((r) => r.ticker === upper)?.signals ?? [];
    },
    [state.rules],
  );

  const setRule = useCallback(
    (ticker: string, signals: StockSignal[]) => {
      const upper = ticker.trim().toUpperCase();
      if (!upper) return;
      const others = stateRef.current.rules.filter((r) => r.ticker !== upper);
      const nextRules = signals.length
        ? [{ ticker: upper, signals, updatedAt: new Date().toISOString() }, ...others]
        : others;
      persist({ ...stateRef.current, rules: nextRules });
    },
    [persist],
  );

  const markAllRead = useCallback(() => {
    const now = new Date().toISOString();
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
    persist({ ...stateRef.current, lastReadAt: now });
  }, [persist]);

  const refresh = useCallback(() => {
    if (!ownerId) return;
    loadFromServer(ownerId);
  }, [ownerId, loadFromServer]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => n.unread).length,
    [notifications],
  );

  return {
    rules: state.rules,
    notifications,
    unreadCount,
    loading,
    getRule,
    setRule,
    markAllRead,
    refresh,
  };
}
