import { useId, useState, type CSSProperties, type ReactNode } from "react";

type ChartRevealProps = {
  left: number;
  right: number;
  top: number;
  bottom: number;
  quick?: boolean;
  animateWidth?: boolean;
  children: ReactNode;
};

export function ChartReveal({ left, right, top, bottom, quick, animateWidth, children }: ChartRevealProps) {
  const clipId = useId();
  const [revealed, setRevealed] = useState(false);
  const padding = 8;
  const width = right - left + 2 * padding;

  return (
    <>
      <defs>
        <clipPath id={clipId}>
          <rect className={revealed ? undefined : "chart-reveal-window"} data-quick={quick || undefined}
            data-animate-width={animateWidth || undefined}
            style={animateWidth ? { "--chart-reveal-width": `${width}px` } as CSSProperties : undefined}
            onAnimationEnd={() => setRevealed(true)}
            x={left - padding} y={top - padding}
            width={width} height={bottom - top + 2 * padding} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>{children}</g>
    </>
  );
}
