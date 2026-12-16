import type { CompanyFacts, FactPoint } from "@/lib/edgar";

const dayMs = 86_400_000;
const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / dayMs;
const concepts = {
  revenue: ["RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues", "SalesRevenueNet", "Revenue", "RevenueFromContractWithCustomerIncludingAssessedTax"],
  operating: ["OperatingIncomeLoss", "ProfitLossFromOperatingActivities"],
};

type Observation = { period: string; filed: string; accession: string; currency: string; revenue: number; operating: number };
export type ReplayedCycleChange = { effectiveDate: string; filed: string; accession: string; position: "near_peak" | "entering_downturn" | "unknown" };

/** Match consolidated flows within the same filing, reporting period and currency. */
function filingFlows(facts: CompanyFacts, tags: string[]) {
  const byPeriod = new Map<string, { fact: FactPoint; currency: string }>();
  for (const tag of tags) {
    for (const family of ["us-gaap", "ifrs-full"]) {
      for (const [currency, points] of Object.entries(facts.facts?.[family]?.[tag]?.units ?? {})) {
        if (!/^[A-Z]{3}$/.test(currency)) continue;
        for (const fact of points) {
          if (!fact.accn || !fact.filed || !fact.start || !Number.isFinite(fact.val)
            || !["10-Q", "10-K", "20-F", "40-F"].includes(fact.form ?? "")
            || !(days(fact.start, fact.end) >= 65) || !(days(fact.end, fact.filed) >= 0)) continue;
          const key = [fact.accn, currency, fact.start, fact.end].join("|");
          if (!byPeriod.has(key)) byPeriod.set(key, { fact, currency });
        }
      }
    }
  }
  return byPeriod;
}

export function asFiledCycleObservations(facts: CompanyFacts, cutoff: string): Observation[] {
  const operating = filingFlows(facts, concepts.operating);
  const byFiling = new Map<string, Array<Observation & { start: string }>>();
  for (const [key, { fact, currency }] of filingFlows(facts, concepts.revenue)) {
    const paired = operating.get(key)?.fact;
    if (!paired || paired.filed !== fact.filed || fact.val <= 0 || fact.filed! >= cutoff) continue;
    const rows = byFiling.get(fact.accn!) ?? [];
    rows.push({ period: fact.end, start: fact.start!, filed: fact.filed!, accession: fact.accn!,
      currency, revenue: fact.val, operating: paired.val });
    byFiling.set(fact.accn!, rows);
  }
  const filings = [...byFiling.values()].sort((a, b) => a[0].filed.localeCompare(b[0].filed));
  const annuals: Observation[] = [];
  const series = new Map<string, Observation>();
  for (const rows of filings) {
    const period = rows.reduce((latest, row) => row.period > latest ? row.period : latest, "");
    if (series.has(period)) continue;
    const current = rows.filter(row => row.period === period && days(period, row.filed) <= 150)
      .sort((a, b) => a.start.localeCompare(b.start))[0];
    if (!current) continue;
    const duration = days(current.start, period);
    if (duration >= 350 && duration <= 380) {
      annuals.push(current);
      series.set(period, current);
      continue;
    }
    const prior = rows.find(row => row.currency === current.currency
      && Math.abs(days(row.period, period) - 365) <= 14
      && Math.abs(days(row.start, current.start) - 365) <= 14
      && Math.abs(days(row.start, row.period) - duration) <= 14);
    const annual = annuals.findLast(row => row.currency === current.currency && days(row.period, current.start) >= 1
      && days(row.period, current.start) <= 8);
    if (!prior || !annual) continue;
    const revenue = annual.revenue + current.revenue - prior.revenue;
    if (revenue > 0) series.set(period, { ...current, revenue, operating: annual.operating + current.operating - prior.operating });
  }
  return [...series.values()].sort((a, b) => a.filed.localeCompare(b.filed));
}

/** Conservative financial proxy. A past decline and recovery must already be observable. */
export function replayCyclePositions(series: readonly Observation[]) {
  const changes: ReplayedCycleChange[] = [];
  let position: ReplayedCycleChange["position"] = "unknown";
  let lastObservation: Observation | undefined;
  for (const [index, point] of series.entries()) {
    if (lastObservation && position !== "unknown" && days(lastObservation.filed, point.filed) > 150) {
      changes.push({ effectiveDate: new Date(Date.parse(lastObservation.filed) + 151 * dayMs).toISOString().slice(0, 10),
        filed: lastObservation.filed, accession: lastObservation.accession, position: "unknown" });
      position = "unknown";
    }
    lastObservation = point;
    const history = series.slice(0, index).filter(row => row.currency === point.currency && row.period < point.period
      && days(row.period, point.period) <= 365 * 5);
    const previous = history.at(-1);
    const comparable = previous && days(previous.period, point.period) <= 120;
    const pastCycle = history.some((peak, i) => peak.operating > 0 && history.slice(i + 1).some((low, j) =>
      low.revenue <= peak.revenue * .95 && low.operating <= peak.operating * .75
      && history.slice(i + j + 2).some(recovery => recovery.operating >= peak.operating * .85
        && recovery.revenue >= low.revenue * 1.05)));
    const recent = history.filter(row => days(row.period, point.period) <= 365 * 3);
    let next: ReplayedCycleChange["position"] = "unknown";
    if (pastCycle && comparable && recent.length >= 8 && point.operating > 0) {
      const peak = Math.max(...recent.map(row => row.operating));
      const strongRevenue = point.revenue >= .95 * Math.max(...recent.map(row => row.revenue));
      if (peak > 0 && strongRevenue && point.operating >= .95 * peak && point.operating >= previous.operating
        && point.operating / point.revenue >= previous.operating / previous.revenue - .02) next = "near_peak";
      else if (peak > 0 && position !== "unknown" && point.revenue < previous.revenue
        && point.operating < previous.operating && point.operating >= .75 * peak) next = "entering_downturn";
    }
    if (next === position) continue;
    position = next;
    // SEC facts carry a filing date but no time. Never use them in that day's close.
    const effectiveDate = new Date(Date.parse(point.filed) + dayMs).toISOString().slice(0, 10);
    changes.push({ effectiveDate, filed: point.filed, accession: point.accession, position });
  }
  if (lastObservation && position !== "unknown") {
    changes.push({ effectiveDate: new Date(Date.parse(lastObservation.filed) + 151 * dayMs).toISOString().slice(0, 10),
      filed: lastObservation.filed, accession: lastObservation.accession, position: "unknown" });
  }
  return changes;
}
