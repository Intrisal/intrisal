import { displayCompanyName } from "@/lib/market";
import { filingUrl, maxPositions, recentPeriod, validPeriod, type Snapshot } from "@/lib/thirteenF/filing";
import bundled from "./bundled.json";
import identifiers from "./identifiers.json";
import managers from "./managers.json";

const byCusip = new Map(Object.entries(identifiers.map));

function validSnapshot(candidate: unknown, today: string): candidate is Snapshot {
  if (!candidate || typeof candidate !== "object") return false;
  const { cik, periodEnd, filedAt, accessions, positions } = candidate as Snapshot;
  if (typeof cik !== "string" || !Object.hasOwn(managers, cik) ||
      !validPeriod(periodEnd, filedAt, today) || !recentPeriod(periodEnd, today) ||
      !Array.isArray(accessions) || !accessions.length || accessions.length > 8 ||
      !accessions.every(a => typeof a === "string" && /^\d{10}-\d\d-\d{6}$/.test(a)) ||
      !Array.isArray(positions) || !positions.length || positions.length > maxPositions) return false;
  const seen = new Set<string>();
  let sum = 0;
  for (const position of positions) {
    if (!Array.isArray(position) || position.length !== 3) return false;
    const [id, issuer, usd] = position;
    if (typeof id !== "string" || !/^[A-Z0-9*@#]{9}$/.test(id) || seen.has(id) ||
        typeof issuer !== "string" || !issuer.trim() || issuer.length > 200 ||
        !Number.isSafeInteger(usd) || usd <= 0) return false;
    seen.add(id);
    sum += usd;
  }
  return Number.isSafeInteger(sum);
}

/** Never splice two filing periods or normalize by the subset of recognizable securities. */
export function peerPortfolios(live: unknown[], today = new Date().toISOString().slice(0, 10)) {
  const latest = new Map<string, Snapshot>();
  for (const snapshot of [...bundled, ...live]) {
    if (!validSnapshot(snapshot, today)) continue;
    const current = latest.get(snapshot.cik);
    if (current && (snapshot.periodEnd < current.periodEnd ||
      (snapshot.periodEnd === current.periodEnd && (snapshot.filedAt < current.filedAt ||
        snapshot.accessions.length < current.accessions.length)))) continue;
    latest.set(snapshot.cik, snapshot);
  }
  return Object.entries(managers).flatMap(([cik, name]) => {
    const snapshot = latest.get(cik);
    if (!snapshot) return [];
    const { periodEnd, filedAt, accessions, positions } = snapshot;
    const total = positions.reduce((sum, [, , usd]) => sum + usd, 0);
    const holdings = positions.map(([cusip, issuer, usd]) => {
      const ticker = byCusip.get(cusip) ?? null;
      return { ticker, name: displayCompanyName(ticker ?? "", issuer), value: usd, weight: (usd / total) * 100 };
    });
    return [{ cik, name, periodEnd, filedAt, url: filingUrl(cik, accessions.at(-1)!) + "-index.htm", holdings }];
  });
}
