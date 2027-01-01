export type PeerHolding = { ticker: string | null; symbol?: string; name: string; weight: number };
export type PeerManager = {
  cik: string;
  name: string;
  periodEnd: string;
  filedAt: string;
  url: string;
  holdings: PeerHolding[];
};

export const riskLabels = ["Steady", "Balanced", "Growth", "Aggressive"] as const;

/** Sum the same security across accounts before computing percentage overlap. */
export function portfolioWeights(values: { ticker: string; value: number | null }[]) {
  const weights = new Map<string, number>();
  let total = 0;
  for (const { ticker, value } of values) {
    if (value === null || !Number.isFinite(value) || value < 0) return null;
    if (!value) continue;
    weights.set(ticker, (weights.get(ticker) ?? 0) + value);
    total += value;
  }
  for (const [ticker, value] of weights) weights.set(ticker, value / total * 100);
  return weights;
}

// All weights are percentage points of the *whole* disclosed equity sleeve.
// Never normalize away unidentified securities to make a match look stronger.
export function matchPeers(
  managers: PeerManager[], bands: Record<string, number>, tier: number,
  mine: ReadonlyMap<string, number>, now = Date.now(),
) {
  const latest = new Map<string, PeerManager>();
  for (const manager of managers) {
    const previous = latest.get(manager.cik);
    if (!previous || previous.periodEnd < manager.periodEnd ||
        (previous.periodEnd === manager.periodEnd && previous.filedAt < manager.filedAt)) {
      latest.set(manager.cik, manager);
    }
  }
  return [...latest.values()].flatMap(manager => {
    const end = Date.parse(manager.periodEnd);
    const filed = Date.parse(manager.filedAt);
    // One quarter + 45 days to file + a short publication buffer.
    if (!/^\d{4}-(03-31|06-30|09-30|12-31)$/.test(manager.periodEnd) ||
        !Number.isFinite(end) || !Number.isFinite(filed) || filed <= end || filed > now ||
        now - end > 150 * 86400000 || !/^https:\/\/www\.sec\.gov\/Archives\//i.test(manager.url)) return [];
    let total = 0, covered = 0, affinity = 0, overlap = 0, inBand = 0;
    const byTicker = new Map<string, number>();
    for (const { ticker, weight } of manager.holdings) {
      if (!Number.isFinite(weight) || weight < 0) return [];
      total += weight;
      if (ticker) byTicker.set(ticker, (byTicker.get(ticker) ?? 0) + weight);
    }
    if (Math.abs(total - 100) > 0.1) return [];
    for (const [ticker, weight] of byTicker) {
      overlap += Math.min(weight, mine.get(ticker) ?? 0);
      const band = bands[ticker];
      if (!Number.isInteger(band) || band < 1 || band > 4) continue;
      covered += weight;
      if (band === tier) inBand += weight;
      // Score each holding: a barbell of very safe and very risky is not "balanced".
      affinity += weight * (1 - Math.abs(band - tier) / 3);
    }
    if (covered < 60) return [];
    const score = mine.size ? 0.65 * affinity + 0.35 * overlap : affinity;
    return [{ manager, covered, overlap, inBand, score }];
  }).sort((a, b) => b.score - a.score || b.covered - a.covered ||
    a.manager.cik.localeCompare(b.manager.cik)).slice(0, 4);
}

export function depositAmount(text: string) {
  const raw = text.trim();
  if (!raw) return null;
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{0,2})?$/.test(raw)) return NaN;
  const amount = Number(raw.replaceAll(",", ""));
  return amount > 0 && Number.isSafeInteger(Math.round(amount * 100) * 10_000) ? amount : NaN;
}
