export type EtfHolding = {
  name: string;
  symbol: string | null;
  weight: number | null;
  ounces?: number;
};

export type EtfHoldings = {
  holdings: EtfHolding[];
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
