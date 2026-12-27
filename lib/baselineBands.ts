export type BaselineBand = {
  side: "above" | "below" | "flat";
  line: string;
  fill: string;
};

type Point = { x: number; y: number; value: number };

function sideOf(value: number, baseline: number): BaselineBand["side"] {
  if (value > baseline) return "above";
  if (value < baseline) return "below";
  return "flat";
}

function formatPoint(point: Point) {
  return `${point.x.toFixed(2)},${point.y.toFixed(2)}`;
}

/** Split a price line wherever it crosses the baseline so each piece can be colored on its own. */
export function baselineBands(values: number[], xs: number[], ys: number[], baseline: number, baselineY: number): BaselineBand[] {
  if (values.length < 2 || xs.length !== values.length || ys.length !== values.length) return [];
  const bands: BaselineBand[] = [];
  let side = sideOf(values[0]!, baseline);
  let points: Point[] = [{ x: xs[0]!, y: ys[0]!, value: values[0]! }];

  const push = () => {
    if (points.length < 2) return;
    const line = points.map(formatPoint).join(" ");
    const fill = `${points[0]!.x.toFixed(2)},${baselineY.toFixed(2)} ${line} ${points[points.length - 1]!.x.toFixed(2)},${baselineY.toFixed(2)}`;
    bands.push({ side, line, fill });
  };

  for (let index = 1; index < values.length; index++) {
    const previous = points[points.length - 1]!;
    const next: Point = { x: xs[index]!, y: ys[index]!, value: values[index]! };
    const nextSide = sideOf(next.value, baseline);
    if (side === "flat" && nextSide !== "flat") side = nextSide;
    const crosses = (previous.value - baseline) * (next.value - baseline) < 0;
    if (!crosses) {
      points.push(next);
      continue;
    }
    const t = (baseline - previous.value) / (next.value - previous.value);
    const cross: Point = {
      x: previous.x + (next.x - previous.x) * t,
      y: baselineY,
      value: baseline,
    };
    points.push(cross);
    push();
    side = nextSide;
    points = [cross, next];
  }
  push();
  return bands;
}
