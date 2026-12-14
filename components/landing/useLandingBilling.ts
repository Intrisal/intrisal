import { useEffect, useState } from "react";
import type { BillingAccessStatus } from "@/lib/billing";

type BillingSnapshot = { userId: string; billing: BillingAccessStatus | null };
let lastBilling: BillingSnapshot | undefined;

export function useLandingBilling(userId: string | undefined) {
  const [snapshot, setSnapshot] = useState(() => lastBilling);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    fetch("/api/billing/status", { cache: "no-store", signal: controller.signal })
      .then(async response => response.ok ? await response.json() as BillingAccessStatus : null)
      .catch(() => null)
      .then(billing => {
        if (controller.signal.aborted) return;
        const result = { userId, billing };
        lastBilling = result;
        setSnapshot(result);
      });
    return () => controller.abort();
  }, [userId]);

  return snapshot?.userId === userId ? snapshot?.billing : undefined;
}
