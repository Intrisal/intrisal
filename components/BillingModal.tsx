"use client";

import Link from "next/link";
import { AccountSettings, NotificationOptions, type SettingsProps } from "./AccountSettings";
import { STOCK_RANGE_OPTIONS } from "@/lib/chartRanges";
import { ThemeChoices } from "./ThemeChoices";
import { RemoveIcon } from "@/components/Icons";
import { MenuSelect } from "./MenuSelect";
import { useEffect, useRef, useState } from "react";
import { ResearchDisclaimer } from "@/components/ResearchDisclaimer";
import type { BillingAccessStatus } from "@/lib/billing";
import type { BillingPlan } from "@/lib/stripe";

const settingsTabs = ["Manage Plan", "Appearance", "Notifications", "Account", "Preferences", "Security"];

type SubscriptionPeriod = {
  subscriptionId: string;
  status: string;
  startedAt: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  cancelAt: string | null;
  cancelAtPeriodEnd: boolean;
};

function formatDate(date?: string | null) {
  if (!date || !Number.isFinite(Date.parse(date))) return "Unavailable";
  return new Date(date.length === 10 ? date + "T00:00:00" : date).toLocaleDateString(undefined, { dateStyle: "long" });
}

const tabIcons = [
  "M3 5h18v14H3z M3 10h18 M7 15h3",
  "M3 4h18v13H3z M12 17v3 M8 20h8",
  "M5 11a7 7 0 0 1 14 0v4l2 3H3l2-3z M10 21h4",
  "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21a8 7 0 0 1 16 0",
  "M3 6h5m4 0h9M3 12h11m4 0h3M3 18h5m4 0h9M8 4h4v4H8zM14 10h4v4h-4zM8 16h4v4H8z",
  "M12 2 3 6c0 9 3 13 9 16 6-3 9-7 9-16ZM8 12l3 3 5-6",
];
const tabOrder = [3, 0, 1, 2, 4, 5];

export function BillingModal({
  account, onAccount, display, onDisplay, experience, onExperience, systemTheme,
  panel,
  theme,
  onThemeChange,
  billing,
  onClose,
  onBillingChange,
}: SettingsProps & {
  panel: "settings" | "referrals";
  theme: "light" | "dark";
  onThemeChange: (theme: "light" | "dark" | "system") => void;
  billing: BillingAccessStatus | null;
  onClose: () => void;
  onBillingChange?: (next: BillingAccessStatus) => void;
}) {
  const [activeTab, setActiveTab] = useState(tabOrder[0]);
  const [busy, setBusy] = useState<BillingPlan | "cancel" | "portal" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  // Slides the highlight behind the selected tab, including after layout changes.
  const tabList = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = tabList.current;
    if (!list) return;
    const move = () => {
      const tab = list.querySelector<HTMLElement>('[aria-selected="true"]');
      const pill = list.querySelector<HTMLElement>(".account-tab-pill");
      if (!tab?.offsetWidth || !pill) return;
      pill.style.width = `${tab.offsetWidth}px`;
      pill.style.height = `${tab.offsetHeight}px`;
      pill.style.transform = `translate(${tab.offsetLeft}px, ${tab.offsetTop}px)`;
      if (pill.dataset.ready === undefined) {
        void pill.offsetWidth; // place it before transitions start
        pill.dataset.ready = "";
      }
    };
    move();
    const observer = new ResizeObserver(move);
    observer.observe(list);
    return () => observer.disconnect();
  }, [activeTab, panel]);

  async function dismiss() {
    const element = dialog.current;
    if (busy === "cancel" || !element || element.hasAttribute("data-closing")) return;
    element.setAttribute("data-closing", "");
    await Promise.allSettled(element.getAnimations().map(animation => animation.finished));
    if (element.open) {
      element.close();
      onClose();
    }
  }

  const origin = typeof window !== "undefined" ? window.location.origin : "https://intrisal.com";
  const referralUrl = billing?.referralCode ? `${origin}/signup?ref=${billing.referralCode}` : null;

  async function copyReferralLink() {
    if (!referralUrl) return;
    setError(null);
    try {
      await navigator.clipboard.writeText(referralUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setError("Could not copy the referral link.");
    }
  }

  async function startCheckout(plan: BillingPlan) {
    setError(null);
    setBusy(plan);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan }),
      });
      const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !body.url) throw new Error(body.error || "Could not start checkout.");
      window.location.assign(body.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start checkout.");
      setBusy(null);
    }
  }

  async function openPortal(plan?: BillingPlan) {
    setError(null);
    setBusy("portal");
    try {
      const res = await fetch("/api/billing/portal" + (plan ? "?plan=" + plan : ""), { method: "POST" });
      const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !body.url) throw new Error(body.error || "Could not open billing portal.");
      window.location.assign(body.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open billing portal.");
      setBusy(null);
    }
  }

  const trial = billing?.reason === "trial";
  const paid = billing != null && (billing.reason === "subscribed"
    || ["trialing", "active", "past_due"].includes(billing.subscriptionStatus ?? ""));
  const scheduled = paid && (trial || billing.subscriptionStatus === "trialing");
  const [statement, setStatement] = useState<Awaited<ReturnType<typeof import("@/lib/stripe").customerStatement>> | null>();
  useEffect(() => {
    if (!billing?.hasStripeCustomer || panel !== "settings") return;
    let closed = false;
    fetch("/api/billing/portal", { cache: "no-store" })
      .then(res => res.ok ? res.json() : null)
      .then(data => { if (!closed) setStatement(data); })
      .catch(() => { if (!closed) setStatement(null); });
    return () => { closed = true; };
  }, [billing?.hasStripeCustomer, panel]);

  const [period, setPeriod] = useState<SubscriptionPeriod | null>();
  const cancelTrigger = useRef<HTMLButtonElement>(null);
  const keepPlan = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (confirming) keepPlan.current?.focus();
  }, [confirming]);

  function keepSubscription() {
    setConfirming(false);
    setError(null);
    requestAnimationFrame(() => cancelTrigger.current?.focus());
  }

  async function changeRenewal() {
    if (!billing || !period?.periodEnd || busy) return;
    setBusy("cancel");
    setError(null);
    try {
      const response = await fetch("/api/billing/period", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: ending ? "resume" : "cancel_at_period_end",
          subscriptionId: period.subscriptionId,
          periodEnd: period.periodEnd,
        }),
      });
      const result = await response.json();
      if (!response.ok || !result?.subscriptionId || Boolean(result.cancelAtPeriodEnd || result.cancelAt) === Boolean(ending)) {
        throw new Error(result?.error || "Could not confirm cancellation. Check your plan in Stripe.");
      }
      setPeriod(result);
      setConfirming(false);
      onBillingChange?.({ ...billing, cancelAtPeriodEnd: !!result.cancelAtPeriodEnd, currentPeriodEnd: result.periodEnd });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not confirm cancellation.");
    } finally {
      setBusy(null);
    }
  }

  const [vertical, setVertical] = useState(false);
  useEffect(() => {
    const desktop = matchMedia("(min-width: 700px)");
    const sync = () => setVertical(desktop.matches);
    sync();
    desktop.addEventListener("change", sync);
    return () => desktop.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (panel !== "settings" || !paid) return;
    const controller = new AbortController();
    fetch("/api/billing/period", { cache: "no-store", signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        if (!controller.signal.aborted) setPeriod(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setPeriod(null);
      });
    return () => controller.abort();
  }, [paid, panel]);

  const ending = paid && (period?.cancelAt || (period?.cancelAtPeriodEnd ?? billing.cancelAtPeriodEnd));
  const canCancel = paid && !ending && period?.periodEnd && period.subscriptionId
    && ["active", "trialing", "past_due"].includes(period.status);
  const overdue = paid && billing.subscriptionStatus === "past_due";
  const plan = billing?.subscriptionPlan;
  const date = period?.cancelAt ?? (trial ? billing.trialEndsAt : paid ? period?.periodEnd ?? billing.currentPeriodEnd
    : billing?.reason === "bonus" ? billing.bonusAccessUntil : null);
  const dateLabel = ending ? "Access ends" : scheduled ? "First charge" : trial ? "Trial ends"
    : overdue ? "Billing period ends" : paid ? "Renews" : "Credit ends";
  const access = {
    trial: "Free trial",
    subscribed: "Subscription",
    bonus: "Referral credit",
    exempt: "Complimentary access",
    pending: "Trial available",
    unconfigured: "Billing unavailable",
    expired: "Trial ended",
  };
  const planName = plan === "yearly" ? "Yearly" : "Monthly";
  const upgrade = (trial && !scheduled) || billing?.reason === "expired" || billing?.reason === "unconfigured";

  return (
    <dialog ref={dialog} className="account-dialog" data-panel={panel} aria-labelledby="account-title"
      onCancel={event => {
        event.preventDefault();
        if (confirming && !busy) keepSubscription();
        else void dismiss();
      }} onClick={event => {
        if (event.target === event.currentTarget) void dismiss();
      }}>
      <div className="account-body">
        <header>
          <h2 id="account-title">{panel === "settings" ? "Settings" : "Referrals"}</h2>
          <button type="button" className="billing-modal-close" aria-label="Close" disabled={busy === "cancel"} onClick={dismiss}><RemoveIcon /></button>
        </header>
        {error && !confirming && <p className="paywall-error" role="alert">{error}</p>}
        {panel === "settings" ? (
          <>
            <div role="tablist" aria-orientation={vertical ? "vertical" : "horizontal"} aria-label="Settings" className="account-tabs" ref={tabList}>
              <span className="account-tab-pill" aria-hidden="true" />
              {tabOrder.map((index, position) => (
                <button key={index} type="button" role="tab" id={`account-tab-${index}`}
                  aria-controls={`account-panel-${index}`} aria-selected={activeTab === index}
                  tabIndex={activeTab === index ? 0 : -1}
                  disabled={busy === "cancel"}
                  onClick={() => {
                    setConfirming(false);
                    dialog.current?.scrollTo(0, 0);
                    setActiveTab(index);
                  }}
                  onKeyDown={event => {
                    const count = settingsTabs.length;
                    const targets: Record<string, number> = {
                      ArrowUp: (position + count - 1) % count,
                      ArrowDown: (position + 1) % count,
                      ArrowLeft: (position + count - 1) % count,
                      ArrowRight: (position + 1) % count,
                      Home: 0,
                      End: count - 1,
                    };
                    const next = tabOrder[targets[event.key]];
                    if (next === undefined) return;
                    event.preventDefault();
                    setConfirming(false);
                    dialog.current?.scrollTo(0, 0);
                    setActiveTab(next);
                    document.getElementById(`account-tab-${next}`)?.focus();
                  }}>
                  <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor"
                    strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
                    <path d={tabIcons[index]} />
                  </svg>
                  {settingsTabs[index]}
                </button>
              ))}
            </div>
            <div role="tabpanel" id="account-panel-0" aria-labelledby="account-tab-0" hidden={activeTab !== 0} tabIndex={0}>
              {confirming && period ? (
                <section className="cancel-review" aria-labelledby="cancel-heading">
                  <h3 id="cancel-heading">{ending ? "Resume your subscription?" : "Cancel your plan?"}</h3>
                  <p>{ending ? "Automatic billing will resume at the end of this period." : scheduled
                    ? "Your trial will continue until the date below. Your paid plan won’t start."
                    : "You’ll keep access through the current billing period. Your plan won’t renew."}</p>
                  <dl>
                    <div><dt>Plan</dt><dd>Intrisal {plan ? planName : "subscription"}</dd></div>
                    <div><dt>{ending ? "Next charge" : scheduled ? "Trial ends" : "Access ends"}</dt><dd>{formatDate(period.periodEnd)}</dd></div>
                  </dl>
                  {error && <p role="alert">{error}</p>}
                  <div className="cancel-actions">
                    <button type="button" ref={keepPlan} disabled={!!busy} onClick={keepSubscription}>{ending ? "Go back" : "Keep plan"}</button>
                    <button type="button" disabled={!!busy} onClick={changeRenewal}>
                      {busy === "cancel" ? "Updating…" : ending ? "Confirm renewal" : "Confirm cancellation"}
                    </button>
                  </div>
                </section>
              ) : billing ? (
                <section className="account-plan">
                  <header>
                    <h3>{paid && plan ? `Intrisal ${planName}` : access[billing.reason]}</h3>
                    {billing.hasAccess && (
                      <span className="account-status">
                        {overdue ? "Past due" : ending ? "Ending" : scheduled ? "Scheduled" : "Active"}
                      </span>
                    )}
                  </header>
                  <dl>
                    {billing.accountCreatedAt && <div><dt>Account created</dt><dd>{formatDate(billing.accountCreatedAt)}</dd></div>}
                    {trial && <div><dt>Trial started</dt><dd>{formatDate(billing.trialStartedAt)}</dd></div>}
                    {paid && <div><dt>Subscription started</dt><dd>{period === undefined ? "Loading…" : formatDate(period?.startedAt)}</dd></div>}
                    {paid && !trial && period?.periodStart && (
                      <div><dt>Current period started</dt><dd>{formatDate(period.periodStart)}</dd></div>
                    )}
                    {paid && plan && <div><dt>Standard price</dt><dd>{plan === "yearly" ? "$49.99 USD / year" : "$5.99 USD / month"}</dd></div>}
                    {billing.hasAccess && !paid && <div><dt>Current cost</dt><dd>Free</dd></div>}
                    {trial && <div><dt>Trial remaining</dt><dd>{billing.trialDaysLeft} {billing.trialDaysLeft === 1 ? "day" : "days"}</dd></div>}
                    {billing.hasAccess && <div><dt>Auto-renewal</dt><dd>{paid && !ending ? "On" : "Off"}</dd></div>}
                    {(date || paid || trial) && <div><dt>{dateLabel}</dt><dd>{formatDate(date)}</dd></div>}
                    {billing.reason === "exempt" && !paid && <div><dt>Next payment</dt><dd>None scheduled</dd></div>}
                    {statement?.card && <div><dt>Payment method</dt><dd>{statement.card.brand} •••• {statement.card.last4} · {statement.card.expires}</dd></div>}
                    {billing.referralMonthsEarned > 0 && <div><dt>Referral rewards</dt><dd>{billing.referralMonthsEarned} months earned</dd></div>}
                    {!!statement?.credit && <div><dt>Available credit</dt><dd>${(statement.credit / 100).toFixed(2)} USD</dd></div>}
                    {plan === "yearly" && paid && <div><dt>Annual savings</dt><dd>$21.89 vs monthly</dd></div>}
                  </dl>
                  {plan && period?.status === "active" && !ending && (
                    <button className="account-primary" disabled={!!busy} onClick={() => openPortal(plan === "monthly" ? "yearly" : "monthly")}>
                      Review switch to {plan === "monthly" ? "yearly" : "monthly"} ↗
                    </button>
                  )}
                  {upgrade && (
                    <>
                      {trial && <p>Choose a plan now and pay when your trial ends.</p>}
                      <div className="billing-upgrade-row">
                        {(["monthly", "yearly"] as const).map(interval => (
                          <button key={interval} type="button" className="billing-plan-btn"
                            disabled={busy !== null} onClick={() => void startCheckout(interval)}>
                            <strong>{interval === "yearly" ? "Yearly · Save 30%" : "Monthly"}</strong>
                            <span>{busy === interval ? "Redirecting…" : interval === "yearly" ? "$49.99 / year" : "$5.99 / month"}</span>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                  {ending && <p role="status">Cancellation scheduled. Your subscription will not renew.</p>}
                  {billing.hasStripeCustomer && !confirming && (
                    <button type="button" className="account-primary" disabled={busy !== null} onClick={() => openPortal()}>
                      {busy === "portal" ? "Opening…" : "Manage billing in Stripe ↗"}
                    </button>
                  )}
                  {(canCancel || period?.cancelAtPeriodEnd) && (
                    <button type="button" ref={cancelTrigger} className="account-cancel-link"
                      hidden={confirming} disabled={busy !== null} onClick={() => {
                        setError(null);
                        setConfirming(true);
                      }}>
                      {ending ? "Resume subscription" : "Cancel plan"}
                    </button>
                  )}
                </section>
              ) : <p>Plan details are unavailable.</p>}
              {!confirming && billing?.hasStripeCustomer && (
                <details className="invoice-history">
                  <summary>Billing history</summary>
                  {statement === undefined ? <p>Loading…</p> : !statement ? <p>Open Stripe to view invoices.</p>
                    : !statement.invoices.length ? <p>No invoices yet.</p> : statement.invoices.map(invoice => (
                      <div key={invoice.id}>
                        <span>{formatDate(invoice.date)}</span>
                        <span>{(invoice.amount / 100).toFixed(2)} {invoice.currency.toUpperCase()} · {invoice.status}</span>
                        {invoice.pdf && <a href={invoice.pdf} target="_blank" rel="noreferrer">PDF ↓</a>}
                      </div>
                    ))}
                </details>
              )}
              {upgrade && <ResearchDisclaimer className="billing-legal-note" compact />}
            </div>
            <div role="tabpanel" id="account-panel-1" aria-labelledby="account-tab-1" hidden={activeTab !== 1}
              className="account-themes">
              <h3>Appearance</h3>
              <ThemeChoices theme={systemTheme ? undefined : theme} onThemeChange={onThemeChange} />
              <div className="settings-form">
                <label className="account-email">Match system<input role="switch" type="checkbox" checked={systemTheme}
                  onChange={event => onThemeChange(event.target.checked ? "system" : theme)} /></label>
                <MenuSelect label="Chart colors" value={display.chart}
                  options={["Classic", "Blue & orange", "Teal & purple", "Blue & red", "Cyan & pink", "Indigo & amber"].map(chart => ({
                    value: chart, label: chart, icon: <i className="chart-swatch" data-swatch={chart} aria-hidden="true" />,
                  }))}
                  onChange={chart => onDisplay({ ...display, chart })} />
                <MenuSelect label="Text size" value={display.size}
                  options={["Standard", "Large", "Extra large"].map(size => ({ value: size, label: size }))}
                  onChange={size => onDisplay({ ...display, size })} />
                <label className="account-email">Reduce motion<input role="switch" type="checkbox" checked={display.reduced}
                  onChange={event => onDisplay({ ...display, reduced: event.target.checked })} /></label>
              </div>
            </div>
            <div role="tabpanel" id="account-panel-2" aria-labelledby="account-tab-2" hidden={activeTab !== 2}>
              <h3>Notifications</h3>
              <NotificationOptions account={account} onAccount={onAccount} />
            </div>
            {[3, 5].map(index => (
              <div key={index} role="tabpanel" id={`account-panel-${index}`} aria-labelledby={`account-tab-${index}`} hidden={activeTab !== index}>
                {activeTab === index && (account
                  ? <AccountSettings account={account} onAccount={onAccount} security={index === 5} />
                  : <p>Account information is unavailable.</p>)}
              </div>
            ))}
            <div role="tabpanel" id="account-panel-4" aria-labelledby="account-tab-4" hidden={activeTab !== 4}>
              <div className="settings-form">
                <h3>Preferences</h3>
                <MenuSelect label="Default stock chart timeframe" value={display.range}
                  options={STOCK_RANGE_OPTIONS.map(range => ({ value: range, label: range }))}
                  onChange={range => onDisplay({ ...display, range })} />
                <MenuSelect label="Investor experience" value={experience ?? ""} placeholder="Choose experience"
                  options={[{ value: "beginner", label: "Beginner" }, { value: "experienced", label: "Experienced" }]}
                  onChange={value => onExperience(value === "beginner" ? "beginner" : "experienced")} />
              </div>
            </div>
          </>
        ) : billing && (
          <>
            <section className="account-plan">
              <h3>Give 30 days, earn a month</h3>
              <p>Friends get a 30-day free trial. You earn a month of subscription credit after their first payment.</p>
              <div className="referral-stats">
                <div><strong>{billing.referralMonthsEarned} / {billing.referralLimit}</strong>Months earned</div>
                <div><strong>{billing.pendingReferrals}</strong>Friends in trial</div>
              </div>
              <progress aria-label="Referral months earned" value={billing.referralMonthsEarned} max={billing.referralLimit} />
            </section>
            <section>
              <h3>Your referral link</h3>
              {referralUrl ? (
                <div className="billing-ref-box">
                  <input readOnly value={referralUrl} aria-label="Your referral link" onFocus={event => event.target.select()} />
                  <button type="button" className="account-primary" onClick={copyReferralLink} aria-live="polite">
                    {copied ? "Copied" : "Copy link"}
                  </button>
                </div>
              ) : <p>Your referral link is currently unavailable.</p>}
              <p>If you share publicly, disclose that you may earn subscription credit.</p>
            </section>
            <p className="billing-legal-note"><Link href="/terms">Terms</Link> · <Link href="/privacy">Privacy</Link></p>
          </>
        )}
      </div>
    </dialog>
  );
}
