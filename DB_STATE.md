# Intrisal Supabase — database state

> **Auto-generated — do not edit by hand.** Regenerate with `python3 scripts/db_state.py` from the repo root.

> Generated: **2026-12-05 20:39 EST** (America/Toronto). The database is the source of truth; this file is a snapshot. Anything marked *unverified* could not be read at generation time — it was left blank rather than filled from memory.

> **Unverified at generation time:** price_history date range.

## Tables

| Table | Rows |
|---|---|
| `tickers` | 897 |
| `price_history` | 2182252 |
| `fundamentals_quarterly` | 53508 |
| `adjusted_eps_history` | 24385 |
| `valuation_history` | 176 |
| `valuation_history_review` | 584 |
| `user_watchlists` | 2 |
| `company_kpi_history` | 11467 |
| `edgar_filings` | 31098 |
| `dividend_payment_history` | 801 |
| `strong_buys_cache` | 1 |
| `user_holdings_vaults` | 2 |
| `referrals` | 0 |
| `app_users` | 6 |
| `auth_rate_buckets` | 0 |
| `edgar_refresh_jobs` | 0 |

Migration `20261206034206_runtime_work_coordination.sql` adds shared sign-in rate counters and a resumable EDGAR job queue. The counts above were verified when the migration was applied. Both tables have row-level security enabled, and all three functions are restricted to the service role. These operational tables add no ticker coverage.

`strong_buys_cache` stores one replaceable result for the existing Strong Buys calculation. It does not add ticker coverage. The app reads the latest complete result while one worker refreshes it. Price and filing jobs request a refresh after new data arrives.

`user_holdings_vaults` stores browser-encrypted Holdings envelopes by Intrisal account. It stores no readable portfolio tickers and adds no ticker coverage. RLS is enabled and direct access is restricted to the server role. The row count and access grants were verified when the table was created.

The account's Holdings display currency is stored in `app_users.holdings_display_currency`. The column accepts USD, CAD, or null for an account that has yet to set a preference. Live schema checks confirmed that the server role can update the column and authenticated clients cannot read it directly. This adds no ticker coverage.

## Billing and referrals

Migration `20261205010000_billing_and_referrals.sql` was applied in the Supabase SQL Editor on **Dec 5, 2026**. Live REST checks confirmed:

- `app_users` now has billing columns: `referral_code`, `referred_by`, `trial_ends_at`, `trial_used`, `stripe_customer_id`, `stripe_subscription_id`, `subscription_status`, `subscription_plan`, `current_period_end`, `cancel_at_period_end`, `referral_months_earned`, `bonus_access_until`, `billing_exempt`.
- All **4** `app_users` rows have a non-null `referral_code` and `trial_ends_at` (0 missing either field). Existing accounts were backfilled to `created_at + 7 days` for `trial_ends_at` and `trial_used = true` (one free trial per account).
- `referrals` exists with RLS enabled and service-role-only access. **0** referral rows yet. This table tracks referrer → referee pairs and rewards the referrer only after the referee pays for one month after their 30-day referred trial. Cap: 12 referral months earned per account.
- Live spot check: `ronpatel2005@gmail.com` and `neil143gandhi@gmail.com` currently have `billing_exempt = true`. No Stripe customer IDs or active subscription statuses are stored yet.

This dataset adds no ticker coverage.

## Dividend payment history

Backfill scan completed across 890 tracked tickers. Supabase held 801 verified payments across 196 tickers at the final check, with 0 tickers above five payments and 0 future payment dates. The dropdown shows up to five. A zero count means no stored verified history.

## Company descriptions

- **889 of 890 ticker records** have a saved description. Supabase records 888 as generated business summaries. ISRG has a plain-language business overview based on Intuitive Surgical's 2025 Form 10-K, filed February 3, 2026.
- **599 of 890 tickers** have a saved company or fund description source in the coverage file; descriptions are extracted from SEC filings or SEC issuer classifications and cite the source URL in `tickers`. Forms: 10-K 433, 20-F 32, 40-F 5, 485BPOS 3, SEC company classification 126. Tickers without a suitable SEC source show an unavailable state in the popup.

## Per-ticker coverage

- **357 Complete · 478 Gaps · 55 Thin** — see `DB_TICKERS.md` for the full per-ticker table (price history, fundamentals, EV/NOPAT, adjusted EPS, KPI coverage, company-description source, and exactly what is missing per ticker), plus `DB_TICKERS.csv` for sorting and filtering.

## Price coverage

- **Marketstack nightly coverage (Dec 5, 2026):** The ranked list in `lib/marketstackUniverse.json` covers 350 listed stocks by market cap and 20 ETFs by AUM, including SPY. The initial backfill covers the seven U.S. sessions from Nov 25 through Dec 4. Three incorrect Marketstack closes for GLD and AMX were corrected from published historical closes, and three bars dated on the Thanksgiving exchange closure were removed.
- **SOFI and NOK:** Adding SOFI and NOK brought the nightly list to 352 stocks and 20 ETFs. Marketstack supplied 1,381 SOFI closes from its first Nasdaq trading day (June 1, 2021) and 2,511 NOK closes from December 6, 2016, both through December 4, 2026. Five SOFI sessions and three NOK sessions had no usable close in the requested windows. The ticker, price, and fundamentals table counts above were rechecked after this backfill. The per-ticker inventory was updated for these two symbols.
- **SOFI and NOK fundamentals:** SEC filings support SOFI consolidated net revenue from Q1 2019 and Nokia IFRS quarterly revenue, operating profit, and operating cash flow less capex from Q1 2016. Both extend through Q3 2026. Nokia figures are in EUR and one NYSE ADS represents one ordinary share. Nokia Q1 2026 diluted EPS is blank because the Q2 report gives both quarterly and cumulative figures but does not substantiate standalone Q1 diluted EPS. SoFi quarterly revenue uses consolidated net revenue and the older SEC prospectus gives the 2019 quarterly figures.

- **RGTI, IONQ, IREN, and TELUS:** The configured Marketstack nightly list contains 356 stocks and 20 ETFs. The four symbols added 6,217 daily closes through December 4, 2026. RGTI has 1,193 closes from March 2, 2022, IONQ has 1,294 from October 4, 2021, IREN has 1,263 from November 18, 2021, and TELUS has 2,467 from December 6, 2016. TELUS uses TSX symbol `T.TO` in CAD. AT&T uses `T` in USD. Some provider sessions were missing or had unusable prices. TELUS has 43 SEC-filed quarters in CAD from March 2016 to September 2026, with 43 split-adjusted diluted EPS values and 38 free cash flow values. The backfill added missing diluted EPS and revenue for RGTI and IONQ. IREN revenue and cash flow were corrected where the importer had selected a partial line item, and its older series still have gaps.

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

- `53,301` rows across **590 tickers**, quarters 1992-06-30 → 2026-11-01.
- **Foreign issuer EDGAR backfill:** Added 506 period rows and filled blank values in 149 existing rows. The [coverage report](FOREIGN_FUNDAMENTALS_BACKFILL.md) has the reporting currency and actual filing frequency for each target.
- **GOOG and GOOGL:** Backfilled 27 revenue and 30 diluted EPS quarters per ticker from Google and Alphabet SEC filings. Both snapshots match the quarterly table for all 75 quarters from March 2008 through September 2026. Historical EPS reflects the 2014 and 2022 splits, including distinct Q2 2015 values of $0.3215 for GOOG and $0.2465 for GOOGL.
- **NOW diluted EPS:** Backfilled 19 missing GAAP quarterly values from SEC Company Facts and earnings exhibits on the existing 5-for-1 split basis. Verified 62 consecutive quarters from June 2011 to September 2026 and exact agreement with the snapshot. Q4 2019 is $0.606 per share after adjustment.
- **NOW EPS audit:** Checked the 62 quarters against SEC Company Facts and quarterly earnings exhibits. Corrected four pre-existing split-adjusted Q4 values to −$0.016 (2012), $0.016 (2020), $0.026 (2021), and $0.286 (2023). Verified the quarterly table and snapshot still match for all 62 quarters.
- Direct edits to quarterly financial values sync to the ticker's existing `edgar_snapshot`. The `manual_overrides` column records which fields remain protected during EDGAR imports. Remove a field from that array in a separate edit to let future imports refresh it. Protection starts with edits made after the migration.
- **6-K tickers now covered** in the adjusted-EPS build (Nov 28, 2026, 6-K path — EDGAR companyfacts has no XBRL quarterly tags for them): ASML 42 rows (pre-existing, verified), CCEP 26, PDD 34, FER 9, NBIS 8. See `eps_6k_2026-11-28.md`.
- **SPGI (resolved):** operating income is in the DB — 73 quarters in `fundamentals_quarterly` — and the review table holds a full 40-point EV/NOPAT history through 2026-09-30. The Nov 25 'comes back blank' finding is superseded. (Ticker table counts 10/40 computable: STI missing ×30.)
- **XEL (resolved):** revenue runs through 2026-09-30 in the DB (73 quarters with revenue) and the review table holds a full 40-point history through 2026-09-30. The 'stops in 2019' line is superseded.

## Adjusted EPS (`adjusted_eps_history`)

- **SOFI, IONQ, IREN, and RGTI:** Added 74 SEC filing-date records using the existing adjusted EPS calculation. Verified historical P/E for SOFI, IONQ, and IREN. RGTI has no positive adjusted TTM EPS periods. IREN’s latest adjusted TTM EPS is negative. NOK and T.TO have EUR and CAD financials, respectively, outside the current USD valuation paths.

- `24,311` rows across **515 tickers**.
- `3,216` rows have null adjusted TTM EPS, of which `0` have a reported TTM but null adjusted (genuine EDGAR gaps, never guessed); `3,216` are early-window rows with both null.
- **Rule:** adjusted EPS = reported EPS where there is no equity investment gain/loss tag (Neil's rule, Nov 27, 2026). Scope: all operating companies with EDGAR fundamentals; ETFs excluded; 6-K tickers (ASML, CCEP, PDD, FER, NBIS) covered via the 6-K path since Nov 28, 2026; BRK.B handled manually on a Class B per-share basis.
- **186 rows beyond the Nov 27 build file (`adjusted_eps_all_records_2026-11-28.json`, 24,125 records):** CCEP 26, FER 9, NBIS 8, PDD 34 — Muse's 6-K build, Nov 28, 2026; ASML 42, BBY 1, BF.B 1, BRK.A 51, CRM 1, DG 1, HPQ 1, HRL 1, MDT 1, MRVL 1, NTAP 1, OKTA 1, SNOW 1, SPCX 1, TJX 1, ULTA 1, VEEV 1, WMT 1 — from other work (Ronit/Codex-side), not from Muse's jobs.
- **HON Q2 2026 Quantinuum gain stripped Nov 28, 2026:** adjusted quarter 17.83 → 4.52 (Honeywell's own adjusted EPS), adjusted TTMs 21.81 → 8.50 (Q2 2026) and 21.03 → 7.72 (Q3 2026); reported untouched. See `ADJUSTED_QUARTER_EPS_OVERRIDES` below.

## Company KPIs (`company_kpi_history`)

- `11,467` rows across **240 tickers** and **396 ticker-metric series**, period ends 2008-06-30 → 2026-11-01.
- **Dec 3, 2026 SEC backfill:** Added 6,950 observations, giving 214 stocks their first KPI history. 350 SEC-identified stocks still have no stored KPI series. See [the backfill report](KPI_BACKFILL.md) and [per-series coverage](KPI_BACKFILL_COVERAGE.csv).
- **Built Nov 30, 2026** from SEC EDGAR filings only (segment/revenue notes + earnings-release text), so quarterly updates cost nothing extra. Full per-ticker/per-metric coverage, exclusions and fix-up passes: `kpi_build_2026-11-30.md`; load SQL: `kpi_load.sql`.
- **Schema:** PK `(ticker, metric_name, period_end)`; unit in ('billions', 'peopleBillions', 'units', 'countBillions', 'percent'). The multi-metric migration (`supabase/migrations/20261130221500_company_kpi_history_multi_metric.sql`) was applied by Neil in the SQL editor Nov 30, 2026 — confirmed by the successful load (the upsert's ON CONFLICT target resolves). GOOG only, never GOOGL.
- **589 staged rows were excluded at assembly** (bad data found by fundamentals reconciliation: COST Q4 Net Sales, TSLA revenue series, ORCL Hardware, CAT/JPM/NEE wholesale, JNJ/LLY sub-metrics, AMT U.S. & Canada). They are excluded, not deleted — fix-up passes are listed in `kpi_build_2026-11-30.md`.
- **Known issues found during this build (not caused by it):** 8 duplicate GOOGL Google Cloud rows in the table (delete pending — separate data fix); `tickers` CIK for XOM is wrong (2115436, ExxonMobil Holdings, vs the operating filer 34088); `fundamentals_quarterly.revenue` for AMT is wrong (~$0.17–0.20B/qtr vs true total ~$2.8B — a sub-line was picked up as the revenue tag).
- **Open product decisions:** JNJ/LLY sub-metrics — load area totals only, single products only, or both with a metric-type distinction? Whether the UI/API should expose the intersegment-eliminations note for UNH/XOM (their segment revenues exceed total by design).

## EDGAR filings (`edgar_filings`)

- `31,098` rows across **543 tickers**, filing dates 2016-12-01 → 2026-12-01 (10-year window, filing_date >= 2016-12-01).
- Per form: 10-Q 14,743 · 10-K 4,887 · 20-F 135 · 6-K 11,333.
- **Built Dec 1, 2026** (option A, approved by Neil the same day): 10-Q, 10-K, 20-F, 6-K only; one row per filing, PK `accession_number`, plus a derived sec.gov link. No filing documents stored. Full build doc: `edgar_filings_build_2026-12-01.md`; load SQL: `edgar_filings_load.sql`; loader: `edgar_filings_loader.py`.
- **6-K volume dominates:** 11,333 of the rows are 6-Ks from 27 foreign issuers (PBR alone 2,590); the quarterly/annual forms (19,765 rows) match the ~22,000-row estimate. The 7 Canadian tickers (BMO, BN, CM, CNI, RY, TD, TRI) file only 6-Ks.
- **Build decisions:** XOM rows use the operating-filer CIK 34088 (the `tickers` table still wrongly has 2115436); 5 CIKs with two fundamentals tickers (GOOG/GOOGL, BRK.A/BRK.B, FOX/FOXA, NWS/NWSA, PBR/PBR.A) have their rows under the alphabetically-first ticker; TEST skipped; ANT has 0 rows (never filed a 10-Q/K, 20-F or 6-K).
- **Freshness note:** cached submissions files run only to 2026-11-25, so filings from Nov 26–Dec 1 are missing for those CIKs until the daily upsert lands (not built yet).
- **Still open:** daily upsert job; backfilling `accession_number` onto `fundamentals_quarterly` rows; a site read needs its own RLS policy (service_role only today).

## Valuation review

- `valuation_history_review` holds 584 rows.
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
- **`adjusted_eps_build.py` `ADJUSTED_QUARTER_EPS_OVERRIDES` — 29 entries:** HON 2026-06-30 → 4.52, STE 2022-09-30 → -3.1449187248046893, BKR 2022-06-30 → -0.7374025974025974, BKR 2022-09-30 → 0.02075396825396825, D 2020-03-31 → 0.5063612502982582, SNOW 2024-04-30 → -0.9009897057412826, SNOW 2024-07-31 → -0.9346100978534503, SNOW 2024-10-31 → -0.9594952089003831, SNOW 2025-04-30 → -1.2195035126271205, ICE 2014-12-31 → 0.508, ICE 2016-03-31 → 0.62, ICE 2016-06-30 → 0.6, TTWO 2014-06-30 → -0.45, TTWO 2015-06-30 → -0.81, LYB 2019-06-30 → 2.702313973548016, FOX 2020-09-30 → 1.67895199459094, FOXA 2020-09-30 → 1.67895199459094, FOX 2019-09-30 → 0.7424519230769231, FOXA 2019-09-30 → 0.7424519230769231, ARE 2018-03-31 → 0.6449119600499377, D 2019-06-30 → -0.06161744133546174, D 2019-09-30 → 1.1311316113161132, FOX 2019-12-31 → 0.07749788282392794, FOXA 2019-12-31 → 0.07749788282392794, LYB 2018-09-30 → 2.8669569193395725, LYB 2019-03-31 → 2.174927788319629, SNOW 2023-04-30 → -0.6941168631249672, SNOW 2023-07-31 → -0.7028128981013334, SNOW 2023-10-31 → -0.6457058698490784.

## Open decisions

- **EV/Sales alongside EV/NOPAT, or drop it?** Unanswered since Nov 26, 2026 (EV/NOPAT stays the metric; hidden where TTM operating income is negative).
- **Price-history cap: 11y vs 15y.** Neil's take Nov 28, 2026: cap at ~11 years (10y display + buffer), since Marketstack Basic only goes back 10y. Still planning, pending the APILayer reply. Nothing the site computes needs more than ~11y.
- **Estimates source for the site.** Cheapest legitimate display licence still to be decided (FMP self-serve plans are personal-use only; EODHD Fundamentals feed from €59.99/mo is the cheapest listed price that contains consensus estimates — display rights to confirm in writing).
- **Marketstack Basic display confirmation** still awaiting APILayer's written reply (Ron's email, Nov 21, 2026). Do not pay until it confirms display to paying users is covered.
- **Include 6-K tickers or not?** Open. **Forward P/E** still not covered by Marketstack/EDGAR.

## Storage

- **Free tier: 500 MB per database.** Exact byte count is not readable via the API — get it in the SQL Editor with `select pg_size_pretty(pg_database_size('postgres'));`.
- **Latest estimate (Codex audit, Nov 28, 2026): ~257 MB used.** Price history is ~220 MB (~86% of usage). This is an estimate from row counts, not an exact byte count.
- Growth: daily price refreshes ≈ +20 MB/yr. Bulk loads are the jumps (the ETF load added ~660k rows ≈ 60 MB). A full 10y→15y price extension ≈ +120 MB would approach the cap.
