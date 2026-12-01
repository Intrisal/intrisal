# Intrisal Supabase — per-ticker coverage

> **Auto-generated — do not edit by hand.** Regenerate with `python3 db_state.py` in `~/workspace/intrisal-data-backfill/` (repo copy: `python3 scripts/db_state.py` from the repo root). DB_STATE.md is the summary; this file is the per-ticker detail.

> Generated: **2026-12-01 10:38 EST** (America/Toronto). The database is the source of truth; this file is a snapshot. `unverified` means the cell could not be read at generation time — it was left blank rather than filled from memory.

**371 Complete · 434 Gaps · 84 Thin** — 889 tickers total.

Status rules: **Thin** = major hole (no operating-income tag, no fundamentals, no prices, or fundamentals starting years after the price history). **Gaps** = data present with identified holes (debt/cash/shares/STI gaps, window-span or price gaps, EPS gaps, revenue ending early, sparse or stale prices). **Complete** = nothing missing beyond what the ticker's own history explains — an IPO from 2023 can't have 40 quarters, and that is not a gap. ETFs are judged on price coverage alone (fundamentals, EV/NOPAT and adj. EPS are N/A by design). EV/NOPAT counts quarters with a computable positive multiple under the site's skip logic; quarters with negative TTM operating income are ignored entirely, never flagged. EV/NOPAT latest is the multiple at the latest computable quarter-end (close on/before quarter-end × shares + debt − cash − STI, over TTM NOPAT); Adj. EPS latest is the latest adjusted TTM diluted EPS, in the reporting currency. Both show — when no computable/latest value exists. GitHub tables don't sort, so this table is pre-sorted Thin → Gaps → Complete, then A–Z; use DB_TICKERS.csv to sort or filter by any column.

| Ticker | Name | Type | Price history | Fundamentals | EV/NOPAT | EV/NOPAT latest | Adj. EPS | Adj. EPS latest | KPI | Filings | Missing data | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| AEM | Agnico Eagle Mines Limited | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| ALL | ALLSTATE CORP | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | N/A | N/A | 48/51 | 44.03 | — | 40 filings · 2017-02-17 → 2026-11-04 | no OI tag | Thin |
| AMCR | Amcor plc | Stock | 2012-05-15 → 2026-11-25 · 3,655 | 38 qtrs · 2017-09-30 → 2026-09-30 | 28/34 | 22.3× | 28/31 | 2.33 | — | 31 filings · 2019-05-09 → 2026-11-05 | fundamentals start 2018; window span ×3 | Thin |
| AMX | América Móvil, S.A.B. de C.V. | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| APA | APA CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 27 qtrs · 2020-03-31 → 2026-09-30 | 23/27 | 5.0× | 20/23 | 6.16 | — | 23 filings · 2021-05-07 → 2026-11-05 | revenue ends 2021; fundamentals start 2020 | Thin |
| APO | APOLLO GLOBAL MANAGEMENT, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 23 qtrs · 2021-03-31 → 2026-09-30 | 16/23 | 24.5× | 16/19 | -1.81 | — | 19 filings · 2022-05-10 → 2026-11-05 | fundamentals start 2021 | Thin |
| ARE | ALEXANDRIA REAL ESTATE EQUITIES, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | N/A | N/A | 34/51 | -9.11 | — | 40 filings · 2017-01-31 → 2026-10-26 | no OI tag | Thin |
| ASTS | AST SpaceMobile, Inc. | Stock | — | 28 qtrs · 2019-09-30 → 2026-09-30 | 0/28 | — | N/A | N/A | — | 29 filings · 2019-11-08 → 2026-11-09 | no prices; fundamentals gaps ×1; no adj. EPS | Thin |
| BABA | Alibaba Group Holding Limited | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| BAM | BROOKFIELD ASSET MANAGEMENT LTD. | Stock | 2022-12-01 → 2026-11-27 · 1,001 | 11 qtrs · 2024-03-31 → 2026-09-30 | N/A | N/A | N/A | N/A | — | 84 filings · 2022-11-23 → 2026-11-09 | no OI tag; no adj. EPS | Thin |
| BBVA | Banco Bilbao Vizcaya Argentaria, S.A. | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| BCS | Barclays PLC | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| BG | BUNGE GLOBAL SA | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 19 qtrs · 2022-03-31 → 2026-09-30 | 12/15 | 19.9× | 10/12 | 5.95 | — | 12 filings · 2024-02-22 → 2026-10-29 | fundamentals start 2023 | Thin |
| BHP | BHP Group Limited | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| BLK | BlackRock, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 13 qtrs · 2023-09-30 → 2026-09-30 | 8/12 | 23.0× | 5/9 | 43.87 | — | 9 filings · 2024-11-06 → 2026-11-04 | fundamentals gaps ×1; fundamentals start 2023; window span ×1 | Thin |
| BMO | BANK OF MONTREAL /CAN/ | Stock | 2016-11-28 → 2026-11-27 · 2,514 | 35 qtrs · 2018-01-31 → 2026-07-31 | N/A | N/A | N/A | N/A | — | 432 filings · 2016-12-06 → 2026-10-20 | no OI tag; no adj. EPS | Thin |
| BN | BROOKFIELD CORPORATION | Stock | 2016-11-28 → 2026-11-27 · 2,514 | 9 qtrs · 2017-06-30 → 2025-06-30 | N/A | N/A | N/A | N/A | — | 402 filings · 2016-12-02 → 2026-11-16 | no OI tag; no adj. EPS | Thin |
| BNS | BANK OF NOVA SCOTIA | Stock | 2016-11-28 → 2026-11-27 · 2,514 | 35 qtrs · 2018-01-31 → 2026-07-31 | N/A | N/A | N/A | N/A | — | 432 filings · 2016-12-05 → 2026-10-21 | no OI tag; no adj. EPS | Thin |
| BTI | British American Tobacco p.l.c. | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| BUD | Anheuser-Busch InBev SA/NV | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| CI | The Cigna Group | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 39 qtrs · 2017-03-31 → 2026-09-30 | 32/35 | 12.3× | 30/32 | 22.66 | — | 32 filings · 2019-02-28 → 2026-11-05 | fundamentals start 2018 | Thin |
| CNQ | Canadian Natural Resources Limited | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| CPT | CAMDEN PROPERTY TRUST | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | N/A | N/A | 48/51 | 10.73 | — | 40 filings · 2017-02-13 → 2026-11-06 | no OI tag | Thin |
| CRH | CRH PUBLIC LTD CO | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 15 qtrs · 2023-03-31 → 2026-09-30 | 12/15 | 17.9× | 9/12 | 5.31 | — | 658 filings · 2016-12-02 → 2026-10-29 | fundamentals start 2023 | Thin |
| CVNA | CARVANA CO. | Stock | 2017-04-28 → 2026-11-27 · 2,410 | 43 qtrs · 2016-03-31 → 2026-09-30 | 4/15 | 25.1× | 5/39 | 1.69 | — | 39 filings · 2017-06-06 → 2026-10-28 | fundamentals start 2023; shares missing ×7 | Thin |
| DD | DUPONT DE NEMOURS, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 43 qtrs · 2016-03-31 → 2026-09-30 | 9/39 | 34.1× | 33/37 | 2.23 | — | 37 filings · 2017-11-06 → 2026-11-03 | fundamentals gaps ×1; fundamentals start 2016; sti missing ×14; window span ×1 | Thin |
| DIS | WALT DISNEY CO/ | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 40 qtrs · 2016-12-31 → 2026-10-03 | 33/40 | 15.7× | 29/31 | 5.63 | — | 31 filings · 2019-05-08 → 2026-11-17 | fundamentals start 2016; debt missing ×3; shares missing ×1 | Thin |
| E | Eni S.p.A. | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| EVRG | Evergy, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 37 qtrs · 2017-03-31 → 2026-03-31 | 26/37 | 22.6× | 27/34 | 3.76 | — | 34 filings · 2018-08-08 → 2026-11-05 | fundamentals start 2017; debt missing ×7; shares missing ×1 | Thin |
| FERG | Ferguson Enterprises Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 15 qtrs · 2023-10-31 → 2026-09-30 | 5/14 | 20.1× | 3/9 | 9.88 | — | 9 filings · 2024-09-25 → 2026-11-09 | fundamentals start 2023; cash missing ×3; debt missing ×3; window span ×5 | Thin |
| FFH | Fairfax Financial Holdings Limited | Stock | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| GSK | GSK plc | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| HDB | HDFC Bank Limited | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| HSBC | HSBC Holdings plc | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| IBN | ICICI Bank Limited | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| ING | ING Groep N.V. | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| ITUB | Itaú Unibanco Holding S.A. | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| LYG | Lloyds Banking Group plc | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| MFC | Manulife Financial Corporation | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| MFG | Mizuho Financial Group, Inc. | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| MRVL | MARVELL TECHNOLOGY, INC | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 26 qtrs · 2020-05-02 → 2026-08-01 | 8/26 | 134.2× | 19/22 | 3.02 | — | 22 filings · 2021-06-09 → 2026-08-28 | fundamentals start 2020 | Thin |
| MUFG | Mitsubishi UFJ Financial Group, Inc. | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| NBIS | NEBIUS GROUP N.V. | Stock | 2016-11-28 → 2026-11-25 · 2,402 | 8 qtrs · 2024-12-31 → 2026-09-30 | 0/8 | — | 5/8 | -1.07 | — | 209 filings · 2017-02-16 → 2026-11-12 | fundamentals start 2024; 6-K derived | Thin |
| NGG | National Grid plc | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| NTES | NetEase, Inc. | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| NVO | Novo Nordisk A/S | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| NVS | Novartis AG | Stock | 2016-11-28 → 2026-11-27 · 2,514 | 11 qtrs · 2024-03-31 → 2026-09-30 | 0/11 | — | N/A | N/A | — | 197 filings · 2016-12-14 → 2026-11-19 | fundamentals start 2024; cash missing ×8; debt missing ×8; shares missing ×8; no adj. EPS | Thin |
| O | REALTY INCOME CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 0/25 | 56.5× | 23/51 | 1.45 | — | 40 filings · 2017-02-23 → 2026-11-03 | fundamentals gaps ×1; fundamentals start 2020; sti missing ×22; window span ×2 | Thin |
| PFG | PRINCIPAL FINANCIAL GROUP, INC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-06-30 → 2026-09-30 | N/A | N/A | 48/51 | 8.56 | — | 40 filings · 2017-02-08 → 2026-10-29 | no OI tag | Thin |
| PHM | PULTEGROUP, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | N/A | N/A | 48/51 | 9.36 | — | 40 filings · 2017-02-01 → 2026-10-22 | no OI tag | Thin |
| PSH | Pershing Square Holdings, Ltd. | Stock | 2017-03-10 → 2026-11-26 · 2,455 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| RACE | Ferrari N.V. | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| REG | REGENCY CENTERS CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 65 qtrs · 2010-03-31 → 2026-03-31 | 25/32 | 20.7× | 0/51 | — | — | 40 filings · 2017-02-27 → 2026-11-06 | fundamentals gaps ×5; fundamentals start 2017; shares missing ×1; window span ×3 | Thin |
| RELX | RELX PLC | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| RIO | Rio Tinto Group | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| RY | ROYAL BANK OF CANADA | Stock | 2016-11-28 → 2026-11-27 · 2,514 | 35 qtrs · 2018-01-31 → 2026-07-31 | N/A | N/A | N/A | N/A | — | 204 filings · 2017-01-11 → 2026-11-09 | no OI tag; no adj. EPS | Thin |
| SAN | Banco Santander, S.A. | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| SAP | SAP SE | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| SHEL | Shell plc | Stock | 2016-11-28 → 2026-11-27 · 2,514 | 7 qtrs · 2025-03-31 → 2026-09-30 | N/A | N/A | N/A | N/A | — | 559 filings · 2016-12-06 → 2026-11-16 | no OI tag; no adj. EPS | Thin |
| SHOP | Shopify Inc. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 21 qtrs · 2014-12-31 → 2026-09-30 | 5/11 | 175.8× | 5/8 | 1.65 | — | 154 filings · 2017-02-15 → 2026-11-03 | fundamentals start 2024; debt missing ×3 | Thin |
| SKHY | SK hynix Inc. | Stock | 2026-07-10 → 2026-11-27 · 99 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| SKYD | Skydance Corporation | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 8 qtrs · 2024-09-30 → 2026-09-30 | 0/7 | 22.2× | 0/7 | — | — | 7 filings · 2025-05-14 → 2026-11-09 | fundamentals start 2024; window span ×4 | Thin |
| SMFG | Sumitomo Mitsui Financial Group, Inc. | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| SNY | Sanofi | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| SOFI | SoFi Technologies, Inc. | Stock | — | 26 qtrs · 2020-06-30 → 2026-09-30 | 0/25 | — | N/A | N/A | — | 25 filings · 2020-11-23 → 2026-11-05 | no prices; fundamentals gaps ×1; price gaps ×9; no adj. EPS | Thin |
| SONY | Sony Group Corporation | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| SPOT | Spotify Technology S.A. | Stock | 2018-04-03 → 2026-11-27 · 2,177 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| STE | STERIS plc | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 37 qtrs · 2017-06-30 → 2026-09-30 | 31/34 | 25.2× | 27/31 | 7.93 | — | 31 filings · 2019-05-30 → 2026-11-05 | fundamentals start 2018 | Thin |
| SU | Suncor Energy Inc. | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| SW | Smurfit Westrock plc | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 13 qtrs · 2023-09-30 → 2026-09-30 | 8/12 | 38.0× | 5/11 | 0.89 | — | 11 filings · 2024-06-07 → 2026-11-04 | fundamentals gaps ×1; fundamentals start 2023; window span ×1 | Thin |
| TAK | Takeda Pharmaceutical Company Limited | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| TD | TORONTO DOMINION BANK | Stock | 2016-11-28 → 2026-11-27 · 2,514 | 34 qtrs · 2018-01-31 → 2026-07-31 | N/A | N/A | N/A | N/A | — | 350 filings · 2016-12-01 → 2026-11-02 | no OI tag; no adj. EPS | Thin |
| TE | T1 Energy Inc. | Stock | 2020-01-10 → 2026-11-27 · 1,730 | 15 qtrs · 2023-03-31 → 2026-09-30 | 0/15 | — | 9/12 | -1.38 | — | 12 filings · 2024-02-29 → 2026-11-12 | fundamentals start 2023 | Thin |
| TEST | Test | Stock | — | 3 qtrs · 2011-03-31 → 2017-03-31 | N/A | N/A | N/A | N/A | — | — | no prices; no OI tag; no adj. EPS | Thin |
| TKO | TKO GROUP HOLDINGS, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 17 qtrs · 2022-09-30 → 2026-09-30 | 11/16 | 16.2× | 9/13 | 3.72 | — | 13 filings · 2023-11-07 → 2026-11-04 | fundamentals gaps ×1; fundamentals start 2022; window span ×1 | Thin |
| TM | Toyota Motor Corporation | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| TPL | Texas Pacific Land Corporation | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 31 qtrs · 2019-03-31 → 2026-09-30 | 0/27 | — | 17/24 | 8.50 | — | 24 filings · 2021-02-25 → 2026-11-04 | fundamentals start 2020; debt missing ×24 | Thin |
| TTE | TotalEnergies SE | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| TXRH | Texas Roadhouse, Inc. | Stock | — | 70 qtrs · 2010-03-29 → 2026-09-29 | 0/40 | — | N/A | N/A | — | 40 filings · 2017-02-24 → 2026-11-06 | no prices; debt missing ×13; price gaps ×27; no adj. EPS | Thin |
| UBS | UBS Group AG | Stock | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — | no fundamentals | Thin |
| UL | UNILEVER PLC | Stock | 2016-11-28 → 2026-11-27 · 2,514 | 4 qtrs · 2022-06-30 → 2025-06-30 | N/A | N/A | N/A | N/A | — | 382 filings · 2016-12-13 → 2026-11-27 | no OI tag; no adj. EPS | Thin |
| VTRS | VIATRIS INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 33 qtrs · 2019-06-30 → 2026-09-30 | 2/27 | 256.7× | 21/28 | -0.57 | — | 28 filings · 2020-05-07 → 2026-11-05 | fundamentals start 2020; shares missing ×1; sti missing ×8 | Thin |
| VYLR | Vylor Inc. | Stock | 2026-10-01 → 2026-11-25 · 40 | 3 qtrs · 2025-09-30 → 2026-09-30 | N/A | N/A | 0/1 | — | — | 1 filings · 2026-11-12 → 2026-11-12 | no OI tag | Thin |
| ZM | Zoom Communications, Inc. | Stock | — | 35 qtrs · 2018-04-30 → 2026-10-31 | 0/35 | — | N/A | N/A | — | 31 filings · 2019-06-07 → 2026-11-24 | no prices; debt missing ×28; sti missing ×18; price gaps ×2; no adj. EPS | Thin |
| A | AGILENT TECHNOLOGIES, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-07-31 → 2026-07-31 | 8/40 | 28.9× | 48/51 | 5.12 | — | 40 filings · 2016-12-20 → 2026-09-01 | fundamentals gaps ×1; sti missing ×32 | Gaps |
| AAPL | Apple Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-28 → 2026-09-26 | 40/40 | 37.9× | 49/51 | 8.98 | 6 metrics · 291 rows · 2014-03-29 → 2026-09-26 | 40 filings · 2017-02-01 → 2026-11-03 | fundamentals gaps ×1 | Gaps |
| ABBV | AbbVie Inc. | Stock | 2013-01-02 → 2026-11-25 · 3,497 | 59 qtrs · 2012-03-31 → 2026-09-30 | 36/40 | 30.6× | 48/51 | 5.81 | — | 40 filings · 2017-02-17 → 2026-11-03 | sti missing ×4 | Gaps |
| ABT | ABBOTT LABORATORIES | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 75 qtrs · 2008-03-31 → 2026-09-30 | 40/40 | 41.6× | 48/51 | 2.68 | — | 40 filings · 2017-02-17 → 2026-11-04 | fundamentals gaps ×1 | Gaps |
| ACGL | ARCH CAPITAL GROUP LTD. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 25/40 | 7.9× | 48/51 | 12.21 | — | 40 filings · 2017-03-01 → 2026-11-04 | fundamentals gaps ×1; price gaps ×15 | Gaps |
| ADBE | ADOBE INC. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 74 qtrs · 2008-05-30 → 2026-08-28 | 40/40 | 15.5× | 48/51 | 17.91 | — | 40 filings · 2017-01-20 → 2026-09-22 | fundamentals gaps ×1 | Gaps |
| ADI | Analog Devices, Inc. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 75 qtrs · 2008-08-02 → 2026-10-31 | 14/40 | 40.3× | 41/52 | 10.21 | — | 40 filings · 2017-02-15 → 2026-11-24 | debt missing ×2; sti missing ×24 | Gaps |
| ADM | Archer-Daniels-Midland Co | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-09-30 → 2026-09-30 | 18/40 | 15.2× | 48/51 | 5.14 | — | 40 filings · 2017-02-17 → 2026-11-03 | sti missing ×22 | Gaps |
| ADP | AUTOMATIC DATA PROCESSING, INC. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 73 qtrs · 2008-09-30 → 2026-09-30 | 40/40 | 21.2× | 47/51 | 11.28 | — | 40 filings · 2017-02-01 → 2026-10-30 | fundamentals gaps ×2 | Gaps |
| AEE | AMEREN CORP | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-06-30 → 2026-06-30 | 40/40 | 26.8× | 26/51 | 5.68 | — | 40 filings · 2017-02-28 → 2026-11-06 | fundamentals gaps ×1 | Gaps |
| AEP | American Electric Power Company, Inc. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 72 qtrs · 2008-06-30 → 2026-03-31 | 40/40 | 22.9× | 46/51 | 6.76 | — | 40 filings · 2017-02-28 → 2026-10-28 | fundamentals gaps ×1 | Gaps |
| AES | THE AES CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 0/40 | — | 48/51 | 2.49 | — | 40 filings · 2017-02-27 → 2026-11-03 | fundamentals gaps ×1; debt missing ×39; sti missing ×2 | Gaps |
| AFL | Aflac Incorporated | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 15.7× | 48/51 | 6.80 | — | 40 filings · 2017-02-24 → 2026-11-05 | fundamentals gaps ×1 | Gaps |
| AIG | American International Group, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 13/40 | 15.8× | 48/51 | 6.25 | — | 40 filings · 2017-02-23 → 2026-11-04 | debt missing ×11; sti missing ×19 | Gaps |
| AIZ | Assurant, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 2/40 | 11.5× | 48/51 | 21.34 | — | 40 filings · 2017-02-14 → 2026-11-05 | fundamentals gaps ×1; sti missing ×38 | Gaps |
| AJG | ARTHUR J. GALLAGHER & CO. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 40/40 | 31.5× | 48/51 | 6.54 | — | 40 filings · 2017-02-13 → 2026-11-05 | fundamentals gaps ×1 | Gaps |
| AKAM | Akamai Technologies, Inc | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 57.9× | 48/51 | 2.57 | — | 40 filings · 2017-02-28 → 2026-11-06 | fundamentals gaps ×3 | Gaps |
| ALAB | Astera Labs, Inc. | Stock | 2024-03-20 → 2026-11-25 · 675 | 15 qtrs · 2023-03-31 → 2026-09-30 | 0/15 | — | 8/11 | 2.51 | — | 11 filings · 2024-05-08 → 2026-11-04 | debt missing ×6 | Gaps |
| ALB | ALBEMARLE CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 69 qtrs · 2009-06-30 → 2026-09-30 | 31/40 | 31.2× | 48/51 | 4.13 | — | 40 filings · 2017-02-28 → 2026-11-04 | fundamentals gaps ×1 | Gaps |
| ALGN | ALIGN TECHNOLOGY, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 71 qtrs · 2009-06-30 → 2026-09-30 | 0/40 | — | 48/51 | 6.86 | — | 40 filings · 2017-02-28 → 2026-11-04 | fundamentals gaps ×1; debt missing ×40; sti missing ×10 | Gaps |
| ALNY | ALNYLAM PHARMACEUTICALS, INC. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 69 qtrs · 2009-06-30 → 2026-09-30 | 3/39 | 28.6× | 14/51 | 2.35 | — | 40 filings · 2017-02-15 → 2026-10-29 | fundamentals gaps ×2; window span ×2 | Gaps |
| AMAT | APPLIED MATERIALS INC /DE | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 73 qtrs · 2008-07-27 → 2026-07-26 | 40/40 | 53.7× | 36/51 | 11.58 | — | 40 filings · 2016-12-15 → 2026-08-20 | fundamentals gaps ×1 | Gaps |
| AMD | ADVANCED MICRO DEVICES INC | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 70 qtrs · 2009-06-27 → 2026-09-26 | 33/40 | 133.8× | 48/51 | 4.60 | 6 metrics · 148 rows · 2014-03-29 → 2026-09-26 | 40 filings · 2017-02-21 → 2026-11-04 | fundamentals gaps ×1; sti missing ×2 | Gaps |
| AME | AMETEK INC/ | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 75 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 35.8× | 48/51 | 7.09 | — | 40 filings · 2017-02-23 → 2026-11-03 | fundamentals gaps ×1 | Gaps |
| AMGN | Amgen Inc. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 74 qtrs · 2008-06-30 → 2026-09-30 | 29/40 | 25.1× | 48/51 | 17.24 | — | 40 filings · 2017-02-14 → 2026-11-04 | fundamentals gaps ×1; sti missing ×11 | Gaps |
| AMP | AMERIPRISE FINANCIAL, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 2/39 | — | 48/51 | 44.37 | — | 40 filings · 2017-02-23 → 2026-10-30 | fundamentals gaps ×26; cash missing ×3; debt missing ×37; window span ×3 | Gaps |
| AMT | AMERICAN TOWER CORP /MA/ | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 10/40 | 27.3× | 48/51 | 6.67 | 4 metrics · 81 rows · 2020-03-31 → 2026-09-30 | 40 filings · 2017-02-27 → 2026-10-27 | fundamentals gaps ×1; sti missing ×30 | Gaps |
| AMZN | AMAZON.COM, INC. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 34.1× | 48/51 | 7.73 | 6 metrics · 307 rows · 2011-03-31 → 2026-09-30 | 40 filings · 2017-02-10 → 2026-10-30 | fundamentals gaps ×1 | Gaps |
| ANET | Arista Networks, Inc. | Stock | 2014-06-06 → 2026-11-25 · 3,138 | 54 qtrs · 2013-06-30 → 2026-09-30 | 0/40 | — | 45/50 | 3.71 | — | 40 filings · 2017-02-17 → 2026-11-04 | fundamentals gaps ×1; debt missing ×40 | Gaps |
| ANT | Anthropic, PBC | Stock | 2026-11-19 → 2026-11-27 · 6 | 7 qtrs · 2025-03-31 → 2026-09-30 | 0/7 | — | N/A | N/A | — | — | no adj. EPS | Gaps |
| AON | Aon plc | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 19.6× | 48/51 | 18.26 | — | 40 filings · 2017-02-23 → 2026-10-28 | fundamentals gaps ×1 | Gaps |
| APD | Air Products & Chemicals, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 75 qtrs · 2008-06-30 → 2026-09-30 | 34/40 | 3389.0× | 49/51 | 2.39 | — | 40 filings · 2017-01-27 → 2026-11-19 | fundamentals gaps ×1; sti missing ×3 | Gaps |
| APH | AMPHENOL CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 34.4× | 48/51 | 2.30 | — | 40 filings · 2017-02-17 → 2026-10-30 | fundamentals gaps ×1 | Gaps |
| APTV | APTIV PLC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 63 qtrs · 2011-03-31 → 2026-09-30 | 3/40 | 12.8× | 44/51 | 3.63 | — | 40 filings · 2017-02-06 → 2026-11-03 | sti missing ×37 | Gaps |
| ARES | ARES MANAGEMENT CORPORATION | Stock | 2014-05-02 → 2026-11-25 · 3,162 | 53 qtrs · 2013-06-30 → 2026-09-30 | 0/40 | — | N/A | N/A | — | 40 filings · 2017-02-27 → 2026-11-06 | fundamentals gaps ×1; cash missing ×5; debt missing ×39; shares missing ×8; no adj. EPS | Gaps |
| ARM | ARM HOLDINGS PLC /UK | Stock | 2023-09-14 → 2026-11-27 · 805 | 17 qtrs · 2022-09-30 → 2026-09-30 | 0/16 | — | N/A | N/A | — | 40 filings · 2023-11-08 → 2026-11-23 | fundamentals gaps ×1; debt missing ×13; window span ×2; no adj. EPS | Gaps |
| ATO | ATMOS ENERGY CORP | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 15/40 | 24.7× | 35/51 | 8.49 | — | 40 filings · 2017-02-07 → 2026-11-16 | fundamentals gaps ×1; sti missing ×25 | Gaps |
| AVGO | Broadcom Inc. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 39 qtrs · 2017-01-29 → 2026-08-02 | 35/39 | 46.8× | 32/34 | 7.84 | — | 34 filings · 2018-06-14 → 2026-09-10 | debt missing ×1 | Gaps |
| AVY | AVERY DENNISON CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-07-04 → 2026-09-30 | 2/40 | 22.9× | 48/51 | 9.25 | — | 40 filings · 2017-02-23 → 2026-11-03 | sti missing ×38 | Gaps |
| AWK | AMERICAN WATER WORKS COMPANY, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 40/40 | 27.0× | 48/51 | 5.77 | — | 40 filings · 2017-02-21 → 2026-10-28 | fundamentals gaps ×1 | Gaps |
| AXON | Axon Enterprise, Inc. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 66 qtrs · 2010-06-30 → 2026-09-30 | 5/40 | 524.0× | 48/51 | 3.11 | — | 40 filings · 2017-03-06 → 2026-11-06 | fundamentals gaps ×1; debt missing ×21 | Gaps |
| AXP | AMERICAN EXPRESS CO | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 27/40 | 21.2× | 39/51 | 17.75 | — | 40 filings · 2017-02-17 → 2026-10-23 | fundamentals gaps ×1; sti missing ×13 | Gaps |
| AZN | ASTRAZENECA PLC | Stock | 2016-11-28 → 2026-11-27 · 2,514 | 9 qtrs · 2017-06-30 → 2025-06-30 | 0/9 | — | N/A | N/A | — | 1078 filings · 2016-12-01 → 2026-11-25 | shares missing ×6; window span ×6; no adj. EPS | Gaps |
| BA | THE BOEING COMPANY | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 16/40 | 18.1× | 48/51 | 9.66 | — | 40 filings · 2017-02-08 → 2026-10-27 | fundamentals gaps ×1 | Gaps |
| BAC | BofA Finance LLC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | — | 48/51 | 4.19 | — | 40 filings · 2017-02-23 → 2026-10-30 | fundamentals gaps ×3 | Gaps |
| BAX | BAXTER INTERNATIONAL INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 28/40 | 2573.3× | 48/51 | -1.43 | — | 40 filings · 2017-02-23 → 2026-10-29 | fundamentals gaps ×1 | Gaps |
| BBY | Best Buy Co., Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 76 qtrs · 2008-08-30 → 2026-08-01 | 13/40 | 13.6× | 49/51 | 6.01 | — | 40 filings · 2016-12-02 → 2026-09-04 | sti missing ×27 | Gaps |
| BDX | BECTON DICKINSON & CO | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 36.2× | 46/51 | 4.08 | — | 40 filings · 2017-02-02 → 2026-11-24 | fundamentals gaps ×1 | Gaps |
| BE | BLOOM ENERGY CORPORATION | Stock | 2018-07-25 → 2026-11-25 · 2,097 | 40 qtrs · 2017-03-31 → 2026-09-30 | 0/39 | 145.3× | 17/34 | 101.54 | — | 34 filings · 2018-09-07 → 2026-10-22 | sti missing ×8 | Gaps |
| BEN | FRANKLIN TEMPLETON, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 21/40 | — | 46/51 | 1.97 | — | 40 filings · 2017-01-27 → 2026-11-09 | fundamentals gaps ×1; cash missing ×19 | Gaps |
| BIIB | BIOGEN INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 35/40 | 80.4× | 48/51 | 2.55 | — | 40 filings · 2017-02-02 → 2026-10-28 | fundamentals gaps ×1; sti missing ×5 | Gaps |
| BKNG | Booking Holdings Inc. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 71 qtrs · 2009-03-31 → 2026-09-30 | 28/40 | 17.5× | 48/51 | 9.46 | — | 40 filings · 2017-02-27 → 2026-11-03 | fundamentals gaps ×1; sti missing ×9 | Gaps |
| BKR | Baker Hughes Company | Stock | 2017-07-05 → 2026-11-25 · 2,363 | 43 qtrs · 2016-03-31 → 2026-09-30 | 17/39 | 23.5× | 8/37 | 2.64 | — | 38 filings · 2017-07-28 → 2026-10-28 | fundamentals gaps ×1; shares missing ×13; window span ×1 | Gaps |
| BMY | BRISTOL-MYERS SQUIBB COMPANY | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 32/40 | 17.2× | 48/51 | 4.52 | — | 40 filings · 2017-02-21 → 2026-10-29 | fundamentals gaps ×1 | Gaps |
| BNY | THE BANK OF NEW YORK MELLON CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 1/24 | 18.9× | 48/51 | 9.04 | — | 40 filings · 2017-02-28 → 2026-10-30 | fundamentals gaps ×1; debt missing ×16; window span ×2; price gaps ×4 | Gaps |
| BP | BP PLC | Stock | 2016-11-28 → 2026-11-27 · 2,514 | 9 qtrs · 2017-06-30 → 2025-06-30 | 0/9 | — | N/A | N/A | — | 529 filings · 2016-12-06 → 2026-12-01 | shares missing ×4; window span ×4; no adj. EPS | Gaps |
| BR | BROADRIDGE FINANCIAL SOLUTIONS, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 69 qtrs · 2009-09-30 → 2026-09-30 | 35/40 | 20.9× | 49/51 | 9.03 | — | 40 filings · 2017-02-08 → 2026-11-03 | fundamentals gaps ×8; sti missing ×5 | Gaps |
| BRK.A | BERKSHIRE HATHAWAY INC | Stock | 2016-11-28 → 2026-11-27 · 2,514 | 73 qtrs · 2008-09-30 → 2026-09-30 | 0/40 | — | 48/51 | 28697.95 | — | 40 filings · 2017-02-27 → 2026-11-09 | fundamentals gaps ×1; debt missing ×38; shares missing ×38 | Gaps |
| BRK.B | BERKSHIRE HATHAWAY INC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-09-30 → 2026-09-30 | 0/40 | — | 48/51 | 19.13 | — | — | fundamentals gaps ×1; debt missing ×38; shares missing ×38 | Gaps |
| BRO | BROWN & BROWN, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 33/40 | 21.7× | 48/51 | 3.12 | — | 40 filings · 2017-02-24 → 2026-10-26 | fundamentals gaps ×1; sti missing ×7 | Gaps |
| BSX | BOSTON SCIENTIFIC CORP | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 39/40 | 19.9× | 48/51 | 2.36 | — | 40 filings · 2017-02-23 → 2026-11-02 | fundamentals gaps ×1 | Gaps |
| BX | Blackstone Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 40/40 | 14.9× | 48/51 | 4.49 | — | 40 filings · 2017-02-24 → 2026-11-06 | fundamentals gaps ×1 | Gaps |
| BXP | BXP, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-06-30 → 2026-06-30 | 12/39 | 36.2× | 47/51 | 1.86 | — | 40 filings · 2017-02-28 → 2026-11-06 | fundamentals gaps ×1; window span ×2; price gaps ×24 | Gaps |
| C | Citigroup Inc | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 69 qtrs · 2008-09-30 → 2025-12-31 | 40/40 | 37.9× | 45/51 | 6.99 | — | 40 filings · 2017-02-24 → 2026-11-05 | fundamentals gaps ×1 | Gaps |
| CAH | Cardinal Health, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-09-30 → 2026-09-30 | 4/38 | 29.7× | 16/51 | 7.23 | — | 40 filings · 2017-02-07 → 2026-11-05 | fundamentals gaps ×2; sti missing ×26; window span ×1 | Gaps |
| CARR | CARRIER GLOBAL Corp | Stock | 2020-03-19 → 2026-11-25 · 1,682 | 31 qtrs · 2019-03-31 → 2026-09-30 | 26/31 | 42.8× | 24/27 | -2.21 | — | 27 filings · 2020-05-11 → 2026-10-29 | price gaps ×1 | Gaps |
| CASY | CASEY’S GENERAL STORES, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 69 qtrs · 2009-07-31 → 2026-07-31 | 14/33 | 37.9× | 49/51 | 20.76 | — | 40 filings · 2016-12-07 → 2026-09-08 | fundamentals gaps ×7; window span ×19 | Gaps |
| CAT | CATERPILLAR INC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 75 qtrs · 2008-06-30 → 2026-09-30 | 10/40 | 34.5× | 48/51 | 25.48 | — | 40 filings · 2017-02-15 → 2026-11-04 | fundamentals gaps ×1; debt missing ×30 | Gaps |
| CB | CHUBB LIMITED | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 12/40 | 11.9× | 48/51 | 28.53 | — | 40 filings · 2017-02-28 → 2026-10-28 | sti missing ×28 | Gaps |
| CBRE | CBRE GROUP, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 40/40 | 26.9× | 48/51 | 4.66 | — | 40 filings · 2017-03-01 → 2026-10-22 | fundamentals gaps ×1 | Gaps |
| CCEP | COCA-COLA EUROPACIFIC PARTNERS plc | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 40 qtrs · 2016-12-31 → 2026-10-02 | 0/24 | 6.8× | 24/26 | 5.18 | — | 499 filings · 2016-12-01 → 2026-11-30 | cash missing ×3; debt missing ×3; shares missing ×3; sti missing ×11; window span ×15; 6-K derived | Gaps |
| CCI | CROWN CASTLE INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 24.4× | 48/51 | 1.90 | — | 40 filings · 2017-02-22 → 2026-11-04 | fundamentals gaps ×1 | Gaps |
| CCL | Carnival Corp Ltd. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-08-31 → 2026-08-31 | 0/40 | 12.7× | 45/51 | 2.31 | — | 40 filings · 2017-01-30 → 2026-09-29 | fundamentals gaps ×1; sti missing ×27 | Gaps |
| CDNS | Cadence Design Systems, Inc. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 70 qtrs · 2009-07-04 → 2026-09-30 | 4/40 | 68.8× | 48/51 | 4.65 | — | 40 filings · 2017-02-10 → 2026-10-28 | debt missing ×35; sti missing ×28 | Gaps |
| CDW | CDW CORP | Stock | 2013-06-27 → 2026-11-25 · 3,375 | 66 qtrs · 2010-06-30 → 2026-09-30 | 7/40 | 16.9× | 48/51 | 8.56 | — | 40 filings · 2017-03-01 → 2026-11-04 | fundamentals gaps ×1; sti missing ×33 | Gaps |
| CF | CF INDUSTRIES HOLDINGS, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 39/40 | 6.4× | 48/51 | 14.14 | — | 40 filings · 2017-02-23 → 2026-11-05 | fundamentals gaps ×1 | Gaps |
| CFG | CITIZENS FINANCIAL GROUP INC/RI | Stock | 2014-09-24 → 2026-11-25 · 3,062 | 53 qtrs · 2013-09-30 → 2026-09-30 | 40/40 | 19.2× | 45/49 | 4.96 | — | 40 filings · 2017-02-24 → 2026-10-28 | fundamentals gaps ×1 | Gaps |
| CHD | CHURCH & DWIGHT CO., INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 76 qtrs · 2009-03-27 → 2026-09-30 | 39/40 | 27.2× | 48/51 | 3.25 | — | 40 filings · 2017-02-24 → 2026-10-30 | shares missing ×1 | Gaps |
| CHRW | C.H. Robinson Worldwide, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 26.1× | 48/51 | 5.57 | — | 40 filings · 2017-03-01 → 2026-10-30 | fundamentals gaps ×1 | Gaps |
| CIEN | Ciena Corp | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2009-07-31 → 2026-08-01 | 22/40 | 81.2× | 41/51 | 4.48 | — | 40 filings · 2016-12-21 → 2026-09-03 | debt missing ×18; sti missing ×3; window span ×5 | Gaps |
| CINF | CINCINNATI FINANCIAL CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 19/40 | 8.8× | 48/51 | 17.05 | — | 40 filings · 2017-02-24 → 2026-10-26 | fundamentals gaps ×1; sti missing ×18 | Gaps |
| CL | COLGATE-PALMOLIVE COMPANY | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 4/40 | 31.7× | 48/51 | 2.56 | — | 40 filings · 2017-02-23 → 2026-10-30 | fundamentals gaps ×1; sti missing ×36 | Gaps |
| CLX | THE CLOROX COMPANY | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 72 qtrs · 2008-09-30 → 2026-09-30 | 38/39 | 20.9× | 47/51 | 6.16 | — | 40 filings · 2017-02-03 → 2026-11-02 | fundamentals gaps ×2; window span ×1 | Gaps |
| CM | CANADIAN IMPERIAL BANK OF COMMERCE /CAN/ | Stock | 2016-11-28 → 2026-11-27 · 2,514 | 35 qtrs · 2018-01-31 → 2026-07-31 | 0/33 | — | N/A | N/A | — | 346 filings · 2016-12-01 → 2026-11-13 | debt missing ×30; shares missing ×22; no adj. EPS | Gaps |
| CMCSA | COMCAST CORPORATION | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 11.1× | 48/51 | 3.21 | — | 40 filings · 2017-02-03 → 2026-10-22 | fundamentals gaps ×1 | Gaps |
| CME | CME GROUP INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 27.1× | 48/51 | 12.19 | — | 40 filings · 2017-02-27 → 2026-10-23 | fundamentals gaps ×1 | Gaps |
| CMG | CHIPOTLE MEXICAN GRILL, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 7/40 | 31.9× | 48/51 | 1.07 | — | 40 filings · 2017-02-07 → 2026-10-29 | fundamentals gaps ×1; debt missing ×33 | Gaps |
| CMI | CUMMINS INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-29 → 2026-09-30 | 34/40 | 21.2× | 48/51 | 23.94 | — | 40 filings · 2017-02-13 → 2026-11-05 | fundamentals gaps ×1; sti missing ×6 | Gaps |
| CMS | CMS ENERGY CORP | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 69 qtrs · 2009-06-30 → 2026-06-30 | 40/40 | 32.5× | 47/51 | 3.33 | — | 40 filings · 2017-02-07 → 2026-10-27 | fundamentals gaps ×1 | Gaps |
| CNC | CENTENE CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 36/40 | 29.6× | 48/51 | 3.01 | — | 40 filings · 2017-02-21 → 2026-10-27 | fundamentals gaps ×1 | Gaps |
| CNI | CANADIAN NATIONAL RAILWAY CO | Stock | 2016-11-28 → 2026-11-27 · 2,514 | 6 qtrs · 2008-06-30 → 2009-12-31 | 0/4 | — | N/A | N/A | — | 235 filings · 2016-12-20 → 2026-10-30 | window span ×1; no adj. EPS | Gaps |
| CNP | CENTERPOINT ENERGY INC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 72 qtrs · 2008-06-30 → 2026-03-31 | 40/40 | 27.9× | 46/51 | 1.74 | — | 40 filings · 2017-02-28 → 2026-10-27 | fundamentals gaps ×1 | Gaps |
| COF | CAPITAL ONE FINANCIAL CORP | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 7/40 | 10.9× | 48/51 | 18.01 | — | 40 filings · 2017-02-23 → 2026-11-03 | fundamentals gaps ×3; sti missing ×31 | Gaps |
| COHR | Coherent Corp. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 69 qtrs · 2009-09-30 → 2026-09-30 | 4/40 | 62.5× | 49/51 | 4.83 | — | 40 filings · 2017-02-01 → 2026-11-04 | sti missing ×31 | Gaps |
| COIN | Coinbase Global, Inc. | Stock | 2021-04-14 → 2026-11-25 · 1,413 | 27 qtrs · 2020-03-31 → 2026-09-30 | 6/27 | 297.9× | 20/23 | -1.86 | — | 23 filings · 2021-05-14 → 2026-10-29 | debt missing ×2; sti missing ×11 | Gaps |
| COO | The Cooper Companies, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 69 qtrs · 2009-07-31 → 2026-07-31 | 40/40 | 29.7× | 48/51 | 2.92 | — | 40 filings · 2016-12-22 → 2026-09-09 | fundamentals gaps ×1 | Gaps |
| COP | ConocoPhillips | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 19/36 | 13.4× | 36/51 | 9.53 | — | 40 filings · 2017-02-21 → 2026-11-05 | fundamentals gaps ×7; sti missing ×10; window span ×3 | Gaps |
| COR | CENCORA, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 36/40 | 21.2× | 49/51 | 17.95 | — | 40 filings · 2017-01-31 → 2026-11-24 | fundamentals gaps ×1 | Gaps |
| CP | CANADIAN PACIFIC KANSAS CITY  LTD/CN | Stock | 2016-11-28 → 2026-11-27 · 2,514 | 53 qtrs · 2012-06-30 → 2026-09-30 | 6/40 | 22.6× | N/A | N/A | — | 40 filings · 2017-02-16 → 2026-10-29 | sti missing ×34; no adj. EPS | Gaps |
| CPRT | COPART, INC. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 70 qtrs · 2009-10-31 → 2026-07-31 | 32/40 | — | 49/51 | 1.55 | — | 39 filings · 2017-02-28 → 2026-09-29 | debt missing ×8 | Gaps |
| CRL | CHARLES RIVER LABORATORIES INTERNATIONAL, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 69 qtrs · 2009-06-27 → 2026-09-26 | 24/40 | 129.5× | 48/51 | 0.96 | — | 40 filings · 2017-02-14 → 2026-11-04 | fundamentals gaps ×1; sti missing ×16 | Gaps |
| CRM | Salesforce, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-07-31 → 2026-07-31 | 35/40 | 26.4× | 49/51 | 10.96 | 6 metrics · 174 rows · 2014-04-30 → 2026-07-31 | 39 filings · 2017-03-06 → 2026-08-27 | fundamentals gaps ×1; debt missing ×4 | Gaps |
| CRWV | CoreWeave, Inc. | Stock | 2025-03-28 → 2026-11-25 · 419 | 11 qtrs · 2024-03-31 → 2026-09-30 | 1/11 | 651.2× | 4/7 | -4.31 | — | 7 filings · 2025-05-15 → 2026-11-12 | sti missing ×2; price gaps ×1 | Gaps |
| CSGP | CoStar Group, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 66 qtrs · 2010-06-30 → 2026-09-30 | 31/40 | 70.2× | 48/51 | 0.46 | — | 40 filings · 2017-02-24 → 2026-10-28 | fundamentals gaps ×1; debt missing ×5 | Gaps |
| CSX | CSX CORPORATION | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 76 qtrs · 2008-03-28 → 2026-09-30 | 39/40 | 24.4× | 48/51 | 1.93 | — | 40 filings · 2017-02-14 → 2026-10-21 | sti missing ×1 | Gaps |
| CTAS | Cintas Corporation | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 69 qtrs · 2009-08-31 → 2026-08-31 | 12/40 | 38.2× | 49/51 | 5.07 | — | 40 filings · 2017-01-06 → 2026-10-07 | sti missing ×28 | Gaps |
| CTSH | COGNIZANT TECHNOLOGY SOLUTIONS CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 10.1× | 48/51 | 5.49 | — | 40 filings · 2017-03-01 → 2026-10-29 | fundamentals gaps ×1 | Gaps |
| CVS | CVS HEALTH Corp | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-28 → 2026-09-30 | 40/40 | 11.6× | 48/51 | 8.60 | — | 40 filings · 2017-02-09 → 2026-11-04 | fundamentals gaps ×1 | Gaps |
| CVX | Chevron Corp | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 75 qtrs · 2008-03-31 → 2026-09-30 | 29/40 | 13.7× | 48/51 | 13.64 | — | 40 filings · 2017-02-23 → 2026-11-05 | sti missing ×6 | Gaps |
| D | DOMINION ENERGY, INC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 72 qtrs · 2008-06-30 → 2026-03-31 | 40/40 | 26.1× | 40/51 | 2.58 | — | 40 filings · 2017-02-28 → 2026-10-30 | fundamentals gaps ×1 | Gaps |
| DAL | DELTA AIR LINES, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 71 qtrs · 2009-03-31 → 2026-09-30 | 24/40 | 15.9× | 48/51 | 5.24 | — | 40 filings · 2017-02-13 → 2026-10-09 | sti missing ×11 | Gaps |
| DASH | DOORDASH, INC. | Stock | 2020-12-09 → 2026-11-27 · 1,499 | 28 qtrs · 2019-12-31 → 2026-09-30 | 6/27 | 88.9× | 17/24 | 2.43 | — | 24 filings · 2021-03-05 → 2026-10-30 | debt missing ×1 | Gaps |
| DDOG | Datadog, Inc. | Stock | 2019-09-19 → 2026-11-25 · 1,807 | 33 qtrs · 2018-09-30 → 2026-09-30 | 9/32 | 1069.1× | 20/29 | 0.72 | — | 29 filings · 2019-11-13 → 2026-11-04 | fundamentals gaps ×1 | Gaps |
| DE | DEERE & CO | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 76 qtrs · 2008-07-31 → 2026-08-02 | 37/40 | 23.7× | 48/51 | 17.99 | — | 40 filings · 2016-12-19 → 2026-08-27 | debt missing ×1; window span ×3 | Gaps |
| DECK | DECKERS OUTDOOR CORP | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 17/40 | — | 47/50 | 7.52 | — | 40 filings · 2017-02-09 → 2026-10-29 | fundamentals gaps ×1; debt missing ×22 | Gaps |
| DELL | Dell Technologies Inc. | Stock | 2016-08-17 → 2026-11-25 · 2,584 | 46 qtrs · 2015-05-01 → 2026-07-31 | 0/40 | 24.1× | 15/42 | 17.19 | — | 40 filings · 2016-12-09 → 2026-09-08 | sti missing ×30 | Gaps |
| DGX | Quest Diagnostics Inc | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 22.9× | 48/51 | 9.91 | — | 40 filings · 2017-02-22 → 2026-10-23 | fundamentals gaps ×1 | Gaps |
| DHI | D.R. Horton, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 40/40 | 14.0× | 49/51 | 10.11 | — | 40 filings · 2017-01-25 → 2026-11-18 | fundamentals gaps ×3 | Gaps |
| DLR | DIGITAL REALTY TRUST, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 65 qtrs · 2009-06-30 → 2026-03-31 | 40/40 | 105.7× | 46/51 | 3.77 | — | 40 filings · 2017-03-01 → 2026-10-30 | fundamentals gaps ×4 | Gaps |
| DLTR | DOLLAR TREE, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 71 qtrs · 2009-05-02 → 2026-10-31 | 7/40 | 16.5× | 50/52 | 8.20 | — | 41 filings · 2016-12-06 → 2026-11-24 | sti missing ×29 | Gaps |
| DOC | Healthpeak Properties, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 30.3× | 43/51 | 0.54 | — | 40 filings · 2017-02-13 → 2026-11-03 | fundamentals gaps ×1 | Gaps |
| DOV | DOVER Corp | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 23.5× | 48/51 | 8.58 | — | 40 filings · 2017-02-10 → 2026-10-22 | fundamentals gaps ×1 | Gaps |
| DOW | Dow Inc. | Stock | 2019-03-20 → 2026-11-25 · 1,934 | 38 qtrs · 2017-03-31 → 2026-09-30 | 13/34 | 315.4× | 23/31 | -4.00 | — | 31 filings · 2019-05-03 → 2026-10-23 | fundamentals gaps ×1; shares missing ×1; sti missing ×10 | Gaps |
| DPZ | Domino’s Pizza, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 68 qtrs · 2010-03-28 → 2026-09-06 | 39/40 | 18.7× | 48/51 | 18.15 | — | 40 filings · 2017-02-28 → 2026-10-13 | cash missing ×1; debt missing ×1 | Gaps |
| DRI | DARDEN RESTAURANTS, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-02-22 → 2026-08-30 | 37/40 | 19.6× | 49/51 | 10.23 | — | 40 filings · 2017-01-04 → 2026-10-02 | fundamentals gaps ×1 | Gaps |
| DTE | DTE ENERGY CO | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 72 qtrs · 2008-06-30 → 2026-03-31 | 40/40 | 26.6× | 46/51 | 6.08 | — | 40 filings · 2017-02-09 → 2026-11-05 | fundamentals gaps ×1 | Gaps |
| DUK | Duke Energy CORP | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 72 qtrs · 2008-06-30 → 2026-03-31 | 40/40 | 24.2× | 35/51 | 6.52 | — | 40 filings · 2017-02-24 → 2026-11-05 | fundamentals gaps ×1 | Gaps |
| DVA | DAVITA INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 12.8× | 48/51 | 13.51 | — | 40 filings · 2017-02-24 → 2026-10-29 | fundamentals gaps ×1 | Gaps |
| DVN | DEVON ENERGY CORP/DE | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 32/40 | 15.8× | 48/51 | 4.00 | — | 40 filings · 2017-02-15 → 2026-11-06 | fundamentals gaps ×1 | Gaps |
| DXCM | DEXCOM, INC. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 67 qtrs · 2010-03-31 → 2026-09-30 | 21/40 | 33.0× | 28/51 | 2.58 | — | 40 filings · 2017-02-28 → 2026-10-29 | fundamentals gaps ×1; sti missing ×7 | Gaps |
| EBAY | eBay Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 23/40 | 24.6× | 48/51 | 4.48 | — | 40 filings · 2017-02-06 → 2026-10-29 | fundamentals gaps ×1; sti missing ×17 | Gaps |
| ECHO | EchoStar Corporation | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 28/40 | 117.3× | 41/51 | 94.32 | — | 40 filings · 2017-02-24 → 2026-11-03 | fundamentals gaps ×1 | Gaps |
| ECL | ECOLAB INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 38.3× | 48/51 | 7.35 | — | 40 filings · 2017-02-24 → 2026-10-29 | fundamentals gaps ×1 | Gaps |
| ED | CONSOLIDATED EDISON INC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 68 qtrs · 2009-06-30 → 2026-09-30 | 38/39 | 13.2× | 46/51 | 5.93 | — | 40 filings · 2017-02-16 → 2026-11-05 | fundamentals gaps ×3; window span ×1 | Gaps |
| EG | EVEREST GROUP, LTD. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 8/40 | 15.1× | 48/51 | 47.26 | — | 40 filings · 2017-03-01 → 2026-10-30 | fundamentals gaps ×1; debt missing ×3; sti missing ×30 | Gaps |
| EIX | EDISON INTERNATIONAL | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-06-30 → 2026-09-30 | 3/39 | 11.8× | 46/51 | 9.20 | — | 40 filings · 2017-02-21 → 2026-10-29 | fundamentals gaps ×2; sti missing ×32; window span ×1 | Gaps |
| EL | Estee Lauder Companies Inc | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 69 qtrs · 2009-09-30 → 2026-09-30 | 9/40 | 56.2× | 49/51 | 1.01 | — | 40 filings · 2017-02-02 → 2026-11-02 | sti missing ×27 | Gaps |
| ELV | Elevance Health, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 17.8× | 48/51 | 23.54 | — | 40 filings · 2017-02-22 → 2026-10-21 | fundamentals gaps ×1 | Gaps |
| EME | EMCOR Group, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 32/40 | 21.8× | 48/51 | 34.58 | — | 40 filings · 2017-02-23 → 2026-10-29 | fundamentals gaps ×1; debt missing ×8 | Gaps |
| ENB | ENBRIDGE INC | Stock | 2016-11-28 → 2026-11-27 · 2,514 | 50 qtrs · 2011-06-30 → 2026-09-30 | 38/40 | 23.5× | N/A | N/A | — | 91 filings · 2016-12-01 → 2026-11-06 | fundamentals gaps ×11; debt missing ×2; no adj. EPS | Gaps |
| EOG | EOG RESOURCES, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 35/40 | 8.9× | 45/51 | 15.49 | — | 40 filings · 2017-02-27 → 2026-11-05 | fundamentals gaps ×1 | Gaps |
| EPD | ENTERPRISE PRODUCTS PARTNERS L.P. | Stock | 2016-11-28 → 2026-11-27 · 2,514 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 13.6× | N/A | N/A | — | 40 filings · 2017-02-24 → 2026-11-04 | fundamentals gaps ×1; no adj. EPS | Gaps |
| EQIX | EQUINIX INC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 69 qtrs · 2009-06-30 → 2026-09-30 | 31/40 | 59.1× | 48/51 | 16.66 | — | 40 filings · 2017-02-27 → 2026-10-28 | fundamentals gaps ×1; sti missing ×9 | Gaps |
| EQNR | EQUINOR ASA | Stock | 2016-11-28 → 2026-11-27 · 2,514 | 14 qtrs · 2017-06-30 → 2025-09-30 | 0/14 | — | N/A | N/A | — | 963 filings · 2016-12-05 → 2026-12-01 | cash missing ×2; debt missing ×11; shares missing ×10; window span ×11; no adj. EPS | Gaps |
| EQT | EQT CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 20/40 | 11.7× | 44/51 | 4.22 | — | 40 filings · 2017-02-09 → 2026-10-28 | fundamentals gaps ×1 | Gaps |
| ERIE | ERIE INDEMNITY COMPANY | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 0/40 | — | N/A | N/A | — | 40 filings · 2017-02-23 → 2026-10-29 | debt missing ×15; shares missing ×40; no adj. EPS | Gaps |
| ES | EVERSOURCE ENERGY | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 66 qtrs · 2010-03-31 → 2026-06-30 | 39/40 | 22.9× | 26/51 | 3.85 | — | 40 filings · 2017-02-23 → 2026-11-06 | cash missing ×1 | Gaps |
| ESS | ESSEX PROPERTY TRUST, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 69 qtrs · 2009-06-30 → 2026-06-30 | 28/40 | 50.6× | 47/51 | 6.42 | — | 40 filings · 2017-02-24 → 2026-10-28 | fundamentals gaps ×1; sti missing ×12 | Gaps |
| ETR | ENTERGY CORP /DE/ | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 71 qtrs · 2008-06-30 → 2026-03-31 | 35/40 | 33.8× | 46/51 | 3.92 | — | 40 filings · 2017-02-24 → 2026-11-02 | fundamentals gaps ×1 | Gaps |
| EW | EDWARDS LIFESCIENCES CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 71 qtrs · 2009-03-31 → 2026-09-30 | 40/40 | 45.9× | 48/51 | 1.77 | — | 40 filings · 2017-02-17 → 2026-11-04 | fundamentals gaps ×1 | Gaps |
| EXC | EXELON CORPORATION | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 70 qtrs · 2008-06-30 → 2026-03-31 | 40/40 | 22.5× | 29/51 | 1.74 | — | 40 filings · 2017-02-13 → 2026-10-30 | fundamentals gaps ×2 | Gaps |
| EXE | EXPAND ENERGY CORPORATION | Stock | 2021-02-10 → 2026-11-25 · 1,456 | 75 qtrs · 2008-06-30 → 2026-09-30 | 16/40 | 8.4× | 41/51 | 11.57 | — | 40 filings · 2017-03-03 → 2026-10-27 | fundamentals gaps ×1; shares missing ×1; price gaps ×6 | Gaps |
| EXPD | EXPEDITORS INTERNATIONAL OF WASHINGTON, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 3/40 | 23.9× | 48/51 | 7.89 | — | 40 filings · 2017-02-23 → 2026-11-04 | fundamentals gaps ×1; debt missing ×37 | Gaps |
| EXPE | EXPEDIA GROUP, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 33/40 | 13.1× | 48/51 | 17.09 | — | 40 filings · 2017-02-10 → 2026-11-05 | fundamentals gaps ×1 | Gaps |
| EXR | EXTRA SPACE STORAGE INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 37/40 | 26.0× | 48/51 | 4.91 | — | 40 filings · 2017-02-27 → 2026-10-30 | fundamentals gaps ×1; debt missing ×3 | Gaps |
| F | Ford Motor Co | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-06-30 → 2026-09-30 | 7/40 | — | 48/51 | -1.97 | — | 40 filings · 2017-02-09 → 2026-10-29 | debt missing ×24 | Gaps |
| FAST | FASTENAL CO | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 40.0× | 48/51 | 1.23 | — | 40 filings · 2017-02-06 → 2026-10-19 | fundamentals gaps ×1 | Gaps |
| FCX | Freeport-McMoRan Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 75 qtrs · 2008-03-31 → 2026-09-30 | 16/40 | 20.2× | 13/51 | 2.64 | — | 40 filings · 2017-02-24 → 2026-11-06 | sti missing ×23 | Gaps |
| FDS | FACTSET RESEARCH SYSTEMS INC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-11-30 → 2026-08-31 | 36/40 | 21.2× | 49/51 | 14.57 | — | 40 filings · 2017-01-09 → 2026-10-20 | cash missing ×1; debt missing ×1; sti missing ×1; window span ×3 | Gaps |
| FDX | FedEx Corporation | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-08-31 → 2026-09-30 | 0/40 | 20.8× | 48/51 | 18.55 | — | 40 filings · 2016-12-21 → 2026-10-28 | cash missing ×1; debt missing ×1; sti missing ×39; window span ×4 | Gaps |
| FER | Ferrovial N.V. | Stock | 2023-06-29 → 2026-11-25 · 857 | 12 qtrs · 2023-12-31 → 2026-09-30 | 7/12 | 9.8× | 7/9 | 0.99 | — | 140 filings · 2024-05-09 → 2026-11-24 | shares missing ×2; 6-K derived | Gaps |
| FFIV | F5, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 16/40 | — | 49/51 | 12.52 | — | 40 filings · 2017-02-01 → 2026-11-17 | fundamentals gaps ×1; debt missing ×24 | Gaps |
| FICO | Fair Isaac Corp | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 6/40 | 18.4× | 49/51 | 36.32 | — | 40 filings · 2017-01-31 → 2026-11-06 | fundamentals gaps ×1; sti missing ×34 | Gaps |
| FIS | Fidelity National Information Services, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 21.7× | 48/51 | 6.70 | — | 40 filings · 2017-02-23 → 2026-11-04 | fundamentals gaps ×1 | Gaps |
| FISV | FISERV, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-06-30 → 2026-09-30 | 31/40 | 13.8× | 48/51 | -7.42 | — | 40 filings · 2017-02-23 → 2026-11-04 | fundamentals gaps ×1; cash missing ×8 | Gaps |
| FITB | Fifth Third Bancorp | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 24/40 | — | 48/51 | 2.90 | — | 40 filings · 2017-02-24 → 2026-11-03 | fundamentals gaps ×1; cash missing ×16 | Gaps |
| FIX | COMFORT SYSTEMS USA, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 66 qtrs · 2010-06-30 → 2026-09-30 | 40/40 | 86.7× | 48/51 | 46.30 | — | 40 filings · 2017-02-23 → 2026-10-22 | fundamentals gaps ×1 | Gaps |
| FOX | Fox Corp | Stock | 2019-03-13 → 2026-11-25 · 1,939 | 37 qtrs · 2017-09-30 → 2026-09-30 | 22/35 | 12.4× | 26/32 | 6.08 | — | 32 filings · 2019-03-18 → 2026-11-02 | fundamentals gaps ×1; debt missing ×1; shares missing ×8; window span ×2 | Gaps |
| FOXA | Fox Corp | Stock | 2019-03-12 → 2026-11-25 · 1,940 | 37 qtrs · 2017-09-30 → 2026-09-30 | 22/35 | 13.7× | 26/32 | 6.08 | — | — | fundamentals gaps ×1; debt missing ×1; shares missing ×8; window span ×2 | Gaps |
| FRT | FEDERAL REALTY INVESTMENT TRUST | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 68 qtrs · 2009-06-30 → 2026-03-31 | 40/40 | 21.7× | 38/51 | 5.77 | — | 40 filings · 2017-02-13 → 2026-10-30 | fundamentals gaps ×1 | Gaps |
| FSLR | First Solar, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-28 → 2026-09-30 | 28/40 | 9.5× | 48/51 | 17.28 | — | 40 filings · 2017-02-22 → 2026-10-29 | fundamentals gaps ×1 | Gaps |
| FTNT | FORTINET, INC. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 66 qtrs · 2010-06-30 → 2026-09-30 | 19/40 | 60.1× | 48/51 | 3.07 | 5 metrics · 291 rows · 2010-06-30 → 2026-09-30 | 40 filings · 2017-03-01 → 2026-10-30 | fundamentals gaps ×1; sti missing ×21 | Gaps |
| GD | GENERAL DYNAMICS CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-29 → 2026-10-04 | 38/40 | 19.0× | 19/51 | 15.45 | — | 40 filings · 2017-02-06 → 2026-10-30 | fundamentals gaps ×1; sti missing ×2 | Gaps |
| GDDY | GoDaddy Inc. | Stock | 2015-03-31 → 2026-11-25 · 2,933 | 51 qtrs · 2014-03-31 → 2026-09-30 | 13/40 | 13.7× | 1/47 | 6.22 | — | 40 filings · 2017-02-28 → 2026-10-30 | shares missing ×20; sti missing ×17 | Gaps |
| GE | GENERAL ELECTRIC COMPANY | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 24/40 | 36.1× | 44/51 | 8.52 | — | 40 filings · 2017-02-24 → 2026-10-20 | fundamentals gaps ×1 | Gaps |
| GEN | Gen Digital Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-07-04 → 2026-10-02 | 17/40 | 13.2× | 37/51 | 1.98 | — | 40 filings · 2017-02-03 → 2026-10-29 | fundamentals gaps ×2; sti missing ×15 | Gaps |
| GEV | GE Vernova Inc. | Stock | 2024-03-27 → 2026-11-27 · 671 | 15 qtrs · 2023-03-31 → 2026-09-30 | 5/15 | 84.0× | 5/11 | 38.00 | — | 11 filings · 2024-04-30 → 2026-10-28 | debt missing ×5 | Gaps |
| GILD | GILEAD SCIENCES, INC. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 74 qtrs · 2008-06-30 → 2026-09-30 | 36/40 | 21.1× | 48/51 | -3.52 | — | 40 filings · 2017-02-27 → 2026-10-30 | fundamentals gaps ×1; sti missing ×1 | Gaps |
| GIS | GENERAL MILLS, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-08-24 → 2026-08-30 | 10/40 | 54.1× | 49/51 | -1.64 | — | 40 filings · 2016-12-20 → 2026-09-23 | sti missing ×29 | Gaps |
| GL | GLOBE LIFE INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-06-30 → 2026-09-30 | 37/40 | 14.0× | 48/51 | 14.94 | — | 40 filings · 2017-02-27 → 2026-11-04 | fundamentals gaps ×3; cash missing ×3 | Gaps |
| GLW | CORNING INC /NY | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-06-30 → 2026-09-30 | 2/40 | 56.8× | 48/51 | 2.46 | — | 40 filings · 2017-02-06 → 2026-10-29 | fundamentals gaps ×1; sti missing ×38 | Gaps |
| GM | GENERAL MOTORS COMPANY | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 67 qtrs · 2010-03-31 → 2026-09-30 | 0/40 | — | 48/51 | 4.62 | — | 40 filings · 2017-02-07 → 2026-10-20 | fundamentals gaps ×1; debt missing ×40 | Gaps |
| GNRC | GENERAC HOLDINGS INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 66 qtrs · 2010-06-30 → 2026-09-30 | 40/40 | 36.5× | 48/51 | 5.06 | — | 40 filings · 2017-02-24 → 2026-11-03 | fundamentals gaps ×1 | Gaps |
| GOOG | Alphabet Inc. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 49 qtrs · 2014-09-30 → 2026-09-30 | 40/40 | 31.5× | 32/45 | 10.59 | 6 metrics · 182 rows · 2019-03-31 → 2026-09-30 | 40 filings · 2017-02-03 → 2026-10-29 | fundamentals gaps ×1 | Gaps |
| GOOGL | Alphabet Inc. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 49 qtrs · 2014-09-30 → 2026-09-30 | 40/40 | 31.8× | 32/45 | 10.59 | 1 metrics · 8 rows · 2024-12-31 → 2026-09-30 | — | fundamentals gaps ×1 | Gaps |
| GPC | GENUINE PARTS CO | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 39/40 | 17280.4× | 45/51 | 0.26 | — | 40 filings · 2017-02-27 → 2026-10-20 | fundamentals gaps ×1 | Gaps |
| GPN | GLOBAL PAYMENTS INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2009-08-31 → 2026-09-30 | 36/40 | 64.8× | 46/51 | -4.57 | — | 40 filings · 2017-01-09 → 2026-11-05 | window span ×3 | Gaps |
| GRMN | GARMIN LTD | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-28 → 2026-09-26 | 0/40 | — | 48/51 | 10.41 | — | 40 filings · 2017-02-22 → 2026-10-28 | fundamentals gaps ×1; debt missing ×40 | Gaps |
| GS | The Goldman Sachs Group, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 71 qtrs · 2008-05-30 → 2026-09-30 | 40/40 | 23.8× | 48/51 | 69.58 | — | 40 filings · 2017-02-27 → 2026-11-02 | fundamentals gaps ×10 | Gaps |
| GWW | W.W. GRAINGER, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 26.0× | 48/51 | 45.53 | — | 40 filings · 2017-02-28 → 2026-11-04 | fundamentals gaps ×1 | Gaps |
| HAL | HALLIBURTON COMPANY | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 32/40 | 13.2× | 12/51 | -1.29 | — | 40 filings · 2017-02-07 → 2026-10-23 | fundamentals gaps ×1 | Gaps |
| HAS | HASBRO, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-28 → 2026-09-27 | 5/40 | 13.6× | 48/51 | 6.74 | — | 40 filings · 2017-02-22 → 2026-10-29 | fundamentals gaps ×1; sti missing ×27 | Gaps |
| HBAN | Huntington Bancshares Incorporated | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 40/40 | 20.7× | 48/51 | 1.21 | — | 40 filings · 2017-02-22 → 2026-10-27 | fundamentals gaps ×1 | Gaps |
| HCA | HCA Healthcare, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 67 qtrs · 2010-03-31 → 2026-09-30 | 22/40 | 13.8× | 48/51 | 30.13 | — | 40 filings · 2017-02-22 → 2026-10-29 | fundamentals gaps ×1; sti missing ×18 | Gaps |
| HD | HOME DEPOT, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-08-03 → 2026-11-01 | 40/40 | 23.4× | 50/52 | 14.39 | 4 metrics · 61 rows · 2023-04-28 → 2026-11-01 | 40 filings · 2017-03-23 → 2026-11-20 | fundamentals gaps ×1 | Gaps |
| HIG | The Hartford Insurance Group, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-06-30 → 2026-09-30 | 2/40 | 8.2× | 48/51 | 16.50 | — | 40 filings · 2017-02-24 → 2026-10-26 | fundamentals gaps ×1; cash missing ×3; sti missing ×34 | Gaps |
| HII | HUNTINGTON INGALLS INDUSTRIES, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 66 qtrs · 2010-06-30 → 2026-09-30 | 40/40 | 20.5× | 48/51 | 18.60 | — | 40 filings · 2017-02-16 → 2026-10-29 | fundamentals gaps ×1 | Gaps |
| HON | Honeywell International Inc | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 11.2× | 48/51 | 7.72 | — | 40 filings · 2017-02-10 → 2026-10-22 | fundamentals gaps ×4 | Gaps |
| HONA | Honeywell Aerospace Inc. | Stock | 2026-06-29 → 2026-11-25 · 106 | 4 qtrs · 2025-06-28 → 2026-09-26 | 0/4 | 17.9× | 0/2 | — | — | 2 filings · 2026-08-05 → 2026-10-28 | window span ×1 | Gaps |
| HOOD | Robinhood Markets, Inc. | Stock | 2021-07-29 → 2026-11-25 · 1,339 | 26 qtrs · 2020-06-30 → 2026-09-30 | 0/25 | 48.9× | 17/22 | 2.16 | — | 22 filings · 2021-08-18 → 2026-10-28 | fundamentals gaps ×1; debt missing ×9; sti missing ×11 | Gaps |
| HPQ | HP INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 72 qtrs · 2008-07-31 → 2026-07-31 | 18/40 | 10.5× | 48/51 | 2.62 | — | 40 filings · 2016-12-15 → 2026-08-27 | fundamentals gaps ×1; sti missing ×22 | Gaps |
| HRL | HORMEL FOODS CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-07-26 → 2026-07-26 | 31/40 | 42.3× | 48/51 | 0.63 | — | 40 filings · 2016-12-21 → 2026-08-27 | sti missing ×9 | Gaps |
| HST | HOST HOTELS & RESORTS, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-13 → 2026-09-30 | 33/40 | 20.3× | 42/51 | 1.37 | — | 40 filings · 2017-02-24 → 2026-11-06 | fundamentals gaps ×10 | Gaps |
| HSY | HERSHEY CO | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 77 qtrs · 2008-06-29 → 2026-09-27 | 10/40 | 39.5× | N/A | N/A | — | 40 filings · 2017-02-21 → 2026-10-29 | fundamentals gaps ×1; shares missing ×30; no adj. EPS | Gaps |
| HUBB | HUBBELL INC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 40/40 | 27.2× | 48/51 | 17.06 | — | 40 filings · 2017-02-16 → 2026-10-28 | fundamentals gaps ×1 | Gaps |
| HUM | HUMANA INC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 18.4× | 48/51 | 10.30 | — | 40 filings · 2017-02-17 → 2026-11-06 | fundamentals gaps ×1 | Gaps |
| HWM | HOWMET AEROSPACE INC. | Stock | 2016-11-01 → 2026-11-25 · 2,531 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 42.0× | 34/51 | 5.11 | — | 40 filings · 2017-02-28 → 2026-10-29 | fundamentals gaps ×8 | Gaps |
| IBKR | INTERACTIVE BROKERS GROUP, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 40/40 | 6.5× | 48/51 | 2.60 | — | 40 filings · 2017-02-28 → 2026-11-05 | fundamentals gaps ×1 | Gaps |
| IBM | INTERNATIONAL BUSINESS MACHINES CORP | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 21.0× | 45/51 | 11.75 | — | 40 filings · 2017-02-28 → 2026-10-22 | fundamentals gaps ×1 | Gaps |
| ICE | INTERCONTINENTAL EXCHANGE, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 59 qtrs · 2012-03-31 → 2026-09-30 | 5/40 | 25.1× | 48/51 | 7.33 | — | 40 filings · 2017-02-07 → 2026-10-29 | sti missing ×35 | Gaps |
| IDXX | IDEXX LABORATORIES INC /DE | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 70 qtrs · 2009-06-30 → 2026-09-30 | 3/40 | 34.3× | 48/51 | 14.84 | — | 40 filings · 2017-02-17 → 2026-11-02 | fundamentals gaps ×1; debt missing ×11; sti missing ×32 | Gaps |
| IEX | IDEX CORP | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 40/40 | 30.8× | 48/51 | 7.20 | — | 40 filings · 2017-02-23 → 2026-10-28 | fundamentals gaps ×1 | Gaps |
| IFF | INTERNATIONAL FLAVORS & FRAGRANCES INC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 28/40 | 54.2× | 48/51 | 0.67 | — | 40 filings · 2017-02-28 → 2026-11-03 | fundamentals gaps ×1 | Gaps |
| ILMN | Illumina, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-28 → 2026-09-27 | 25/40 | 50.8× | 48/51 | 4.92 | — | 40 filings · 2017-02-14 → 2026-10-30 | fundamentals gaps ×1 | Gaps |
| INCY | INCYTE CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 67 qtrs · 2010-03-31 → 2026-09-30 | 6/40 | — | 41/51 | 1.80 | — | 40 filings · 2017-02-14 → 2026-10-29 | debt missing ×22 | Gaps |
| INTC | Intel Corporation | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 74 qtrs · 2008-06-28 → 2026-09-26 | 28/40 | 489.3× | 48/51 | -2.26 | — | 40 filings · 2017-02-17 → 2026-10-30 | fundamentals gaps ×1 | Gaps |
| INVH | Invitation Homes Inc. | Stock | 2017-02-01 → 2026-11-25 · 2,469 | 43 qtrs · 2016-03-31 → 2026-09-30 | 7/11 | 107.0× | 32/40 | 1.14 | — | 40 filings · 2017-03-30 → 2026-10-29 | shares missing ×1 | Gaps |
| IP | INTERNATIONAL PAPER COMPANY | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 35/40 | 54.7× | 44/51 | -6.56 | — | 40 filings · 2017-02-22 → 2026-11-04 | fundamentals gaps ×1 | Gaps |
| IR | Ingersoll Rand Inc. | Stock | 2017-05-12 → 2026-11-25 · 2,399 | 42 qtrs · 2016-06-30 → 2026-09-30 | 34/39 | 20.3× | 33/38 | 3.55 | — | 38 filings · 2017-08-04 → 2026-10-30 | fundamentals gaps ×1; window span ×1 | Gaps |
| ISRG | Intuitive Surgical, Inc. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 50.7× | 48/51 | 8.25 | 6 metrics · 343 rows · 2010-03-31 → 2026-09-30 | 40 filings · 2017-02-06 → 2026-10-21 | fundamentals gaps ×1 | Gaps |
| IT | Gartner, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 38/40 | 12.8× | 42/51 | 14.03 | — | 40 filings · 2017-02-22 → 2026-11-03 | fundamentals gaps ×1 | Gaps |
| ITW | ILLINOIS TOOL WORKS INC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 23.3× | 45/51 | 11.22 | — | 40 filings · 2017-02-10 → 2026-10-28 | fundamentals gaps ×1 | Gaps |
| IVZ | Invesco Ltd. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 2/40 | 12.2× | 48/51 | -0.69 | — | 40 filings · 2017-02-23 → 2026-11-03 | fundamentals gaps ×1; debt missing ×2; sti missing ×28 | Gaps |
| JBHT | J.B. HUNT TRANSPORT SERVICES, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 40/40 | 30.4× | 48/51 | 7.10 | — | 40 filings · 2017-02-23 → 2026-10-23 | fundamentals gaps ×1 | Gaps |
| JCI | JOHNSON CONTROLS INTERNATIONAL PLC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 79 qtrs · 2007-12-28 → 2026-09-30 | 39/40 | 31.8× | 46/51 | 4.68 | — | 40 filings · 2017-02-08 → 2026-11-12 | window span ×1 | Gaps |
| JKHY | JACK HENRY & ASSOCIATES, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 69 qtrs · 2009-09-30 → 2026-09-30 | 36/40 | 19.8× | 49/51 | 7.29 | — | 40 filings · 2017-02-09 → 2026-11-06 | debt missing ×4 | Gaps |
| JNJ | Johnson & Johnson | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-29 → 2026-09-27 | 40/40 | 42.3× | 48/51 | 6.58 | 2 metrics · 45 rows · 2022-04-02 → 2026-09-27 | 40 filings · 2017-02-27 → 2026-10-21 | fundamentals gaps ×1 | Gaps |
| JPM | JPMORGAN CHASE & CO | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 14.1× | 48/51 | 23.85 | — | 40 filings · 2017-02-28 → 2026-11-03 | fundamentals gaps ×1 | Gaps |
| KDP | Keurig Dr Pepper Inc. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 72 qtrs · 2009-03-31 → 2026-09-30 | 37/40 | 23.4× | 48/51 | 1.09 | — | 40 filings · 2017-02-14 → 2026-11-09 | window span ×3 | Gaps |
| KEY | KeyCorp | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 38/40 | 8.6× | 48/51 | 1.82 | — | 40 filings · 2017-02-28 → 2026-11-03 | fundamentals gaps ×3 | Gaps |
| KEYS | KEYSIGHT TECHNOLOGIES, INC. | Stock | 2014-10-20 → 2026-11-25 · 3,044 | 51 qtrs · 2014-01-31 → 2026-07-31 | 4/40 | 45.0× | 44/48 | 7.30 | — | 40 filings · 2016-12-19 → 2026-09-02 | sti missing ×31 | Gaps |
| KHC | Kraft Heinz Co | Stock | 2015-07-06 → 2026-11-25 · 2,867 | 59 qtrs · 2013-03-30 → 2026-09-26 | 2/40 | 34.3× | 42/46 | -2.91 | — | 40 filings · 2017-02-23 → 2026-11-04 | fundamentals gaps ×1; sti missing ×28 | Gaps |
| KIM | Kimco Realty Corporation | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-06-30 → 2026-06-30 | 30/40 | 31.2× | 18/51 | 0.96 | — | 40 filings · 2017-02-27 → 2026-10-29 | sti missing ×10 | Gaps |
| KKR | KKR & CO. INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 67 qtrs · 2010-03-31 → 2026-09-30 | 13/40 | — | 7/7 | 3.43 | — | 40 filings · 2017-02-24 → 2026-11-09 | debt missing ×22; shares missing ×4 | Gaps |
| KLAC | KLA CORP | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 69 qtrs · 2009-09-30 → 2026-09-30 | 18/40 | 49.1× | 49/51 | 3.99 | — | 40 filings · 2017-01-27 → 2026-10-29 | sti missing ×22 | Gaps |
| KMB | KIMBERLY-CLARK CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 21.0× | 42/51 | 9.91 | — | 40 filings · 2017-02-08 → 2026-11-05 | fundamentals gaps ×1 | Gaps |
| KMI | KINDER MORGAN, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 66 qtrs · 2010-06-30 → 2026-09-30 | 6/40 | 23.9× | 29/51 | 1.62 | — | 40 filings · 2017-02-10 → 2026-10-23 | fundamentals gaps ×1; sti missing ×34 | Gaps |
| KO | COCA COLA CO | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-27 → 2026-10-02 | 39/40 | 31.4× | 48/51 | 3.31 | — | 40 filings · 2017-02-24 → 2026-10-28 | fundamentals gaps ×1; shares missing ×1 | Gaps |
| KR | KROGER CO | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-08-16 → 2026-08-15 | 40/40 | 27.8× | 49/51 | 1.92 | — | 40 filings · 2016-12-13 → 2026-09-18 | fundamentals gaps ×1 | Gaps |
| L | LOEWS CORP | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 35/40 | 12.2× | 32/51 | 7.22 | — | 40 filings · 2017-02-16 → 2026-11-02 | cash missing ×1; sti missing ×1 | Gaps |
| LEN | LENNAR CORP /NEW/ | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 69 qtrs · 2009-08-31 → 2026-08-31 | 7/40 | 11.2× | 44/51 | 10.09 | — | 40 filings · 2017-01-20 → 2026-10-02 | debt missing ×32; shares missing ×1 | Gaps |
| LH | LABCORP HOLDINGS INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 25.8× | 48/51 | 12.19 | — | 40 filings · 2017-02-27 → 2026-10-30 | fundamentals gaps ×1 | Gaps |
| LHX | L3HARRIS TECHNOLOGIES, INC. /DE/ | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-09-26 → 2026-10-02 | 2/40 | 13.2× | 39/50 | 10.72 | — | 39 filings · 2017-02-03 → 2026-10-29 | sti missing ×38 | Gaps |
| LII | LENNOX INTERNATIONAL INC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 31/40 | 16.7× | 48/51 | 21.55 | — | 40 filings · 2017-02-21 → 2026-10-28 | fundamentals gaps ×1; sti missing ×9 | Gaps |
| LIN | Linde plc | Stock | 2016-11-28 → 2026-11-27 · 2,514 | 39 qtrs · 2017-03-31 → 2026-09-30 | 33/39 | 34.2× | 29/35 | 15.07 | — | 35 filings · 2017-10-30 → 2026-10-29 | debt missing ×3 | Gaps |
| LITE | Lumentum Holdings Inc. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 53 qtrs · 2013-09-28 → 2026-09-26 | 23/40 | 124.1× | 42/46 | -89.47 | — | 40 filings · 2017-02-07 → 2026-11-03 | debt missing ×3; sti missing ×2 | Gaps |
| LLY | ELI LILLY AND COMPANY | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 35/40 | 41.1× | 48/51 | 30.83 | — | 40 filings · 2017-02-21 → 2026-10-29 | fundamentals gaps ×1; cash missing ×1; sti missing ×4 | Gaps |
| LNT | ALLIANT ENERGY CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 68 qtrs · 2009-06-30 → 2026-03-31 | 2/40 | 29.4× | 17/51 | 3.18 | — | 40 filings · 2017-02-24 → 2026-10-30 | fundamentals gaps ×1; sti missing ×38 | Gaps |
| LRCX | LAM RESEARCH CORPORATION | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 69 qtrs · 2009-09-27 → 2026-09-27 | 40/40 | 46.5× | 47/51 | 6.71 | — | 40 filings · 2017-01-30 → 2026-10-22 | fundamentals gaps ×1 | Gaps |
| LULU | lululemon athletica inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 69 qtrs · 2009-08-02 → 2026-08-02 | 27/40 | 8.1× | 49/51 | 12.17 | — | 40 filings · 2016-12-07 → 2026-09-03 | fundamentals gaps ×1; debt missing ×13 | Gaps |
| LUV | SOUTHWEST AIRLINES CO | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 75 qtrs · 2008-03-31 → 2026-09-30 | 31/40 | 19.0× | 45/51 | 2.03 | — | 40 filings · 2017-02-07 → 2026-10-22 | sti missing ×3 | Gaps |
| MA | Mastercard Incorporated | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 21/40 | 28.8× | 48/51 | 19.20 | 6 metrics · 339 rows · 2010-03-31 → 2026-09-30 | 40 filings · 2017-02-15 → 2026-10-29 | fundamentals gaps ×1; sti missing ×19 | Gaps |
| MAA | MID-AMERICA APARTMENT COMMUNITIES, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 51 qtrs · 2009-06-30 → 2026-03-31 | 17/31 | 43.1× | 23/51 | 3.30 | — | 40 filings · 2017-02-24 → 2026-10-29 | fundamentals gaps ×20; sti missing ×14; window span ×5 | Gaps |
| MAR | MARRIOTT INTERNATIONAL INC /MD/ | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 74 qtrs · 2008-06-13 → 2026-09-30 | 40/40 | 28.0× | 48/51 | 10.04 | — | 40 filings · 2017-02-21 → 2026-11-02 | fundamentals gaps ×2 | Gaps |
| MAS | Masco Corporation | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 9/40 | 14.9× | 48/51 | 4.63 | — | 40 filings · 2017-02-09 → 2026-10-28 | fundamentals gaps ×1; sti missing ×31 | Gaps |
| MCD | MCDONALDS CORP | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 19.6× | 48/51 | 12.64 | — | 40 filings · 2017-03-01 → 2026-11-06 | fundamentals gaps ×1 | Gaps |
| MCHP | MICROCHIP TECHNOLOGY INC | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 74 qtrs · 2008-06-30 → 2026-09-30 | 25/40 | 46.6× | 49/51 | 1.33 | — | 40 filings · 2017-02-08 → 2026-11-05 | debt missing ×1; sti missing ×14 | Gaps |
| MCO | MOODYS CORP /DE/ | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 29.4× | 48/51 | 16.40 | — | 40 filings · 2017-02-24 → 2026-10-21 | fundamentals gaps ×1 | Gaps |
| MDLZ | Mondelez International, Inc. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 74 qtrs · 2008-06-30 → 2026-09-30 | 5/40 | 22.5× | 48/51 | 3.18 | — | 40 filings · 2017-02-24 → 2026-10-29 | fundamentals gaps ×1; cash missing ×6; sti missing ×35 | Gaps |
| MELI | MercadoLibre, Inc. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 71 qtrs · 2009-03-31 → 2026-09-30 | 25/40 | 44.4× | 48/51 | 37.28 | — | 40 filings · 2017-02-24 → 2026-11-05 | fundamentals gaps ×1; debt missing ×5 | Gaps |
| MET | MetLife, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 6.1× | 48/51 | 7.71 | — | 40 filings · 2017-03-01 → 2026-11-06 | fundamentals gaps ×6 | Gaps |
| META | Meta Platforms, Inc. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 62 qtrs · 2011-06-30 → 2026-09-30 | 31/40 | 24.4× | 48/51 | 29.32 | 6 metrics · 193 rows · 2011-06-30 → 2026-09-30 | 40 filings · 2017-02-03 → 2026-10-22 | fundamentals gaps ×1; debt missing ×9 | Gaps |
| MGM | MGM Resorts International | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 37/40 | 8.9× | 48/51 | 2.73 | — | 40 filings · 2017-03-01 → 2026-10-28 | fundamentals gaps ×1 | Gaps |
| MKC | McCORMICK & COMPANY, INCORPORATED | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 69 qtrs · 2009-08-31 → 2026-08-31 | 40/40 | 25.7× | 48/51 | 5.53 | — | 40 filings · 2017-01-25 → 2026-10-01 | fundamentals gaps ×1 | Gaps |
| MKL | MARKEL GROUP INC. | Stock | 2016-11-28 → 2026-11-27 · 2,514 | 71 qtrs · 2009-03-31 → 2026-09-30 | 38/40 | 11.2× | N/A | N/A | — | 40 filings · 2017-02-24 → 2026-10-28 | fundamentals gaps ×1; no adj. EPS | Gaps |
| MLM | MARTIN MARIETTA MATERIALS, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 40/40 | 44.6× | 48/51 | 37.76 | — | 40 filings · 2017-02-24 → 2026-11-04 | fundamentals gaps ×1 | Gaps |
| MMM | 3M COMPANY | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 28/40 | 24.7× | 48/51 | 6.71 | — | 40 filings · 2017-02-09 → 2026-10-20 | fundamentals gaps ×1; cash missing ×7 | Gaps |
| MNST | Monster Beverage Corp | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 70 qtrs · 2009-06-30 → 2026-09-30 | 6/40 | 37.3× | N/A | N/A | — | 40 filings · 2017-03-01 → 2026-11-06 | fundamentals gaps ×1; debt missing ×33; sti missing ×1; no adj. EPS | Gaps |
| MO | Altria Group, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 15.8× | 23/51 | 4.85 | — | 40 filings · 2017-02-27 → 2026-10-29 | fundamentals gaps ×1 | Gaps |
| MPC | Marathon Petroleum Corporation | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 67 qtrs · 2010-03-31 → 2026-09-30 | 17/40 | 7.3× | 48/51 | 51.04 | — | 40 filings · 2017-02-24 → 2026-11-03 | fundamentals gaps ×1; sti missing ×19 | Gaps |
| MPWR | Monolithic Power Systems, Inc. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 66 qtrs · 2010-06-30 → 2026-09-30 | 0/40 | — | 48/51 | 18.23 | — | 40 filings · 2017-03-01 → 2026-11-03 | fundamentals gaps ×1; debt missing ×40 | Gaps |
| MRK | Merck & Co., Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 37/40 | 130.0× | 48/51 | 0.76 | — | 40 filings · 2017-02-28 → 2026-11-04 | fundamentals gaps ×1; sti missing ×3 | Gaps |
| MRNA | Moderna, Inc. | Stock | 2018-12-07 → 2026-11-27 · 2,004 | 39 qtrs · 2017-03-31 → 2026-09-30 | 0/39 | — | 20/32 | -7.09 | — | 32 filings · 2019-03-13 → 2026-11-06 | debt missing ×10 | Gaps |
| MRSH | MARSH & MCLENNAN COMPANIES, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 21.4× | 48/51 | 8.36 | — | 40 filings · 2017-02-24 → 2026-10-15 | fundamentals gaps ×1 | Gaps |
| MS | MORGAN STANLEY | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 6/40 | 25.8× | 48/51 | 12.60 | — | 40 filings · 2017-02-27 → 2026-11-05 | fundamentals gaps ×1; sti missing ×34 | Gaps |
| MSCI | MSCI INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 69 qtrs · 2009-08-31 → 2026-09-30 | 40/40 | 27.7× | 48/51 | 18.89 | — | 40 filings · 2017-02-24 → 2026-10-20 | fundamentals gaps ×1 | Gaps |
| MSI | MOTOROLA SOLUTIONS, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 81 qtrs · 2008-06-28 → 2026-10-03 | 5/40 | 35.6× | 48/51 | 12.42 | — | 40 filings · 2017-02-21 → 2026-11-04 | sti missing ×35 | Gaps |
| MSTR | STRATEGY INC | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 67 qtrs · 2010-03-31 → 2026-09-30 | 0/40 | 12.5× | 48/51 | -57.71 | — | 40 filings · 2017-02-10 → 2026-11-02 | fundamentals gaps ×1; debt missing ×11; sti missing ×2 | Gaps |
| MTD | Mettler-Toledo International Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 40/40 | 32.3× | 48/51 | 46.08 | — | 40 filings · 2017-02-02 → 2026-11-06 | fundamentals gaps ×1 | Gaps |
| MU | Micron Technology, Inc. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 69 qtrs · 2008-12-04 → 2026-09-03 | 35/40 | 12.4× | 49/51 | 74.33 | — | 40 filings · 2017-01-09 → 2026-10-09 | fundamentals gaps ×3 | Gaps |
| NCLH | NORWEGIAN CRUISE LINE HOLDINGS LTD. | Stock | 2013-01-18 → 2026-11-25 · 3,485 | 59 qtrs · 2012-03-31 → 2026-09-30 | 0/40 | 14.5× | 48/51 | 1.86 | — | 40 filings · 2017-02-27 → 2026-10-29 | sti missing ×26 | Gaps |
| NDAQ | Nasdaq, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 16/40 | 27.2× | 48/51 | 3.66 | — | 40 filings · 2017-03-01 → 2026-10-22 | fundamentals gaps ×1; sti missing ×24 | Gaps |
| NDSN | NORDSON CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 69 qtrs · 2009-07-31 → 2026-07-31 | 40/40 | 27.6× | 48/51 | 9.87 | — | 40 filings · 2016-12-15 → 2026-08-20 | fundamentals gaps ×1 | Gaps |
| NEE | NEXTERA ENERGY INC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 72 qtrs · 2008-06-30 → 2026-03-31 | 40/40 | 35.8× | 46/51 | 3.94 | — | 40 filings · 2017-02-23 → 2026-10-21 | fundamentals gaps ×1 | Gaps |
| NET | Cloudflare, Inc. | Stock | 2019-09-13 → 2026-11-27 · 1,812 | 33 qtrs · 2018-09-30 → 2026-09-30 | 0/32 | — | 17/29 | -0.68 | — | 29 filings · 2019-11-12 → 2026-11-05 | fundamentals gaps ×1 | Gaps |
| NFLX | Netflix, Inc. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 74 qtrs · 2008-06-30 → 2026-09-30 | 22/40 | 22.5× | 48/51 | 3.46 | — | 40 filings · 2017-01-27 → 2026-10-21 | fundamentals gaps ×1; sti missing ×18 | Gaps |
| NI | NISOURCE INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 40/40 | 23.8× | 48/51 | 1.95 | — | 40 filings · 2017-02-22 → 2026-10-28 | fundamentals gaps ×1 | Gaps |
| NOC | NORTHROP GRUMMAN CORP /DE/ | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 35/40 | 20.0× | 48/51 | 31.65 | — | 40 filings · 2017-01-30 → 2026-10-20 | fundamentals gaps ×1; sti missing ×5 | Gaps |
| NOW | SERVICENOW, INC. | Stock | 2012-06-29 → 2026-11-25 · 3,623 | 61 qtrs · 2011-06-30 → 2026-09-30 | 29/40 | 133.1× | 25/51 | 1.39 | — | 40 filings · 2017-02-28 → 2026-10-28 | fundamentals gaps ×1 | Gaps |
| NRG | NRG ENERGY, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 30/40 | 20.2× | 40/51 | 5.75 | — | 40 filings · 2017-02-28 → 2026-11-09 | fundamentals gaps ×1 | Gaps |
| NSC | NORFOLK SOUTHERN CORP | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-09-30 → 2026-09-30 | 40/40 | 26.2× | 48/51 | 11.93 | — | 40 filings · 2017-02-06 → 2026-10-22 | fundamentals gaps ×1 | Gaps |
| NTRS | NORTHERN TRUST CORP | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | — | 46/51 | 9.55 | — | 40 filings · 2017-02-28 → 2026-10-29 | fundamentals gaps ×1 | Gaps |
| NUE | NUCOR CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-28 → 2026-10-03 | 37/40 | 13.7× | 48/51 | 15.69 | — | 40 filings · 2017-02-28 → 2026-11-10 | fundamentals gaps ×1; sti missing ×3 | Gaps |
| NVDA | NVIDIA CORP | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 74 qtrs · 2008-07-27 → 2026-10-25 | 40/40 | 25.1× | 49/51 | 7.91 | 6 metrics · 239 rows · 2015-04-26 → 2026-10-25 | 39 filings · 2017-03-01 → 2026-08-26 | fundamentals gaps ×1 | Gaps |
| NVR | NVR, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 0/2 | — | 48/51 | 362.02 | — | 40 filings · 2017-02-15 → 2026-11-04 | debt missing ×2; window span ×2 | Gaps |
| NXPI | NXP Semiconductors N.V. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 33 qtrs · 2018-09-30 → 2026-09-27 | 25/32 | 18.4× | 25/29 | 12.73 | — | 69 filings · 2017-01-27 → 2026-10-27 | fundamentals gaps ×1; sti missing ×4; window span ×1 | Gaps |
| ODFL | OLD DOMINION FREIGHT LINE, INC. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 70 qtrs · 2009-06-30 → 2026-09-30 | 17/40 | 30.6× | 48/51 | 5.57 | — | 40 filings · 2017-02-27 → 2026-11-04 | fundamentals gaps ×1; sti missing ×23 | Gaps |
| OKE | ONEOK, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 16.0× | 48/51 | 6.44 | — | 40 filings · 2017-02-28 → 2026-10-28 | fundamentals gaps ×1 | Gaps |
| OMC | OMNICOM GROUP INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 26/40 | 15.9× | 48/51 | 1.03 | — | 40 filings · 2017-02-09 → 2026-10-23 | fundamentals gaps ×1; sti missing ×14 | Gaps |
| ON | ON SEMICONDUCTOR CORP | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 75 qtrs · 2009-07-03 → 2026-10-02 | 11/40 | 53.6× | 48/51 | 1.67 | — | 40 filings · 2017-02-28 → 2026-11-02 | fundamentals gaps ×1; sti missing ×29 | Gaps |
| OTIS | Otis Worldwide Corporation | Stock | 2020-03-19 → 2026-11-25 · 1,682 | 31 qtrs · 2019-03-31 → 2026-09-30 | 27/31 | 17.9× | 24/27 | 4.02 | — | 27 filings · 2020-05-08 → 2026-10-29 | price gaps ×1 | Gaps |
| OXY | OCCIDENTAL PETROLEUM CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 32/40 | 10.5× | 48/51 | 7.42 | — | 40 filings · 2017-02-23 → 2026-11-09 | fundamentals gaps ×1 | Gaps |
| P | Everpure, Inc. | Stock | 2015-10-06 → 2026-11-25 · 2,802 | 47 qtrs · 2014-10-31 → 2026-08-02 | 14/40 | 222.5× | 16/44 | 0.73 | — | 40 filings · 2016-12-13 → 2026-09-04 | fundamentals gaps ×1; debt missing ×2 | Gaps |
| PANW | PALO ALTO NETWORKS, INC | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 61 qtrs · 2011-10-31 → 2026-10-31 | 14/40 | 623.3× | 16/52 | 0.50 | — | 40 filings · 2017-03-01 → 2026-11-19 | debt missing ×2 | Gaps |
| PAYX | Paychex, Inc. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 73 qtrs · 2008-08-31 → 2026-08-31 | 37/40 | 24.9× | 49/51 | 5.04 | — | 40 filings · 2016-12-23 → 2026-09-24 | debt missing ×1; sti missing ×2 | Gaps |
| PBR | PETROBRAS - PETROLEO BRASILEIRO SA | Stock | 2016-11-28 → 2026-11-27 · 2,514 | 20 qtrs · 2009-03-31 → 2025-06-30 | 0/9 | — | N/A | N/A | — | 2600 filings · 2016-12-01 → 2026-11-24 | cash missing ×9; debt missing ×1; shares missing ×8; window span ×9; no adj. EPS | Gaps |
| PBR.A | PETROBRAS - PETROLEO BRASILEIRO SA | Stock | 2016-11-28 → 2026-11-27 · 2,514 | 20 qtrs · 2009-03-31 → 2025-06-30 | 0/9 | — | N/A | N/A | — | — | cash missing ×9; debt missing ×1; shares missing ×8; window span ×9; no adj. EPS | Gaps |
| PCAR | PACCAR Inc | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 74 qtrs · 2008-06-30 → 2026-09-30 | 7/40 | — | 48/51 | 5.25 | — | 40 filings · 2017-02-21 → 2026-10-28 | fundamentals gaps ×1; debt missing ×33 | Gaps |
| PCG | PG&E CORP | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-06-30 → 2026-06-30 | 32/40 | 19.4× | 47/51 | 1.38 | — | 40 filings · 2017-02-16 → 2026-10-22 | fundamentals gaps ×1 | Gaps |
| PEG | PUBLIC SERVICE ENTERPRISE GROUP INC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-06-30 → 2026-06-30 | 36/40 | 24.9× | 47/51 | 4.02 | — | 40 filings · 2017-02-27 → 2026-11-02 | fundamentals gaps ×1 | Gaps |
| PEP | PEPSICO INC | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 73 qtrs · 2008-09-06 → 2026-09-05 | 40/40 | 19.0× | 48/51 | 7.96 | — | 40 filings · 2017-02-15 → 2026-10-08 | fundamentals gaps ×1 | Gaps |
| PFE | PFIZER INC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-29 → 2026-09-27 | 39/40 | 32.3× | 48/51 | 0.72 | — | 40 filings · 2017-02-23 → 2026-11-03 | fundamentals gaps ×1 | Gaps |
| PG | PROCTER & GAMBLE Co | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-09-30 → 2026-09-30 | 15/40 | 23.0× | 48/51 | 6.64 | 5 metrics · 117 rows · 2020-03-31 → 2026-09-30 | 40 filings · 2017-01-20 → 2026-10-22 | sti missing ×25 | Gaps |
| PGR | PROGRESSIVE CORP/OH/ | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 10.6× | 48/51 | 19.07 | — | 40 filings · 2017-03-01 → 2026-11-02 | fundamentals gaps ×1 | Gaps |
| PH | PARKER-HANNIFIN CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-09-30 → 2026-09-30 | 30/40 | 31.7× | 49/51 | 29.11 | — | 40 filings · 2017-02-07 → 2026-11-05 | fundamentals gaps ×1; sti missing ×10 | Gaps |
| PKG | PACKAGING CORP OF AMERICA | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 29/40 | 28.8× | 44/51 | 8.13 | — | 40 filings · 2017-02-28 → 2026-11-05 | fundamentals gaps ×1; sti missing ×11 | Gaps |
| PLTR | Palantir Technologies Inc. | Stock | 2020-09-30 → 2026-11-27 · 1,548 | 29 qtrs · 2019-09-30 → 2026-09-30 | 0/28 | — | 21/25 | 1.43 | — | 25 filings · 2020-11-13 → 2026-11-03 | fundamentals gaps ×1; debt missing ×13 | Gaps |
| PM | Philip Morris International Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 25.4× | 48/51 | 6.84 | — | 40 filings · 2017-02-14 → 2026-10-23 | fundamentals gaps ×1 | Gaps |
| PNC | PNC Financial Services Group, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 20.4× | 48/51 | 18.79 | — | 40 filings · 2017-02-28 → 2026-11-03 | fundamentals gaps ×2 | Gaps |
| PNR | Pentair plc | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-27 → 2026-09-30 | 40/40 | 14.8× | 48/51 | 3.77 | — | 40 filings · 2017-02-21 → 2026-10-27 | fundamentals gaps ×1 | Gaps |
| PNW | PINNACLE WEST CAPITAL CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 40/40 | 24.4× | 48/51 | 5.31 | — | 40 filings · 2017-02-24 → 2026-11-03 | fundamentals gaps ×1 | Gaps |
| PODD | INSULET CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 67 qtrs · 2010-03-31 → 2026-09-30 | 15/40 | 20.5× | 31/51 | 6.12 | — | 40 filings · 2017-02-28 → 2026-11-04 | fundamentals gaps ×1; sti missing ×19 | Gaps |
| PPG | PPG INDUSTRIES INC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 32/38 | 13.0× | 48/51 | 7.00 | — | 40 filings · 2017-02-16 → 2026-10-28 | fundamentals gaps ×3; window span ×6 | Gaps |
| PPL | PPL Corp | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 72 qtrs · 2008-06-30 → 2026-03-31 | 40/40 | 27.0× | 36/51 | 1.59 | — | 40 filings · 2017-02-17 → 2026-11-06 | fundamentals gaps ×1 | Gaps |
| PRU | PRUDENTIAL FINANCIAL INC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-06-30 → 2026-09-30 | 12/40 | 10.5× | 45/51 | 10.98 | — | 40 filings · 2017-02-17 → 2026-11-04 | sti missing ×26 | Gaps |
| PS | Pershing Square Inc. | Stock | 2026-04-29 → 2026-11-27 · 148 | 6 qtrs · 2025-03-31 → 2026-09-30 | 0/6 | — | N/A | N/A | — | 3 filings · 2026-06-04 → 2026-11-06 | window span ×1; no adj. EPS | Gaps |
| PSA | Public Storage | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 8/14 | 36.7× | 48/51 | 9.54 | — | 40 filings · 2017-03-01 → 2026-10-26 | fundamentals gaps ×27; window span ×6 | Gaps |
| PSX | Phillips 66 | Stock | 2012-04-12 → 2026-11-25 · 3,678 | 63 qtrs · 2011-03-31 → 2026-09-30 | 18/36 | 29.9× | 48/51 | 31.28 | — | 40 filings · 2017-02-17 → 2026-10-28 | price gaps ×12 | Gaps |
| PTC | PTC Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-07-04 → 2026-09-30 | 22/40 | 23.2× | 46/51 | 8.93 | — | 40 filings · 2017-02-09 → 2026-11-20 | sti missing ×15 | Gaps |
| PWR | Quanta Services, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 52.0× | 30/51 | 11.04 | — | 40 filings · 2017-03-01 → 2026-10-29 | fundamentals gaps ×1 | Gaps |
| PYPL | PayPal Holdings, Inc. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 51 qtrs · 2014-03-31 → 2026-09-30 | 37/40 | 10.2× | 44/46 | 5.24 | — | 40 filings · 2017-02-08 → 2026-10-27 | fundamentals gaps ×1; debt missing ×3 | Gaps |
| Q | QNITY ELECTRONICS, INC. | Stock | 2025-10-27 → 2026-11-25 · 273 | 9 qtrs · 2024-09-30 → 2026-09-30 | 4/8 | 37.9× | 1/5 | 3.30 | — | 5 filings · 2025-11-18 → 2026-11-04 | fundamentals gaps ×1; window span ×1 | Gaps |
| QCOM | QUALCOMM INC/DE | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 74 qtrs · 2008-06-29 → 2026-09-27 | 40/40 | 25.6× | 49/51 | 12.70 | — | 40 filings · 2017-01-25 → 2026-11-04 | fundamentals gaps ×1 | Gaps |
| RDDT | Reddit, Inc. | Stock | 2024-03-21 → 2026-11-25 · 674 | 15 qtrs · 2023-03-31 → 2026-09-30 | 0/15 | — | 8/11 | 4.90 | — | 11 filings · 2024-05-08 → 2026-10-30 | debt missing ×7 | Gaps |
| REGN | REGENERON PHARMACEUTICALS, INC. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 70 qtrs · 2009-06-30 → 2026-09-30 | 27/40 | 16.9× | 48/51 | 41.66 | — | 40 filings · 2017-02-09 → 2026-10-30 | fundamentals gaps ×1; debt missing ×13 | Gaps |
| RF | Regions Financial Corporation | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 25/30 | 13.3× | 48/51 | 2.56 | — | 40 filings · 2017-02-24 → 2026-11-09 | fundamentals gaps ×11; window span ×5 | Gaps |
| RJF | RAYMOND JAMES FINANCIAL, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 35/39 | 11.0× | 42/51 | 11.91 | — | 40 filings · 2017-02-08 → 2026-11-24 | fundamentals gaps ×2; window span ×3; price gaps ×1 | Gaps |
| RKLB | ROCKET LAB CORP | Stock | 2021-08-24 → 2026-11-25 · 1,321 | 25 qtrs · 2020-09-30 → 2026-09-30 | 0/24 | — | 13/25 | -0.36 | — | 25 filings · 2020-11-16 → 2026-11-09 | fundamentals gaps ×1 | Gaps |
| ROK | ROCKWELL AUTOMATION, INC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-06-30 → 2026-09-30 | 34/40 | 31.2× | 49/51 | 12.54 | — | 40 filings · 2017-02-02 → 2026-11-12 | fundamentals gaps ×1; sti missing ×6 | Gaps |
| ROL | ROLLINS, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 9/40 | 27.1× | 21/51 | 1.09 | — | 40 filings · 2017-02-24 → 2026-10-22 | fundamentals gaps ×1; debt missing ×31 | Gaps |
| ROP | ROPER TECHNOLOGIES, INC. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 21.9× | 48/51 | 25.34 | — | 40 filings · 2017-02-27 → 2026-11-02 | fundamentals gaps ×1 | Gaps |
| ROST | Ross Stores, Inc. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 70 qtrs · 2009-05-02 → 2026-08-01 | 10/40 | 30.1× | 49/51 | 8.26 | — | 40 filings · 2016-12-07 → 2026-09-01 | sti missing ×30 | Gaps |
| RSG | REPUBLIC SERVICES, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 26.7× | 48/51 | 7.23 | — | 40 filings · 2017-02-17 → 2026-10-30 | fundamentals gaps ×1 | Gaps |
| RTX | RTX CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-06-30 → 2026-09-30 | 22/40 | 29.7× | 48/51 | 6.16 | — | 40 filings · 2017-02-09 → 2026-10-20 | fundamentals gaps ×1; sti missing ×14 | Gaps |
| RVTY | REVVITY, INC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-07-05 → 2026-10-04 | 9/40 | 57.0× | 48/51 | 2.25 | — | 40 filings · 2017-02-28 → 2026-11-10 | fundamentals gaps ×1; sti missing ×31 | Gaps |
| SBAC | SBA COMMUNICATIONS CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 32/40 | 25.2× | 41/51 | 9.27 | — | 40 filings · 2017-03-01 → 2026-11-05 | fundamentals gaps ×1; sti missing ×8 | Gaps |
| SBUX | Starbucks Corporation | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 74 qtrs · 2008-06-29 → 2026-09-27 | 40/40 | 48.4× | 49/51 | 2.21 | — | 40 filings · 2017-01-31 → 2026-11-12 | fundamentals gaps ×1 | Gaps |
| SCCO | SOUTHERN COPPER CORP/ | Stock | 2016-11-28 → 2026-11-27 · 2,514 | 74 qtrs · 2008-06-30 → 2026-09-30 | 35/40 | 21.4× | 17/51 | 7.57 | — | 40 filings · 2017-03-01 → 2026-10-30 | fundamentals gaps ×1; shares missing ×5 | Gaps |
| SCHW | SCHWAB CHARLES CORP | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 16.0× | 48/51 | 5.85 | — | 40 filings · 2017-02-23 → 2026-11-06 | fundamentals gaps ×1 | Gaps |
| SHW | THE SHERWIN-WILLIAMS COMPANY | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 33.5× | 48/51 | 10.87 | — | 40 filings · 2017-02-22 → 2026-10-27 | fundamentals gaps ×1 | Gaps |
| SLB | SLB LIMITED/NV | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 24/40 | 22.3× | 48/51 | 2.04 | — | 40 filings · 2017-01-25 → 2026-10-28 | cash missing ×16 | Gaps |
| SMCI | Super Micro Computer, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 65 qtrs · 2010-09-30 → 2026-09-30 | 3/40 | 6.5× | 42/47 | 4.75 | — | 36 filings · 2017-02-07 → 2026-11-06 | debt missing ×3; sti missing ×37 | Gaps |
| SNA | Snap-on Inc | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-07-04 → 2026-10-03 | 40/40 | 18.1× | 48/51 | 19.23 | — | 40 filings · 2017-02-09 → 2026-10-22 | fundamentals gaps ×1 | Gaps |
| SNDK | Sandisk Corporation | Stock | 2025-02-13 → 2026-11-27 · 446 | 12 qtrs · 2023-12-29 → 2026-10-02 | 2/11 | 23.0× | 3/8 | 15.70 | — | 8 filings · 2025-03-07 → 2026-10-30 | fundamentals gaps ×1; debt missing ×2; window span ×1 | Gaps |
| SNOW | SNOWFLAKE INC. | Stock | 2020-09-16 → 2026-11-27 · 1,558 | 28 qtrs · 2019-10-31 → 2026-07-31 | 0/27 | — | 16/24 | -3.12 | — | 24 filings · 2020-12-03 → 2026-09-04 | fundamentals gaps ×1 | Gaps |
| SNPS | SYNOPSYS INC | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 69 qtrs · 2009-07-31 → 2026-07-31 | 27/40 | 121.8× | 48/51 | 5.71 | — | 40 filings · 2016-12-12 → 2026-08-26 | fundamentals gaps ×1; sti missing ×13 | Gaps |
| SO | SOUTHERN CO | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 72 qtrs · 2008-06-30 → 2026-03-31 | 40/40 | 28.7× | 41/51 | 3.91 | — | 40 filings · 2017-02-22 → 2026-11-05 | fundamentals gaps ×1 | Gaps |
| SOLV | SOLVENTUM CORPORATION | Stock | 2024-03-26 → 2026-11-25 · 671 | 15 qtrs · 2023-03-31 → 2026-09-30 | 11/15 | 46.9× | 8/11 | 0.90 | — | 11 filings · 2024-05-10 → 2026-11-05 | price gaps ×1 | Gaps |
| SPG | SIMON PROPERTY GROUP, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-06-30 → 2026-09-30 | 4/40 | 35.8× | 18/51 | 13.86 | — | 40 filings · 2017-02-24 → 2026-11-06 | fundamentals gaps ×1; shares missing ×13; sti missing ×36 | Gaps |
| SPGI | S&P Global Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 10/40 | 21.6× | 44/51 | 16.82 | — | 40 filings · 2017-02-09 → 2026-10-28 | fundamentals gaps ×1; sti missing ×30 | Gaps |
| STLD | Steel Dynamics, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-06-30 → 2026-09-30 | 25/40 | 17.4× | 48/51 | 13.53 | — | 40 filings · 2017-02-28 → 2026-10-23 | fundamentals gaps ×3; sti missing ×15 | Gaps |
| STX | Seagate Technology Holdings plc | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 69 qtrs · 2009-10-02 → 2026-10-02 | 3/40 | 41.3× | 47/51 | 19.06 | — | 40 filings · 2017-01-26 → 2026-10-29 | sti missing ×33 | Gaps |
| STZ | CONSTELLATION BRANDS, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 69 qtrs · 2009-08-31 → 2026-08-31 | 0/40 | — | N/A | N/A | — | 40 filings · 2017-01-05 → 2026-10-07 | fundamentals gaps ×1; shares missing ×40; no adj. EPS | Gaps |
| SWK | STANLEY BLACK & DECKER, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-07-04 → 2026-10-03 | 40/40 | 15.2× | 48/51 | 5.59 | — | 40 filings · 2017-02-15 → 2026-11-04 | fundamentals gaps ×1 | Gaps |
| SWKS | Skyworks Solutions, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 71 qtrs · 2009-04-03 → 2026-10-02 | 23/40 | 71.9× | 49/51 | 1.14 | — | 40 filings · 2017-02-07 → 2026-11-10 | fundamentals gaps ×1; debt missing ×17; sti missing ×5 | Gaps |
| SYK | STRYKER CORP | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 30.3× | 48/51 | 9.39 | — | 40 filings · 2017-02-09 → 2026-10-30 | fundamentals gaps ×1 | Gaps |
| SYY | Sysco Corporation | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-09-27 → 2026-09-26 | 18/40 | 21.0× | 46/51 | 3.76 | — | 40 filings · 2017-02-07 → 2026-11-04 | sti missing ×22 | Gaps |
| T | AT&T INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 36/40 | 16.4× | 41/51 | 1.83 | — | 40 filings · 2017-02-17 → 2026-10-21 | fundamentals gaps ×1 | Gaps |
| TDG | TransDigm Group Incorporated | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-27 → 2026-09-30 | 40/40 | 24.7× | 14/51 | 35.51 | — | 40 filings · 2017-02-08 → 2026-11-10 | fundamentals gaps ×1 | Gaps |
| TDY | TELEDYNE TECHNOLOGIES INC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-28 → 2026-09-27 | 37/40 | 28.3× | 48/51 | 21.85 | — | 40 filings · 2017-03-02 → 2026-10-23 | fundamentals gaps ×1; cash missing ×3 | Gaps |
| TECH | BIO-TECHNE Corp | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 69 qtrs · 2009-09-30 → 2026-09-30 | 32/40 | 61.7× | 47/51 | 1.10 | — | 40 filings · 2017-02-09 → 2026-11-06 | sti missing ×8 | Gaps |
| TEL | TE CONNECTIVITY PLC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-27 → 2026-09-25 | 40/40 | 20.3× | 49/51 | 11.06 | — | 40 filings · 2017-01-26 → 2026-11-09 | fundamentals gaps ×1 | Gaps |
| TER | TERADYNE, INC. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 77 qtrs · 2009-07-05 → 2026-09-27 | 16/40 | 44.5× | 48/51 | 8.70 | — | 40 filings · 2017-03-01 → 2026-10-30 | cash missing ×1; debt missing ×7; sti missing ×21; window span ×3 | Gaps |
| TFC | TRUIST FINANCIAL CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 34/40 | 22.6× | 48/51 | 3.89 | — | 40 filings · 2017-02-21 → 2026-10-28 | fundamentals gaps ×1 | Gaps |
| TGT | TARGET CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-08-02 → 2026-10-31 | 13/40 | 15.6× | 50/52 | 10.77 | — | 40 filings · 2017-03-08 → 2026-11-25 | fundamentals gaps ×4; sti missing ×27 | Gaps |
| TJX | The TJX Companies, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-07-26 → 2026-08-01 | 11/40 | 28.0× | 49/51 | 5.40 | — | 39 filings · 2017-03-28 → 2026-08-28 | fundamentals gaps ×1; sti missing ×29 | Gaps |
| TMO | THERMO FISHER SCIENTIFIC INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-28 → 2026-09-26 | 12/40 | 37.2× | 48/51 | 18.96 | — | 40 filings · 2017-02-28 → 2026-10-30 | fundamentals gaps ×1; sti missing ×28 | Gaps |
| TMUS | T-MOBILE US, INC. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 70 qtrs · 2009-06-30 → 2026-09-30 | 1/40 | 11.8× | 48/51 | 10.37 | — | 40 filings · 2017-02-14 → 2026-10-28 | fundamentals gaps ×1; sti missing ×39 | Gaps |
| TRI | THOMSON REUTERS CORPORATION | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 9 qtrs · 2017-06-30 → 2025-06-30 | 0/9 | — | N/A | N/A | — | 203 filings · 2016-12-01 → 2026-11-12 | debt missing ×5; shares missing ×6; window span ×6; no adj. EPS | Gaps |
| TRMB | TRIMBLE INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-07-03 → 2026-10-02 | 9/40 | 29.0× | 50/52 | -0.69 | — | 40 filings · 2017-02-24 → 2026-11-04 | fundamentals gaps ×1; sti missing ×31 | Gaps |
| TROW | PRICE T ROWE GROUP INC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 0/40 | — | 48/51 | 9.88 | — | 40 filings · 2017-02-07 → 2026-10-29 | fundamentals gaps ×1; debt missing ×40 | Gaps |
| TRV | Travelers Companies, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 35/40 | 9.4× | 48/51 | 38.04 | — | 40 filings · 2017-02-16 → 2026-10-16 | fundamentals gaps ×5; cash missing ×5 | Gaps |
| TSCO | TRACTOR SUPPLY CO /DE/ | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-27 → 2026-09-26 | 40/40 | 18.2× | 41/52 | 1.85 | — | 40 filings · 2017-02-23 → 2026-11-05 | fundamentals gaps ×1 | Gaps |
| TSLA | Tesla, Inc. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 67 qtrs · 2010-03-31 → 2026-09-30 | 21/40 | 506.2× | 33/51 | 0.91 | 5 metrics · 194 rows · 2014-03-31 → 2026-09-30 | 40 filings · 2017-03-01 → 2026-10-22 | fundamentals gaps ×1; sti missing ×7 | Gaps |
| TSM | Taiwan Semiconductor Manufacturing Company Limited | Stock | 2016-11-28 → 2026-11-27 · 2,514 | 61 qtrs · 2011-09-30 → 2026-09-30 | 40/40 | — | N/A | N/A | — | 530 filings · 2016-12-09 → 2026-11-25 | no adj. EPS | Gaps |
| TT | TRANE TECHNOLOGIES PLC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-06-30 → 2026-09-30 | 25/40 | 27.8× | 48/51 | 14.16 | — | 40 filings · 2017-02-13 → 2026-10-29 | fundamentals gaps ×1; cash missing ×15 | Gaps |
| TTWO | TAKE-TWO INTERACTIVE SOFTWARE, INC. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 72 qtrs · 2009-07-31 → 2026-09-30 | 12/40 | — | 44/51 | -1.29 | — | 40 filings · 2017-02-08 → 2026-11-09 | debt missing ×11 | Gaps |
| TWLO | TWILIO INC. | Stock | 2016-06-23 → 2026-11-25 · 2,622 | 45 qtrs · 2015-06-30 → 2026-09-30 | 7/40 | 109.0× | 20/42 | 7.97 | — | 40 filings · 2017-02-22 → 2026-10-30 | fundamentals gaps ×1 | Gaps |
| TXN | TEXAS INSTRUMENTS INC | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 73 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 35.3× | 48/51 | 7.72 | — | 40 filings · 2017-02-23 → 2026-10-23 | fundamentals gaps ×1 | Gaps |
| TXT | TEXTRON INC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 68 qtrs · 2009-04-04 → 2026-10-03 | 0/34 | — | 23/51 | 5.11 | — | 40 filings · 2017-02-22 → 2026-10-29 | fundamentals gaps ×9; debt missing ×34; window span ×5 | Gaps |
| TYL | TYLER TECHNOLOGIES, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 67 qtrs · 2010-03-31 → 2026-09-30 | 24/40 | 53.0× | 48/51 | 7.94 | — | 40 filings · 2017-02-22 → 2026-10-28 | fundamentals gaps ×1; debt missing ×16 | Gaps |
| UAL | United Airlines Holdings, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 32/40 | 11.8× | 33/51 | 10.91 | — | 40 filings · 2017-02-23 → 2026-10-21 | fundamentals gaps ×1 | Gaps |
| UDR | UDR, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 40/40 | 18.5× | 48/51 | 2.12 | — | 40 filings · 2017-02-21 → 2026-11-03 | fundamentals gaps ×1 | Gaps |
| UHS | UNIVERSAL HEALTH SERVICES, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 40/40 | 10.4× | 48/51 | 23.86 | — | 40 filings · 2017-02-28 → 2026-11-06 | fundamentals gaps ×1 | Gaps |
| ULTA | ULTA BEAUTY, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 66 qtrs · 2010-05-01 → 2026-08-01 | 4/40 | 18.0× | 49/51 | 27.45 | — | 40 filings · 2016-12-01 → 2026-08-27 | debt missing ×31; sti missing ×20 | Gaps |
| UNH | UnitedHealth Group Incorporated | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 18.5× | 48/51 | 17.55 | 4 metrics · 83 rows · 2020-03-31 → 2026-09-30 | 40 filings · 2017-02-08 → 2026-11-03 | fundamentals gaps ×1 | Gaps |
| UNP | UNION PACIFIC CORP | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 23.2× | 48/51 | 12.84 | — | 40 filings · 2017-02-03 → 2026-10-22 | fundamentals gaps ×1 | Gaps |
| UPS | United Parcel Service, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 37/40 | 20.0× | 48/51 | 5.20 | — | 40 filings · 2017-02-21 → 2026-11-04 | fundamentals gaps ×1; sti missing ×3 | Gaps |
| URI | United Rentals, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 66 qtrs · 2010-03-31 → 2026-09-30 | 38/39 | 23.0× | 46/51 | 39.20 | — | 40 filings · 2017-01-25 → 2026-10-21 | fundamentals gaps ×1; window span ×1 | Gaps |
| USB | US BANCORP \DE\ | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 7.3× | 48/51 | 5.13 | — | 40 filings · 2017-02-23 → 2026-11-05 | fundamentals gaps ×1 | Gaps |
| V | VISA INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 0/40 | — | 5/5 | 12.33 | 8 metrics · 334 rows · 2014-03-31 → 2026-09-30 | 40 filings · 2017-02-02 → 2026-11-05 | fundamentals gaps ×1; shares missing ×40; sti missing ×9 | Gaps |
| VEEV | Veeva Systems Inc. | Stock | 2013-10-16 → 2026-11-25 · 3,298 | 58 qtrs · 2012-04-30 → 2026-07-31 | 0/40 | — | 48/51 | 6.11 | — | 40 filings · 2016-12-08 → 2026-08-27 | debt missing ×40 | Gaps |
| VICI | VICI Properties Inc. | Stock | 2018-01-02 → 2026-11-25 · 2,238 | 36 qtrs · 2017-12-31 → 2026-09-30 | 31/36 | 17.6× | 33/37 | 2.18 | — | 37 filings · 2017-11-13 → 2026-10-28 | sti missing ×2 | Gaps |
| VLO | VALERO ENERGY CORP/TX | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 38/40 | 8.0× | 48/51 | 44.39 | — | 40 filings · 2017-02-23 → 2026-10-28 | fundamentals gaps ×1 | Gaps |
| VLTO | VERALTO CORPORATION | Stock | 2023-10-04 → 2026-11-25 · 790 | 17 qtrs · 2022-09-30 → 2026-10-02 | 12/16 | 22.4× | 9/13 | 4.05 | — | 13 filings · 2023-10-26 → 2026-10-30 | fundamentals gaps ×1; window span ×1 | Gaps |
| VMC | VULCAN MATERIALS COMPANY | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 28.2× | 48/51 | 8.44 | — | 40 filings · 2017-02-24 → 2026-10-29 | fundamentals gaps ×1 | Gaps |
| VMRK | Vivmark Residential | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 3/40 | 25.6× | 47/51 | 2.31 | — | 40 filings · 2017-02-23 → 2026-11-09 | fundamentals gaps ×1; sti missing ×37 | Gaps |
| VRSK | Verisk Analytics, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 68 qtrs · 2010-03-31 → 2026-09-30 | 8/40 | 23.9× | 36/51 | 6.59 | — | 40 filings · 2017-02-21 → 2026-11-05 | sti missing ×32 | Gaps |
| VRSN | VERISIGN INC/CA | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 29.7× | 9/51 | 6.24 | — | 40 filings · 2017-02-17 → 2026-10-22 | fundamentals gaps ×1 | Gaps |
| VRTX | VERTEX PHARMACEUTICALS INC / MA | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 71 qtrs · 2009-03-31 → 2026-09-30 | 3/40 | 36.4× | 48/51 | 15.53 | — | 40 filings · 2017-02-23 → 2026-11-03 | debt missing ×32 | Gaps |
| VTR | Ventas, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 1/34 | 52.6× | 48/51 | 0.53 | — | 40 filings · 2017-02-14 → 2026-10-28 | fundamentals gaps ×7; sti missing ×33; window span ×4 | Gaps |
| VZ | Verizon Communications Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 15.7× | 48/51 | 3.93 | — | 40 filings · 2017-02-21 → 2026-10-29 | fundamentals gaps ×1 | Gaps |
| WAB | WESTINGHOUSE AIR BRAKE TECHNOLOGIES CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 40/40 | 34.5× | 45/51 | 8.05 | — | 40 filings · 2017-02-28 → 2026-10-21 | fundamentals gaps ×1 | Gaps |
| WAT | Waters Corporation | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 97 qtrs · 2008-06-28 → 2026-10-03 | 1/40 | 194.0× | 44/51 | 2.33 | — | 40 filings · 2017-02-24 → 2026-11-10 | cash missing ×15; debt missing ×14; sti missing ×22; window span ×37 | Gaps |
| WDC | WESTERN DIGITAL CORPORATION | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 73 qtrs · 2008-09-26 → 2026-10-02 | 11/40 | 28.7× | 43/51 | 25.84 | — | 40 filings · 2017-02-07 → 2026-10-23 | sti missing ×20 | Gaps |
| WEC | WEC ENERGY GROUP, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 24.6× | 12/51 | 4.81 | — | 40 filings · 2017-02-28 → 2026-10-30 | fundamentals gaps ×1 | Gaps |
| WELL | WELLTOWER INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 71 qtrs · 2009-03-31 → 2026-09-30 | 36/39 | 142.2× | 48/51 | 2.30 | — | 40 filings · 2017-02-22 → 2026-10-27 | fundamentals gaps ×2; window span ×3 | Gaps |
| WFC | WELLS        FARGO & COMPANY/MN | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 18.1× | 48/51 | 7.08 | — | 40 filings · 2017-03-01 → 2026-10-28 | fundamentals gaps ×1 | Gaps |
| WM | Waste Management, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 27.5× | 48/51 | 7.62 | — | 40 filings · 2017-02-16 → 2026-10-28 | fundamentals gaps ×1 | Gaps |
| WMB | WILLIAMS COMPANIES, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-06-30 → 2026-06-30 | 39/40 | 33.5× | 47/51 | 2.51 | — | 40 filings · 2017-02-22 → 2026-11-02 | fundamentals gaps ×1 | Gaps |
| WMT | Walmart Inc. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 74 qtrs · 2008-07-31 → 2026-10-31 | 40/40 | 39.7× | 50/52 | 2.61 | — | 40 filings · 2016-12-01 → 2026-08-28 | fundamentals gaps ×1 | Gaps |
| WRB | BERKLEY W R CORP | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 0/40 | — | 48/51 | 4.73 | — | 40 filings · 2017-02-28 → 2026-11-02 | fundamentals gaps ×2; debt missing ×40 | Gaps |
| WSM | WILLIAMS-SONOMA, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-08-02 → 2026-11-01 | 17/40 | — | 50/52 | 10.18 | — | 41 filings · 2016-12-07 → 2026-11-24 | debt missing ×23 | Gaps |
| WST | WEST PHARMACEUTICAL SERVICES, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 40/40 | 41.7× | 48/51 | 8.91 | — | 40 filings · 2017-02-28 → 2026-10-29 | fundamentals gaps ×1 | Gaps |
| WTW | WILLIS TOWERS WATSON PLC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 11/40 | 17.2× | 48/51 | 16.27 | — | 40 filings · 2017-03-01 → 2026-10-29 | fundamentals gaps ×1; sti missing ×29 | Gaps |
| WY | WEYERHAEUSER COMPANY | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-29 → 2026-09-30 | 3/40 | 22.8× | 19/51 | 0.64 | — | 40 filings · 2017-02-24 → 2026-10-30 | fundamentals gaps ×1; sti missing ×37 | Gaps |
| WYNN | WYNN RESORTS, LIMITED | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 71 qtrs · 2009-03-31 → 2026-09-30 | 9/40 | 18.5× | 48/51 | 3.49 | — | 40 filings · 2017-02-24 → 2026-11-05 | sti missing ×20 | Gaps |
| XEL | XCEL ENERGY INC | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 25.7× | 48/51 | 4.29 | — | 40 filings · 2017-02-24 → 2026-10-29 | fundamentals gaps ×1 | Gaps |
| XOM | ExxonMobil Holdings Corporation | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 34/40 | 16.1× | 0/2 | — | 6 metrics · 90 rows · 2022-03-31 → 2026-06-30 | 39 filings · 2017-02-22 → 2026-08-03 | fundamentals gaps ×1; debt missing ×2 | Gaps |
| XYL | Xylem Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 65 qtrs · 2010-09-30 → 2026-09-30 | 2/40 | 24.0× | 48/51 | 4.52 | — | 40 filings · 2017-02-23 → 2026-10-27 | fundamentals gaps ×1; sti missing ×38 | Gaps |
| YUM | YUM! BRANDS, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 77 qtrs · 2008-09-06 → 2026-09-30 | 8/39 | 12.4× | 48/51 | 12.46 | — | 40 filings · 2017-02-22 → 2026-11-06 | sti missing ×31; window span ×1 | Gaps |
| ZBH | ZIMMER BIOMET HOLDINGS, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 37/40 | 23.7× | 48/51 | 3.96 | — | 40 filings · 2017-03-01 → 2026-11-04 | fundamentals gaps ×1 | Gaps |
| ZBRA | Zebra Technologies Corporation | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-07-04 → 2026-10-03 | 40/40 | 27.4× | 48/51 | 12.24 | — | 40 filings · 2017-02-27 → 2026-11-03 | fundamentals gaps ×1 | Gaps |
| ZTS | Zoetis Inc. | Stock | 2013-02-01 → 2026-11-25 · 3,476 | 59 qtrs · 2012-04-01 → 2026-09-30 | 10/40 | 13.3× | 45/51 | 5.88 | — | 40 filings · 2017-02-16 → 2026-11-05 | sti missing ×30 | Gaps |
| ABNB | Airbnb, Inc. | Stock | 2020-12-10 → 2026-11-27 · 1,498 | 27 qtrs · 2020-03-31 → 2026-09-30 | 20/27 | 31.4× | 12/12 | 5.34 | — | 24 filings · 2021-02-26 → 2026-11-05 |  | Complete |
| ACN | Accenture plc | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-11-30 → 2026-08-31 | 40/40 | 11.9× | 49/51 | 13.56 | — | 40 filings · 2016-12-21 → 2026-10-16 |  | Complete |
| ACWI | iShares MSCI ACWI ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| ACWX | iShares MSCI ACWI ex U.S. ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| ADSK | AUTODESK, INC. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 75 qtrs · 2008-04-30 → 2026-10-31 | 31/40 | 29.6× | 50/52 | 8.80 | — | 41 filings · 2016-12-01 → 2026-11-25 |  | Complete |
| AGG | iShares Core U.S. Aggregate Bond ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| ALLE | Allegion plc | Stock | 2013-11-18 → 2026-11-25 · 3,275 | 55 qtrs · 2013-03-31 → 2026-09-30 | 40/40 | 19.1× | 48/51 | 8.03 | — | 40 filings · 2017-02-17 → 2026-10-22 |  | Complete |
| AOS | A. O. Smith Corporation | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-30 → 2026-09-30 | 40/40 | 15.7× | 44/51 | 3.58 | — | 40 filings · 2017-02-17 → 2026-10-29 |  | Complete |
| APP | AppLovin Corporation | Stock | 2021-04-15 → 2026-11-27 · 1,413 | 27 qtrs · 2020-03-31 → 2026-09-30 | 20/27 | 19.3× | 20/23 | 14.86 | — | 23 filings · 2021-05-14 → 2026-11-04 |  | Complete |
| ARKK | ARK Innovation ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| ASML | ASML Holding NV | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 63 qtrs · 2011-03-27 → 2026-09-27 | 40/40 | 13.6× | 42/42 | 39.34 | 5 metrics · 145 rows · 2019-03-31 → 2026-09-27 | 101 filings · 2017-01-18 → 2026-10-14 | 6-K derived | Complete |
| AVDE | Avantis International Equity ETF | ETF | 2019-09-26 → 2026-11-27 · 1,803 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| AVDV | Avantis International Small Cap Value ETF | ETF | 2019-09-26 → 2026-11-27 · 1,803 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| AVEM | Avantis Emerging Markets Equity ETF | ETF | 2019-09-19 → 2026-11-27 · 1,808 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| AVLV | Avantis U.S. Large Cap Value ETF | ETF | 2021-09-23 → 2026-11-27 · 1,301 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| AVUS | Avantis U.S. Equity ETF | ETF | 2019-09-26 → 2026-11-27 · 1,803 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| AVUV | Avantis U.S. Small Cap Value ETF | ETF | 2019-09-26 → 2026-11-27 · 1,803 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| AZO | AutoZone, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 72 qtrs · 2008-11-22 → 2026-08-29 | 40/40 | 19.2× | 49/51 | 152.55 | — | 40 filings · 2016-12-14 → 2026-10-26 |  | Complete |
| BALL | BALL CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 72 qtrs · 2009-06-28 → 2026-09-30 | 40/40 | 28.6× | 45/51 | 1.97 | — | 40 filings · 2017-03-02 → 2026-11-03 |  | Complete |
| BBJP | JPMorgan BetaBuilders Japan ETF | ETF | 2018-06-18 → 2026-11-27 · 2,124 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| BF.B | BROWN FORMAN CORP | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 69 qtrs · 2009-07-31 → 2026-07-31 | 40/40 | 19.1× | 47/51 | 1.55 | — | 40 filings · 2016-12-07 → 2026-09-02 |  | Complete |
| BIL | SPDR Bloomberg 1-3 Month T-Bill ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| BINC | iShares Flexible Income Active ETF | ETF | 2023-05-23 → 2026-11-27 · 883 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| BIV | Vanguard Intermediate-Term Bond ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| BND | Vanguard Total Bond Market ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| BNDX | Vanguard Total International Bond ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| BOXX | Alpha Architect 1-3 Month Box ETF | ETF | 2022-12-28 → 2026-11-27 · 983 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| BSV | Vanguard Short-Term Bond ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| CACB | CIBC Active Investment Grade Corporate Bond ETF | ETF | 2019-03-04 → 2026-11-27 · 1,944 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| CASH | Global X High Interest Savings ETF | ETF | 2021-11-03 → 2026-11-27 · 1,273 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| CBIL | Global X 0-3 Month T-Bill ETF | ETF | 2023-04-14 → 2026-11-27 · 911 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| CBIL.U | Global X 0-3 Month T-Bill ETF | ETF | 2025-02-28 → 2026-11-27 · 440 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| CEG | CONSTELLATION ENERGY CORPORATION | Stock | 2022-01-19 → 2026-11-27 · 1,220 | 23 qtrs · 2020-03-31 → 2026-06-30 | 18/22 | 36.1× | 15/20 | 10.29 | — | 20 filings · 2022-02-25 → 2026-11-09 |  | Complete |
| CGDV | Capital Group Dividend Value ETF | ETF | 2022-02-24 → 2026-11-27 · 1,195 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| CGGR | Capital Group Growth ETF | ETF | 2022-02-24 → 2026-11-27 · 1,195 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| CHTR | Charter Communications, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 67 qtrs · 2010-03-31 → 2026-09-30 | 40/40 | 26.2× | 40/51 | 9.60 | — | 40 filings · 2017-02-16 → 2026-11-06 |  | Complete |
| CIBR | First Trust NASDAQ Cybersecurity ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| CMR | iShares Premium Money Market ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| CORO | iShares International Country Rotation Active ETF | ETF | 2024-12-06 → 2026-11-27 · 495 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| COST | COSTCO WHOLESALE CORP /NEW | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 72 qtrs · 2008-11-23 → 2026-08-30 | 40/40 | 43.8× | 49/51 | 20.76 | 6 metrics · 249 rows · 2014-02-16 → 2026-08-30 | 40 filings · 2016-12-16 → 2026-10-07 |  | Complete |
| COWZ | Pacer US Cash Cows 100 ETF | ETF | 2016-12-22 → 2026-11-27 · 2,496 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| CPAY | Corpay, Inc | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 67 qtrs · 2010-03-31 → 2026-09-30 | 40/40 | 20.2× | 48/51 | 18.17 | — | 40 filings · 2017-03-01 → 2026-11-05 |  | Complete |
| CRWD | CROWDSTRIKE HOLDINGS, INC. | Stock | 2019-06-12 → 2026-11-27 · 1,877 | 35 qtrs · 2018-04-30 → 2026-10-31 | 2/35 | — | 20/31 | 0.12 | — | 31 filings · 2019-07-19 → 2026-11-23 |  | Complete |
| CSAV | CI High Interest Savings ETF | ETF | 2019-06-18 → 2026-11-27 · 1,870 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| CSCO | CISCO SYSTEMS, INC. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 73 qtrs · 2008-10-25 → 2026-10-24 | 40/40 | 29.2× | 47/52 | 3.75 | — | 40 filings · 2017-02-21 → 2026-11-17 |  | Complete |
| DCU | Desjardins Canadian Universe Bond Index ETF | ETF | 2017-04-06 → 2026-11-27 · 2,421 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| DFAC | Dimensional U.S. Core Equity 2 ETF | ETF | 2021-06-14 → 2026-11-27 · 1,372 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| DFAI | Dimensional International Core Equity Market ETF | ETF | 2020-11-19 → 2026-11-27 · 1,512 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| DFAS | Dimensional U.S. Small Cap ETF | ETF | 2021-06-14 → 2026-11-27 · 1,372 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| DFAT | Dimensional U.S. Targeted Value ETF | ETF | 2021-06-14 → 2026-11-27 · 1,372 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| DFIC | Dimensional International Core Equity 2 ETF | ETF | 2022-03-24 → 2026-11-27 · 1,175 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| DFIV | Dimensional International Value ETF | ETF | 2021-09-13 → 2026-11-27 · 1,309 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| DFUS | Dimensional U.S. Equity ETF | ETF | 2021-06-14 → 2026-11-27 · 1,372 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| DFUV | Dimensional U.S. Marketwide Value ETF | ETF | 2022-05-09 → 2026-11-27 · 1,144 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| DG | DOLLAR GENERAL CORP | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 66 qtrs · 2010-04-30 → 2026-07-31 | 40/40 | 16.7× | 49/51 | 7.69 | — | 40 filings · 2016-12-01 → 2026-08-27 |  | Complete |
| DGRO | iShares Core Dividend Growth ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| DGRW | WisdomTree U.S. Quality Dividend Growth Fund | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| DHR | DANAHER CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 76 qtrs · 2008-06-27 → 2026-09-25 | 40/40 | 38.5× | 48/51 | 6.12 | — | 40 filings · 2017-02-22 → 2026-10-21 |  | Complete |
| DIA | SPDR Dow Jones Industrial Average ETF Trust | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| DMEC | Desjardins Canadian Equity Index ETF | ETF | 2024-04-18 → 2026-11-27 · 657 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| DMEI | Desjardins International Equity Index ETF | ETF | 2024-04-19 → 2026-11-27 · 656 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| DMEU | Desjardins American Equity Index ETF | ETF | 2024-04-18 → 2026-11-27 · 657 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| DRAM | Roundhill Memory ETF | ETF | 2026-04-02 → 2026-11-27 · 166 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| DUHP | Dimensional U.S. High Profitability ETF | ETF | 2022-02-24 → 2026-11-27 · 1,195 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| DVY | iShares Select Dividend ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| DYNF | iShares U.S. Equity Factor Rotation Active ETF | ETF | 2019-03-21 → 2026-11-27 · 1,934 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| EEM | iShares MSCI Emerging Markets ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| EFA | iShares MSCI EAFE ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| EFG | iShares MSCI EAFE Growth ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| EFV | iShares MSCI EAFE Value ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| EFX | EQUIFAX INC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 71 qtrs · 2009-03-31 → 2026-09-30 | 36/40 | 23.2× | 48/51 | 6.19 | — | 40 filings · 2017-02-22 → 2026-10-20 |  | Complete |
| EMB | iShares J.P. Morgan USD Emerging Markets Bond ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| EMR | Emerson Electric Co. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 34.5× | 47/51 | 4.79 | — | 40 filings · 2017-02-08 → 2026-11-09 |  | Complete |
| EMXC | iShares MSCI Emerging Markets ex China ETF | ETF | 2017-07-26 → 2026-11-27 · 2,349 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| ESGU | iShares ESG Aware MSCI USA ETF | ETF | 2016-12-06 → 2026-11-27 · 2,508 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| ETN | EATON CORPORATION plc | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 60 qtrs · 2011-12-31 → 2026-09-30 | 40/40 | 47.7× | 48/51 | 10.00 | — | 40 filings · 2017-02-22 → 2026-11-03 |  | Complete |
| EWJ | iShares MSCI Japan ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| EWY | iShares MSCI South Korea ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| FANG | Diamondback Energy, Inc. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 63 qtrs · 2011-03-31 → 2026-09-30 | 32/40 | 33.2× | 48/51 | 7.43 | — | 40 filings · 2017-02-15 → 2026-11-04 |  | Complete |
| FBAL | Fidelity All-In-One Balanced ETF | ETF | 2021-01-21 → 2026-11-27 · 1,470 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| FBND | Fidelity Total Bond ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| FCCB | Fidelity Systematic Canadian Bond Index ETF | ETF | 2019-09-20 → 2026-11-27 · 1,805 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| FCIV | Fidelity International Value ETF | ETF | 2020-06-10 → 2026-11-27 · 1,624 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| FCNS | Fidelity All-in-One Conservative ETF | ETF | 2022-01-20 → 2026-11-27 · 1,170 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| FCUQ | Fidelity U.S. High Quality ETF | ETF | 2019-01-24 → 2026-11-27 · 1,970 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| FCUV | Fidelity U.S. Value ETF | ETF | 2020-06-10 → 2026-11-27 · 1,624 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| FDXF | FedEx Freight Holding Company, Inc. | Stock | 2026-05-27 → 2026-11-25 · 128 | 2 qtrs · 2025-09-30 → 2026-09-30 | 0/2 | — | 1/2 | 4.38 | — | 2 filings · 2026-08-05 → 2026-10-29 |  | Complete |
| FE | FIRSTENERGY CORP | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-03-31 → 2026-03-31 | 36/40 | 30.6× | 46/51 | 1.84 | — | 40 filings · 2017-02-21 → 2026-10-28 |  | Complete |
| FEQT | Fidelity All-in-One Equity ETF | ETF | 2022-01-20 → 2026-11-27 · 1,170 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| FGRO | Fidelity All-in-One Growth ETF | ETF | 2021-01-21 → 2026-11-27 · 1,470 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| FINN | Fidelity Global Innovators ETF | ETF | 2023-05-19 → 2026-11-27 · 886 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| FINN.U | Fidelity Global Innovators ETF Series L | ETF | 2023-05-19 → 2026-11-27 · 885 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| FLEX | FLEX LTD. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 77 qtrs · 2008-06-27 → 2026-09-25 | 39/40 | 35.9× | 49/51 | 2.77 | — | 40 filings · 2017-01-27 → 2026-10-30 |  | Complete |
| FNDF | Schwab Fundamental International Large Company Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| FNDX | Schwab Fundamental U.S. Large Company Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| FTEC | Fidelity MSCI Information Technology Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| FTV | Fortive Corporation | Stock | 2016-07-05 → 2026-11-25 · 2,615 | 47 qtrs · 2015-04-03 → 2026-10-02 | 40/40 | 26.4× | 39/42 | 2.10 | — | 40 filings · 2017-02-28 → 2026-10-28 |  | Complete |
| GDX | VanEck Gold Miners ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| GEHC | GE HEALTHCARE TECHNOLOGIES INC. | Stock | 2023-01-04 → 2026-11-25 · 978 | 19 qtrs · 2022-03-31 → 2026-09-30 | 16/19 | 15.9× | 12/16 | 4.73 | — | 16 filings · 2023-02-15 → 2026-10-28 |  | Complete |
| GLD | SPDR Gold Shares | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| GLDM | SPDR Gold MiniShares | ETF | 2018-06-26 → 2026-11-27 · 2,118 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| GOVT | iShares U.S. Treasury Bond ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| GSLC | Goldman Sachs ActiveBeta U.S. Large Cap Equity ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| HBB | Global X Canadian Select Universe Bond Index Corporate Class ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| HDV | iShares Core High Dividend ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| HLT | Hilton Worldwide Holdings Inc. | Stock | 2013-12-12 → 2026-11-25 · 3,258 | 55 qtrs · 2013-03-31 → 2026-09-30 | 38/40 | 37.6× | 48/51 | 7.40 | — | 40 filings · 2017-02-15 → 2026-10-27 |  | Complete |
| HMAX | Hamilton Canadian Financials Yield Maximizer ETF | ETF | 2023-01-23 → 2026-11-27 · 968 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| HPE | HEWLETT PACKARD ENTERPRISE COMPANY | Stock | 2015-10-19 → 2026-11-25 · 2,793 | 47 qtrs · 2015-01-31 → 2026-07-31 | 34/40 | 29.5× | 41/44 | 1.94 | — | 40 filings · 2016-12-15 → 2026-09-03 |  | Complete |
| HSIC | HENRY SCHEIN, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 71 qtrs · 2009-03-28 → 2026-09-26 | 40/40 | 23.8× | 38/51 | 3.65 | — | 40 filings · 2017-02-21 → 2026-11-03 |  | Complete |
| HXCN | Global X S&P/TSX Capped Composite Index Corporate Class ETF | ETF | 2020-02-10 → 2026-11-27 · 1,708 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| HXS | Global X S&P 500 Index Corporate Class ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| HXS.U | Global X S&P 500 Index Corporate Class ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| HXT | Global X S&P/TSX 60 Index Corporate Class ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| HXT.U | Global X S&P/TSX 60 Index Corporate Class ETF | ETF | 2016-11-28 → 2026-11-26 · 2,509 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| HYG | iShares iBoxx $ High Yield Corporate Bond ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IAGG | iShares Core International Aggregate Bond ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IAU | iShares Gold Trust | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IBIT | iShares Bitcoin Trust | ETF | 2024-01-11 → 2026-11-27 · 723 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IDEV | iShares Core MSCI International Developed Markets ETF | ETF | 2017-03-27 → 2026-11-27 · 2,433 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IEF | iShares 7-10 Year Treasury Bond ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IEFA | iShares Core MSCI EAFE ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IEI | iShares 3-7 Year Treasury Bond ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IEMG | iShares Core MSCI Emerging Markets ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IGIB | iShares 5-10 Year Investment Grade Corporate Bond ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IGSB | iShares 1-5 Year Investment Grade Corporate Bond ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IJH | iShares Core S&P Mid-Cap ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IJR | iShares Core S&P Small-Cap ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| INTU | INTUIT INC. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 73 qtrs · 2008-10-31 → 2026-10-31 | 40/40 | 18.7× | 50/52 | 17.46 | — | 40 filings · 2017-02-23 → 2026-11-19 |  | Complete |
| IQLT | iShares MSCI Intl Quality Factor ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IQMM | ProShares Genius Money Market ETF | ETF | 2026-02-19 → 2026-11-27 · 196 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IQV | IQVIA HOLDINGS INC. | Stock | 2013-05-09 → 2026-11-25 · 3,409 | 59 qtrs · 2012-03-31 → 2026-09-30 | 40/40 | 31.2× | 48/51 | 8.21 | — | 40 filings · 2017-02-16 → 2026-10-27 |  | Complete |
| IRM | IRON MOUNTAIN INC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 71 qtrs · 2009-03-31 → 2026-09-30 | 40/40 | 41.1× | 42/51 | 1.54 | — | 40 filings · 2017-02-23 → 2026-11-05 |  | Complete |
| ITOT | iShares Core S&P Total U.S. Stock Market ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IUSB | iShares Core Total USD Bond Market ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IUSG | iShares Core S&P U.S. Growth ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IUSV | iShares Core S&P U.S. Value ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IVE | iShares S&P 500 Value ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IVV | iShares Core S&P 500 ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IVW | iShares S&P 500 Growth ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IWB | iShares Russell 1000 ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IWD | iShares Russell 1000 Value ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IWF | iShares Russell 1000 Growth ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IWM | iShares Russell 2000 ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IWN | iShares Russell 2000 Value ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IWO | iShares Russell 2000 Growth ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IWP | iShares Russell Mid-Cap Growth ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IWR | iShares Russell Mid-Cap ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IWS | iShares Russell Mid-Cap Value ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IWV | iShares Russell 3000 ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IWY | iShares Russell Top 200 Growth ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IXUS | iShares Core MSCI Total International Stock ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| IYW | iShares U.S. Technology ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| J | Jacobs Solutions Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 79 qtrs · 2007-12-31 → 2026-10-02 | 40/40 | 36.8× | 49/51 | 3.36 | — | 40 filings · 2017-02-08 → 2026-11-23 |  | Complete |
| JAAA | Janus Henderson AAA CLO ETF | ETF | 2020-10-19 → 2026-11-27 · 1,535 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| JBL | JABIL INC | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 68 qtrs · 2009-11-30 → 2026-08-31 | 40/40 | 26.6× | 46/51 | 9.75 | — | 40 filings · 2017-01-09 → 2026-10-23 |  | Complete |
| JCPB | JPMorgan Core Plus Bond ETF | ETF | 2019-03-12 → 2026-11-27 · 1,941 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| JEPI | JPMorgan Equity Premium Income ETF | ETF | 2020-05-21 → 2026-11-27 · 1,639 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| JEPQ | JPMorgan Nasdaq Equity Premium Income ETF | ETF | 2022-05-04 → 2026-11-27 · 1,147 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| JPST | JPMorgan Ultra-Short Income ETF | ETF | 2017-05-19 → 2026-11-27 · 2,395 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| LDOS | Leidos Holdings, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 71 qtrs · 2009-04-30 → 2026-10-02 | 40/40 | 12.0× | 43/51 | 11.19 | — | 40 filings · 2017-02-24 → 2026-11-03 |  | Complete |
| LMT | LOCKHEED MARTIN CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 80 qtrs · 2008-06-29 → 2026-09-27 | 40/40 | 17.0× | 48/51 | 28.15 | — | 40 filings · 2017-02-09 → 2026-10-22 |  | Complete |
| LOW | LOWE’S COMPANIES, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-08-01 → 2026-10-30 | 40/40 | 19.6× | 49/52 | 11.93 | — | 40 filings · 2017-04-04 → 2026-11-25 |  | Complete |
| LQD | iShares iBoxx $ Investment Grade Corporate Bond ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| LVS | LAS VEGAS SANDS CORP | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 71 qtrs · 2009-03-31 → 2026-09-30 | 29/40 | 14.9× | 48/51 | 2.44 | — | 40 filings · 2017-02-24 → 2026-10-23 |  | Complete |
| LYB | LYONDELLBASELL INDUSTRIES N.V. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 63 qtrs · 2011-03-31 → 2026-09-30 | 37/40 | 11.7× | 48/51 | 3.96 | — | 40 filings · 2017-02-17 → 2026-10-30 |  | Complete |
| LYV | LIVE NATION ENTERTAINMENT, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 67 qtrs · 2010-03-31 → 2026-09-30 | 32/40 | 67.5× | 16/51 | -0.17 | — | 40 filings · 2017-02-23 → 2026-11-05 |  | Complete |
| MBB | iShares MBS ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| MCK | McKESSON CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 36/40 | 18.5× | 49/51 | 38.80 | — | 40 filings · 2017-01-26 → 2026-11-04 |  | Complete |
| MDT | Medtronic plc | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 53 qtrs · 2013-07-26 → 2026-07-31 | 40/40 | 23.8× | 44/47 | 4.06 | — | 40 filings · 2016-12-05 → 2026-09-03 |  | Complete |
| MDY | SPDR S&P MIDCAP 400 ETF Trust | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| MGK | Vanguard Mega Cap Growth ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| MGV | Vanguard Mega Cap Value ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| MINT | PIMCO Enhanced Short Maturity Active ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| MOS | MOSAIC CO | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 71 qtrs · 2009-08-31 → 2026-09-30 | 34/40 | 169.0× | 48/51 | -3.53 | — | 40 filings · 2017-02-15 → 2026-11-04 |  | Complete |
| MSFT | MICROSOFT CORP | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 77 qtrs · 2007-09-30 → 2026-09-30 | 40/40 | 28.8× | 49/51 | 19.15 | 6 metrics · 242 rows · 2014-09-30 → 2026-09-30 | 40 filings · 2017-01-26 → 2026-10-28 |  | Complete |
| MTB | M&T BANK CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 16.4× | 48/51 | 19.11 | — | 40 filings · 2017-02-22 → 2026-11-05 |  | Complete |
| MTUM | iShares MSCI USA Momentum Factor ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| MUB | iShares National Muni Bond ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| NEM | NEWMONT CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 75 qtrs · 2008-03-31 → 2026-09-30 | 28/40 | 12.7× | 48/51 | 8.60 | — | 40 filings · 2017-02-21 → 2026-10-22 |  | Complete |
| NKE | NIKE, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-08-31 → 2026-08-31 | 40/40 | 18.6× | 47/51 | 2.09 | — | 40 filings · 2017-01-05 → 2026-10-02 |  | Complete |
| NSCB | NBI Sustainable Canadian Bond ETF | ETF | 2023-12-28 → 2026-11-27 · 734 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| NSCE | NBI Sustainable Canadian Equity ETF | ETF | 2020-03-06 → 2026-11-26 · 1,689 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| NTAP | NetApp, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 69 qtrs · 2009-07-31 → 2026-07-31 | 40/40 | 23.6× | 49/51 | 7.08 | — | 40 filings · 2016-12-02 → 2026-09-02 |  | Complete |
| NUBF | NBI Unconstrained Fixed Income ETF | ETF | 2019-10-23 → 2026-11-27 · 1,783 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| NWS | NEWS CORPORATION | Stock | 2013-06-19 → 2026-11-25 · 3,381 | 57 qtrs · 2012-09-30 → 2026-09-30 | 25/40 | 21.5× | 25/51 | 1.14 | — | 40 filings · 2017-02-10 → 2026-11-05 |  | Complete |
| NWSA | NEWS CORPORATION | Stock | 2013-06-19 → 2026-11-25 · 3,381 | 57 qtrs · 2012-09-30 → 2026-09-30 | 25/40 | 19.5× | 25/51 | 1.14 | — | — |  | Complete |
| OEF | iShares S&P 100 ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| OKTA | Okta, Inc. | Stock | 2017-04-07 → 2026-11-25 · 2,423 | 42 qtrs · 2016-04-30 → 2026-07-31 | 6/40 | 105.9× | 19/38 | 1.66 | — | 38 filings · 2017-06-08 → 2026-08-27 |  | Complete |
| ORCL | ORACLE CORP | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-08-31 → 2026-08-31 | 40/40 | 23.1× | 47/51 | 6.38 | 5 metrics · 127 rows · 2014-02-28 → 2026-08-31 | 40 filings · 2016-12-19 → 2026-09-11 |  | Complete |
| ORLY | O Reilly Automotive Inc | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 71 qtrs · 2009-03-31 → 2026-09-30 | 40/40 | 26.2× | 48/51 | 3.27 | — | 40 filings · 2017-02-28 → 2026-11-06 |  | Complete |
| PAAA | PGIM AAA CLO ETF | ETF | 2023-07-26 → 2026-11-27 · 840 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| PDD | PDD Holdings Inc. | Stock | 2018-07-26 → 2026-11-27 · 2,097 | 34 qtrs · 2018-06-30 → 2026-09-30 | 19/32 | 1.0× | 32/34 | 8.30 | — | 79 filings · 2018-08-31 → 2026-11-24 | 6-K derived | Complete |
| PLD | Prologis, Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 65 qtrs · 2010-03-31 → 2026-03-31 | 40/40 | 35.2× | 46/51 | 3.98 | — | 40 filings · 2017-02-15 → 2026-10-28 |  | Complete |
| PMIF | PIMCO Monthly Income Fund (Canada) | ETF | 2018-02-02 → 2026-11-27 · 2,214 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| PULS | PGIM Ultra Short Bond ETF | ETF | 2018-04-10 → 2026-11-27 · 2,172 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| PVAL | Putnam Focused Large Cap Value ETF | ETF | 2021-05-26 → 2026-11-27 · 1,384 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| PYLD | PIMCO Multisector Bond Active ETF | ETF | 2023-06-22 → 2026-11-27 · 863 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| QCN | Mackenzie Canadian Equity Index ETF | ETF | 2018-02-02 → 2026-11-27 · 2,214 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| QQQ | Invesco QQQ Trust | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| QQQI | NEOS Nasdaq 100 High Income ETF | ETF | 2024-01-30 → 2026-11-27 · 711 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| QQQM | Invesco NASDAQ 100 ETF | ETF | 2020-10-13 → 2026-11-27 · 1,539 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| QQQX | Global X NASDAQ-100 Index ETF | ETF | 2024-05-17 → 2026-11-27 · 636 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| QUAL | iShares MSCI USA Quality Factor ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| QUU | Mackenzie US Large Cap Equity Index ETF | ETF | 2018-01-25 → 2026-11-27 · 2,220 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| RCL | ROYAL CARIBBEAN CRUISES LTD | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 71 qtrs · 2009-03-31 → 2026-09-30 | 29/40 | 17.9× | 48/51 | 16.89 | — | 40 filings · 2017-02-23 → 2026-10-27 |  | Complete |
| RDVY | First Trust Rising Dividend Achievers ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| RL | Ralph Lauren Corporation | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-06-27 → 2026-09-26 | 36/40 | 19.5× | 48/51 | 17.42 | — | 40 filings · 2017-02-09 → 2026-11-05 |  | Complete |
| RMD | ResMed Inc. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 69 qtrs · 2009-09-30 → 2026-09-30 | 40/40 | 20.3× | 47/51 | 11.00 | — | 40 filings · 2017-01-25 → 2026-10-30 |  | Complete |
| SCHA | Schwab U.S. Small-Cap ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SCHB | Schwab U.S. Broad Market ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SCHD | Schwab U.S. Dividend Equity ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SCHF | Schwab International Equity ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SCHG | Schwab U.S. Large-Cap Growth ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SCHM | Schwab U.S. Mid-Cap ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SCHO | Schwab Short-Term U.S. Treasury ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SCHP | Schwab U.S. TIPS ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SCHR | Schwab Intermediate-Term U.S. Treasury ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SCHV | Schwab U.S. Large-Cap Value ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SCHX | Schwab U.S. Large-Cap ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SDY | SPDR S&P Dividend ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SGOV | iShares 0-3 Month Treasury Bond ETF | ETF | 2020-06-01 → 2026-11-27 · 1,633 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SHV | iShares 0-1 Year Treasury Bond ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SHY | iShares 1-3 Year Treasury Bond ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SITB | Scotia Canadian Bond Index Tracker ETF | ETF | 2020-10-30 → 2026-11-27 · 1,524 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SITU | Scotia U.S. Equity Index Tracker ETF | ETF | 2020-10-30 → 2026-11-27 · 1,524 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SJM | The J. M. Smucker Company | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 70 qtrs · 2009-07-31 → 2026-10-31 | 36/40 | 38.6× | 48/52 | 2.20 | — | 40 filings · 2017-02-24 → 2026-11-24 |  | Complete |
| SLV | iShares Silver Trust | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SMH | VanEck Semiconductor ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SOXX | iShares Semiconductor ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SPCX | Space Exploration Technologies Corp. | Stock | 2026-06-12 → 2026-11-27 · 117 | 7 qtrs · 2025-03-31 → 2026-09-30 | 0/7 | — | 1/3 | -1.84 | — | 2 filings · 2026-08-04 → 2026-10-22 |  | Complete |
| SPDW | SPDR Portfolio Developed World ex-US ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SPEM | SPDR Portfolio Emerging Markets ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SPHQ | Invesco S&P 500 Quality ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SPMD | SPDR Portfolio S&P 400 Mid Cap ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SPMO | Invesco S&P 500 Momentum ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SPSM | SPDR Portfolio S&P 600 Small Cap ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SPTM | SPDR Portfolio S&P 1500 Composite Stock Market ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SPY | SPDR S&P 500 ETF Trust | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SPYG | SPDR Portfolio S&P 500 Growth ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SPYM | SPDR Portfolio S&P 500 ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SPYV | SPDR Portfolio S&P 500 Value ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SRE | SEMPRA | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 65 qtrs · 2010-03-31 → 2026-03-31 | 40/40 | 75.1× | 46/51 | 2.94 | — | 40 filings · 2017-02-28 → 2026-11-05 |  | Complete |
| STIP | iShares 0-5 Year TIPS Bond ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| STT | STATE STREET CORPORATION | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 74 qtrs · 2008-06-30 → 2026-09-30 | 40/40 | 12.1× | 48/51 | 12.24 | — | 40 filings · 2017-02-17 → 2026-10-28 |  | Complete |
| SUB | iShares Short-Term National Muni Bond ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| SYF | SYNCHRONY FINANCIAL | Stock | 2014-07-31 → 2026-11-25 · 3,100 | 55 qtrs · 2013-03-31 → 2026-09-30 | 40/40 | 7.0× | 48/50 | 9.57 | — | 40 filings · 2017-02-23 → 2026-10-22 |  | Complete |
| TDB | TD Canadian Aggregate Bond Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| TEC | TD Global Technology Leaders Index ETF | ETF | 2019-05-09 → 2026-11-27 · 1,897 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| TIP | iShares TIPS Bond ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| TLH | iShares 10-20 Year Treasury Bond ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| TLT | iShares 20+ Year Treasury Bond ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| TPE | TD International Equity Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| TPR | Tapestry, Inc | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 73 qtrs · 2008-09-27 → 2026-09-26 | 36/40 | 14.3× | 49/51 | 7.75 | — | 40 filings · 2017-02-08 → 2026-11-05 |  | Complete |
| TPU | TD U.S. Equity Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| TQCD | TD Q Canadian Dividend ETF | ETF | 2019-11-27 → 2026-11-27 · 1,758 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| TQQQ | ProShares UltraPro QQQ | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| TRGP | TARGA RESOURCES CORP. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 67 qtrs · 2010-03-31 → 2026-09-30 | 33/40 | 24.0× | 48/51 | 11.30 | — | 40 filings · 2017-02-21 → 2026-11-05 |  | Complete |
| TSN | TYSON FOODS, INC. | Stock | 2011-11-28 → 2026-11-25 · 3,771 | 78 qtrs · 2008-12-31 → 2026-10-03 | 37/40 | 23.9× | 49/51 | 1.28 | — | 40 filings · 2017-02-06 → 2026-11-16 |  | Complete |
| TTP | TD Canadian Equity Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,509 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| UBER | UBER TECHNOLOGIES, INC. | Stock | 2019-05-10 → 2026-11-27 · 1,899 | 35 qtrs · 2018-03-31 → 2026-09-30 | 13/35 | 27.6× | 28/31 | 1.71 | 6 metrics · 165 rows · 2019-03-31 → 2026-09-30 | 31 filings · 2019-06-04 → 2026-11-04 |  | Complete |
| USFR | WisdomTree Floating Rate Treasury Fund | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| USHY | iShares Broad USD High Yield Corporate Bond ETF | ETF | 2017-10-26 → 2026-11-27 · 2,284 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| USIG | iShares Broad USD Investment Grade Corporate Bond ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| USMV | iShares MSCI USA Min Vol Factor ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VAB | Vanguard Canadian Aggregate Bond Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VB | Vanguard Small-Cap ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VBAL | Vanguard Balanced ETF Portfolio | ETF | 2018-02-01 → 2026-11-27 · 2,215 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VBIL | Vanguard 0-3 Month Treasury Bill ETF | ETF | 2025-02-12 → 2026-11-27 · 451 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VBK | Vanguard Small-Cap Growth ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VBR | Vanguard Small-Cap Value ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VCE | Vanguard FTSE Canada Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VCIT | Vanguard Intermediate-Term Corporate Bond ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VCN | Vanguard FTSE Canada All Cap Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VCSH | Vanguard Short-Term Corporate Bond ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VDY | Vanguard FTSE Canadian High Dividend Yield Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VEA | Vanguard FTSE Developed Markets ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VEE | Vanguard FTSE Emerging Markets All Cap Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VEQT | Vanguard All-Equity ETF Portfolio | ETF | 2019-02-05 → 2026-11-27 · 1,962 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VEU | Vanguard FTSE All-World ex-US ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VFH | Vanguard Financials ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VFV | Vanguard S&P 500 Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VGG | Vanguard U.S. Dividend Appreciation Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VGIT | Vanguard Intermediate-Term Treasury ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VGK | Vanguard FTSE Europe ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VGRO | Vanguard Growth ETF Portfolio | ETF | 2018-02-01 → 2026-11-27 · 2,215 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VGSH | Vanguard Short-Term Treasury ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VGT | Vanguard Information Technology ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VHT | Vanguard Health Care ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VIG | Vanguard Dividend Appreciation ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VIU | Vanguard FTSE Developed All Cap Ex North America Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VMBS | Vanguard Mortgage-Backed Securities ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VNQ | Vanguard Real Estate ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VO | Vanguard Mid-Cap ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VOE | Vanguard Mid-Cap Value ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VONG | Vanguard Russell 1000 Growth ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VONV | Vanguard Russell 1000 Value ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VOO | Vanguard S&P 500 ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VOOG | Vanguard S&P 500 Growth ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VOT | Vanguard Mid-Cap Growth ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VRT | Vertiv Holdings Co | Stock | 2018-08-02 → 2026-11-25 · 2,091 | 37 qtrs · 2017-06-30 → 2026-09-30 | 24/27 | 43.6× | 24/34 | 5.35 | — | 34 filings · 2018-08-07 → 2026-10-28 |  | Complete |
| VSP | Vanguard S&P 500 Index ETF (CAD-hedged) | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VST | Vistra Corp. | Stock | 2016-10-05 → 2026-11-25 · 2,550 | 40 qtrs · 2016-12-31 → 2026-09-30 | 28/40 | 19.4× | 28/39 | 7.41 | — | 39 filings · 2017-05-18 → 2026-11-09 |  | Complete |
| VT | Vanguard Total World Stock ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VTEB | Vanguard Tax-Exempt Bond ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VTI | Vanguard Total Stock Market ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VTIP | Vanguard Short-Term Inflation-Protected Securities ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VTV | Vanguard Value ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VTWO | Vanguard Russell 2000 ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VUG | Vanguard Growth ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VUN | Vanguard U.S. Total Market Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VV | Vanguard Large-Cap ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VWO | Vanguard FTSE Emerging Markets ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VXC | Vanguard FTSE Global All Cap ex Canada Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VXF | Vanguard Extended Market ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VXUS | Vanguard Total International Stock ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VYM | Vanguard High Dividend Yield ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| VYMI | Vanguard International High Dividend Yield ETF | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| WDAY | WORKDAY, INC. | Stock | 2016-11-28 → 2026-11-25 · 2,513 | 63 qtrs · 2011-04-30 → 2026-10-31 | 13/40 | 42.4× | 20/52 | 4.83 | — | 41 filings · 2016-12-02 → 2026-11-24 |  | Complete |
| XAW | iShares Core MSCI All Country World ex Canada Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XBAL | iShares Core Balanced ETF Portfolio | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XBB | iShares Core Canadian Universe Bond Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XCB | iShares Core Canadian Corporate Bond Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XDIV | iShares Core MSCI Canadian Quality Dividend Index ETF | ETF | 2017-06-15 → 2026-11-27 · 2,373 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XDV | iShares Canadian Select Dividend Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XEC | iShares Core MSCI Emerging Markets IMI Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XEF | iShares Core MSCI EAFE IMI Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XEI | iShares S&P/TSX Composite High Dividend Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XEQT | iShares Core Equity ETF Portfolio | ETF | 2019-08-14 → 2026-11-27 · 1,831 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XFH | iShares Core MSCI EAFE IMI Index ETF (CAD-Hedged) | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XGD | iShares S&P/TSX Global Gold Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XGRO | iShares Core Growth ETF Portfolio | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XIC | iShares Core S&P/TSX Capped Composite Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XIU | iShares S&P/TSX 60 Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XLC | Communication Services Select Sector SPDR Fund | ETF | 2018-06-19 → 2026-11-27 · 2,123 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XLE | Energy Select Sector SPDR Fund | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XLF | Financial Select Sector SPDR Fund | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XLI | Industrial Select Sector SPDR Fund | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XLK | Technology Select Sector SPDR Fund | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XLP | Consumer Staples Select Sector SPDR Fund | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XLU | Utilities Select Sector SPDR Fund | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XLV | Health Care Select Sector SPDR Fund | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XLY | Consumer Discretionary Select Sector SPDR Fund | ETF | 2016-11-28 → 2026-11-27 · 2,514 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XQQ | iShares NASDAQ 100 Index ETF (CAD-Hedged) | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XSB | iShares Core Canadian Short Term Bond Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XSEM | iShares ESG Aware MSCI Emerging Markets Index ETF | ETF | 2019-03-22 → 2026-11-27 · 1,930 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XSH | iShares Core Canadian Short Term Corporate Bond Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XSP | iShares Core S&P 500 Index ETF (CAD-Hedged) | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XSTH | iShares 0-5 Year TIPS Bond Index ETF (CAD-Hedged) | ETF | 2021-07-14 → 2026-11-27 · 1,350 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XTOT | iShares Core S&P Total U.S. Stock Market Index ETF (CAD-Hedged) | ETF | 2025-06-02 → 2026-11-27 · 376 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XUS | iShares Core S&P 500 Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XUU | iShares Core S&P U.S. Total Market Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| XYZ | Block, Inc. | Stock | 2015-11-19 → 2026-11-25 · 2,770 | 47 qtrs · 2015-03-31 → 2026-09-30 | 16/40 | 54.1× | 40/44 | 0.53 | — | 40 filings · 2017-02-27 → 2026-11-03 |  | Complete |
| ZAG | BMO Aggregate Bond Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| ZCN | BMO S&P/TSX Capped Composite Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| ZCPB | BMO Core Plus Bond Fund | ETF | 2018-05-24 → 2026-11-27 · 2,137 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| ZCS | BMO Short Corporate Bond Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| ZEA | BMO MSCI EAFE Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| ZEB | BMO Equal Weight Banks Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| ZEM | BMO MSCI Emerging Markets Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| ZGEQ | BMO Global Equity Fund | ETF | 2023-06-27 → 2026-11-26 · 858 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| ZIC | BMO Mid-Term US IG Corporate Bond Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| ZLB | BMO Low Volatility Canadian Equity Fund | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| ZLU | BMO Low Volatility US Equity Fund | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| ZMMK | BMO Money Market Fund | ETF | 2021-12-02 → 2026-11-27 · 1,252 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| ZMU | BMO Mid-Term US IG Corporate Bond Hedged to CAD Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| ZQQ | BMO Nasdaq 100 Equity Hedged to CAD Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| ZSP | BMO S&P 500 Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| ZSP.U | BMO S&P 500 Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| ZST | BMO Ultra Short-Term Bond Fund | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| ZUE | BMO S&P 500 Hedged to CAD Index ETF | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
| ZWB | BMO Covered Call Canadian Banks Fund | ETF | 2016-11-28 → 2026-11-27 · 2,510 | — | N/A | N/A | N/A | N/A | — | — |  | Complete |
