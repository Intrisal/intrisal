"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { HoldingsVault } from "@/lib/holdingsEnvelope";
import { forgetHoldingsUnlockIfSignedOut, restoreHoldingsUnlock } from "@/lib/holdingsUnlock";

export type HoldingPosition = {
  ticker: string;
  shares: number;
  target: number;
  averagePrice?: number;
  /** Broker / registered account label. Defaults to "Default" for legacy rows. */
  account?: string;
  /** Cost currency from import; never FX-converted. */
  currency?: "USD" | "CAD";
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
  const [storage, setStorage] = useState<{ ownerId: string; encrypted: boolean } | null>(null);
  const generation = useRef(0);
  useEffect(() => {
    const openedAt = generation.current;
    const controller = new AbortController();
    void (async () => {
      const ownerId = await forgetHoldingsUnlockIfSignedOut();
      if (!ownerId || controller.signal.aborted || generation.current !== openedAt) return;
      const restored = await restoreHoldingsUnlock(ownerId, controller.signal);
      if (!restored || controller.signal.aborted || generation.current !== openedAt) return;
      setPortfolio(current => current ?? restored);
    })();
    return () => controller.abort();
  }, []);
  return { portfolio, setPortfolio, generation, storage, setStorage };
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
