export type EtfHolding = {
  name: string;
  symbol: string | null;
  weight: number | null;
  ounces?: number;
};

export type EtfHoldings = {
  holdings: EtfHolding[];
  grossWeights?: boolean;
  asOf: string;
  source: string;
  sourceLabel: string;
};

export type EtfFacts = {
  assets: { amount: number; currency: "CAD" | "USD"; source: string } | null;
  expenseRatio: { percent: number; source: string; label: string } | null;
};

export type EtfOverview = {
  data: EtfHoldings | null;
  facts: EtfFacts | null;
  holdingsError: boolean;
};

export type EtfAllocation = {
  rows: { label: string; weight: number }[];
  asOf: string | null;
  source: string;
  sourceLabel: string;
};

export type EtfFactorExposure = {
  observations: number;
  through: string;
  rows: { label: string; coefficient: number }[];
};

export type EtfExposure = {
  sector?: EtfAllocation;
  country?: EtfAllocation;
  marketCap?: EtfAllocation;
  medianMarketCap?: { value: string; asOf: string | null; source: string };
  factors: EtfFactorExposure | null;
};
