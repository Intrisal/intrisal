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
  const pendingSave = useRef<SignalAlertState | null>(null);
  const activeLoad = useRef<{ owner: string } | null>(null);
  ownerRef.current = ownerId;

  const flushSave = useCallback((id: string, next: SignalAlertState) => {
    saveQueue.current = saveQueue.current.then(async () => {
      if (ownerRef.current !== id || !version.current) {
        pendingSave.current = next;
        return;
      }
      try {
        const response = await fetch("/api/alerts", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...next, version: version.current }),
        });
        if (ownerRef.current !== id) return;
        if (response.status === 409) {
          version.current = null;
          pendingSave.current = next;
          return;
        }
        if (response.ok) {
          const saved = await response.json() as { version: string };
          version.current = saved.version;
          pendingSave.current = null;
        }
      } catch {
        pendingSave.current = next;
      }
    });
  }, []);

  const loadFromServer = useCallback((id: string, signal?: AbortSignal) => {
    if (activeLoad.current?.owner === id) return;
    const request = { owner: id };
    activeLoad.current = request;
    setLoading(true);
    fetch("/api/alerts", { cache: "no-store", signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { rules?: unknown; lastReadAt?: unknown; notifications?: AlertNotification[]; version?: string } | null) => {
        if (!body || signal?.aborted || ownerRef.current !== id || typeof body.version !== "string") return;
        confirmedOwner.current = id;
        if (!changedHere.current || !version.current) version.current = body.version;
        if (Array.isArray(body.notifications)) {
          const readAt = changedHere.current ? stateRef.current.lastReadAt : null;
          setNotifications(readAt ? body.notifications.map(item => ({
            ...item, unread: Date.parse(item.publishedAt) > Date.parse(readAt),
          })) : body.notifications);
        }
        if (!changedHere.current) {
          const serverState = normalizeSignalAlerts({
            rules: body.rules,
            lastReadAt: body.lastReadAt,
          });
          stateRef.current = serverState;
          writeLocalAlerts(id, serverState);
          setState(serverState);
        }
        if (pendingSave.current) {
          const queued = pendingSave.current;
          pendingSave.current = null;
          flushSave(id, queued);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (activeLoad.current === request) {
          activeLoad.current = null;
          setLoading(false);
        }
      });
  }, [flushSave]);

  useEffect(() => {
    changedHere.current = false;
    confirmedOwner.current = null;
    version.current = null;
    pendingSave.current = null;
    activeLoad.current = null;
    const local = readLocalAlerts(ownerId);
    stateRef.current = local;
    setState(local);
    setNotifications([]);
    if (!ownerId) return;
    const controller = new AbortController();
    loadFromServer(ownerId, controller.signal);
    let lastPoll = Date.now();
    const refreshVisible = () => {
      if (document.visibilityState !== "visible" || Date.now() - lastPoll < 10_000) return;
      lastPoll = Date.now();
      loadFromServer(ownerId, controller.signal);
    };
    const timer = window.setInterval(refreshVisible, 60_000);
    document.addEventListener("visibilitychange", refreshVisible);
    window.addEventListener("focus", refreshVisible);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshVisible);
      window.removeEventListener("focus", refreshVisible);
    };
  }, [ownerId, loadFromServer]);

  const persist = useCallback(
    (next: SignalAlertState) => {
      stateRef.current = next;
      changedHere.current = true;
      setState(next);
      if (!ownerId) return;
      writeLocalAlerts(ownerId, next);
      if (confirmedOwner.current !== ownerId || !version.current) {
        pendingSave.current = next;
        loadFromServer(ownerId);
        return;
      }
      flushSave(ownerId, next);
    },
    [ownerId, loadFromServer, flushSave],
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
