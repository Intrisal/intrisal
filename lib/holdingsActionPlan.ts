import type { StockSignal } from "@/lib/stockSignal";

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
