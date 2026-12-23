import type { loadFundamentalRatios } from "@/lib/edgar";

export type FundamentalCharts = Omit<Awaited<ReturnType<typeof loadFundamentalRatios>>, "roicHistory" | "capitalMetrics"> & { capitalMetrics?: import("./capitalReturns").CapitalMetrics };
export type FundamentalProjection = {
  ticker: string;
  source_accession: string | null;
  latest_period: string | null;
  charts: FundamentalCharts;
  quarterly_charts?: FundamentalCharts | null;
  quarterly_currency?: string | null;
};
