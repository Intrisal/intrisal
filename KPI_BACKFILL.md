# SEC company KPI backfill

Verified against Supabase on December 3, 2026 (Toronto).

Added **6,950 observations** across **228 tickers**. **214** received their first KPI history, and **14** already-covered tickers received additional observations. The existing table now holds 11,467 rows across 240 tickers and 396 ticker-metric series.

The import checked SEC Company Facts for 561 issuers and reviewed additional filed statements and earnings exhibits for ServiceNow, Adobe, Shopify, and Spotify. It used the existing company KPI table and kept all overlapping stored observations. Revenue is in the issuer's reporting currency. Count and percentage series keep their original units. Full fiscal years are labeled separately from standalone quarters. Where a Q4 value was derived, the stored source locator identifies the reported periods used.

[Per-series CSV](KPI_BACKFILL_COVERAGE.csv) includes added and stored row counts, date ranges, units, currencies, and an SEC filing link.

## ServiceNow

| KPI | Observations added | Earliest period | Latest period |
| --- | ---: | --- | --- |
| Subscription Revenue (Annual) | 17 | 2008-06-30 | 2025-12-31 |
| Professional Services and Other Revenue (Annual) | 17 | 2008-06-30 | 2025-12-31 |
| Subscription Revenue | 62 | 2011-06-30 | 2026-09-30 |
| Professional Services and Other Revenue | 62 | 2011-06-30 | 2026-09-30 |
| Customer Renewal Rate | 33 | 2012-06-30 | 2026-09-30 |
| Customer Renewal Rate (Annual) | 12 | 2013-12-31 | 2025-12-31 |
| Customers Over $1M in Annual Contract Value | 23 | 2017-12-31 | 2024-12-31 |
| Remaining Performance Obligations | 35 | 2018-03-31 | 2026-09-30 |
| Customers Over $5M in Annual Contract Value | 8 | 2019-06-30 | 2026-09-30 |
| Current Remaining Performance Obligations | 23 | 2021-03-31 | 2026-09-30 |

Subscription and professional-services revenue each have 62 consecutive quarters. The nine-month and annual consolidated statements support Q4 where a standalone line was unavailable. The customer contract-value thresholds are kept as separate series. [2012 Form 10-K](https://www.sec.gov/Archives/edgar/data/1373715/000137371513000004/now-20121231x10k.htm) · [September 2026 Form 10-Q](https://www.sec.gov/Archives/edgar/data/1373715/000137371526000096/now-20260930.htm)

## Remaining coverage

- **350 of 590 SEC-identified tickers** still have no KPI series in the database. This pass did not establish that those issuers lack KPI disclosures. Useful older or issuer-specific measures often appear in earnings exhibits, text, segment tables, or images outside standard Company Facts tags. ETFs were out of scope.
- A missing quarter remains blank when a comparable reported value could not be verified. Long gaps can also occur when an issuer changes a reporting definition or stops disclosing a metric.
- Standardized series added include contracted revenue remaining, store counts, passenger and subscription revenue, net premiums earned, net interest income, and franchise revenue. The remaining cases below were held back for issuer-level verification. An abrupt change can reflect a genuine business event, a reporting-scope change, or a tagging issue.

## Held for source review

| Ticker | Metric | Reason |
| --- | --- | --- |
| HDB | Net Premiums Earned (Annual) | multiple or incompatible reporting units |
| HDB | Net Interest Income (Annual) | multiple or incompatible reporting units |
| AES | Remaining Performance Obligations | Abrupt change in closely spaced observations needs source review (2025-09-30) |
| AJG | Net Premiums Earned (Annual) | Zero-only series |
| AMD | Remaining Performance Obligations | Abrupt change in closely spaced observations needs source review (2019-06-29) |
| AME | Remaining Performance Obligations | Abrupt change in closely spaced observations needs source review (2018-06-30) |
| AMP | Net Premiums Earned | Abrupt change in closely spaced observations needs source review (2020-03-31) |
| APO | Net Premiums Earned | Disclosures cover changing or peripheral insurance operations |
| APO | Net Premiums Earned (Annual) | Abrupt change in closely spaced observations needs source review (2024-12-31) |
| BRO | Net Premiums Earned | Abrupt change in closely spaced observations needs source review (2023-03-31) |
| CCI | Remaining Performance Obligations | Abrupt change in closely spaced observations needs source review (2025-03-31) |
| CEG | Remaining Performance Obligations | Abrupt change in closely spaced observations needs source review (2026-03-31) |
| CRL | Remaining Performance Obligations | Abrupt change in closely spaced observations needs source review (2018-09-29) |
| CRM | Total Remaining Performance Obligation | Abrupt change in closely spaced observations needs source review (2018-07-31) |
| CSX | Remaining Performance Obligations | Zero-only series |
| D | Remaining Performance Obligations | Abrupt change in closely spaced observations needs source review (2019-03-31) |
| DE | Net Premiums Earned (Annual) | Disclosures cover changing or peripheral insurance operations |
| DECK | Store Count | Sparse store disclosures do not identify a consistent company-wide scope |
| DLTR | Store Count | Family Dollar separation changes the consolidated store-count scope |
| DPZ | Store Count | Reported store scope could not be matched to company-wide store count |
| EFX | Remaining Performance Obligations | Abrupt change in closely spaced observations needs source review (2018-06-30) |
| ENB | Remaining Performance Obligations | Abrupt change in closely spaced observations needs source review (2018-06-30) |
| EXC | Remaining Performance Obligations | Abrupt change in closely spaced observations needs source review (2022-03-31) |
| FANG | Remaining Performance Obligations | Zero-only series |
| FICO | Remaining Performance Obligations | Abrupt change in closely spaced observations needs source review (2021-06-30) |
| FTV | Remaining Performance Obligations | Abrupt change in closely spaced observations needs source review (2021-12-31) |
| GNRC | Remaining Performance Obligations | Abrupt change in closely spaced observations needs source review (2019-06-30) |
| GPN | Remaining Performance Obligations | Abrupt change in closely spaced observations needs source review (2025-06-30) |
| IT | Remaining Performance Obligations | Abrupt change in closely spaced observations needs source review (2018-12-31) |
| KKR | Net Premiums Earned | Abrupt change in closely spaced observations needs source review (2024-03-31) |
| LUV | Passenger Revenue | Abrupt change in closely spaced observations needs source review (2011-06-30) |
| MA | Remaining Performance Obligations | Abrupt change in closely spaced observations needs source review (2018-09-30) |
| MS | Net Interest Income | Abrupt change in closely spaced observations needs source review (2011-03-31) |
| MSTR | Remaining Performance Obligations | Abrupt change in closely spaced observations needs source review (2020-12-31) |
| MU | Remaining Performance Obligations | Abrupt change in closely spaced observations needs source review (2026-09-03) |
| NGG | Remaining Performance Obligations | Abrupt change in closely spaced observations needs source review (2025-03-31) |
| ROK | Remaining Performance Obligations | Abrupt change in closely spaced observations needs source review (2025-09-30) |
| SBUX | Store Count | Reported store scope could not be matched to company-wide store count |
| TAK | Remaining Performance Obligations | Abrupt change in closely spaced observations needs source review (2021-03-31) |
| TER | Remaining Performance Obligations | Abrupt change in closely spaced observations needs source review (2025-12-31) |
| WSM | Store Count | Reported store scope could not be matched to company-wide store count |
| WTW | Remaining Performance Obligations | Abrupt change in closely spaced observations needs source review (2018-09-30) |
| ZBH | Remaining Performance Obligations | Zero-only series |
