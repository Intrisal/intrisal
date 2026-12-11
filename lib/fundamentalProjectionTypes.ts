import type { loadFundamentalRatios } from "@/lib/edgar";
import type { BusinessQualityCheck } from "@/lib/businessQuality";

export type FundamentalCharts = Omit<Awaited<ReturnType<typeof loadFundamentalRatios>>, "businessQuality" | "roicHistory">;
export type QualitySummary = {
  version?: number;
  kind?: "business" | "bank";
  total: number;
  applicable?: number;
  evaluated?: number;
  passed: number;
  missing: number;
  scored?: boolean;
};
export type FundamentalProjection = {
  ticker: string;
  source_accession: string | null;
  latest_period: string | null;
  charts: FundamentalCharts;
  quality_summary: QualitySummary;
  quality_checks: BusinessQualityCheck[];
};
