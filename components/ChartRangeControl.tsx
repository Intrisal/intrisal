import type { CSSProperties, ReactNode } from "react";
import type { ChartRange } from "@/lib/chartRanges";
export * from "@/lib/chartRanges";

export function ChartRangeControl<T extends ChartRange>({ range, options, onChange, label = "Chart range", thumb }: {
  range: T;
  options: readonly T[];
  onChange: (range: T) => void;
  label?: string;
  /** Replaces the CSS selection pill. */
  thumb?: ReactNode;
}) {
  return (
    <div className="stock-ranges" role="group" aria-label={label}
      style={{ "--range-index": options.indexOf(range) } as CSSProperties}>
      {thumb}
      {options.map((item) => (
        <button type="button" key={item} aria-pressed={item === range}
          onClick={() => { if (item !== range) onChange(item); }}>
          {item}
        </button>
      ))}
    </div>
  );
}
