"use client";

import { useEffect, useRef, useState } from "react";
import type { ProfileSettings } from "@/lib/settings";
import { BrandLogo } from "@/components/BrandLogo";
import { BellIcon } from "@/components/Icons";
import { stockSignalClass } from "@/lib/stockSignal";
import { usePresence } from "@/lib/usePresence";
import type { SignalAlertsApi } from "@/lib/useSignalAlerts";

function formatShortDate(iso: string, historical = false) {
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return iso;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    ...(historical ? { timeZone: "UTC" } : {}),
  }).format(new Date(parsed));
}

export function NotificationBell({
  account,
  alerts,
  open,
  onToggle,
  onClose,
  onOpenTicker,
}: {
  account: ProfileSettings | null;
  alerts: SignalAlertsApi;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onOpenTicker: (ticker: string) => void;
}) {
  const [tab, setTab] = useState<"feed" | "rules">("feed");
  const rootRef = useRef<HTMLDivElement>(null);
  const viewedFeed = useRef(false);
  const { mounted, closing } = usePresence(open, 170);
  const { rules, markAllRead, setRule } = alerts;
  const notifications = account?.channels.signals.app === false
    ? alerts.notifications.filter(item => item.kind === "rule") : alerts.notifications;
  const unreadCount = notifications.filter(item => item.unread).length;
  const notices = account?.notices ?? [];

  useEffect(() => {
    if (open) {
      if (tab === "feed") viewedFeed.current = true;
      return;
    }
    if (!viewedFeed.current) return;
    viewedFeed.current = false;
    if (unreadCount > 0) markAllRead();
  }, [open, tab, unreadCount, markAllRead]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    function onPointerDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onPointerDown);
    };
  }, [open, onClose]);

  return (
    <div className="notif-wrap" ref={rootRef}>
      <button
        type="button"
        className={"icon-btn notif-btn" + (unreadCount > 0 ? " has-unread" : "")}
        id="notifBtn"
        aria-label={
          unreadCount > 0
            ? `Notifications (${unreadCount} unread)`
            : "Notifications"
        }
        aria-expanded={open}
        aria-haspopup="dialog"
        data-tooltip="Notifications & signal alerts"
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
      >
        <BellIcon filled={open} />
        {unreadCount > 0 && (
          <span className="notif-badge" aria-hidden="true">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {mounted && (
        <div
          className={"notif-popover" + (closing ? " is-closing" : "")}
          role="dialog"
          aria-label="Notifications"
          onClick={(e) => e.stopPropagation()}
        >
          <header className="notif-head">
            <div className="notif-tabs" data-view={tab} role="tablist" aria-label="Notification views">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "feed"}
                onClick={() => setTab("feed")}
              >
                Notifications
                {unreadCount > 0 && <span className="notif-tab-count">{unreadCount}</span>}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "rules"}
                onClick={() => setTab("rules")}
              >
                My alerts
                {rules.length > 0 && <span className="notif-tab-count">{rules.length}</span>}
              </button>
            </div>
          </header>

          <div className="notif-body" key={tab}>
            {tab === "feed" && notices.map(notice => (
              <div className="account-notice" key={notice.created_at + notice.message}>
                {notice.message}
                <small>{formatShortDate(notice.created_at)}</small>
              </div>
            ))}
            {tab === "feed" ? (
              notifications.length === 0 ? notices.length ? null : (
                <div className="notif-empty">
                  <strong>All caught up</strong>
                  <p>
                    Set a signal alert from any stock’s Graph Analysis or your Watchlist to get
                    notified here when a stock hits your target signal.
                  </p>
                </div>
              ) : (
                <ul className="notif-list">
                  {notifications.map((item) => (
                    <li
                      key={item.id}
                      className={
                        "notif-item" +
                        (item.unread ? " is-unread" : "") +
                        (item.kind === "rule" ? " is-rule" : "")
                      }
                    >
                      <button
                        type="button"
                        className="notif-item-btn"
                        onClick={() => {
                          onClose();
                          onOpenTicker(item.ticker);
                        }}
                      >
                        <span className="watch-card-logo" aria-hidden="true">
                          <BrandLogo tk={item.ticker} />
                        </span>
                        <span className="notif-item-copy">
                          <span className="notif-item-top">
                            <strong>{item.ticker}</strong>
                            <span className="notif-item-tag">
                              {item.kind === "rule" ? "Alert matched" : "Signal change"}
                            </span>
                            {item.publishedAt && (
                              <time className="notif-item-date" dateTime={item.publishedAt}
                                data-tooltip={item.historicalDate ? "Historical signal date" : new Date(item.publishedAt).toLocaleString()}>
                                {formatShortDate(item.publishedAt, item.historicalDate)}
                              </time>
                            )}
                          </span>
                          <span className="notif-item-desc">
                            {item.kind === "rule" ? (
                              <>
                                {item.name} is{" "}
                                <b className={"notif-sig " + (stockSignalClass(item.signal) ?? "")}>
                                  {item.signal}
                                </b>
                              </>
                            ) : (
                              <>
                                {item.from ? (
                                  <>
                                    <b className={"notif-sig " + (stockSignalClass(item.from) ?? "")}>
                                      {item.from}
                                    </b>
                                    <span className="notif-arrow" aria-hidden="true"> → </span>
                                  </>
                                ) : null}
                                <b className={"notif-sig " + (stockSignalClass(item.signal) ?? "")}>
                                  {item.signal}
                                </b>
                              </>
                            )}
                          </span>
                        </span>
                        {item.unread && <span className="notif-dot" aria-hidden="true" />}
                      </button>
                    </li>
                  ))}
                </ul>
              )
            ) : rules.length === 0 ? (
              <div className="notif-empty">
                <strong>No custom alerts yet</strong>
                <p>
                  Click the bell icon on any stock in Graph Analysis or your Watchlist to be
                  notified when it becomes a Strong Buy, Buy, Hold, or Sell.
                </p>
              </div>
            ) : (
              <ul className="notif-list">
                {rules.map((rule) => (
                  <li key={rule.ticker} className="notif-rule-row">
                    <button
                      type="button"
                      className="notif-rule-open"
                      onClick={() => {
                        onClose();
                        onOpenTicker(rule.ticker);
                      }}
                    >
                      <span className="watch-card-logo" aria-hidden="true">
                        <BrandLogo tk={rule.ticker} />
                      </span>
                      <span className="notif-rule-copy">
                        <strong>{rule.ticker}</strong>
                        <span className="notif-rule-pills">
                          {rule.signals.map((sig) => (
                            <span
                              key={sig}
                              className={"notif-rule-pill " + stockSignalClass(sig)}
                            >
                              {sig}
                            </span>
                          ))}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="notif-rule-remove"
                      aria-label={`Remove alert for ${rule.ticker}`}
                      data-tooltip="Remove alert"
                      onClick={() => setRule(rule.ticker, [])}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
