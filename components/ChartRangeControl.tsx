import type { CSSProperties } from "react";
import type { ChartRange } from "@/lib/chartRanges";
export * from "@/lib/chartRanges";

export function ChartRangeControl<T extends ChartRange>({ range, options, onChange, label = "Chart range" }: {
  range: T;
  options: readonly T[];
  onChange: (range: T) => void;
  label?: string;
}) {
  return (
    <div className="stock-ranges" role="group" aria-label={label}
      style={{ "--range-index": options.indexOf(range) } as CSSProperties}>
      {options.map((item) => (
        <button type="button" key={item} aria-pressed={item === range}
          onClick={() => { if (item !== range) onChange(item); }}>
          {item}
        </button>
      ))}
    </div>
  );
}
