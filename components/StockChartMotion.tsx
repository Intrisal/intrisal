"use client";

import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { useId, useState, type ReactNode } from "react";

/** Small menus drop in from just above and leave the same way. */
export const MENU_MOTION = {
  initial: { opacity: 0, y: -6 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -6 },
  transition: { duration: 0.16, ease: "easeOut" },
} as const;

/** Draws the chart from left to right once, then stops clipping by width. */
export function StockChartReveal({ left, right, top, bottom, duration, ease, children }: {
  left: number;
  right: number;
  top: number;
  bottom: number;
  duration: number;
  ease: [number, number, number, number];
  children: ReactNode;
}) {
  const clipId = useId();
  const reduced = useReducedMotionConfig();
  const [revealed, setRevealed] = useState(false);
  const padding = 8;
  const width = right - left + 2 * padding;
  const box = { x: left - padding, y: top - padding, height: bottom - top + 2 * padding };
  return (
    <>
      <defs>
        <clipPath id={clipId}>
          {revealed || reduced ? <rect {...box} width={width} />
            : <motion.rect {...box} initial={{ width: 0 }} animate={{ width }} transition={{ duration, ease }}
              onAnimationComplete={() => setRevealed(true)} />}
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>{children}</g>
    </>
  );
}

/** Fades a layer of chart marks in and out. */
export function ChartLayer({ show, className, children }: { show: boolean; className: string; children: ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {show && <motion.g key="layer" className={className} aria-hidden="true" transition={{ duration: 0.23 }}
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>{children}</motion.g>}
    </AnimatePresence>
  );
}

/** Opens a line of text below the chart. */
export function ChartDetails({ show, children }: { show: boolean; children: ReactNode }) {
  const reduced = useReducedMotionConfig();
  return (
    <AnimatePresence initial={false}>
      {show && <motion.div key="details" className="stock-chart-earnings-list-clip" transition={{ duration: reduced ? 0 : 0.23, ease: "easeInOut" }}
        initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>{children}</motion.div>}
    </AnimatePresence>
  );
}

export function LoadingDots() {
  const reduced = useReducedMotionConfig();
  return <>{[0, 0.14, 0.28].map(delay => (
    <motion.span key={delay} animate={reduced ? undefined : { opacity: [0.3, 1, 0.3, 0.3], y: [0, -4, 0, 0] }}
      transition={{ duration: 1.1, times: [0, 0.3, 0.6, 1], repeat: Infinity, ease: "easeInOut", delay }} />
  ))}</>;
}

export function ChartSpinner() {
  const reduced = useReducedMotionConfig();
  return <motion.span className="stock-chart-spinner" aria-hidden="true" animate={reduced ? undefined : { rotate: 360 }}
    transition={{ duration: 0.7, repeat: Infinity, ease: "linear" }} />;
}
