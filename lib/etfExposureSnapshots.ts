import type { EtfAllocation, EtfExposure } from "@/lib/etfHoldingsTypes";

type Allocations = Omit<EtfExposure, "factors">;

const vfvFactsheet = "https://fund-docs.vanguard.com/VFV_SandP_500_Index_ETF_9563_FS_EN_CA.pdf?selectedFund0=F00000QA9K#page=2";
const vfvComponents = "https://www.marketscreener.com/quote/etf/VANGUARD-S-P-500-INDEX-ET-42395148/components/";
const xeqtComponents = "https://ca.marketscreener.com/quote/etf/ISHARES-CORE-EQUITY-ETF-P-66345895/components/";

function snapshot(source: string, sourceLabel: string, asOf: string | null, rows: [string, number][]): EtfAllocation {
  return { source, sourceLabel, asOf, rows: rows.map(([label, weight]) => ({ label, weight })) };
}

// MarketScreener's summaries cover available positions and do not specify a portfolio date.
export const etfExposureSnapshots: Partial<Record<string, Allocations>> = {
  VFV: {
    sector: snapshot(vfvFactsheet, "Vanguard fact sheet · underlying holdings", "2026-10-31", [
      ["Information Technology", 37.4], ["Financials", 12.2], ["Health Care", 10.3],
      ["Consumer Discretionary", 9], ["Communication Services", 8.4], ["Industrials", 8.1],
      ["Consumer Staples", 5], ["Energy", 3.9], ["Utilities", 2.1], ["Real Estate", 1.8], ["Materials", 1.7],
    ]),
    marketCap: snapshot(vfvComponents, "MarketScreener · available holdings snapshot", null, [
      ["Large cap", 99.5], ["Mid cap", 0.4], ["Unknown", 0.1],
    ]),
    medianMarketCap: { value: "$626.3B", asOf: "2026-10-31", source: vfvFactsheet },
  },
  XEQT: {
    sector: snapshot(xeqtComponents, "MarketScreener · available holdings snapshot", null, [
      ["Software & IT Services", 13.1], ["Banking Services", 12.2],
      ["Semiconductors & Semiconductor Equipment", 7.3], ["Other sectors", 67.3],
    ]),
    marketCap: snapshot(xeqtComponents, "MarketScreener · available holdings snapshot", null, [
      ["Large cap", 87.6], ["Mid cap", 11.8], ["Unknown", 0.4], ["Small cap", 0.2],
    ]),
  },
};
