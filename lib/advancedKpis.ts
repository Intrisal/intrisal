const ADVANCED_KPI_PILOT = new Set(["GOOG", "AMZN", "META"]);

export function supportsAdvancedKpis(ticker: string) {
  return ADVANCED_KPI_PILOT.has(ticker);
}
