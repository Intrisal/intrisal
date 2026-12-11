"use client";

import { CurrentDisruptionBadge } from "@/components/DisruptionBadge";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { BrandLogo } from "@/components/BrandLogo";
import { stockSignalClass } from "@/lib/stockSignal";
import {
  computeHoldingsActionPlan,
  computeRebalancePlan,
  type ActionPlanPosition,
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
  value.toLocaleString("en-US", { maximumFractionDigits: 1 }) + "%";

const formatShares = (value: number) =>
  value.toLocaleString("en-US", {
    minimumFractionDigits: value < 1 ? 2 : 0,
    maximumFractionDigits: value < 10 ? 2 : 1,
  });

export function HoldingsActionPlanModal({
  open,
  currency,
  currentTotal,
  cashBalance,
  positions,
  onSelectTicker,
  onClose,
}: {
  open: boolean;
  currency: Currency;
  currentTotal: number;
  cashBalance: number;
  positions: ActionPlanPosition[];
  onSelectTicker?: (ticker: string) => void;
  onClose: () => void;
}) {
  const hasCash = cashBalance >= 1;
  const [mode, setMode] = useState<"rebalance" | "deploy">("rebalance");
  const [source, setSource] = useState<"cash" | "deposit">(hasCash ? "cash" : "deposit");
  const [amountDraft, setAmountDraft] = useState<string>(() =>
    hasCash ? String(Math.round(cashBalance * 100) / 100) : "1000",
  );
  const [skipSells, setSkipSells] = useState(true);
  const [copied, setCopied] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);

  // Sync sensible default whenever the drawer opens.
  useEffect(() => {
    if (!open) return;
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
  }, [open, cashBalance]);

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
      aria-label="Deploy cash and rebalance action plan"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="hold-plan-modal">
        <header className="hold-plan-head">
          <div>
            <h3>Action Plan</h3>
            <p>
              {mode === "rebalance"
                ? "Exact amounts to add or remove so every holding matches its target weight."
                : hasCash
                  ? `You have ${formatMoney(cashBalance, currency)} in cash. See exact buys based on your target weights and signals.`
                  : "Enter a deposit amount to see exact buys based on your target weights and signals."}
            </p>
          </div>
          <button
            type="button"
            className="sim-receipt-close"
            onClick={onClose}
            aria-label="Close"
          >
            ×
          </button>
        </header>

        {!hasTargets ? (
          <div className="hold-plan-empty">
            <h4>Set target weights first</h4>
            <p>
              Edit your holdings to assign a target percentage (e.g. 25% MSFT, 20% GOOG) so Intrisal
              can calculate exactly what to add or remove.
            </p>
          </div>
        ) : (
          <>
            <div className="hold-plan-mode" role="tablist" aria-label="Action plan mode">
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

            {mode === "deploy" && (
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
            )}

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
                              </div>
                              {move.signal && <CurrentDisruptionBadge ticker={move.ticker} />}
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
                            <small>
                              {isFlat
                                ? "No change needed"
                                : move.estimatedShares !== null
                                  ? `${isAdd ? "Add" : "Remove"} ~${formatShares(move.estimatedShares)} sh`
                                  : isAdd
                                    ? "Add to reach target"
                                    : "Remove to reach target"}
                            </small>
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
                          </div>
                          {buy.signal && <CurrentDisruptionBadge ticker={buy.ticker} />}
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
