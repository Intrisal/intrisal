"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { HoldingsVault } from "@/lib/holdingsEnvelope";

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
  const generation = useRef(0);
  useEffect(() => {
    function clear() {
      generation.current += 1;
      flushSync(() => setPortfolio(null));
    }
    window.addEventListener("pagehide", clear);
    return () => window.removeEventListener("pagehide", clear);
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
