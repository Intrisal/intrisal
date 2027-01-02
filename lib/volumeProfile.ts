export type ProfileSession = { close: number; high: number | null; low: number | null; volume: number | null; up: boolean };
export type ProfileRow = { low: number; high: number; up: number; down: number; share: number; level: "high" | "low" | null };
export type VolumeProfile = {
  rows: ProfileRow[];
  zones: { level: "high" | "low"; low: number; high: number }[];
  /** Row with the most volume. */
  peak: number;
  max: number;
  low: number;
  high: number;
};

const TARGET_ROWS = 24;
const STEPS = [1, 2, 2.5, 5, 10];
const MAX_ZONES = 3;

/**
 * Estimate how much volume traded at each price from daily bars. Each day's volume is
 * spread evenly across its high-to-low range, since trades within the day are unknown.
 * Returns null when too many sessions lack volume or a range.
 */
export function volumeProfile(sessions: readonly ProfileSession[]): VolumeProfile | null {
  const known = sessions.filter((day): day is ProfileSession & { high: number; low: number; volume: number } =>
    day.volume != null && day.volume > 0 && day.high != null && day.low != null && day.low > 0 && day.high >= day.low);
  if (known.length < 10 || known.length < sessions.length * 0.9) return null;

  const bottom = Math.min(...known.map(day => day.low));
  const top = Math.max(...known.map(day => day.high));
  if (!(top > bottom)) return null;
  // Round price steps give readable levels such as $185 to $190.
  const rough = (top - bottom) / TARGET_ROWS;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = STEPS.map(multiple => multiple * magnitude)
    .reduce((best, next) => Math.abs(next - rough) < Math.abs(best - rough) ? next : best);
  const first = Math.floor(bottom / step + 1e-9);
  const count = Math.max(1, Math.ceil(top / step - 1e-9) - first);
  const up = new Array<number>(count).fill(0);
  const down = new Array<number>(count).fill(0);

  for (const day of known) {
    const side = day.up ? up : down;
    const range = day.high - day.low;
    const from = Math.min(count - 1, Math.max(0, Math.floor(day.low / step) - first));
    const to = Math.min(count - 1, Math.max(0, Math.floor(day.high / step) - first));
    if (range <= 0 || from === to) {
      side[from]! += day.volume;
      continue;
    }
    for (let row = from; row <= to; row++) {
      const overlap = Math.min(day.high, (first + row + 1) * step) - Math.max(day.low, (first + row) * step);
      side[row]! += day.volume * Math.max(0, overlap) / range;
    }
  }

  const totals = up.map((value, row) => value + down[row]!);
  const total = totals.reduce((sum, value) => sum + value, 0);
  const levels = volumeLevels(totals);
  const price = (row: number) => Number(((first + row) * step).toPrecision(12));
  const rows = totals.map((value, row) => ({
    low: price(row), high: price(row + 1), up: up[row]!, down: down[row]!, share: value / total, level: levels[row]!,
  }));
  const zones: VolumeProfile["zones"] = [];
  rows.forEach((row, index) => {
    if (!row.level) return;
    const zone = zones.at(-1);
    if (zone && zone.level === row.level && rows[index - 1]!.level === row.level) zone.high = row.high;
    else zones.push({ level: row.level, low: row.low, high: row.high });
  });
  const max = Math.max(...totals);
  return { rows, zones, peak: totals.indexOf(max), max, low: price(0), high: price(count) };
}

/**
 * High areas are clusters around local peaks. Low areas are thin gaps between busier prices,
 * so the sparse edges of the range do not count.
 */
export function volumeLevels(totals: readonly number[]): ("high" | "low" | null)[] {
  const levels = new Array<"high" | "low" | null>(totals.length).fill(null);
  if (totals.length < 5) return levels;
  // Light smoothing stops one noisy row from creating or splitting an area.
  const smooth = totals.map((value, row) => ((totals[row - 1] ?? value) + 2 * value + (totals[row + 1] ?? value)) / 4);
  const mean = totals.reduce((sum, value) => sum + value, 0) / totals.length;

  const peaks = smooth.map((value, row) => ({ value, row }))
    .filter(({ value, row }) => value >= mean * 1.25 && value >= (smooth[row - 1] ?? 0) && value >= (smooth[row + 1] ?? 0))
    .sort((a, b) => b.value - a.value);
  let zones = 0;
  for (const peak of peaks) {
    if (zones === MAX_ZONES) break;
    if ([peak.row - 1, peak.row, peak.row + 1].some(row => levels[row])) continue;
    levels[peak.row] = "high";
    zones += 1;
    for (const direction of [-1, 1]) {
      for (let row = peak.row + direction; row >= 0 && row < totals.length; row += direction) {
        // Leave a gap so neighboring clusters stay separate.
        if (smooth[row]! < peak.value * 0.85 || levels[row] || levels[row + direction]) break;
        levels[row] = "high";
      }
    }
  }

  const thin = mean * 0.65;
  const firstBusy = smooth.findIndex(value => value > thin);
  const lastBusy = smooth.findLastIndex(value => value > thin);
  for (let row = firstBusy + 1; row < lastBusy; row++) {
    if (smooth[row]! <= thin && !levels[row]) levels[row] = "low";
  }
  return levels;
}
