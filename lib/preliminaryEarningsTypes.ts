export type PreliminaryEarnings = {
  periodEnd: string;
  filed: string;
  source: string;
  currency: string;
  revenue: number;
  dilutedEps?: number;
  operatingIncome?: number;
  netIncome?: number;
};
