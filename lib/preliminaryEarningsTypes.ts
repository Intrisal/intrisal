export type PreliminaryEarnings = {
  periodEnd: string;
  filed: string;
  source: string;
  currency: string;
  revenue: number;
  dilutedEps?: number;
  operatingIncome?: number;
  averageBasicShares?: number;
  annualRoic?: number;
  periodClose?: number;
  capex?: number;
  fcf?: number;
  grossProfit?: number;
  annualGrossMargin?: number;
  metrics?: Record<string, number>;
  netIncome?: number;
};
