export const STOCK_SECTORS = [
  "Communication Services",
  "Consumer Discretionary",
  "Consumer Staples",
  "Energy",
  "Financials",
  "Health Care",
  "Industrials",
  "Materials",
  "Real Estate",
  "Technology",
  "Utilities",
] as const;

export type StockSector = (typeof STOCK_SECTORS)[number];

export type StockClassification = {
  sector: StockSector;
  industry: string;
  cik: number | null;
  sic: string | null;
  source?: string;
};
