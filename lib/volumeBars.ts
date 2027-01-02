import { DAY_MS } from "@/lib/fiscalQuarter";

export type VolumeBar = { start: number; end: number; time: number; value: number };
export type VolumeBars = { days: 1 | 7 | 30; bars: VolumeBar[]; max: number };

/**
 * Daily bars up to a year, then weekly and monthly averages so long ranges stay readable.
 * Averages keep short weeks and the current month comparable with full ones.
 * Returns null when most sessions in the range have no volume.
 */
export function volumeBars(dates: readonly string[], volumes: readonly (number | null)[] | undefined): VolumeBars | null {
  if (!volumes || volumes.length !== dates.length) return null;
  const known = volumes.filter(value => value != null && value > 0).length;
  if (known < 2 || known < dates.length / 2) return null;

  const days = dates.length <= 260 ? 1 : dates.length <= 1300 ? 7 : 30;
  const bars: VolumeBar[] = [];
  let group = "";
  let count = 0;
  for (let index = 0; index < dates.length; index++) {
    const value = volumes[index];
    if (value == null || value <= 0) continue;
    const time = Date.parse(dates[index]! + "T00:00:00Z");
    // January 5, 1970 was a Monday, so whole weeks run Monday to Sunday.
    const key = days === 1 ? dates[index]! : days === 7
      ? String(Math.floor((time / DAY_MS - 4) / 7)) : dates[index]!.slice(0, 7);
    const bar = bars.at(-1);
    if (bar && key === group) {
      count += 1;
      bar.end = index;
      bar.time += (time - bar.time) / count;
      bar.value += (value - bar.value) / count;
    } else {
      group = key;
      count = 1;
      bars.push({ start: index, end: index, time, value });
    }
  }
  return { days, bars, max: Math.max(...bars.map(bar => bar.value)) };
}
