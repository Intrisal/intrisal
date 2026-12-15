# Market data audit, December 15, 2026

The audit checked production Supabase across 900 ticker records. Database-wide checks covered price validity and freshness, stored signals, quarterly fundamentals, adjusted EPS, valuation arithmetic, filing and KPI metadata, cash dividend history, ETF holdings, and description source coverage. The external checks compared 3,686 quarterly revenue observations with SEC Company Facts across 595 ticker records and 588 distinct registrants. Of those comparisons, 3,569 matched the screened source tag. The audit also checked selected historic moves and recent closes against Marketstack, and used filings and issuer publications to adjudicate discrepancies. These checks do not establish the accuracy of each historical observation.

## Findings from the prior report

- **ExxonMobil.** The previous repair pinned the ticker to its predecessor. ExxonMobil Holdings Corporation became the listed successor registrant in July 2026 in a one-for-one exchange. The database now identifies the successor as CIK 2115436 and retains filings from predecessor 34088. The refreshed Q3 2026 consolidated revenues and other income match the filed $113.164 billion. [SEC succession filing](https://www.sec.gov/Archives/edgar/data/2115436/000119312526291990/d71068d8k12b.htm) · [SEC Q3 10-Q](https://www.sec.gov/Archives/edgar/data/2115436/000211543626000020/xom-20260930.htm)
- **American Tower.** The repaired quarterly revenue matches consolidated operating revenue in the filing. Q3 2026 was $2.7854 billion. [SEC 10-Q](https://www.sec.gov/Archives/edgar/data/1053507/000105350726000157/amt-20260930.htm)
- **Bank of America.** The ticker name was corrected earlier, and the stored snapshot still named BofA Finance LLC. The snapshot now uses Bank of America Corporation, consistent with the filing and CIK 70858. [SEC 10-Q](https://www.sec.gov/Archives/edgar/data/70858/000007085826000548/bac-20260930.htm)
- **Alphabet and the TEST row.** Alphabet's Advanced metrics use the same GOOG KPI series for both share classes. The filing-date lookup now shares issuer dates as well. Per-share EPS and price histories stay specific to the share class. TEST has no prices or displayed rating. The audit kept the existing display policy.

## Source-verified repairs

| Ticker | Period end | Correct revenue in USD billions | Source |
| --- | --- | ---: | --- |
| A | 2013-10-31 | 1.718 | [SEC earnings exhibit](https://www.sec.gov/Archives/edgar/data/1090872/000109087213000023/exhibit991-q413pressrelease.htm) |
| ADM | 2022-12-31 | 25.939 | [SEC earnings exhibit](https://www.sec.gov/Archives/edgar/data/7084/000000708424000010/adm-ex991_20231231xq4.htm) |
| ADM | 2023-12-31 | 22.978 | [SEC earnings exhibit](https://www.sec.gov/Archives/edgar/data/7084/000000708424000010/adm-ex991_20231231xq4.htm) |
| APP | 2023-12-31 | 0.953261 | [SEC shareholder letter](https://www.sec.gov/Archives/edgar/data/1751008/000175100824000004/exhibit992-applovinx4q23.htm) |
| DD | 2023-12-31 | 2.898 | [DuPont results](https://www.investors.dupont.com/news-and-media/press-release-details/2024/DuPont-Reports-Fourth-Quarter-and-Full-Year-2023-Results/default.aspx) |
| DLTR | 2023-01-28 | 7.7162 | [Dollar Tree comparative results](https://corporate.dollartree.com/news-media/press-releases/detail/264/dollar-tree-inc-reports-results-for-the-fourth-quarter) |
| FDX | 2026-05-31 | 25.007 | [SEC earnings exhibit](https://www.sec.gov/Archives/edgar/data/1048911/000104891126000050/fdx-earningsreleasefy2026q4.htm) |
| FE | 2016-12-31 | 3.375 | [SEC quarterly results table](https://www.sec.gov/Archives/edgar/data/1031296/000103129617000015/R37.htm) |
| FERG | 2025-07-31 | 8.497 | [Ferguson results](https://www.corporate.ferguson.com/pressroom/news-releases/news-details/2025/Ferguson-Reports-Fourth-Quarter-and-Year-End-Results/default.aspx) |
| FIX | 2025-12-31 | 2.646067 | [Comfort Systems results](https://comfortsystemsusa.gcs-web.com/news-releases/news-release-details/comfort-systems-usa-reports-fourth-quarter-and-full-year-2025) |
| FTV | 2023-12-31 | 1.5837 | [Fortive results](https://investors.fortive.com/news-events/press-releases/detail/12/fortive-reports-strong-fourth-quarter-and-full-year-2023-results-introduces-first-quarter-and-full-year-2024-outlook) |
| GEN | 2018-03-30 | 1.210 | [Symantec comparative results](https://newsroom.gendigital.com/Symantec-Reports-Fiscal-Fourth-Quarter-and-Full-Year-2019-Results) |
| HPQ | 2013-10-31 | 29.131 | [SEC comparative statement](https://www.sec.gov/Archives/edgar/data/47217/000004721714000034/q4exhibit99-2_112014.htm) |
| HPQ | 2014-10-31 | 28.406 | [SEC earnings statement](https://www.sec.gov/Archives/edgar/data/47217/000004721714000034/q4exhibit99-2_112014.htm) |
| LH | 2014-12-31 | 1.5127 | [SEC quarterly results table](https://www.sec.gov/Archives/edgar/data/920148/000092014816000162/R55.htm) |
| LH | 2016-12-31 | 2.3873 | [Labcorp annual report](https://ir.labcorp.com/static-files/184853ab-b01e-415a-9282-cc48286adc7a#page=122) |
| WDC | 2023-06-30 | 2.672 | [Western Digital results](https://investor.wdc.com/node/24981) |

- Inserted 122 missing closes through December 14 for FBAL, FCCB, FCNS, FEQT, FGRO, FFH, FINN, PSH, SITB, SITU, and ZCPB. The price writes used Marketstack exchange and currency matches with overlapping stored closes and preserved existing price rows.
- Stored five cash distributions for each of 22 State Street ETFs, including SPY and SPYM. Added eight sourced payments for GOOG, GOOGL, XOM, and XEQT using the actual payable dates. [State Street distribution workbook](https://www.ssga.com/library-content/products/fund-data/etfs/us/spdr-etf-historical-distributions.xlsx) · [Alphabet dividend disclosures](https://abc.xyz/investor/faqs-and-general-information/) · [ExxonMobil distribution filing](https://investor.exxonmobil.com/sec-filings/all-sec-filings/content/0000034088-25-000059/0000034088-25-000059.pdf)
- Removed four duplicate entries that disagreed with the verified common-share amount for the same payable day. [Brookfield distributions](https://bam.brookfield.com/share-information/distributions) · [Nasdaq 10-Q](https://www.sec.gov/Archives/edgar/data/1120193/000112019326000013/ndaq-20260630.htm) · [Regency Centers dividend history](https://regencycenters.gcs-web.com/stock-information/dividends-splits) · [Microchip dividend announcement](https://ir.microchip.com/news-events/press-releases/detail/1425/microchip-technology-announces-quarterly-cash-dividend-on-common-stock-of-45-5-cents-per-share)
- Replaced nine stale ETF holdings snapshots with issuer data for AGG, BND, IEFA, IEMG, IJH, IWF, VOO, VTI, and VTV. BND uses the issuer's bond holdings, with maturity dates to distinguish bonds from the same issuer.

The final ratings pass brought the count of signals without a matching stored close date down from 440 to 4. Eight ratings had retries scheduled at the final check. Nine ticker histories still ended before December 10. There were 30 remaining negative revenue values and 53 zero share counts requiring issuer and period reconciliation. Checks on derived values flagged 28 FCF yield points beyond ±100% for source review. McDonald's stored TTM FCF yield stayed below 5.10% in absolute value. Only one of 889 stored descriptions carried a direct source URL in production, so the generated summaries still need issuer-by-issuer verification.

Unresolved differences include issuer restatements and changes in consolidation, historical price-feed disagreements, and quarters without a verified source. The audit kept those values pending reconciliation. User-entered holdings and encrypted vault contents were outside the market-data checks.
