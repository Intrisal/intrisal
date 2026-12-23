import type { CompanyKpiHistory } from "./stockStore";

// Standalone quarters from the operating metrics tables in MercadoLibre's
// shareholder letters. The reported amounts and counts are in millions.
const quarters = [
  ["2024-09-30", "000109959025000048/meli-20251029xex991.htm", [12907, 50691, 36042, 61, 56, 456, 2936]],
  ["2024-12-31", "000109959026000003/meli-20260224xex991.htm", [14548, 58914, 41833, 67, 61, 525, 3325]],
  ["2025-03-31", "000109959026000014/meli-20260507xex991.htm", [13330, 58303, 40317, 67, 64, 492, 3344]],
  ["2025-06-30", "000109959026000021/meli-20260805xex991.htm", [15258, 64602, 44365, 71, 68, 550, 3607]],
  ["2025-09-30", "000109959025000048/meli-20251029xex991.htm", [16543, 71224, 47712, 77, 72, 635, 4013]],
  ["2025-12-31", "000109959026000003/meli-20260224xex991.htm", [19906, 83694, 55711, 83, 78, 752, 4506]],
  ["2026-03-31", "000109959026000014/meli-20260507xex991.htm", [18951, 87186, 55993, 84, 83, 722, 4640]],
  ["2026-06-30", "000109959026000021/meli-20260805xex991.htm", [21926, 100952, 64079, 89, 88, 795, 5181]],
  ["2026-09-30", "000109959026000027/meli-20260930xex991.htm", [22818, 108801, 68279, 94, 93, 867, 5656]],
] as const;

const metrics = [
  ["Gross Merchandise Volume", "billions"],
  ["Total Payment Volume", "billions"],
  ["Acquiring Payment Volume", "billions"],
  ["Unique Active Buyers", "peopleBillions"],
  ["Fintech Monthly Active Users", "peopleBillions"],
  ["Items Sold", "countBillions"],
  ["Total Payment Transactions", "countBillions"],
] as const;

const mercadoLibreKpis: CompanyKpiHistory[] = metrics.map(([label, unit], index) => ({
  label,
  unit,
  currency: unit === "billions" ? "USD" : null,
  dates: quarters.map(([date]) => date),
  values: quarters.map(([, , values]) => values[index] / 1000),
  sourceNote: "MercadoLibre quarterly shareholder letters",
  sources: quarters.map(([, path]) => ({
    url: "https://www.sec.gov/Archives/edgar/data/1099590/" + path,
    release: true,
  })),
}));

export function bundledCompanyKpis(ticker: string): readonly CompanyKpiHistory[] {
  return ticker === "MELI" ? mercadoLibreKpis : [];
}
