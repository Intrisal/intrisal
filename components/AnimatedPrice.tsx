"use client";

import { useEffect, useRef, useState } from "react";
import { fmt } from "@/lib/market";

const COUNT_DURATION_MS = 420;

export function useAnimatedNumber(value: number, restartFromZero = false) {
  const [shown, setShown] = useState(value);
  const current = useRef(value);

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;

    function show(next: number) {
      current.current = next;
      setShown(next);
    }

    function start() {
      cancelAnimationFrame(frame);
      if (motion.matches) {
        show(value);
        return;
      }

      const from = restartFromZero ? 0 : current.current;
      if (from === value) return;
      const startTime = performance.now();
      show(from);

      function tick(now: number) {
        const progress = Math.min((now - startTime) / COUNT_DURATION_MS, 1);
        // Slow slightly as the count reaches the target.
        const eased = progress + 0.35 * progress * (1 - progress);
        show(progress === 1 ? value : from + (value - from) * eased);
        if (progress < 1) frame = requestAnimationFrame(tick);
      }

      frame = requestAnimationFrame(tick);
    }

    start();
    motion.addEventListener("change", start);
    return () => {
      cancelAnimationFrame(frame);
      motion.removeEventListener("change", start);
    };
  }, [value, restartFromZero]);

  return shown;
}

export function AnimatedNumber({
  value,
  format,
  restartFromZero = false,
}: {
  value: number;
  format: (value: number) => string;
  restartFromZero?: boolean;
}) {
  const shown = useAnimatedNumber(value, restartFromZero);

  return (
    <span className="animated-number">
      <span className="settled-number">{format(value)}</span>
      <span aria-hidden="true">{format(shown)}</span>
    </span>
  );
}

export function AnimatedPrice({ price }: { price: number }) {
  // Cross-fade from the previous price when switching stocks — counting from $0 feels laggy.
  return <AnimatedNumber value={price} format={(value) => "$" + fmt(value, 2)} restartFromZero={false} />;
}

export function formatReturn(value: number, suffix = "%") {
  if (Math.abs(value) < 0.05) return "0.0" + suffix;
  return (value > 0 ? "+" : "") + fmt(value, 1) + suffix;
}

export function AnimatedReturn({ value, suffix }: { value: number; suffix?: string }) {
  const shown = useAnimatedNumber(value);
  return (
    <strong className={shown >= 0 ? "stock-positive" : "stock-negative"}>
      <span className="animated-number">
        <span className="settled-number">{formatReturn(value, suffix)}</span>
        <span aria-hidden="true">{formatReturn(shown, suffix)}</span>
      </span>
    </strong>
  );
}
