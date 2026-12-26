"use client";

import { MuseDisruptionContext } from "@/components/MuseDisruptionContext";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BrandLogo } from "@/components/BrandLogo";
import { stockSignalClass } from "@/lib/stockSignal";
import {
  computeDepositPlan,
  computeHoldingsActionPlan,
  computeRebalancePlan,
  depositWeightsForTargets,
  dollarsToReachTarget,
  equalDepositWeights,
  type ActionPlanPosition,
  type DepositSnapshot,
} from "@/lib/holdingsActionPlan";

type Currency = "USD" | "CAD";

const formatMoney = (value: number, currency: Currency) =>
  value.toLocaleString("en-US", {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    maximumFractionDigits: 2,
  });

const formatPct = (value: number) =>
  value.toLocaleString("en-US", { maximumFractionDigits: 2 }) + "%";

const formatShares = (value: number) =>
  value.toLocaleString("en-US", {
    minimumFractionDigits: value < 1 ? 2 : 0,
    maximumFractionDigits: value < 10 ? 2 : 1,
  });

const depositShares = (value: number | null) => value === null ? "—"
  : value > 0 && value < 0.000001 ? "<0.000001 sh"
  : `${value.toLocaleString("en-US", { maximumFractionDigits: 6 })} sh`;

export type DepositApplyPick = { ticker: string; target: number; weight: string };
export type DepositApplyInput = {
  picks: DepositApplyPick[];
  amount: number | null;
  currency: Currency;
};
export type DepositApplyResult = boolean | string | void;

function plannedDeposit(value: string) {
  const raw = value.trim();
  if (!raw) return null;
  if (!/^\d*\.?\d{0,2}$/.test(raw) || raw === "." || raw === "") return NaN;
  const next = Number(raw);
  return Number.isFinite(next) && next > 0 ? Number(next.toFixed(2)) : NaN;
}

function DepositPlan({
  snapshot,
  onClose,
  onApply,
  applying = false,
}: {
  snapshot: DepositSnapshot;
  onClose: () => void;
  onApply?: (input: DepositApplyInput) => DepositApplyResult | Promise<DepositApplyResult>;
  applying?: boolean;
}) {
  const { currency, picks, total } = snapshot;
  const [amount, setAmount] = useState(String(snapshot.amount ?? ""));
  const [weights, setWeights] = useState(() => {
    const seed = snapshot.amount ?? 0;
    if (seed > 0 && picks.some(pick => pick.targetPct > 0)) {
      const matched = depositWeightsForTargets(
        snapshot,
        seed,
        picks.map(pick => pick.targetPct),
      );
      if (matched) return matched;
    }
    return equalDepositWeights(picks.length);
  });
  const [targets, setTargets] = useState(() => picks.map(pick =>
    pick.targetPct > 0 ? String(pick.targetPct) : ""));
  const [applyError, setApplyError] = useState<string | null>(null);
  const plan = computeDepositPlan(snapshot, amount, weights);
  const plannedAmount = plannedDeposit(amount);
  const depositAmount = plannedAmount && plannedAmount > 0 ? plannedAmount : 0;
  const amountError = plannedAmount === null
    ? "Enter the deposit amount."
    : !Number.isFinite(plannedAmount)
      ? "Enter a deposit amount greater than zero, with up to two decimals."
      : null;
  const money = (value: number | null) => value === null ? "—" : formatMoney(value, currency);
  const parsedTargets = targets.map(value => {
    const raw = value.trim();
    if (!raw) return 0;
    if (!/^\d*\.?\d{0,2}$/.test(raw) || raw === ".") return NaN;
    const next = Number(raw);
    return Number.isFinite(next) && next > 0 && next <= 100 ? next : NaN;
  });
  const targetError = parsedTargets.some(Number.isNaN)
    ? "Enter a target weight above 0% and up to 100%, with up to two decimals."
    : parsedTargets.some(value => value <= 0)
      ? "Set a target weight for each company."
      : null;
  const saveAmount = plannedAmount && Number.isFinite(plannedAmount) ? plannedAmount : null;
  const priceError = picks.some((pick, index) => (plan.buys?.[index]?.buyDollars ?? 0) > 0 && pick.unitPrice === null)
    ? "A closing price is needed before these buys can be saved to Holdings."
    : null;
  const canApply = Boolean(onApply) && !applying && !targetError && !amountError && !priceError && !plan.error
    && saveAmount !== null && picks.length > 0;
  const saveLabel = "Add to holdings";

  function fillFromTargets() {
    if (targetError || depositAmount <= 0) return;
    const next = depositWeightsForTargets(snapshot, depositAmount, parsedTargets);
    if (next) setWeights(next);
  }

  return <>
    <div className="hold-plan-body hold-deposit" data-mode="deploy" data-source="deposit">
      <ol className="hold-deposit-steps">
        <li>Confirm the deposit amount.</li>
        <li>Set each company’s target weight.</li>
        <li>Save. Holdings adds these buys and keeps the target weights.</li>
      </ol>
      <div className="hold-plan-controls">
        <label className="hold-plan-amount-field">
          <span>Amount to deploy ({currency})</span>
          <span className="hold-plan-input-wrap">
            <span className="hold-plan-prefix">$</span>
            <input type="number" inputMode="decimal" min="0.01" step="0.01"
              value={amount} onChange={e => setAmount(e.target.value)} placeholder="0.00" />
          </span>
        </label>
        <div className="hold-deposit-split">
          <strong>How to split this deposit</strong>
          <div className="hold-plan-presets">
            <button type="button" onClick={() => setWeights(equalDepositWeights(picks.length))}>
              Split equally
            </button>
            <button type="button" disabled={!!targetError || depositAmount <= 0} onClick={fillFromTargets}>
              Match targets
            </button>
          </div>
        </div>
      </div>
      <ul className="hold-plan-list">
        {picks.map((pick, index) => {
          const buy = plan.buys?.[index];
          const targetPct = parsedTargets[index];
          const gap = Number.isFinite(targetPct) && targetPct > 0
            ? dollarsToReachTarget(pick.beforeValue, total, depositAmount, targetPct)
            : null;
          return <li className="hold-plan-row hold-deposit-row" key={pick.ticker}>
            <div className="hold-deposit-split">
              <div className="hold-plan-left">
                <span className="watch-card-logo" aria-hidden="true"><BrandLogo tk={pick.ticker} /></span>
                <div className="hold-plan-identity">
                  <strong>{pick.ticker}</strong>
                  <small className="hold-plan-name">{pick.name}</small>
                  <small className="hold-deposit-status">
                    {pick.owned
                      ? (pick.targetPct > 0
                        ? `In Holdings · saved target ${formatPct(pick.targetPct)}`
                        : "In Holdings · no target yet")
                      : "Not in Holdings yet"}
                  </small>
                </div>
              </div>
              <div className="hold-deposit-fields">
                <label className="hold-plan-input-wrap">
                  <span className="hold-deposit-field-label">Target</span>
                  <input type="number" inputMode="decimal" min="0" max="100" step="0.01"
                    aria-label={`${pick.ticker} portfolio target (%)`} value={targets[index]}
                    placeholder="Required"
                    onChange={e => {
                      const value = e.target.value;
                      setApplyError(null);
                      setTargets(previous => previous.map((entry, i) => i === index ? value : entry));
                    }} />
                  <span>%</span>
                </label>
                <label className="hold-plan-input-wrap">
                  <span className="hold-deposit-field-label">Deposit</span>
                  <input type="number" inputMode="decimal" min="0" max="100" step="0.01"
                    aria-label={`${pick.ticker} deposit weight (%)`} value={weights[index]}
                    onChange={e => {
                      const value = e.target.value;
                      setWeights(previous => previous.map((weight, i) => i === index ? value : weight));
                    }} />
                  <span>%</span>
                </label>
              </div>
            </div>
            {gap !== null && (
              <p className="hold-deposit-guidance" data-met={gap === 0 || undefined}>
                {gap === 0
                  ? `Already at or above your ${formatPct(targetPct)} target after this deposit.`
                  : depositAmount > 0 && buy?.buyDollars != null && gap > buy.buyDollars + 0.009
                    ? `Your ${formatPct(targetPct)} target needs ${money(gap)}. This split puts ${money(buy.buyDollars)} toward ${pick.ticker}.`
                    : depositAmount > 0
                      ? `Put ${money(gap)} into ${pick.ticker} from this deposit to reach your ${formatPct(targetPct)} target.`
                      : `Invest ${money(gap)} in ${pick.ticker} to reach your ${formatPct(targetPct)} target.`}
              </p>
            )}
            <div className="hold-deposit-values">
              <div>
                <small>Before</small>
                <b>{money(pick.beforeValue)}</b>
                <span>{depositShares(pick.beforeShares)}</span>
                <span>{buy?.beforePct != null ? formatPct(buy.beforePct) : "—"}</span>
              </div>
              <div>
                <small>Buy now</small>
                <b className="hold-plan-dollars">{money(buy?.buyDollars ?? null)}</b>
                <span>{depositShares(buy?.estimatedShares ?? null)}</span>
              </div>
              <div>
                <small>After</small>
                <b>{money(buy?.afterValue ?? null)}</b>
                <span>{depositShares(buy?.afterShares ?? null)}</span>
                <span>{buy?.afterPct != null ? formatPct(buy.afterPct) : "—"}</span>
              </div>
            </div>
            {pick.unitPrice === null && <small className="hold-deposit-note">
              {pick.missingFx ? "USD/CAD rate unavailable" : "Closing price unavailable"} · Share estimate pending
            </small>}
          </li>;
        })}
      </ul>
      <small className="hold-deposit-note">
        Target is the portfolio weight saved in Holdings. Deposit % sets how this amount is split across the buys.
        Save records those buys in Holdings at the latest closing price. This does not place a broker order.
      </small>
    </div>
    <footer className="hold-plan-foot hold-deposit-foot">
      <div role="status">
        {amountError || targetError || priceError || plan.error
          ? (amountError || targetError || priceError || plan.error)
          : total === null || plan.projectedTotal == null
            ? "Portfolio total needs all prices and exchange rates."
            : <>Portfolio ({currency})<br /><strong>{money(total)} → {money(plan.projectedTotal)}</strong></>}
      </div>
      <div className="hold-plan-foot-actions">
        <button type="button" className="sim-receipt-btn" onClick={onClose}>Close</button>
        {onApply && (
          <button
            type="button"
            className="sim-receipt-btn is-primary"
            disabled={!canApply}
            onClick={() => {
              if (!canApply || !onApply) return;
              setApplyError(null);
              void Promise.resolve(onApply({
                picks: picks.map((pick, index) => ({
                  ticker: pick.ticker,
                  target: parsedTargets[index],
                  weight: weights[index],
                })),
                amount: saveAmount,
                currency,
              })).then(result => {
                if (typeof result === "string") setApplyError(result);
                else if (result === false) setApplyError("Holdings could not be saved. Try again.");
              });
            }}
          >
            {applying ? "Saving…" : saveLabel}
          </button>
        )}
      </div>
      {applyError && <p className="hold-deposit-note" role="alert">{applyError}</p>}
    </footer>
  </>;
}

export function HoldingsActionPlanModal({
  open,
  deposit,
  currency,
  currentTotal,
  cashBalance,
  positions,
  onSelectTicker,
  onClose,
  onApplyDeposit,
  applyingDeposit = false,
}: {
  open: boolean;
  deposit?: DepositSnapshot | null;
  currency: Currency;
  currentTotal: number;
  cashBalance: number;
  positions: ActionPlanPosition[];
  onSelectTicker?: (ticker: string) => void;
  onClose: () => void;
  onApplyDeposit?: (input: DepositApplyInput) => DepositApplyResult | Promise<DepositApplyResult>;
  applyingDeposit?: boolean;
}) {
  const hasCash = cashBalance >= 1;
  const [mode, setMode] = useState<"rebalance" | "deploy">("rebalance");
  const modeContent = useRef<HTMLDivElement>(null);
  const [source, setSource] = useState<"cash" | "deposit">(hasCash ? "cash" : "deposit");
  const [amountDraft, setAmountDraft] = useState<string>(() =>
    hasCash ? String(Math.round(cashBalance * 100) / 100) : "1000",
  );
  const [skipSells, setSkipSells] = useState(true);
  const [copied, setCopied] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);

  useLayoutEffect(() => {
    if (open && modeContent.current) modeContent.current.scrollTop = 0;
  }, [mode, open]);

  // Sync sensible default whenever the drawer opens.
  useEffect(() => {
    if (!open || deposit) return;
    setHasOpened(true);
    setMode("rebalance");
    if (cashBalance >= 1) {
      setSource("cash");
      setAmountDraft(String(Math.round(cashBalance * 100) / 100));
    } else {
      setSource("deposit");
      setAmountDraft("1000");
    }
    setCopied(false);
  }, [open, cashBalance, deposit]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 2200);
    return () => window.clearTimeout(t);
  }, [copied]);

  const parsedAmount = useMemo(() => {
    const clean = Number(amountDraft.replace(/[^0-9.]/g, ""));
    return Number.isFinite(clean) && clean > 0 ? clean : 0;
  }, [amountDraft]);

  const hasTargets = useMemo(() => positions.some((p) => p.targetPct > 0), [positions]);

  const rebalanceMoves = useMemo(
    () => computeRebalancePlan({ positions, currentTotal }),
    [positions, currentTotal],
  );

  const plan = useMemo(
    () =>
      computeHoldingsActionPlan({
        positions,
        currentTotal,
        cashBalance,
        deployAmount: parsedAmount,
        source,
        skipSells,
      }),
    [positions, currentTotal, cashBalance, parsedAmount, source, skipSells],
  );

  if ((!open && !hasOpened) || typeof document === "undefined") return null;

  async function copyPlan() {
    if (mode === "rebalance") {
      if (!rebalanceMoves.length) return;
      const lines = [
        `Intrisal Rebalance Plan (${currency})`,
        ...rebalanceMoves.map((m) => {
          const action = Math.abs(m.deltaDollars) < 1
            ? "On target"
            : `${m.deltaDollars > 0 ? "Add +" : "Remove −"}${formatMoney(Math.abs(m.deltaDollars), currency)}`;
          const shares =
            Math.abs(m.deltaDollars) >= 1 && m.estimatedShares !== null
              ? ` (~${formatShares(m.estimatedShares)} sh)`
              : "";
          const sig = m.signal ? ` · ${m.signal}` : "";
          return `• ${m.ticker}: ${action}${shares} (${formatPct(m.currentPct)} → ${formatPct(m.targetPct)})${sig}`;
        }),
      ];
      try {
        await navigator.clipboard.writeText(lines.join("\n"));
        setCopied(true);
      } catch {
        // Clipboard may be blocked in non-secure contexts.
      }
      return;
    }

    if (!plan.buys.length) return;
    const header =
      source === "cash"
        ? `Intrisal Action Plan — Deploy ${formatMoney(plan.allocatedAmount, currency)} (${currency})`
        : `Intrisal Action Plan — Invest ${formatMoney(plan.allocatedAmount, currency)} (${currency})`;
    const lines = [
      header,
      ...plan.buys.map((b) => {
        const shares = b.estimatedShares !== null ? ` (~${formatShares(b.estimatedShares)} sh)` : "";
        const sig = b.signal ? ` · ${b.signal}` : "";
        return `• ${b.ticker}: ${formatMoney(b.buyDollars, currency)}${shares} (${formatPct(b.beforePct)} → ${formatPct(b.afterPct)}, target ${formatPct(b.targetPct)})${sig}`;
      }),
    ];
    if (plan.skippedSells.length) {
      lines.push(
        `Skipped (Sell signal): ${plan.skippedSells.map((s) => s.ticker).join(", ")}`,
      );
    }
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
    } catch {
      // Clipboard may be blocked in non-secure contexts.
    }
  }

  return createPortal(
    <div
      className="hold-plan-backdrop"
      data-open={open}
      inert={!open}
      aria-hidden={!open || undefined}
      role="dialog"
      aria-modal="true"
      aria-label={deposit ? "Action Plan — New deposit" : "Deploy cash and rebalance action plan"}
      onKeyDown={e => {
        if (!deposit || e.key !== "Tab") return;
        const controls = e.currentTarget.querySelectorAll<HTMLElement>("button, input");
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (e.target === (e.shiftKey ? first : last)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        }
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="hold-plan-modal">
        <header className="hold-plan-head">
          <div>
            <h3>Action Plan{deposit && ` · New deposit (${deposit.currency})`}</h3>
            <p>
              {deposit
                ? "Set each target, then save. Holdings adds the planned buys and keeps the targets."
                : mode === "rebalance"
                  ? "Exact amounts to add or remove so every holding matches its target weight."
                  : hasCash
                    ? `You have ${formatMoney(cashBalance, currency)} in cash. See exact buys based on your target weights and signals.`
                    : "Enter a deposit amount to see exact buys based on your target weights and signals."}
            </p>
          </div>
          <button
            type="button"
            className="sim-receipt-close"
            autoFocus={!!deposit}
            onClick={onClose}
            aria-label="Close"
          >
            ×
          </button>
        </header>

        {deposit ? (
          <DepositPlan
            key={JSON.stringify([deposit.currency, deposit.amount, deposit.picks.map(p => p.ticker)])}
            snapshot={deposit}
            onClose={onClose}
            onApply={onApplyDeposit}
            applying={applyingDeposit}
          />
        ) : !hasTargets ? (
          <div className="hold-plan-empty">
            <h4>Set target weights first</h4>
            <p>
              Edit your holdings to assign a target percentage (e.g. 25% MSFT, 20% GOOG) so Intrisal
              can calculate exactly what to add or remove.
            </p>
          </div>
        ) : (
          <>
            <div className="hold-plan-mode" data-mode={mode} role="tablist" aria-label="Action plan mode">
              <button
                type="button"
                role="tab"
                aria-selected={mode === "rebalance"}
                onClick={() => setMode("rebalance")}
              >
                Rebalance to target
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "deploy"}
                onClick={() => setMode("deploy")}
              >
                {hasCash ? `Deploy cash (${formatMoney(cashBalance, currency)})` : "Deploy deposit"}
              </button>
            </div>

            <div ref={modeContent} className="hold-plan-mode-content" data-mode={mode}>
            <div className="hold-plan-controls-motion" inert={mode !== "deploy"}>
              <div className="hold-plan-controls-clip">
              <div className="hold-plan-controls">
              {hasCash && (
                <div className="hold-plan-source" role="group" aria-label="Funding source">
                  <button
                    type="button"
                    aria-pressed={source === "cash"}
                    onClick={() => {
                      setSource("cash");
                      setAmountDraft(String(Math.round(cashBalance * 100) / 100));
                    }}
                  >
                    Cash ({formatMoney(cashBalance, currency)})
                  </button>
                  <button
                    type="button"
                    aria-pressed={source === "deposit"}
                    onClick={() => {
                      setSource("deposit");
                      if (parsedAmount === Math.round(cashBalance * 100) / 100) {
                        setAmountDraft("1000");
                      }
                    }}
                  >
                    New deposit
                  </button>
                </div>
              )}

              <div className="hold-plan-amount-row">
                <label className="hold-plan-amount-field">
                  <span>Amount to deploy ({currency})</span>
                  <div className="hold-plan-input-wrap">
                    <span className="hold-plan-prefix">$</span>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      inputMode="decimal"
                      value={amountDraft}
                      onChange={(e) => setAmountDraft(e.target.value)}
                      placeholder="1000"
                    />
                  </div>
                </label>

                <div className="hold-plan-presets" aria-label="Quick amounts">
                  {hasCash && source === "cash" && (
                    <button
                      type="button"
                      onClick={() => setAmountDraft(String(Math.round(cashBalance * 100) / 100))}
                    >
                      All cash
                    </button>
                  )}
                  {[250, 500, 1000, 2500].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAmountDraft(String(preset))}
                    >
                      ${preset.toLocaleString("en-US")}
                    </button>
                  ))}
                </div>
              </div>

              <label className="hold-plan-toggle">
                <input
                  type="checkbox"
                  checked={skipSells}
                  onChange={(e) => setSkipSells(e.target.checked)}
                />
                <span>
                  Skip <b>Sell</b> signals automatically
                </span>
              </label>
              </div>
              </div>
            </div>

            <div className="hold-plan-body">
              {mode === "rebalance" ? (
                rebalanceMoves.length === 0 ? (
                  <div className="hold-plan-empty">
                    <p>Add holdings with target weights to see rebalance amounts.</p>
                  </div>
                ) : (
                  <ul className="hold-plan-list">
                    {rebalanceMoves.map((move) => {
                      const isFlat = Math.abs(move.deltaDollars) < 1;
                      const isAdd = move.deltaDollars >= 1;
                      return (
                        <li key={move.ticker} className="hold-plan-row">
                          <div className="hold-plan-left">
                            <span className="watch-card-logo">
                              <BrandLogo tk={move.ticker} />
                            </span>
                            <div className="hold-plan-identity">
                              <div className="hold-plan-ticker-line">
                                {onSelectTicker ? (
                                  <button
                                    type="button"
                                    className="hold-plan-ticker-btn"
                                    onClick={() => {
                                      onClose();
                                      onSelectTicker(move.ticker);
                                    }}
                                  >
                                    {move.ticker}
                                  </button>
                                ) : (
                                  <strong>{move.ticker}</strong>
                                )}
                                {move.signal && (
                                  <span
                                    className={
                                      "stock-signal-badge " + stockSignalClass(move.signal)
                                    }
                                  >
                                    {move.signal}
                                  </span>
                                )}
                                {move.signal && <MuseDisruptionContext ticker={move.ticker} showRiskLabel />}
                              </div>
                              <small className="hold-plan-name">{move.name}</small>
                              <div className="hold-plan-shift">
                                <span>{formatPct(move.currentPct)}</span>
                                <span className="hold-plan-arrow" aria-hidden="true">→</span>
                                <b>{formatPct(move.targetPct)}</b>
                                <span className="hold-plan-target">target</span>
                              </div>
                            </div>
                          </div>

                          <div className="hold-plan-right">
                            <strong
                              className={
                                "hold-plan-dollars" +
                                (isFlat ? " is-flat" : isAdd ? "" : " is-trim")
                              }
                            >
                              {isFlat
                                ? "On target"
                                : `${isAdd ? "+" : "−"}${formatMoney(Math.abs(move.deltaDollars), currency)}`}
                            </strong>
                            {isFlat && <small>No change needed</small>}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )
              ) : parsedAmount <= 0 ? (
                <div className="hold-plan-empty">
                  <p>Enter an amount above $0 to build your buy plan.</p>
                </div>
              ) : plan.buys.length === 0 ? (
                <div className="hold-plan-empty">
                  <h4>No eligible buys right now</h4>
                  <p>
                    {plan.skippedSells.length > 0
                      ? "All underweight target holdings currently have a Sell signal. Uncheck “Skip Sell signals” if you still want to rebalance mechanically."
                      : "Your target holdings are already at or above their target weights."}
                  </p>
                </div>
              ) : (
                <ul className="hold-plan-list">
                  {plan.buys.map((buy) => (
                    <li key={buy.ticker} className="hold-plan-row">
                      <div className="hold-plan-left">
                        <span className="watch-card-logo">
                          <BrandLogo tk={buy.ticker} />
                        </span>
                        <div className="hold-plan-identity">
                          <div className="hold-plan-ticker-line">
                            {onSelectTicker ? (
                              <button
                                type="button"
                                className="hold-plan-ticker-btn"
                                onClick={() => {
                                  onClose();
                                  onSelectTicker(buy.ticker);
                                }}
                              >
                                {buy.ticker}
                              </button>
                            ) : (
                              <strong>{buy.ticker}</strong>
                            )}
                            {buy.signal && (
                              <span
                                className={
                                  "stock-signal-badge " + stockSignalClass(buy.signal)
                                }
                              >
                                {buy.signal}
                              </span>
                            )}
                            {buy.signal && <MuseDisruptionContext ticker={buy.ticker} showRiskLabel />}
                          </div>
                          <small className="hold-plan-name">{buy.name}</small>
                          <div className="hold-plan-shift">
                            <span>{formatPct(buy.beforePct)}</span>
                            <span className="hold-plan-arrow" aria-hidden="true">→</span>
                            <b>{formatPct(buy.afterPct)}</b>
                            <span className="hold-plan-target">
                              target {formatPct(buy.targetPct)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="hold-plan-right">
                        <strong className="hold-plan-dollars">
                          +{formatMoney(buy.buyDollars, currency)}
                        </strong>
                        <small>
                          {buy.estimatedShares !== null
                            ? `~${formatShares(buy.estimatedShares)} shares`
                            : "Price unavailable"}
                        </small>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {mode === "deploy" && plan.skippedSells.length > 0 && (
                <div className="hold-plan-callout is-caution">
                  <strong>Skipped due to Sell signal</strong>
                  <ul>
                    {plan.skippedSells.map((item) => (
                      <li key={item.ticker}>
                        <span>
                          <b>{item.ticker}</b> ({formatPct(item.currentPct)} vs{" "}
                          {formatPct(item.targetPct)} target)
                        </span>
                        <span className="stock-signal-badge is-sell">Sell</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {mode === "deploy" && plan.overweight.length > 0 && (
                <div className="hold-plan-callout">
                  <strong>Already above target — no new cash needed</strong>
                  <p>
                    {plan.overweight
                      .map(
                        (item) =>
                          `${item.ticker} (${formatPct(item.currentPct)} vs ${formatPct(item.targetPct)})`,
                      )
                      .join(" · ")}
                  </p>
                </div>
              )}
            </div>
            </div>

            <footer className="hold-plan-foot">
              <small>
                Estimates use latest EOD closes · Not financial advice
              </small>
              <div className="hold-plan-foot-actions">
                <button
                  type="button"
                  className="sim-receipt-btn is-primary"
                  disabled={mode === "rebalance" ? !rebalanceMoves.length : !plan.buys.length}
                  onClick={() => void copyPlan()}
                >
                  {copied ? "Copied plan" : "Copy plan"}
                </button>
              </div>
            </footer>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
