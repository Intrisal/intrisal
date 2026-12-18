import type { HoldingPosition } from "@/components/HoldingsSession";
import { holdingValuation, type Currency } from "@/lib/holdingsWeights";
import { displayCompanyName, normalizeTicker } from "@/lib/market";
import type { StockSignal } from "@/lib/stockSignal";
import type { StockQuote } from "@/lib/useMarketData";

export type InvestDraft = { amount: number | null; currency: Currency; tickers: string[] };

// Value the whole book in the deposit currency, but only expose the selected
// names and their combined share counts to the preview. Existing cash is untouched.
export function depositSnapshot(
  { currency, amount, tickers }: InvestDraft,
  holdings: readonly HoldingPosition[],
  quotes: Record<string, StockQuote>,
  names: Record<string, string>,
  cadPerUsd?: number,
) {
  const rate = cadPerUsd && Number.isFinite(cadPerUsd) && cadPerUsd > 0 ? cadPerUsd : undefined;
  const shares = new Map<string, number>();
  const targets = new Map<string, number>();
  let total: number | null = 0;
  for (const holding of holdings) {
    const { value, cash } = holdingValuation(holding, quotes[holding.ticker], currency, rate);
    total = total === null || value === null ? null : total + value;
    if (cash) continue;
    shares.set(holding.ticker, (shares.get(holding.ticker) ?? 0) + holding.shares);
    // Portfolio targets are percentages of the whole book, so keep the largest
    // saved target when the same ticker appears in more than one account.
    targets.set(holding.ticker, Math.max(targets.get(holding.ticker) ?? 0, holding.target));
  }
  const picks = [...new Set(tickers.map(normalizeTicker).filter(Boolean))].map(ticker => {
    const beforeShares = shares.get(ticker) ?? 0;
    const { value, unitPrice, factor } = holdingValuation(
      { ticker, shares: beforeShares, target: 0 }, quotes[ticker], currency, rate,
    );
    return {
      ticker, name: displayCompanyName(ticker, names[ticker]), beforeShares,
      beforeValue: value, unitPrice, missingFx: factor === null,
      owned: shares.has(ticker), targetPct: targets.get(ticker) ?? 0,
    };
  });
  return { currency, amount, total, picks };
}

export type DepositSnapshot = ReturnType<typeof depositSnapshot>;

const fullWeight = 10_000; // basis points

export function equalDepositWeights(count: number) {
  return Array.from({ length: count }, (_, index) =>
    String((Math.floor(fullWeight / count) + Number(index < fullWeight % count)) / 100));
}

function hundredths(input: string) {
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(input)) return NaN;
  return Math.round(Number(input) * 100);
}

// Unlike target-based deployment, these percentages apply to new money only.
// Allocate whole cents, awarding the remaining pennies by largest remainder.
export function computeDepositPlan(snapshot: DepositSnapshot, amount: string, weights: string[]) {
  const cents = hundredths(amount);
  const points = weights.map(hundredths);
  const weightPct = points.reduce((sum, n) => sum + n, 0) / 100;
  if (!snapshot.picks.length) return { error: "Choose investments to preview a deposit." };
  if (weights.length !== snapshot.picks.length || points.some(n => !Number.isFinite(n) || n > fullWeight)) {
    return { error: "Enter weights from 0 to 100% with up to two decimal places." };
  }
  if (weightPct !== 100) return { error: `Weights total ${weightPct}%. Adjust them to 100%.` };
  if (!Number.isSafeInteger(cents) || cents <= 0) {
    return { error: "Enter a positive deposit with up to two decimal places." };
  }
  // Multiply only the residual cents by the basis points to keep the
  // intermediate product exact even for very large deposits.
  const blocks = Math.floor(cents / fullWeight);
  const residual = cents % fullWeight;
  const amounts = points.map(n => blocks * n + Math.floor(residual * n / fullWeight));
  const leftover = cents - amounts.reduce((sum, n) => sum + n, 0);
  const ranked = points.map((n, index) => ({ index, remainder: residual * n % fullWeight }))
    .sort((a, b) => b.remainder - a.remainder);
  for (const { index } of ranked.slice(0, leftover)) amounts[index]++;

  const projectedTotal = snapshot.total === null ? null : snapshot.total + cents / 100;
  const buys = snapshot.picks.map(({ unitPrice, beforeShares, beforeValue }, index) => {
    const buyDollars = amounts[index] / 100;
    const estimatedShares = buyDollars === 0 ? 0 : unitPrice === null ? null : buyDollars / unitPrice;
    const afterValue = beforeValue === null ? null : beforeValue + buyDollars;
    return {
      buyDollars, estimatedShares, afterValue,
      afterShares: estimatedShares === null ? null : beforeShares + estimatedShares,
      beforePct: snapshot.total === null || beforeValue === null ? null
        : snapshot.total === 0 ? 0 : beforeValue / snapshot.total * 100,
      afterPct: projectedTotal === null || afterValue === null ? null : afterValue / projectedTotal * 100,
    };
  });
  return { projectedTotal, buys };
}

/**
 * Dollars of new money this name needs so that after `depositAmount` is added
 * to the portfolio, the holding reaches `targetPct` of the new total.
 * Returns null when prices are incomplete or the target cannot be reached by buying alone.
 */
export function dollarsToReachTarget(
  beforeValue: number | null,
  portfolioTotal: number | null,
  depositAmount: number,
  targetPct: number,
) {
  if (beforeValue === null || portfolioTotal === null || !Number.isFinite(depositAmount) || depositAmount < 0) {
    return null;
  }
  if (!Number.isFinite(targetPct) || targetPct <= 0 || targetPct > 100) return null;
  const needed = portfolioTotal * (targetPct / 100) + depositAmount * (targetPct / 100) - beforeValue;
  if (!Number.isFinite(needed)) return null;
  return Math.max(0, Math.round(needed * 100) / 100);
}

/** Split a deposit so each pick moves as close as possible to its target weight. */
export function depositWeightsForTargets(
  snapshot: DepositSnapshot,
  depositAmount: number,
  targetPcts: number[],
) {
  if (snapshot.picks.length !== targetPcts.length || snapshot.total === null) return null;
  const gaps = snapshot.picks.map((pick, index) =>
    dollarsToReachTarget(pick.beforeValue, snapshot.total, depositAmount, targetPcts[index]));
  if (gaps.some(gap => gap === null) || !Number.isFinite(depositAmount) || depositAmount <= 0) return null;
  const needed = gaps as number[];
  const sum = needed.reduce((total, value) => total + value, 0);
  if (sum <= 0) return equalDepositWeights(snapshot.picks.length);
  const points = needed.map(value => Math.floor(value / sum * fullWeight));
  let leftover = fullWeight - points.reduce((total, value) => total + value, 0);
  const ranked = needed.map((value, index) => ({ index, rem: value / sum * fullWeight - points[index] }))
    .sort((a, b) => b.rem - a.rem);
  for (const { index } of ranked.slice(0, leftover)) points[index]++;
  return points.map(value => String(value / 100));
}

export type ActionPlanPosition = {
  ticker: string;
  name: string;
  currentValue: number;
  priceInDisplayCurrency: number | null;
  targetPct: number;
  signal?: StockSignal;
};

export type ActionPlanBuy = {
  ticker: string;
  name: string;
  signal?: StockSignal;
  buyDollars: number;
  estimatedShares: number | null;
  beforePct: number;
  afterPct: number;
  targetPct: number;
  deficitBefore: number;
};

export type ActionPlanSkipped = {
  ticker: string;
  name: string;
  signal: StockSignal;
  currentPct: number;
  targetPct: number;
  deficitDollars: number;
};

export type ActionPlanOverweight = {
  ticker: string;
  name: string;
  signal?: StockSignal;
  currentPct: number;
  targetPct: number;
  overByPct: number;
};

export type ActionPlanResult = {
  deployAmount: number;
  allocatedAmount: number;
  unallocatedAmount: number;
  projectedTotal: number;
  buys: ActionPlanBuy[];
  skippedSells: ActionPlanSkipped[];
  overweight: ActionPlanOverweight[];
};

export type RebalanceMove = {
  ticker: string;
  name: string;
  signal?: StockSignal;
  deltaDollars: number; // positive = add, negative = remove
  estimatedShares: number | null;
  currentPct: number;
  targetPct: number;
};

export function computeRebalancePlan({
  positions,
  currentTotal,
}: {
  positions: ActionPlanPosition[];
  currentTotal: number;
}): RebalanceMove[] {
  if (currentTotal <= 0) return [];
  return positions
    .filter((p) => p.targetPct > 0 || p.currentValue > 0)
    .map((pos) => {
      const currentPct = (pos.currentValue / currentTotal) * 100;
      const targetValue = currentTotal * (pos.targetPct / 100);
      const deltaDollars = targetValue - pos.currentValue;
      const estimatedShares =
        pos.priceInDisplayCurrency && pos.priceInDisplayCurrency > 0
          ? Math.abs(deltaDollars) / pos.priceInDisplayCurrency
          : null;
      return {
        ticker: pos.ticker,
        name: pos.name,
        signal: pos.signal,
        deltaDollars,
        estimatedShares,
        currentPct,
        targetPct: pos.targetPct,
      };
    })
    .sort((a, b) => Math.abs(b.deltaDollars) - Math.abs(a.deltaDollars));
}

export function computeHoldingsActionPlan({
  positions,
  currentTotal,
  cashBalance,
  deployAmount,
  source,
  skipSells,
}: {
  positions: ActionPlanPosition[];
  currentTotal: number;
  cashBalance: number;
  deployAmount: number;
  source: "cash" | "deposit";
  skipSells: boolean;
}): ActionPlanResult {
  const safeDeploy = Number.isFinite(deployAmount) && deployAmount > 0 ? deployAmount : 0;
  const newMoney = source === "deposit" ? safeDeploy : Math.max(0, safeDeploy - Math.max(0, cashBalance));
  const projectedTotal = currentTotal + newMoney;

  const withTargets = positions.filter((p) => p.targetPct > 0);
  const skippedSells: ActionPlanSkipped[] = [];
  const overweight: ActionPlanOverweight[] = [];

  type Candidate = ActionPlanPosition & {
    targetValue: number;
    deficit: number;
    beforePct: number;
  };

  const candidates: Candidate[] = [];

  for (const pos of withTargets) {
    const beforePct = currentTotal > 0 ? (pos.currentValue / currentTotal) * 100 : 0;
    const targetValue = projectedTotal * (pos.targetPct / 100);
    const deficit = Math.max(0, targetValue - pos.currentValue);
    const tolerance = Math.max(0.5, pos.targetPct * 0.2);

    if (beforePct > pos.targetPct + tolerance) {
      overweight.push({
        ticker: pos.ticker,
        name: pos.name,
        signal: pos.signal,
        currentPct: beforePct,
        targetPct: pos.targetPct,
        overByPct: beforePct - pos.targetPct,
      });
    }

    if (skipSells && pos.signal === "Sell") {
      if (deficit > 1) {
        skippedSells.push({
          ticker: pos.ticker,
          name: pos.name,
          signal: pos.signal,
          currentPct: beforePct,
          targetPct: pos.targetPct,
          deficitDollars: deficit,
        });
      }
      continue;
    }

    candidates.push({ ...pos, targetValue, deficit, beforePct });
  }

  overweight.sort((a, b) => b.overByPct - a.overByPct);
  skippedSells.sort((a, b) => b.deficitDollars - a.deficitDollars);

  if (safeDeploy <= 0 || candidates.length === 0 || projectedTotal <= 0) {
    return {
      deployAmount: safeDeploy,
      allocatedAmount: 0,
      unallocatedAmount: safeDeploy,
      projectedTotal,
      buys: [],
      skippedSells,
      overweight,
    };
  }

  const allocations = new Map<string, number>();
  const underweight = candidates.filter((c) => c.deficit > 0.01);
  const totalDeficit = underweight.reduce((sum, c) => sum + c.deficit, 0);

  let remaining = safeDeploy;

  if (totalDeficit > 0) {
    if (remaining <= totalDeficit) {
      for (const c of underweight) {
        allocations.set(c.ticker, remaining * (c.deficit / totalDeficit));
      }
      remaining = 0;
    } else {
      for (const c of underweight) {
        allocations.set(c.ticker, c.deficit);
      }
      remaining -= totalDeficit;
    }
  }

  // If money remains after closing deficits, distribute proportionally by target weight.
  if (remaining > 0.01) {
    const totalWeight = candidates.reduce((sum, c) => sum + c.targetPct, 0);
    if (totalWeight > 0) {
      for (const c of candidates) {
        const extra = remaining * (c.targetPct / totalWeight);
        allocations.set(c.ticker, (allocations.get(c.ticker) ?? 0) + extra);
      }
      remaining = 0;
    }
  }

  const buys: ActionPlanBuy[] = candidates
    .map((c) => {
      const buyDollars = allocations.get(c.ticker) ?? 0;
      return {
        ticker: c.ticker,
        name: c.name,
        signal: c.signal,
        buyDollars,
        estimatedShares:
          c.priceInDisplayCurrency && c.priceInDisplayCurrency > 0
            ? buyDollars / c.priceInDisplayCurrency
            : null,
        beforePct: c.beforePct,
        afterPct: projectedTotal > 0 ? ((c.currentValue + buyDollars) / projectedTotal) * 100 : 0,
        targetPct: c.targetPct,
        deficitBefore: c.deficit,
      };
    })
    .filter((b) => b.buyDollars >= 1)
    .sort((a, b) => b.buyDollars - a.buyDollars);

  const allocatedAmount = buys.reduce((sum, b) => sum + b.buyDollars, 0);

  return {
    deployAmount: safeDeploy,
    allocatedAmount,
    unallocatedAmount: Math.max(0, safeDeploy - allocatedAmount),
    projectedTotal,
    buys,
    skippedSells,
    overweight,
  };
}
