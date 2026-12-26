"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useHoldingsSession, type HoldingPosition } from "@/components/HoldingsSession";
import { cashCurrency, holdingDrift, holdingTargetIsSet, holdingValuation, listingCurrency, roundWeight } from "@/lib/holdingsWeights";
import { openHoldingsPortfolio } from "@/lib/holdingsUnlock";
import { normalizeTicker } from "@/lib/market";
import { useQuotes } from "@/lib/useMarketData";

export function StockHoldingBadge({ ticker, ownerId }: { ticker: string; ownerId: string }) {
  const { portfolio } = useHoldingsSession();
  const unlocked = portfolio?.ownerId === ownerId ? portfolio : null;
  const [opened, setOpened] = useState<HoldingPosition[]>([]);
  const [fx, setFx] = useState<number>();

  useEffect(() => {
    if (unlocked) {
      setOpened([]);
      return;
    }
    const controller = new AbortController();
    void openHoldingsPortfolio(ownerId, controller.signal).then(result => {
      if (!controller.signal.aborted) setOpened(result && result !== "unavailable" && result !== "legacy" ? result.positions : []);
    }).catch(() => {
      if (!controller.signal.aborted) setOpened([]);
    });
    return () => controller.abort();
  }, [ownerId, unlocked]);

  const positions = unlocked?.positions ?? opened;
  const holding = positions.find(position => position.ticker === normalizeTicker(ticker) && position.shares > 0);
  const funded = holding ? positions.filter(position => position.shares > 0) : [];
  const currency = listingCurrency(ticker);
  const needsFx = funded.some(position => listingCurrency(position.ticker) !== currency);
  const { quotes } = useQuotes(funded.filter(position => !cashCurrency(position.ticker)).map(position => position.ticker));
  useEffect(() => {
    if (!needsFx) return;
    const controller = new AbortController();
    fetch("/api/market/usd-cad", { signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(rate => {
        if (!controller.signal.aborted && Number.isFinite(rate?.cadPerUsd) && rate.cadPerUsd > 0) setFx(rate.cadPerUsd);
      }).catch(() => undefined);
    return () => controller.abort();
  }, [needsFx]);

  if (!holding) return null;
  const values = funded.map(position => holdingValuation(position, quotes[position.ticker], currency, fx).value);
  const total = values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
  const value = holdingValuation(holding, quotes[holding.ticker], currency, fx).value;
  const weight = value !== null && total > 0 && values.every(entry => entry !== null) ? roundWeight(value / total * 100) : null;
  const status = weight === null || !holdingTargetIsSet(holding) ? null : holdingDrift(weight, holding.target);
  return <Link className="stock-holding-badge" href="/mystocks/holdings" data-tooltip="Open your holdings">
    <span>Owned</span>
    {weight !== null && <strong>{weight.toLocaleString("en-US", { maximumFractionDigits: 2 })}%</strong>}
    {status && <span className="stock-holding-drift" data-status={status}>{status}</span>}
    <span aria-hidden="true">›</span>
  </Link>;
}
