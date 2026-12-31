# Quarterly SEC exhibit updates

The daily EDGAR job checks these issuers through the existing leased queue. It processes one new fiscal period per issuer per run. This keeps a missing quarter visible and allows catch-up on subsequent runs. No extra scheduled service or database migration is needed. Deploy the code to activate it on the existing schedule.

Run `node scripts/check-foreign-filings.mjs` from the repo root to preview all candidates without writing. Pass ticker arguments to narrow the check. The script uses the app's configured database and SEC clients. The monitored job records failed checks and retries them using the existing backoff. A missing usable release is flagged after 65 days from period end, or 150 days from the last ASML quarter end. Review the filing and add a regression test if a layout changes. Amendments and restatements require review.

| Ticker | Inputs published by this importer |
| --- | --- |
| ASML | US GAAP revenue, operating income, pretax income, taxes, diluted EPS, gross profit, net income, operating cash flow, capital spending, cash, equity, short-term investments, long-term debt and estimated shares using the diluted weighted average. Average EUR/USD for flows and closing FX for balances. |
| TSM | TWD revenue, operating income, pretax income, tax, diluted EPS per ordinary share, free cash flow, cash, investments, debt and shares on the ADS basis. Existing display conversion handles listed EPS. Q4 requires the annual statements, nine-month report and Q4 earnings release. |
| PDD | CNY revenue, operating income, pretax income, tax and diluted EPS per ADS. Four initial discrete quarters are sourced by accession in data/pdd-6k.json. |
| NVS | USD net sales, operating income, pretax income, tax, diluted EPS and reported free cash flow. |
| SHEL | USD revenue, pretax income, tax, diluted ordinary EPS and operating cash flow less cash capital expenditure. The existing EPS display applies the ADS ratio. |
| RY, TD, BMO, BNS, CM | CAD revenue, pretax income, tax and diluted EPS. For RY, tax is derived from pretax and net income. For BMO and BNS, pretax is net income plus tax. |
| NOK | EUR net sales, operating profit and reported diluted EPS. |
| SKHY, T.TO | Revenue, operating income, pretax income, tax and diluted EPS in KRW per ADS and CAD per share respectively. |

New ASML and PDD observations live in separate fields of the existing ticker snapshot to preserve the original trailing USD series. The app reads discrete ASML quarters plus its historical data file. PDD switches to its discrete CNY series when the first new report is accepted. Earlier trailing USD observations stay in storage. For the other issuers the normal snapshot triggers sync quarterly rows. Unsupported fields are left absent for the new period. Existing chart and rating invalidations run after successful updates. Annual-only and other excluded issuers retain their previous behavior.
