"use client";

import { MotionConfig } from "motion/react";
import { useSyncExternalStore, type ReactNode } from "react";

/** One timing for everything that moves when the chart layout changes. */
export const CHART_MOTION = { duration: 0.32, ease: "easeInOut" } as const;

/** True when the device or the account's Reduce motion setting asks for less movement. */
export function prefersReducedMotion() {
  return document.documentElement.dataset.reduced === "true" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function subscribe(onChange: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  const observer = new MutationObserver(onChange);
  query.addEventListener("change", onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-reduced"] });
  return () => {
    query.removeEventListener("change", onChange);
    observer.disconnect();
  };
}

export function MotionSettings({ children }: { children: ReactNode }) {
  const reduced = useSyncExternalStore(subscribe, prefersReducedMotion, () => false);
  return <MotionConfig transition={CHART_MOTION} reducedMotion={reduced ? "always" : "never"}>{children}</MotionConfig>;
}
