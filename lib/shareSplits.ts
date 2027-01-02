// Apple IR confirms the split ratios. Use the first split-adjusted trading dates
// because the stored "raw" Apple prices can already be on the adjusted basis.
// https://investor.apple.com/faq/
const APPLE_SHARE_SPLITS = [
  { date: "1987-06-16", factor: 2 },
  { date: "2000-06-21", factor: 2 },
  { date: "2005-02-28", factor: 2 },
  { date: "2014-06-09", factor: 7 },
  { date: "2020-08-31", factor: 4 },
];

// Exchange trading dates from issuer announcements and SEC filings.
export const VERIFIED_SHARE_SPLITS: Record<string, { date: string; factor: number }[]> = {
  AAPL: APPLE_SHARE_SPLITS,
  // https://investors.arista.com/Communications/Press-Releases-and-Events/Press-Release-Detail/2021/Arista-Networks-Completes-Four-for-One-Stock-Split/
  // https://s21.q4cdn.com/861911615/files/doc_news/2024/Dec/04/Arista-Networks-Completes-Four-for-One-Stock-Split-2024-v2.pdf
  ANET: [{ date: "2021-11-18", factor: 4 }, { date: "2024-12-04", factor: 4 }],
  // https://investors.amphenol.com/stock-information/dividend-and-stock-split-history/default.aspx
  APH: [{ date: "2014-10-10", factor: 2 }, { date: "2021-03-05", factor: 2 },
    { date: "2024-06-12", factor: 2 }, { date: "2026-09-03", factor: 2 }],
  // https://www.sec.gov/Archives/edgar/data/1058090/000105809024000024/cmg-20240606.htm
  CMG: [{ date: "2024-06-26", factor: 50 }],
  // https://www.sec.gov/Archives/edgar/data/1535527/000153552726000025/crwd-20260430.htm
  CRWD: [{ date: "2026-07-02", factor: 4 }],
  // https://www.sec.gov/Archives/edgar/data/71508/000006598425000012/etr-20241231.htm
  ETR: [{ date: "2024-12-13", factor: 2 }],
  // https://ir.edwards.com/resources/investor-faqs/stock-split-faqs/default.aspx
  EW: [{ date: "2020-06-01", factor: 3 }],
  // https://www.sec.gov/Archives/edgar/data/1120193/000119312522197571/d346485dex992.htm
  NDAQ: [{ date: "2022-08-29", factor: 3 }],
  // https://www.sec.gov/Archives/edgar/data/947484/000094748418000057/acgl10q63018.htm
  ACGL: [{ date: "2018-06-21", factor: 3 }],
  // https://www.sec.gov/Archives/edgar/data/4977/000000497718000114/afl6301810q.htm
  AFL: [{ date: "2018-03-19", factor: 2 }],
  // https://www.sec.gov/Archives/edgar/data/79282/000007928219000006/bro-20181231x10k.htm
  BRO: [{ date: "2018-03-29", factor: 2 }],
  // https://investors.centene.com/2019-02-07-Centene-Corporation-Announces-Two-For-One-Stock-Split-Is-Effective
  CNC: [{ date: "2019-02-07", factor: 2 }],
  // https://www.m-x.ca/f_circulaires_en/049-22_en.pdf
  CM: [{ date: "2022-05-16", factor: 2 }],
  // https://www.cnrl.com/investors/stock-information/
  CNQ: [{ date: "2024-06-11", factor: 2 }],
  // https://www.costargroup.com/press-room/2021/costar-group-announces-ten-one-stock-split
  CSGP: [{ date: "2021-06-28", factor: 10 }],
  // https://www.sec.gov/Archives/edgar/data/1690820/000169082026000039/cvna-20260505.htm
  CVNA: [{ date: "2026-05-08", factor: 5 }],
  // https://www.sec.gov/Archives/edgar/data/753308/000075330820000186/nee10q3q2020.htm
  NEE: [{ date: "2020-10-27", factor: 4 }],
  // https://investor.servicenow.com/news/news-details/2025/ServiceNow-Shareholders-Approve-5-for-1-Stock-Split/default.aspx
  NOW: [{ date: "2025-12-18", factor: 5 }],
  // https://www.sec.gov/Archives/edgar/data/92108/000009210824000006/a2023sempraannualreport.pdf
  SRE: [{ date: "2023-08-22", factor: 2 }],
  // https://www.sec.gov/Archives/edgar/data/1811074/000181107426000018/tpl-20251231.htm
  TPL: [{ date: "2024-03-27", factor: 3 }, { date: "2025-12-23", factor: 3 }],
  // https://www.sec.gov/Archives/edgar/data/916365/000091636525000076/tsco-20241228.htm
  TSCO: [{ date: "2024-12-20", factor: 5 }],
  // https://investor.henryschein.com/news-releases/news-release-details/2017/Henry-Schein-Announces-2-for-1-Stock-Split-08-16-2017/default.aspx
  HSIC: [{ date: "2017-09-15", factor: 2 }],
  // https://chartexchange.com/symbol/nyse-rol/historical/splits/
  ROL: [{ date: "2018-12-11", factor: 1.5 }, { date: "2020-12-11", factor: 1.5 }],
  // https://www.sec.gov/Archives/edgar/data/11544/000001154425000005/wrb-20241231.htm
  // https://www.investing.com/equities/wr-berkley-corp-historical-data-splits
  WRB: [{ date: "2019-04-03", factor: 1.5 }, { date: "2022-03-24", factor: 1.5 }, { date: "2024-07-11", factor: 1.5 }],
  // https://www.sec.gov/Archives/edgar/data/1375365/000137536525000009/smci-20250424.htm
  SMCI: [{ date: "2024-10-01", factor: 10 }],
  // Amcor one-for-five reverse split.
  AMCR: [{ date: "2026-01-15", factor: 0.2 }],
  // https://www.sec.gov/Archives/edgar/data/2023554/000162828026075127/sndk-20261119.htm
  SNDK: [{ date: "2026-11-20", factor: 8 }],
  // The remaining dates are the split dates tagged in each issuer's SEC filings.
  COO: [{ date: "2024-02-16", factor: 4 }],
  DECK: [{ date: "2024-09-13", factor: 6 }],
  TECH: [{ date: "2022-11-29", factor: 4 }],
  WSM: [{ date: "2024-07-09", factor: 2 }],
};

/**
 * A same-day spin-off offset Honeywell's one-for-two reverse split, so the closes show no jump
 * even though earlier prices were never adjusted for it.
 */
export const SPLITS_HIDDEN_IN_PRICES: Record<string, { date: string; factor: number }[]> = {
  HON: [{ date: "2026-06-29", factor: 0.5 }],
};
