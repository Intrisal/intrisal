"use client";

import { fmt } from "@/lib/market";
import type { VolumeProfile } from "@/lib/volumeProfile";
import type { ChartRange } from "@/lib/chartRanges";

export type ProfileBar = { y: number; height: number; size: number; upShare: number; level: "high" | "low" | null };

const ESTIMATE_NOTE = "Each day’s volume is spread evenly between that day’s high and low, so levels are approximate";

export function profilePriceRange(profile: VolumeProfile, row: number) {
  const { low, high } = profile.rows[row]!;
  const places = Number((high - low).toPrecision(4)).toString().split(".")[1]?.length ?? 0;
  const decimals = places ? Math.max(2, places) : 0;
  return `$${fmt(low, decimals)}–$${fmt(high, decimals)}`;
}

/** Bars share the chart's vertical scale, so every level lines up with its price. */
export function ProfileBars({ bars, width, x = 0, active }: { bars: ProfileBar[]; width: number; x?: number; active: number | null }) {
  return bars.map((bar, row) => {
    const up = bar.size * bar.upShare * width;
    return (
      <g key={row} className="volume-profile-bar" data-level={bar.level ?? undefined} data-active={row === active || undefined}>
        <rect data-side="up" x={x} y={bar.y} width={up} height={bar.height} />
        <rect data-side="down" x={x + up} y={bar.y} width={Math.max(0, bar.size * width - up)} height={bar.height} />
      </g>
    );
  });
}

export function VolumeProfilePanel({ ticker, range, profile, bars, plot, active, onHover }: {
  ticker: string;
  range: ChartRange;
  profile: VolumeProfile;
  bars: ProfileBar[];
  /** Chart position inside the card in pixels, and its height in chart units. */
  plot: { top: number; height: number; units: number };
  active: number | null;
  onHover: (row: number | null) => void;
}) {
  const shown = active ?? profile.peak;
  const areas = (level: "high" | "low") => profile.zones.filter(zone => zone.level === level)
    .map(zone => `$${fmt(zone.low, 0)} to $${fmt(zone.high, 0)}`).join(", ");
  return (
    <div className="volume-profile-inner">
      <header className="etf-holdings-head">
        <h2>Volume Profile</h2>
        <span className="etf-holdings-total">{range}</span>
      </header>
      <p className="volume-profile-readout">
        <span>{active === null ? "Most traded price" : "Price level"}</span>
        <strong>{profilePriceRange(profile, shown)}</strong>
        <span>{(profile.rows[shown]!.share * 100).toFixed(1)}% of volume</span>
      </p>
      <svg className="stock-chart volume-profile-plot" viewBox={`0 0 100 ${plot.units}`} preserveAspectRatio="none"
        style={{ top: plot.top, height: plot.height }} role="img"
        aria-label={`${ticker} estimated volume by price. High volume: ${areas("high") || "none"}. Low volume: ${areas("low") || "none"}.`}
        onPointerLeave={() => onHover(null)}>
        <ProfileBars bars={bars} width={100} active={active} />
        {bars.map((bar, row) => (
          <rect key={row} x="0" y={bar.y - 0.5} width="100" height={bar.height + 1} fill="transparent"
            onPointerEnter={() => onHover(row)} onPointerDown={() => onHover(row)} />
        ))}
      </svg>
      <footer className="volume-profile-footer" style={{ top: plot.top + plot.height }}>
        <span className="volume-profile-key"><i data-side="up" />Up days</span>
        <span className="volume-profile-key"><i data-side="down" />Down days</span>
        <span data-tooltip={ESTIMATE_NOTE}>Estimated from daily prices</span>
      </footer>
    </div>
  );
}
