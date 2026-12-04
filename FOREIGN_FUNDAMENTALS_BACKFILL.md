# SEC foreign fundamentals backfill

Verified against live Supabase on December 3, 2026 (Toronto).

The pass added **506 rows** and filled blanks in **149 existing rows**, across **49 of the 61 named tickers**. **39 of the 40** previously empty stocks received data. Supabase now has **35,151** rows across **590** tickers. Live checks matched **3,439** values to the staged data and confirmed the reporting currencies. This pass used existing tables and columns and excluded ETFs.

## Coverage by ticker

**Added** counts new dated rows. **Filled** counts existing rows where one or more blanks were filled. Dates are the earliest and latest stored periods across any series. Cadence describes the backfill or the shape of the stored observations, where verified. The number after each metric in **New values** counts populated cells in this pass. **Gaps** lists metrics with at least one blank and the number of blank stored rows. Missing periods outside the stored rows are additional gaps.

Rev = revenue, Op = operating income, EPS = diluted EPS, FCF = free cash flow, Pre = pretax income, Sh = shares outstanding, STI = short-term investments. Money and shares are in billions. EPS is in the reporting currency per listed share or ADS where the backfill included it. The share-basis column shows underlying shares per ADS where applicable. An asterisk marks a basis used for newly loaded EPS. The column does not certify the basis of previously stored EPS.

| Ticker | Added | Filled | Stored periods | Backfill cadence / existing coverage | Currency | Listed share basis | New values | Gaps within stored rows |
| --- | ---: | ---: | --- | --- | --- | --- | --- | --- |
| [AEM](https://www.sec.gov/Archives/edgar/data/2809/000110465926032153/aem-20251231x40f.htm) | 17 | 0 | 17 · 2007-12-31 → 2025-12-31 | Annual | USD | Direct share\* | Rev 13, Op 12, EPS 17, FCF 10, Tax 10, Pre 10, Cash 17, Sh 14 | Rev 4, Op 5, FCF 7, Tax 7, Pre 7, Debt 17, Sh 3, STI 17 |
| [AMX](https://www.sec.gov/Archives/edgar/data/1129137/000114036126017486/ef20060642_20f.htm) | 10 | 0 | 10 · 2015-12-31 → 2024-12-31 | Annual | MXN | 20 Series B / ADS | Rev 10, Op 10, FCF 10, Tax 10, Pre 10, Debt 9, Cash 10, Sh 9 | EPS 10, Debt 1, Sh 1, STI 10 |
| [ASML](https://www.sec.gov/Archives/edgar/data/937966/000162828026011378/asml-20251231.htm) | 0 | 0 | 63 · 2011-03-27 → 2026-09-27 | Quarterly dates | USD | Direct share | — | STI 6 |
| [AZN](https://www.sec.gov/Archives/edgar/data/901832/000110465926019130/azn-20251231x20f.htm) | 0 | 0 | 9 · 2017-06-30 → 2025-06-30 | Sparse dated rows | USD | Direct (former ADS represented ½ ordinary) | — | FCF 9, Debt 1, Sh 9, STI 9 |
| [BABA](https://www.sec.gov/Archives/edgar/data/1577552/000119312526231755/baba-20260331.htm) | 14 | 0 | 14 · 2013-03-31 → 2026-03-31 | Annual | CNY | 8 ordinary (1 before 2019 reorganization) / ADS\* | Rev 14, Op 14, EPS 14, Tax 14, Pre 14, Cash 14, Sh 13, STI 2 | FCF 14, Debt 14, Sh 1, STI 12 |
| [BBVA](https://www.sec.gov/Archives/edgar/data/842180/000162828026010001/bbva-20251231.htm) | 11 | 0 | 11 · 2015-12-31 → 2025-12-31 | Annual | EUR | 1 ordinary / ADS | Op 11, FCF 7, Tax 11, Pre 11, Cash 11, Sh 11 | Rev 11, EPS 11, FCF 4, Debt 11, STI 11 |
| [BCS](https://www.sec.gov/Archives/edgar/data/312069/000031206926000004/bcs-20251231.htm) | 11 | 0 | 11 · 2015-12-31 → 2025-12-31 | Annual | GBP | 4 ordinary / ADS | Op 7, Tax 11, Pre 11, Cash 11, Sh 9 | Rev 11, Op 4, EPS 11, FCF 11, Debt 11, Sh 2, STI 11 |
| [BHP](https://www.sec.gov/Archives/edgar/data/811809/000119312526354647/bhp-20260630.htm) | 10 | 0 | 10 · 2016-06-30 → 2025-06-30 | Annual | USD | 2 ordinary / ADS | Rev 10, Op 10, FCF 10, Tax 10, Pre 10, Debt 9, Cash 10, Sh 6 | EPS 10, Debt 1, Sh 4, STI 10 |
| [BMO](https://www.sec.gov/Archives/edgar/data/927971/000119312526485117/d12340d40f.htm) | 0 | 33 | 35 · 2018-01-31 → 2026-07-31 | Quarterly | CAD | Direct share | FCF 21, Tax 33, Pre 33, Cash 33, Sh 10 | Op 35, FCF 14, Tax 2, Pre 2, Debt 35, Cash 2, Sh 25, STI 35 |
| [BN](https://www.sec.gov/Archives/edgar/data/1001085/000100108526000006/bn-20251231.htm) | 0 | 3 | 9 · 2017-06-30 → 2025-06-30 | Quarterly | USD | Direct share | FCF 3 | Op 9, FCF 6, Pre 9, Debt 6, Sh 9, STI 9 |
| [BNS](https://www.sec.gov/Archives/edgar/data/9631/000119312526484375/d168818d40f.htm) | 0 | 33 | 35 · 2018-01-31 → 2026-07-31 | Quarterly | CAD | Direct share | Tax 33, Pre 33, Cash 33, Sh 8 | Op 35, FCF 35, Tax 2, Pre 2, Debt 35, Cash 2, Sh 27, STI 35 |
| [BP](https://www.sec.gov/Archives/edgar/data/313807/000031380726000006/bp-20251231.htm) | 0 | 0 | 9 · 2017-06-30 → 2025-06-30 | Sparse dated rows | USD | 6 ordinary / ADS | — | EPS 9, FCF 9, Sh 9, STI 9 |
| [BTI](https://www.sec.gov/Archives/edgar/data/1303523/000130352326000017/bti-20251231.htm) | 11 | 0 | 11 · 2015-12-31 → 2025-12-31 | Annual | GBP | 1 ordinary / ADS | Rev 11, Op 11, FCF 11, Tax 11, Pre 11, Debt 10, Cash 10, Sh 9 | EPS 11, Debt 1, Cash 1, Sh 2, STI 11 |
| [BUD](https://www.sec.gov/Archives/edgar/data/1668717/000119312526088105/d65314d20f.htm) | 11 | 0 | 11 · 2015-12-31 → 2025-12-31 | Annual | USD | 1 ordinary / ADS | Rev 11, Op 11, FCF 11, Tax 11, Pre 11, Debt 6, Cash 10, Sh 10 | EPS 11, Debt 5, Cash 1, Sh 1, STI 11 |
| [CCEP](https://www.sec.gov/Archives/edgar/data/1650107/000165010726000029/cce-20251231.htm) | 0 | 0 | 40 · 2016-12-31 → 2026-10-02 | Quarterly dates | USD | Direct share | — | Op 16, EPS 40, FCF 20, Tax 16, Pre 16, Debt 20, Cash 20, Sh 20, STI 30 |
| [CM](https://www.sec.gov/Archives/edgar/data/1045520/000119312526485997/d426334d40f.htm) | 0 | 0 | 35 · 2018-01-31 → 2026-07-31 | Quarterly dates | CAD | Direct share | — | Op 2, FCF 35, Tax 2, Pre 2, Debt 35, Cash 2, Sh 27, STI 35 |
| [CNQ](https://www.sec.gov/Archives/edgar/data/1017413/000101741326000018/cnq-20251231.htm) | 11 | 0 | 11 · 2015-12-31 → 2025-12-31 | Annual | CAD | Direct share | Rev 11, FCF 4, Tax 11, Pre 11, Debt 10, Cash 11, Sh 9 | Op 11, EPS 11, FCF 7, Debt 1, Sh 2, STI 11 |
| [E](https://www.sec.gov/Archives/edgar/data/1002242/000155485526000390/e-20251231.htm) | 11 | 0 | 11 · 2015-12-31 → 2025-12-31 | Annual | EUR | 2 ordinary / ADS | Rev 4, Op 11, FCF 11, Tax 11, Pre 11, Debt 10, Cash 11, Sh 10 | Rev 7, EPS 11, Debt 1, Sh 1, STI 11 |
| [EQNR](https://www.sec.gov/Archives/edgar/data/1140625/000114062526000013/eqnr-20251231.htm) | 7 | 14 | 21 · 2017-06-30 → 2025-09-30 | Quarterly | USD | 1 ordinary / ADS | FCF 14, Debt 2, Cash 7, Sh 2 | Rev 7, Op 7, EPS 7, FCF 7, Tax 7, Pre 7, Debt 19, Cash 2, Sh 18, STI 21 |
| [FER](https://www.sec.gov/Archives/edgar/data/1468522/000162828026011789/fer-20251231.htm) | 0 | 0 | 12 · 2023-12-31 → 2026-09-30 | Sparse dated rows | USD | Direct share | — | EPS 12, FCF 6, Tax 6, Pre 6, Sh 2, STI 12 |
| [FFH](https://www.sec.gov/Archives/edgar/data/915191/000110465926024781/ffh-20251231x40f.htm) | 10 | 0 | 10 · 2016-12-31 → 2025-12-31 | Annual | USD | Direct share | Rev 7, Op 10, Tax 10, Pre 10, Debt 10, Cash 10, Sh 4 | Rev 3, EPS 10, FCF 10, Sh 6, STI 10 |
| [GSK](https://www.sec.gov/Archives/edgar/data/1131399/000113139926000004/gsk-20251231.htm) | 11 | 0 | 11 · 2015-12-31 → 2025-12-31 | Annual | GBP | 2 ordinary / ADS | Rev 11, Op 11, FCF 11, Tax 11, Pre 11, Debt 11, Cash 11, Sh 9 | EPS 11, Sh 2, STI 11 |
| [HDB](https://www.sec.gov/Archives/edgar/data/1144967/000119312526322004/d88195d20f.htm) | 18 | 0 | 18 · 2008-03-31 → 2025-03-31 | Annual | INR | 3 equity / ADS | Rev 18, FCF 16, Tax 18, Pre 17, Cash 11, Sh 17 | Op 18, EPS 18, FCF 2, Pre 1, Debt 18, Cash 7, Sh 1, STI 18 |
| [HSBC](https://www.sec.gov/Archives/edgar/data/1089113/000108911326000010/hsbc-20251231.htm) | 11 | 0 | 11 · 2015-12-31 → 2025-12-31 | Annual | USD | 5 ordinary / ADS | Op 11, FCF 11, Tax 11, Pre 11, Cash 11, Sh 9 | Rev 11, EPS 11, Debt 11, Sh 2, STI 11 |
| [IBN](https://www.sec.gov/Archives/edgar/data/1103838/000095010326010820/dp249803_20f.htm) | 18 | 0 | 18 · 2009-03-31 → 2026-03-31 | Annual | INR | 2 equity / ADS\* | Rev 18, EPS 9, FCF 13, Debt 2, Cash 12, Sh 1 | Op 18, EPS 9, FCF 5, Tax 18, Pre 18, Debt 16, Cash 6, Sh 17, STI 18 |
| [ING](https://www.sec.gov/Archives/edgar/data/1039765/000162828026011979/ing-20251231.htm) | 11 | 0 | 11 · 2015-12-31 → 2025-12-31 | Annual | EUR | 1 ordinary / ADS | Rev 11, Op 8, FCF 11, Tax 11, Pre 11, Debt 1, Cash 11, Sh 11 | Op 3, EPS 11, Debt 10, STI 11 |
| [ITUB](https://www.sec.gov/Archives/edgar/data/1132597/000113259726000132/itub-20251231.htm) | 14 | 0 | 14 · 2007-12-31 → 2024-12-31 | Annual | BRL | 1 preferred / ADS | Rev 8, FCF 14, Tax 14, Pre 3, Debt 4, Cash 14, Sh 12 | Rev 6, Op 14, EPS 14, Pre 11, Debt 10, Sh 2, STI 14 |
| [LYG](https://www.sec.gov/Archives/edgar/data/1160106/000116010626000010/lyg-20251231_d2.htm) | 11 | 0 | 11 · 2015-12-31 → 2025-12-31 | Annual | GBP | 4 ordinary / ADS | Rev 11, FCF 11, Tax 11, Pre 11, Cash 11, Sh 5 | Op 11, EPS 11, Debt 11, Sh 6, STI 11 |
| [MFC](https://www.sec.gov/Archives/edgar/data/1086888/000108688826000003/mfc-20251231_d2.htm) | 10 | 0 | 10 · 2016-12-31 → 2025-12-31 | Annual | CAD | Direct share | Rev 10, Tax 10, Pre 10, Debt 2, Cash 10 | Op 10, EPS 10, FCF 10, Debt 8, Sh 10, STI 10 |
| [MFG](https://www.sec.gov/Archives/edgar/data/1335730/000119312526283791/d119090d20f.htm) | 19 | 0 | 19 · 2008-03-31 → 2026-03-31 | Annual | JPY | 2 ordinary / ADS | Rev 18, FCF 16, Tax 19, Pre 19, Cash 5, Sh 17 | Rev 1, Op 19, EPS 19, FCF 3, Debt 19, Cash 14, Sh 2, STI 19 |
| [MUFG](https://www.sec.gov/Archives/edgar/data/67088/000162828026047095/mufg-20260331.htm) | 19 | 0 | 19 · 2008-03-31 → 2026-03-31 | Annual | JPY | 1 ordinary / ADS | Rev 18, Op 16, FCF 19, Tax 19, Pre 19, Cash 5, Sh 17 | Rev 1, Op 3, EPS 19, Debt 19, Cash 14, Sh 2, STI 19 |
| [NBIS](https://www.sec.gov/Archives/edgar/data/1513845/000110465926052948/nbis-20251231x20f.htm) | 0 | 0 | 8 · 2024-12-31 → 2026-09-30 | Sparse dated rows | USD | Direct share | — | EPS 8, Debt 1, Sh 3, STI 8 |
| [NGG](https://www.sec.gov/Archives/edgar/data/1004315/000100431526000006/nggtf-20260331.htm) | 10 | 0 | 10 · 2016-03-31 → 2025-03-31 | Annual | GBP | 5 ordinary / ADS | Rev 10, Op 10, Tax 10, Pre 10, Debt 10, Cash 10, Sh 8 | EPS 10, FCF 10, Sh 2, STI 10 |
| [NTES](https://www.sec.gov/Archives/edgar/data/1110646/000110465926043468/ntes-20251231x20f.htm) | 18 | 0 | 18 · 2008-12-31 → 2025-12-31 | Annual | CNY | 5 ordinary / ADS | Rev 17, Op 18, FCF 14, Tax 18, Pre 18, Cash 18, Sh 17, STI 15 | Rev 1, EPS 18, FCF 4, Debt 18, Sh 1, STI 3 |
| [NVO](https://www.sec.gov/Archives/edgar/data/353278/000035327826000012/nvo-20251231.htm) | 11 | 0 | 11 · 2015-12-31 → 2025-12-31 | Annual | DKK | 1 Class B / ADS | Rev 11, Op 11, FCF 11, Tax 11, Pre 11, Debt 8, Cash 11, Sh 7 | EPS 11, Debt 3, Sh 4, STI 11 |
| [NVS](https://www.sec.gov/Archives/edgar/data/1114448/000111444826000004/nvs-20251231.htm) | 7 | 2 | 18 · 2017-06-30 → 2026-09-30 | Quarterly | USD | 1 ordinary / ADS | Op 7, FCF 6, Tax 9, Pre 7, Cash 9, Sh 2 | Rev 7, EPS 7, FCF 1, Tax 9, Debt 18, Cash 9, Sh 16, STI 18 |
| [PBR](https://www.sec.gov/Archives/edgar/data/1119639/000129281426002168/pbrform20f_2025.htm) | 0 | 0 | 20 · 2009-03-31 → 2025-06-30 | Sparse dated rows | USD | 2 common / ADS | — | Rev 8, Op 8, EPS 17, FCF 9, Tax 11, Pre 8, Debt 10, Cash 17, Sh 17, STI 18 |
| [PBR.A](https://www.sec.gov/Archives/edgar/data/1119639/000129281426002168/pbrform20f_2025.htm) | 0 | 0 | 20 · 2009-03-31 → 2025-06-30 | Sparse dated rows | USD | 2 preferred / ADS | — | Rev 8, Op 8, EPS 17, FCF 9, Tax 11, Pre 8, Debt 10, Cash 17, Sh 17, STI 18 |
| [PDD](https://www.sec.gov/Archives/edgar/data/1737806/000110465926050727/pdd-20251231x20f.htm) | 0 | 0 | 34 · 2018-06-30 → 2026-09-30 | Quarterly dates | USD | 4 Class A / ADS | — | Rev 2, Op 2, EPS 34, FCF 34, Tax 2, Pre 2 |
| PSH | 0 | 0 | — | — | — | Direct share | — | — |
| [RACE](https://www.sec.gov/Archives/edgar/data/1648416/000164841626000024/race-20251231.htm) | 11 | 0 | 11 · 2015-12-31 → 2025-12-31 | Annual | EUR | Direct share\* | Rev 11, Op 11, EPS 11, FCF 11, Tax 11, Pre 11, Debt 10, Cash 11, Sh 6 | Debt 1, Sh 5, STI 11 |
| [RELX](https://www.sec.gov/Archives/edgar/data/929869/000110465926017277/relx-20251231x20f.htm) | 11 | 0 | 11 · 2015-12-31 → 2025-12-31 | Annual | GBP | 1 ordinary / ADS | Rev 7, Op 11, FCF 11, Tax 11, Pre 11, Debt 10, Cash 11, Sh 9 | Rev 4, EPS 11, Debt 1, Sh 2, STI 11 |
| [RIO](https://www.sec.gov/Archives/edgar/data/863064/000162828026009531/rio-20251231.htm) | 11 | 0 | 11 · 2015-12-31 → 2025-12-31 | Annual | USD | 1 Rio Tinto plc ordinary / ADS | Rev 11, Op 11, Tax 11, Pre 11, Debt 10, Cash 10, Sh 9 | EPS 11, FCF 11, Debt 1, Cash 1, Sh 2, STI 11 |
| [RY](https://www.sec.gov/Archives/edgar/data/1000275/000119312526485878/d103274d40f.htm) | 0 | 25 | 35 · 2018-01-31 → 2026-07-31 | Quarterly | CAD | Direct share | Tax 25, Pre 25, Cash 25 | Op 35, EPS 7, FCF 35, Tax 10, Pre 10, Debt 35, Cash 10, Sh 35, STI 35 |
| [SAN](https://www.sec.gov/Archives/edgar/data/891478/000089147826000030/san-20251231.htm) | 11 | 0 | 11 · 2015-12-31 → 2025-12-31 | Annual | EUR | 1 ordinary / ADS | Rev 3, Op 6, FCF 11, Tax 11, Pre 11, Cash 11, Sh 11 | Rev 8, Op 5, EPS 11, Debt 11, STI 11 |
| [SAP](https://www.sec.gov/Archives/edgar/data/1000184/000110465926020058/sap-20251231x20f.htm) | 11 | 0 | 11 · 2015-12-31 → 2025-12-31 | Annual | EUR | 1 ordinary / ADS | Rev 11, Op 11, Tax 11, Pre 11, Debt 9, Cash 11, Sh 8 | EPS 11, FCF 11, Debt 2, Sh 3, STI 11 |
| [SHEL](https://www.sec.gov/Archives/edgar/data/1306965/000162828026017024/shel-20251231.htm) | 17 | 2 | 24 · 2017-06-30 → 2026-09-30 | Quarterly | USD | 2 ordinary / ADS | Rev 15, Tax 17, Pre 15, Debt 8, Cash 19 | Rev 2, Op 24, EPS 17, FCF 17, Tax 7, Pre 2, Debt 16, Cash 5, Sh 24, STI 24 |
| [SKHY](https://www.sec.gov/Archives/edgar/data/2120882/000119312526299071/d28812d8a12b.htm) | 5 | 0 | 5 · 2025-06-30 → 2026-09-30 | Quarterly | KRW | ⅒ common / ADS\* | Rev 5, Op 5, EPS 4, Tax 5, Pre 5 | EPS 1, FCF 5, Debt 5, Cash 5, Sh 5, STI 5 |
| [SMFG](https://www.sec.gov/Archives/edgar/data/1022837/000119312526283871/d118844d20f.htm) | 10 | 0 | 10 · 2016-03-31 → 2025-03-31 | Annual | JPY | ⅗ ordinary / ADS | FCF 4, Tax 10, Pre 10, Debt 9, Cash 10, Sh 8 | Rev 10, Op 10, EPS 10, FCF 6, Debt 1, Sh 2, STI 10 |
| [SNY](https://www.sec.gov/Archives/edgar/data/1121404/000162828026008403/sny-20251231.htm) | 11 | 0 | 11 · 2015-12-31 → 2025-12-31 | Annual | EUR | ½ ordinary / ADS | Op 11, Tax 11, Debt 11, Cash 11, Sh 9 | Rev 11, EPS 11, FCF 11, Pre 11, Sh 2, STI 11 |
| [SONY](https://www.sec.gov/Archives/edgar/data/313838/000119312526274893/d28719d20f.htm) | 18 | 0 | 18 · 2008-03-31 → 2025-03-31 | Annual | JPY | 1 common / ADS | Rev 18, Op 18, FCF 14, Tax 18, Pre 16, Debt 5, Cash 18, Sh 15 | EPS 18, FCF 4, Pre 2, Debt 13, Sh 3, STI 18 |
| [SPOT](https://www.sec.gov/Archives/edgar/data/1639920/000162828026006874/ck0001639920-20251231.htm) | 10 | 0 | 10 · 2016-12-31 → 2025-12-31 | Annual | EUR | Direct share\* | Rev 10, Op 10, EPS 10, FCF 10, Tax 10, Pre 10, Cash 10, Sh 8 | Debt 10, Sh 2, STI 10 |
| [SU](https://www.sec.gov/Archives/edgar/data/311337/000110465926020411/su-20251231x40f.htm) | 10 | 0 | 10 · 2016-12-31 → 2025-12-31 | Annual | CAD | Direct share | Rev 2, Tax 10, Pre 10, Debt 10, Cash 10, Sh 9 | Rev 8, Op 10, EPS 10, FCF 10, Sh 1, STI 10 |
| [TAK](https://www.sec.gov/Archives/edgar/data/1395064/000139506426000177/tak-20260331.htm) | 9 | 0 | 9 · 2017-03-31 → 2025-03-31 | Annual | JPY | ½ common / ADS | Rev 9, Op 9, FCF 9, Tax 9, Pre 9, Debt 8, Cash 9, Sh 9 | EPS 9, Debt 1, STI 9 |
| [TD](https://www.sec.gov/Archives/edgar/data/947263/000094726326000100/40f20261031.htm) | 0 | 25 | 34 · 2018-01-31 → 2026-07-31 | Quarterly | CAD | Direct share | Tax 25, Cash 25 | Op 34, EPS 6, FCF 34, Tax 9, Pre 34, Debt 34, Cash 9, Sh 34, STI 34 |
| [TM](https://www.sec.gov/Archives/edgar/data/1094517/000119312526264811/d101983d20f.htm) | 18 | 0 | 18 · 2008-03-31 → 2025-03-31 | Annual | JPY | 10 ordinary / ADS | Rev 18, Op 18, FCF 13, Tax 18, Pre 18, Debt 6, Cash 18, Sh 16 | EPS 18, FCF 5, Debt 12, Sh 2, STI 18 |
| [TRI](https://www.sec.gov/Archives/edgar/data/1075124/000119312526094222/tri-20251231.htm) | 0 | 9 | 9 · 2017-06-30 → 2025-06-30 | Quarterly | USD | Direct share | FCF 9 | EPS 1, Pre 9, Debt 8, Sh 8, STI 9 |
| [TSM](https://www.sec.gov/Archives/edgar/data/1046179/000162828026025362/tsm-20251231.htm) | 0 | 0 | 61 · 2011-09-30 → 2026-09-30 | Quarterly dates | TWD | 5 common / ADS | — | Tax 46, Debt 21, Cash 21, Sh 21, STI 21 |
| [TTE](https://www.sec.gov/Archives/edgar/data/879764/000110465926035876/tot-20251231x20f.htm) | 11 | 0 | 11 · 2015-12-31 → 2025-12-31 | Annual | USD | Direct (former 1:1 ADS) | Rev 3, Op 8, Tax 11, Cash 11, Sh 9 | Rev 8, Op 3, EPS 11, FCF 11, Pre 11, Debt 11, Sh 2, STI 11 |
| [UBS](https://www.sec.gov/Archives/edgar/data/1610520/000161052026000023/ubs-20251231.htm) | 10 | 0 | 10 · 2016-12-31 → 2025-12-31 | Annual | USD | Direct share | Rev 6, Tax 10, Pre 10, Cash 10, Sh 10 | Rev 4, Op 10, EPS 10, FCF 10, Debt 10, STI 10 |
| [UL](https://www.sec.gov/Archives/edgar/data/217410/000021741026000007/ul-20251231.htm) | 0 | 3 | 4 · 2022-06-30 → 2025-06-30 | June-ending only | EUR | 1 ordinary / ADS | Sh 3 | Op 4, EPS 4, FCF 4, Tax 4, Pre 4, Debt 4, Sh 1, STI 4 |

## Quarantine and remaining work

| Ticker(s) | Reason |
| --- | --- |
| ASML | EDGAR EUR / stored USD |
| CCEP | EDGAR EUR / stored USD |
| FER | EDGAR EUR / stored USD |
| PBR | Native BRL / stored USD |
| PBR.A | Native BRL / stored USD |
| PDD | Native CNY / stored USD |
| NBIS | Predecessor RUB and business scope change |
| PSH | Standalone SEC issuer history unverified |
| AZN | No additional compatible exact quarters in XBRL pass |
| BP | No additional compatible exact quarters in XBRL pass |
| TSM | No additional compatible exact quarters in XBRL pass |
| CM | No new compatible unpopulated XBRL fields |
| IBN | Older four years revenue only; EPS begins FY2018 |
| SKHY | Five reported quarters; missing Q4 2025 |
| BN | Post-2022 comparable consolidated periods only |
| UL | June-ending revenue observations; balance-sheet share counts only |

- The first pass covered SEC Company Facts and included targeted Form 20-F and Form 6-K statement checks. A full historical exhibit-by-exhibit pass remains for the other issuers. Older exhibits, separately tagged interim statements and cash-flow comparatives can extend the coverage above.
- Newly populated annual series use annual observations even where an issuer also issues interim results. The existing database key is ticker and period-end date. An annual figure and a standalone Q4 figure can share that date. The load kept out overlapping durations and left missing interim periods open. No semiannual-only series was newly imported.
- Blank EPS generally needs verification of the original share class, split history or existing per-ADS basis. Blank FCF lacks a verified matching-period operating cash flow and capex pair. Blank balance-sheet metrics lack a comparable exact-date disclosure in the facts selected. A missing tag does not establish that a number was absent from the filing.
- IBN uses audited consolidated total income as the bank revenue measure. Older filings changed the order of the year columns. FY2009–FY2012 revenue was matched to the individual fiscal-year headings. The earliest EPS loaded is FY2018 on the post-bonus basis and multiplied by two ordinary shares per ADS. Older EPS remains open. [FY2018 Form 20-F](https://www.sec.gov/Archives/edgar/data/1103838/000095010318009134/dp92171_20f.htm) · [FY2026 Form 20-F](https://www.sec.gov/Archives/edgar/data/1103838/000095010326010820/dp249803_20f.htm) · [ADS terms](https://www.sec.gov/Archives/edgar/data/1103838/000095010326010820/dp249803_ex0208.htm)
- SKHY data includes reported quarterly revenue, operating income, pretax income and tax. Four quarters also have diluted EPS. The standalone March 2026 release gives the inputs to verify quarterly tax, while a diluted EPS value on the same basis was not loaded for that quarter. [March 2026 comparative](https://www.sec.gov/Archives/edgar/data/2120882/000119312526321989/d115239d6k.htm) · [June Form 6-K](https://www.sec.gov/Archives/edgar/data/2120882/000119312526354777/d147827d6k.htm) · [September Form 6-K](https://www.sec.gov/Archives/edgar/data/2120882/000119312526461909/d166755d6k.htm)
- PSH is the London-listed investment company. Filings by Pershing Square Inc. relate to a separate entity and were excluded. [Pershing Square Inc. SEC filing](https://www.sec.gov/Archives/edgar/data/2026053/000119312526349628/ps-20260630.htm)
