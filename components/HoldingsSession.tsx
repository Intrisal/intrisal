"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { HoldingsVault } from "@/lib/holdingsEnvelope";
import { restoreHoldingsUnlock, signedInHoldingsOwner } from "@/lib/holdingsUnlock";
import { prefetchHoldingsMarket } from "@/lib/holdingsMarket";
import { prefetchDisruption } from "@/components/MuseDisruptionContext";
import { cashCurrency } from "@/lib/holdingsWeights";

export type HoldingPosition = {
  ticker: string;
  shares: number;
  target: number;
  averagePrice?: number;
  /** Broker / registered account label. Defaults to "Default" for legacy rows. */
  account?: string;
  /** Cost currency from import; never FX-converted. */
  currency?: "USD" | "CAD";
  /** True after the target weight has been edited. Unset targets stay unmarked. */
  targetEdited?: boolean;
};
type UnlockedPortfolio = {
  ownerId: string;
  key: CryptoKey;
  vault: HoldingsVault;
  positions: HoldingPosition[];
  saving: boolean;
};

function useHoldingsSessionState() {
  const [portfolio, setPortfolio] = useState<UnlockedPortfolio | null>(null);
  const generation = useRef(0);
  useEffect(() => {
    const openedAt = generation.current;
    const controller = new AbortController();
    void (async () => {
      const ownerId = await signedInHoldingsOwner();
      if (!ownerId || controller.signal.aborted || generation.current !== openedAt) return;
      const restored = await restoreHoldingsUnlock(ownerId, controller.signal);
      if (!restored || controller.signal.aborted || generation.current !== openedAt) return;
      prefetchHoldingsMarket();
      for (const position of restored.positions) {
        if (!cashCurrency(position.ticker)) prefetchDisruption(position.ticker);
      }
      setPortfolio(current => current ?? restored);
    })();
    return () => controller.abort();
  }, []);
  return { portfolio, setPortfolio, generation };
}

const HoldingsSession = createContext<ReturnType<typeof useHoldingsSessionState> | null>(null);

export function HoldingsSessionProvider({ children }: { children: ReactNode }) {
  const session = useHoldingsSessionState();
  return <HoldingsSession.Provider value={session}>{children}</HoldingsSession.Provider>;
}

export function useHoldingsSession() {
  const session = useContext(HoldingsSession);
  if (!session) throw new Error("Holdings session provider is missing.");
  return session;
}
