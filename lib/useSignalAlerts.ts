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
  const confirmedOwner = useRef<string | null>(null);
  const ownerRef = useRef(ownerId);
  const version = useRef<string | null>(null);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  ownerRef.current = ownerId;

  const loadFromServer = useCallback((id: string, signal?: AbortSignal) => {
    setLoading(true);
    fetch("/api/alerts", { cache: "no-store", signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { rules?: unknown; lastReadAt?: unknown; notifications?: AlertNotification[]; version?: string } | null) => {
        if (!body || signal?.aborted || ownerRef.current !== id || typeof body.version !== "string") return;
        confirmedOwner.current = id;
        if (Array.isArray(body.notifications)) {
          setNotifications(body.notifications);
        }
        if (!changedHere.current) {
          version.current = body.version;
          const serverState = normalizeSignalAlerts({
            rules: body.rules,
            lastReadAt: body.lastReadAt,
          });
          stateRef.current = serverState;
          writeLocalAlerts(id, serverState);
          setState(serverState);
        }
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    changedHere.current = false;
    confirmedOwner.current = null;
    version.current = null;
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
      if (ownerId && (confirmedOwner.current !== ownerId || !version.current)) {
        loadFromServer(ownerId);
        return;
      }
      stateRef.current = next;
      changedHere.current = true;
      setState(next);
      if (!ownerId) return;
      writeLocalAlerts(ownerId, next);
      saveQueue.current = saveQueue.current.then(async () => {
        if (ownerRef.current !== ownerId || !version.current) return;
        try {
          const response = await fetch("/api/alerts", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...next, version: version.current }),
          });
          if (ownerRef.current !== ownerId) return;
          if (response.status === 409) {
            version.current = null;
            changedHere.current = false;
            loadFromServer(ownerId);
            return;
          }
          if (response.ok) {
            const saved = await response.json() as { version: string };
            version.current = saved.version;
            loadFromServer(ownerId);
          }
        } catch {
          // Keep the user's pending edits when the network drops.
        }
      });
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
