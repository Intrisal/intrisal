# Intrisal Supabase — database state

> **Auto-generated — do not edit by hand.** Regenerate with `python3 scripts/db_state.py` from the repo root.

> Generated: **2026-12-31 21:20 EST** (America/Toronto). The database is the source of truth; this file is a snapshot. Anything marked *unverified* could not be read at generation time — it was left blank rather than filled from memory.

> **Unverified at generation time:** row count for signal_notification_events; row count for thirteen_f_portfolios; 13F live coverage (HTTP Error 404: Not Found).

## Tables

| Table | Rows |
|---|---|
| `tickers` | 948 |
| `price_history` | 2232990 |
| `complete_price_history` | 2238383 |
| `volume_history` | 10 |
| `fundamentals_quarterly` | 56018 |
| `adjusted_eps_history` | 25379 |
| `valuation_history` | 176 |
| `valuation_history_review` | 618 |
| `user_watchlists` | 7 |
| `company_kpi_history` | 18349 |
| `edgar_filings` | 32480 |
| `dividend_payment_history` | 2268 |
| `strong_buys_cache` | 1 |
| `user_holdings_vaults` | 6 |
| `user_holdings_device_requests` | 3 |
| `user_holdings_import_runs` | 6 |
| `referrals` | 0 |
| `app_users` | 11 |
| `auth_rate_buckets` | 233 |
| `edgar_refresh_jobs` | 17 |
| `fundamental_projections` | 640 |
| `current_stock_ratings` | 948 |
| `stock_valuation_read_models` | 648 |
| `workflow_runs` | 3970 |
| `workflow_deliveries` | 20 |
| `disruption_evidence_jobs` | 0 |
| `disruption_daily_usage` | 0 |
| `muse_disruption_snapshots` | 3 |
| `signal_notification_events` | unverified |
| `thirteen_f_portfolios` | unverified |

`fundamental_projections` stores filing-derived TTM and quarterly chart payloads per ticker. It adds no ticker coverage. Direct access is restricted to the server role.

- **Share counts and ROIC backfill (Jan 1, 2027):** `scripts/backfill-cap-roic.mjs` corrected `sharesOutstandingBillions` in `tickers.edgar_snapshot` for stocks whose count was old or covered one share class. Counts read from a 10-Q or 10-K cover also carry `sharesOutstandingAsOf` and `sharesOutstandingSource`. Foreign issuers use `data/listed-share-counts.json`, which holds ordinary shares and the depositary ratio from the annual report and expires after 550 days. The same run filled ROIC through the latest reported quarter for 484 of 649 stocks (356 before). `node scripts/audit-cap-roic.mjs` rechecks both figures. No tickers were added.
- **Ratings recalculated (Jan 1, 2027):** 115 `current_stock_ratings` rows were republished with the new ROIC, and 53 `signal_history` rows were rebuilt to match. A caution still means revenue growth or overall valuation is missing; ROIC does not affect it. It cleared for ASML, ED, EIX and URI.
- **Valuation inputs filled from SEC filings (Jan 1, 2027):** `scripts/backfill-valuation-inputs.mjs` added missing operating income, cash, shares and revenue to 22 `tickers.edgar_snapshot` rows; DLR debt (previously term loans only) was rebuilt from balance sheets for 22 quarters. Missing debt for 12 more stocks is in `data/sec-period-debt.json`. 34 ratings and `signal_history` rows were republished, and the caution cleared for 33 (290 to 257). AMCR, ANET, CMG, TPL and WAT also rely on code repairs (`lib/filingRepairs.ts`, `lib/shareSplits.ts`), and the debt file is read by code, so a rating refresh by an older deployment can bring those cautions back. Backup: `.cache/valuation-inputs-backup-2027-01-01.json`.
- **Splits inside raw prices:** many `price_history` raw closes already include splits while older share counts do not. `lib/shareSplits.ts` lists the confirmed splits and `sharesOnPriceBasis` restates the counts when read; stored counts are unchanged. **Published Jan 1, 2027:** corrected ratings and histories for APH, COO, DECK, HON, NDAQ, NOW, SRE, TECH and TSCO (only DECK's signal changed, Hold to Strong Buy). A refresh by a deployment without this code can undo them. Backup: `.cache/split-fix-backup-2027-01-01.json`. DD is not corrected, because its old prices also include a spin-off adjustment.

- **Blank earnings filled from SEC filings (Jan 2, 2027):** `scripts/backfill-adjusted-eps.mjs` filled 172 blank trailing EPS periods in `adjusted_eps_history` for ADI, ARES, GDDY, HAL, HSY, HWM, KIM, NWS, NWSA, STZ, TDG and V, and corrected seven HAL quarters stored a million times too large. Values printed in a filing but not usably tagged are in `data/filed-eps-lines.json`. With these, PPG and VTR, 14 ratings and `signal_history` rows were republished and their cautions cleared (256 to 242). Signals changed for ARES (Buy to Hold) and HSY, TDG and PPG (Hold to Buy). V, ARES, PPG and VTR also rely on code (`lib/filingRepairs.ts`, `data/sec-supplement.json`), so a refresh by an older deployment can bring those cautions back. Backup: `.cache/caution-fix-backup-2027-01-02.json`. REG, ERIE, KKR, SPG and CPT were left cautioned: ROIC is missing or one-off gains distort earnings.

- **All signal histories rebuilt (Jan 2, 2027):** `signal_history` was recomputed with the current signal logic for all 948 listed tickers. 84 rows changed, 21 rows were added (949 total), and the 37 rows whose latest entry disagreed with the current rating now agree. ATO and BEN depend on the refiling-date fix in `withRatedRoic` (`lib/signalHistory.ts`). Backup: `.cache/signal-history-backup-2027-01-02.json`.

`current_stock_ratings` stores the shared rating and caution flag for Graph Analysis and Watchlist. Price and financial input changes queue a recalculation. The same rows store the revisioned Graph Analysis overview, both valuation histories, and the verified Advanced earnings dates. These projections use existing ticker data and add no ticker coverage. Direct access is restricted to the server role.

`strong_buys_cache` stores one replaceable result for the existing Strong Buys calculation. It does not add ticker coverage. The app reads the latest complete result while one worker refreshes it. Price and filing jobs request a refresh after new data arrives.

`user_holdings_vaults` stores account-encrypted Holdings envelopes by Intrisal account. Older browser-encrypted envelopes are rewritten to the account key the next time a browser that can already open them loads Holdings. RLS is enabled and direct access is restricted to the server role. The row count and access grants were verified when the table was created.

`user_holdings_device_requests` previously stored short-lived browser-approval requests for Holdings. The app no longer uses that pairing flow. Rows hold public keys, a matching code, and a wrapped holdings key. RLS is enabled and direct access is restricted to the server role. This adds no ticker coverage.

`user_holdings_import_runs` stores metadata-only audit rows for browser-side Holdings CSV or screenshot imports (source, broker, counts, merge/replace mode, timestamp). It never stores tickers, shares, costs, account names, images, or file bytes. RLS is enabled and direct access is restricted to the server role. Position `account` lives only inside the encrypted portfolio JSON, not in SQL.

The account's Holdings display currency is stored in `app_users.holdings_display_currency`. The column accepts USD, CAD, or null for an account that has yet to set a preference. Live schema checks confirmed that the server role can update the column and authenticated clients cannot read it directly. This adds no ticker coverage.

First-run quick setup progress is stored in `app_users.onboarding_progress`. Null means the account has finished setup or predates the column. Unfinished accounts keep the step they still need to complete. Accounts with unfinished setup: **0**. This adds no ticker coverage.

Migration `20261206034206_runtime_work_coordination.sql` adds shared sign-in rate counters (`auth_rate_buckets`) and a resumable EDGAR job queue (`edgar_refresh_jobs`). Both tables have row-level security enabled, and all three functions are restricted to the service role. These operational tables add no ticker coverage.

Migration `20261215183708_disruption_evidence.sql` adds the Disruption Watch evidence queue and daily claim counters. These tables and the claim function are restricted to the service role. The queue adds no ticker coverage.

Migration `20261215203953_muse_disruption_snapshots.sql` adds versioned Muse stock-context snapshots. The active snapshot is published atomically. Reads and writes use the service role. The stock directory and rating tables are independent.

- **Trading volume.** `volume_history` stores split-adjusted daily volume from Marketstack, plus unadjusted highs and lows for recent years, one row per ticker and year, written by `save_volume_history`. It is separate from price_history so loading it does not requeue ratings. Direct access is restricted to the server role. Tickers covered since 2026: **1**: NVDA.
- **Price retention.** Weekly maintenance moves closes older than 11 years relative to each ticker's last close into verified, lossless market_archive batches. The complete_price_history view includes both tiers, with live corrections taking priority. Ticker coverage includes archived dates. Only superseded legacy valuation copies are cleared.
Price history spans **2015-11-30 → 2026-12-30** (2238383 rows).

## Billing and referrals

Billing migration `20261205010000_billing_and_referrals.sql` was applied in the Supabase SQL Editor on **Dec 5, 2026**. `app_users` carries the billing columns: `referral_code`, `referred_by`, `trial_ends_at`, `trial_used`, `stripe_customer_id`, `stripe_subscription_id`, `subscription_status`, `subscription_plan`, `current_period_end`, `cancel_at_period_end`, `referral_months_earned`, `bonus_access_until`, and `billing_exempt`. `referrals` has RLS enabled and is service-role only. It tracks referrer → referee pairs and rewards the referrer only after the referee pays for one month after their 30-day referred trial. Cap: 12 referral months earned per account.

- Accounts with `billing_exempt = true`: **7**. Exempt accounts skip the paywall (`lib/billing.ts` `evaluateAccess`, reason `exempt`). Setting `bonus_access_until` to a future time grants temporary access (reason `bonus`).
- Accounts that have used their one free trial (`trial_used = true`): **11**.
- Accounts with `subscription_status` of `active` or `trialing`: **0**.
- Billing account names and emails are not listed in this file. Query `app_users` in Supabase for them.

Migration `20261231220000_product_email_opt_out.sql` adds `app_users.product_email_opt_out` (boolean, not null, default false) for unsubscribing from product announcement emails. Verified by live query on Dec 31, 2026: 0 of 11 accounts had opted out. This adds no ticker coverage.

## Dividend payment history

Supabase held 2,268 stored cash payments across 513 of 948 tracked tickers at the final check, with 0 tickers above five payments and 0 future payment dates. The daily refresh checks due tickers. The dropdown shows up to five payments that have already been paid, newest first. A zero count means no verified payment history is stored.

## Company descriptions

- **904 of 948 ticker records** have a saved description. Supabase records 266 as generated business summaries. 638 have descriptions based on filings or fund documents.
- The historic coverage file includes company or fund source references for **904 of 948 tickers**. It records earlier extraction work. See the live summary above for the descriptions currently stored. Forms in the coverage file: 10-K 278, 10-K/A 1, 10-KT 1, 10-Q 18, 20-F 30, 40-F 8, 497K 184, 6-K 1, ETF Facts 66, Fund brochure 1, Fund page 33, Generated business summary 266, MRFP 3, Prospectus 11, S-1/A 1, Summary prospectus 2. Tickers without a suitable SEC source show an unavailable state in the popup.

## Reported segment revenue

- Live KPI storage contains **5,876 observations** across **176 tickers** with reported segment revenue. Annual and standalone quarterly series are separate.
- Latest backfill reviewed **583 issuers** and staged reconciled observations for **76 issuers**. **0 filing requests or parses failed**. The scan uses indexed SEC filings and requires the tagged segments to reconcile with consolidated revenue. Missing results do not establish that a company has no disclosures.

## Per-ticker coverage

- **67 Complete · 805 Gaps · 76 Thin** — see `DB_TICKERS.md` for the full per-ticker table (price history, fundamentals, EV/NOPAT, adjusted EPS, KPI coverage, company-description source, and exactly what is missing per ticker), plus `DB_TICKERS.csv` for sorting and filtering.

## Price coverage

- **Marketstack nightly coverage:** The ranked list in `lib/marketstackUniverse.json` covers 359 stocks, 20 U.S. ETFs, and 10 Canadian ETFs. The ETF rankings use net assets by listing market. SPY, VFV, and XEQT are included. On Dec 9, 2026, 88 missing closes were inserted and verified for the 10 newly added Canadian ETFs and VXUS. All 11 had a stored Dec 9 close after the backfill.

- **Price access functions (Dec 1, 2026):** Migration `20261201230103_batch_stock_prices.sql` adds two functions restricted to the service role. `recent_price_rows` uses the existing ticker/date primary key to read recent prices in batches. `upsert_changed_price_rows` skips identical updates while preserving corrections and new closes. The migration adds no tables and leaves historical coverage intact.

- **S&P 500 load (Yahoo, 15y window, Nov 26, 2026):** 417 tickers in `prices_yahoo_progress.json`. **366 have the full 15 years** (earliest price ≤ 2011-11-28); 51 start later (IPOs/spinoffs).
  - Later starts include: PSX 2012-04-12, AMCR 2012-05-15, NOW 2012-06-29, ABBV 2013-01-02, NCLH 2013-01-18, ZTS 2013-02-01.
  - Live spot checks: AAPL earliest 2015-11-30 (file says 2011-11-28) MISMATCH; ABBV earliest 2015-11-30 (file says 2013-01-02) MISMATCH; PSX earliest 2015-11-30 (file says 2012-04-12) MISMATCH.
- **ETF load (Yahoo, 10y, Nov 27, 2026):** 299 tickers (2016-11-28 → 2026-11-27, 661,098 rows). 11 Canadian ETFs trade on Cboe Canada (`.NE`, not `.TO`).
- **Top-250 load (Yahoo, 10y, Nov 27, 2026):** 78 tickers, 171,969 rows fetched (150,445 net new in the Nov 27 load). 15 of these are complete histories from listing/spinoff dates (shorter than 10y).
- **Holdings-style additions (Nov 27, 2026):**
  - **FFH** — 2510 rows, 2016-11-28 → 2026-11-27, latest close 2696.76 CAD (Yahoo `FFH.TO`).
  - **MKL** — 2514 rows, 2016-11-28 → 2026-11-27, latest close 1986.53 USD (Yahoo `MKL`).
  - **PS** — 148 rows, 2026-04-29 → 2026-11-27, latest close 33.35 USD (Yahoo `PS`).
  - **PSH** — 2455 rows, 2017-03-10 → 2026-11-26, latest close 3850.0 GBp (Yahoo `PSH.L`).
  - PSH prices come from the London listing (`PSH.L`, GBp) — its Amsterdam listing is delisted. PS prices start at its Apr 29, 2026 IPO.
- **DB ticker convention:** bare, no exchange suffix (`RY`, not `RY.TO`; `PSH`, not `PSH.AS`). The Yahoo symbol mapping lives only in the loader scripts.
- **Currencies:** closes are stored as-listed (USD, CAD, GBp). Yahoo data is personal-use only and cannot be displayed to Intrisal users.

## Fundamentals coverage

- `56,018` rows across **648 tickers**, quarters 1992-06-30 → 2026-12-03.
- **Foreign issuer EDGAR backfill:** Added 506 period rows and filled blank values in 149 existing rows. The [coverage report](FOREIGN_FUNDAMENTALS_BACKFILL.md) has the reporting currency and actual filing frequency for each target.
- **GOOG and GOOGL:** Backfilled 27 revenue and 30 diluted EPS quarters per ticker from Google and Alphabet SEC filings. Both snapshots match the quarterly table for all 75 quarters from March 2008 through September 2026. Historical EPS reflects the 2014 and 2022 splits, including distinct Q2 2015 values of $0.3215 for GOOG and $0.2465 for GOOGL.
- **NOW diluted EPS:** Backfilled 19 missing GAAP quarterly values from SEC Company Facts and earnings exhibits on the existing 5-for-1 split basis. Verified 62 consecutive quarters from June 2011 to September 2026 and exact agreement with the snapshot. Q4 2019 is $0.606 per share after adjustment.
- **NOW EPS audit:** Checked the 62 quarters against SEC Company Facts and quarterly earnings exhibits. Corrected four pre-existing split-adjusted Q4 values to −$0.016 (2012), $0.016 (2020), $0.026 (2021), and $0.286 (2023). Verified the quarterly table and snapshot still match for all 62 quarters.
- Direct edits to quarterly financial values sync to the ticker's existing `edgar_snapshot`. The `manual_overrides` column records which fields remain protected during EDGAR imports. Remove a field from that array in a separate edit to let future imports refresh it. Protection starts with edits made after the migration.
- **6-K tickers now covered** in the adjusted-EPS build (Nov 28, 2026, 6-K path — EDGAR companyfacts has no XBRL quarterly tags for them): ASML 42 rows (pre-existing, verified), CCEP 26, PDD 34, FER 9, NBIS 8. See `eps_6k_2026-11-28.md`.
- **SPGI (resolved):** operating income is in the DB — 73 quarters in `fundamentals_quarterly` — and the review table holds a full 40-point EV/NOPAT history through 2026-09-30. The Nov 25 'comes back blank' finding is superseded. (Ticker table counts 10/40 computable: STI missing ×30.)
- **XEL (resolved):** revenue runs through 2026-09-30 in the DB (73 quarters with revenue) and the review table holds a full 40-point history through 2026-09-30. The 'stops in 2019' line is superseded.

## Adjusted EPS (`adjusted_eps_history`)

- `25,313` rows across **572 tickers**.
- `3,191` rows have null adjusted TTM EPS, of which `1` have a reported TTM but null adjusted (genuine EDGAR gaps, never guessed); `3,190` are early-window rows with both null.
- **Rule:** adjusted EPS = reported EPS where there is no equity investment gain/loss tag (Neil's rule, Nov 27, 2026). Scope: all operating companies with EDGAR fundamentals; ETFs excluded; 6-K tickers (ASML, CCEP, PDD, FER, NBIS) covered via the 6-K path since Nov 28, 2026; BRK.B handled manually on a Class B per-share basis.
- **1188 rows beyond the Nov 27 build file (`adjusted_eps_all_records_2026-11-28.json`, 24,125 records):** CCEP 26, FER 9, NBIS 8, PDD 34 — Muse's 6-K build, Nov 28, 2026; A 1, ACN 1, AEM 13, AMAT 1, ARES 29, ARM 3, ASML 42, ASTS 21, AVGO 1, AZO 1, BAM 9, BBY 1, BCS 3, BF.B 1, BHP 9, BMO 14, BN 9, BNS 14, BRK.A 51, BTI 3, BUD 9, CASY 1, CIEN 1, CLX 1, CM 14, CNI 4, CNQ 4, COO 1, COST 1, CP 44, CPRT 1, CRM 1, DE 1, DELL 1, DG 1, EAT 47, ENB 36, EPD 47, EQNR 13, ERIE 8, EXC 1, FCX 1, GDDY 1, GIS 1, GSK 3, HAL 1, HPE 1, HPQ 1, HRL 1, HSY 8, IONQ 21, IREN 10, JAKK 41, KEYS 1, KR 1, LEN 1, LULU 1, MDT 1, MFC 7, MKL 47, MNST 47, MRVL 1, MU 1, NDSN 1, NGG 1, NKE 1, NOK 3, NTAP 1, NVDA 1, NVO 6, NVS 13, OKTA 1, ORCL 1, P 1, PAYD 43, PAYX 1, PPL 1, PS 2, Q 1, RACE 7, RELX 3, RGTI 20, RIO 10, ROST 1, RY 14, SAN 4, SAP 3, SNAP 39, SNOW 1, SNPS 1, SOFI 23, SPCX 1, SPOT 7, STZ 8, SU 4, T.TO 4, TD 14, TJX 1, TRI 12, TSM 43, TTE 9, TU 4, TXRH 47, TXT 1, UBS 8, ULTA 1, VEEV 1, WMT 1, XOM 13, ZM 31, ZS 35 — from other work (Ronit/Codex-side), not from Muse's jobs.
- **HON Q2 2026 Quantinuum gain stripped Nov 28, 2026:** adjusted quarter 17.83 → 4.52 (Honeywell's own adjusted EPS), adjusted TTMs 21.81 → 8.50 (Q2 2026) and 21.03 → 7.72 (Q3 2026); reported untouched. See `ADJUSTED_QUARTER_EPS_OVERRIDES` below.

## Company KPIs (`company_kpi_history`)

- `18,349` rows across **353 tickers** and **1462 ticker-metric series**, period ends 2008-06-30 → 2026-12-03.
- **Dec 3, 2026 SEC backfill:** Added 6,950 observations, giving 214 stocks their first KPI history. 350 SEC-identified stocks still have no stored KPI series. See [the backfill report](KPI_BACKFILL.md) and [per-series coverage](KPI_BACKFILL_COVERAGE.csv).
- **Built Nov 30, 2026** from SEC EDGAR filings only (segment/revenue notes + earnings-release text), so quarterly updates cost nothing extra. Full per-ticker/per-metric coverage, exclusions and fix-up passes: `kpi_build_2026-11-30.md`; load SQL: `kpi_load.sql`.
- **Schema:** PK `(ticker, metric_name, period_end)`; unit in ('billions', 'peopleBillions', 'units', 'countBillions', 'percent'). The multi-metric migration (`supabase/migrations/20261130221500_company_kpi_history_multi_metric.sql`) was applied by Neil in the SQL editor Nov 30, 2026 — confirmed by the successful load (the upsert's ON CONFLICT target resolves). GOOG only, never GOOGL.
- **589 staged rows were excluded at assembly** (bad data found by fundamentals reconciliation: COST Q4 Net Sales, TSLA revenue series, ORCL Hardware, CAT/JPM/NEE wholesale, JNJ/LLY sub-metrics, AMT U.S. & Canada). They are excluded, not deleted — fix-up passes are listed in `kpi_build_2026-11-30.md`.
- **Repaired Dec 15, 2026 (display correctness):** duplicate GOOGL Google Cloud KPI rows deleted (GOOG remains canonical via `companyKpiTicker`); XOM uses successor CIK **2115436** and retains predecessor CIK **34088** for historical filings after the July 2026 one-for-one redomiciliation; AMT revenue re-imported on the `Revenues` preference (~$2.5–2.8B/qtr).
- **Open product decisions:** JNJ/LLY sub-metrics — load area totals only, single products only, or both with a metric-type distinction? Whether the UI/API should expose the intersegment-eliminations note for UNH/XOM (their segment revenues exceed total by design).

## EDGAR filings (`edgar_filings`)

- `32,480` rows across **596 tickers**, filing dates 2016-12-01 → 2026-12-31 (10-year window, filing_date >= 2016-12-01).
- Per form: 10-Q 14,791 · 10-K 4,905 · 20-F 136 · 6-K 12,648.
- **Built Dec 1, 2026** (option A, approved by Neil the same day): 10-Q, 10-K, 20-F, 6-K only; one row per filing, PK `accession_number`, plus a derived sec.gov link. No filing documents stored. Full build doc: `edgar_filings_build_2026-12-01.md`; load SQL: `edgar_filings_load.sql`; loader: `edgar_filings_loader.py`.
- **6-K volume dominates:** 11,333 of the rows are 6-Ks from 27 foreign issuers (PBR alone 2,590); the quarterly/annual forms (19,765 rows) match the ~22,000-row estimate. The 7 Canadian tickers (BMO, BN, CM, CNI, RY, TD, TRI) file only 6-Ks.
- **Issuer history:** XOM retains filings under predecessor CIK 34088 and current CIK 2115436. The filing lookup shares issuer dates across GOOG/GOOGL, BRK.A/BRK.B, FOX/FOXA, NWS/NWSA, and PBR/PBR.A.
- **Freshness note:** cached submissions files run only to 2026-11-25, so filings from Nov 26–Dec 1 are missing for those CIKs until the daily upsert lands (not built yet).
- **Still open:** daily upsert job; backfilling `accession_number` onto `fundamentals_quarterly` rows; a site read needs its own RLS policy (service_role only today).

## SEC institutional holdings (`thirteen_f_portfolios`)

- Live portfolio coverage unverified.
- `13F managers` in DB_TICKERS counts distinct stored portfolios per exact mapped CUSIP/ticker, not the offline bundle. Unmatched securities are not new ticker records. The table and save function are service-role only.
- Offline verification on 2026-12-18 UTC: 61 reports verified, 53 bundled. These are not live database counts.

## Valuation review

- `valuation_history_review` holds 618 rows.
- **STALE until Codex re-runs the review.** The live review table still shows pre-fix points for every ticker — split-adjusted EPS, the HON/CFG/BF.B corrections, and the adjusted-EPS data only appear once the review computation is re-run (Codex's step).
- The old calculator still feeds `valuation_history` — live display does not use it. Codex has suggested retiring the legacy table (~0.09 MB); not yet done.

## Known gaps / flags

- **TEST rows still in the live DB:** 1 `tickers` row (TEST, cik 0) + 3 `fundamentals_quarterly` rows. Deletable only via the SQL Editor (REST DELETE is 403).
- **PSA skipped:** bare ticker collides with Public Storage (S&P 500, CIK 1393311) — decision pending on suffixed keys.
- **HON / CFG / BF.B EPS corrections completed Nov 28, 2026:** 84 quarters fixed in `fundamentals_quarterly` (HON 43 ÷2 + 6 set to filed values; CFG 23 ×6; BF.B 7 ×0.8 for the real 2018 5:4 split + 5 set to filed values). Audit mismatches 821 → 737; HON/CFG/BF.B all at 0. Loader overrides below stop a refresh reverting them.
- **EV/NOPAT computability (post split-adjustment pass 2, Nov 27):** 415 tickers have ≥1 computable point (median 24 of 40 quarters); 88 tickers have no operating income tag at all. EV/Sales is computable for 498/502.
- **STI rule:** a ticker with no STI line ever → STI = $0; STI present later but null early → skip the early quarters, never zero-fill. Quarters with negative TTM operating income are ignored entirely — not flagged as gaps, not failures.

## Overrides in effect

- **`backfill.py` `EPS_OVERRIDES` — 19 entries:** verified filed diluted-EPS values the loader must not overwrite. HON 2025-06-30 → 2.45, HON 2025-09-30 → 2.86, HON 2016–2017 quarters, BF.B 2014–2017 quarters (already split-adjusted — remove the BF.B entries if the split pipeline ever learns the 2018 5:4 split, or they would be divided by 1.25 a second time).
- **`adjusted_eps_build.py` `ADJUSTED_QUARTER_EPS_OVERRIDES` — 1 entry:** HON 2026-06-30 → 4.52.

## Open decisions

- **EV/Sales alongside EV/NOPAT, or drop it?** Unanswered since Nov 26, 2026 (EV/NOPAT stays the metric; hidden where TTM operating income is negative).
- **Estimates source for the site.** Cheapest legitimate display licence still to be decided (FMP self-serve plans are personal-use only; EODHD Fundamentals feed from €59.99/mo is the cheapest listed price that contains consensus estimates — display rights to confirm in writing).
- **Marketstack display rights:** confirmed. Marketstack replied that Intrisal may use and display its data (reported by Neil, Jan 1, 2027). This does not cover prices loaded from Yahoo; replace those using `scripts/refetch-marketstack-prices.mjs`.
- **Include 6-K tickers or not?** Open. **Forward P/E** still not covered by Marketstack/EDGAR.

## Storage

- **Free tier: 500 MB per database.** Exact byte count is not readable via the API — get it in the SQL Editor with `select pg_size_pretty(pg_database_size('postgres'));`.
- **Measured Jan 1, 2027: 382 MB used** (`pg_database_size`).
- **Earlier estimate (Codex audit, Nov 28, 2026): ~257 MB used.** Price history is ~220 MB (~86% of usage). This is an estimate from row counts, not an exact byte count.
- Growth: daily price refreshes ≈ +20 MB/yr. Bulk loads are the jumps (the ETF load added ~660k rows ≈ 60 MB). A full 10y→15y price extension ≈ +120 MB would approach the cap.
