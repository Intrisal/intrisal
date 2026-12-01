# Intrisal Supabase — database state

> **Auto-generated — do not edit by hand.** Regenerate with `python3 scripts/db_state.py` from the repo root. Credentials: `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` (or `SUPABASE_ANON_KEY`) in the environment (see `.env.example`).

> Generated: **2026-11-30 19:38 EST** (America/Toronto). The database is the source of truth; this file is a snapshot. Anything marked *unverified* could not be read at generation time — it was left blank rather than filled from memory.

## Tables

| Table | Rows |
|---|---|
| `tickers` | 889 |
| `price_history` | 2170026 |
| `fundamentals_quarterly` | 34518 |
| `adjusted_eps_history` | 24296 |
| `valuation_history` | 176 |
| `valuation_history_review` | 542 |
| `signal_history` | 888 |
| `user_watchlists` | 2 |
| `company_kpi_history` | 108 |

Price history spans **2015-11-30 → 2026-11-30** (2170026 rows).

## Per-ticker coverage

- **371 Complete · 434 Gaps · 84 Thin** — see `DB_TICKERS.md` for the full per-ticker table (price history, fundamentals, EV/NOPAT, adjusted EPS, and exactly what is missing per ticker), plus `DB_TICKERS.csv` for sorting and filtering.

## Price coverage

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

- `34,518` rows across **550 tickers**, quarters 2007-09-30 → 2026-11-01.
- **6-K tickers now covered** in the adjusted-EPS build (Nov 28, 2026, 6-K path — EDGAR companyfacts has no XBRL quarterly tags for them): ASML 42 rows (pre-existing, verified), CCEP 26, PDD 34, FER 9, NBIS 8. See `eps_6k_2026-11-28.md`.
- **SPGI (resolved):** operating income is in the DB — 73 quarters in `fundamentals_quarterly` — and the review table holds a full 40-point EV/NOPAT history through 2026-09-30. The Nov 25 'comes back blank' finding is superseded. (Ticker table counts 10/40 computable: STI missing ×30.)
- **XEL (resolved):** revenue runs through 2026-09-30 in the DB (73 quarters with revenue) and the review table holds a full 40-point history through 2026-09-30. The 'stops in 2019' line is superseded.

## Company-specific KPIs

- `108` sourced period records for **15 companies** in `company_kpi_history`; the table stores metric, period end, unit, currency and a source URL/locator. Google Cloud is mirrored under GOOG and GOOGL.
  - **AAPL** — Services Revenue: 4 periods, 2025-12-27 → 2026-09-26; unit `billions`.
  - **AMD** — Data Center Revenue: 4 periods, 2025-12-27 → 2026-09-26; unit `billions`.
  - **AMZN** — AWS Revenue: 43 periods, 2016-03-31 → 2026-09-30; unit `billions`.
  - **COST** — Membership Fee Revenue: 2 periods, 2025-08-31 → 2026-08-30; unit `billions`.
  - **CRM** — Current Remaining Performance Obligation: 3 periods, 2026-01-31 → 2026-07-31; unit `billions`.
  - **GOOG (also GOOGL)** — Google Cloud Revenue: 8 periods, 2024-12-31 → 2026-09-30; unit `billions`.
  - **GOOGL** — Google Cloud Revenue: 8 periods, 2024-12-31 → 2026-09-30; unit `billions`.
  - **MA** — Switched Transactions: 2 periods, 2025-09-30 → 2026-09-30; unit `countBillions`.
  - **META** — Family Daily Active People: 9 periods, 2024-09-30 → 2026-09-30; unit `peopleBillions`.
  - **MSFT** — Microsoft Cloud Revenue: 4 periods, 2025-09-30 → 2026-06-30; unit `billions`.
  - **NVDA** — Data Center Revenue: 3 periods, 2026-04-26 → 2026-10-25; unit `billions`.
  - **ORCL** — Cloud Revenue: 5 periods, 2025-08-31 → 2026-08-31; unit `billions`.
  - **TSLA** — Vehicle Deliveries: 5 periods, 2025-09-30 → 2026-09-30; unit `units`.
  - **UBER** — Gross Bookings: 3 periods, 2026-03-31 → 2026-09-30; unit `billions`.
  - **V** — Processed Transactions: 5 periods, 2025-09-30 → 2026-09-30; unit `countBillions`.
- KPI values are based on reported company releases/SEC filings; periods without a traceable reported figure are left blank. The current set is a researched initial cohort, not evidence that all platform tickers publish a comparable standalone KPI.

## Adjusted EPS (`adjusted_eps_history`)

- `24,296` rows across **515 tickers**.
- `3,216` rows have null adjusted TTM EPS, of which `0` have a reported TTM but null adjusted (genuine EDGAR gaps, never guessed); `3,216` are early-window rows with both null.
- **Rule:** adjusted EPS = reported EPS where there is no equity investment gain/loss tag (Neil's rule, Nov 27, 2026). Scope: all operating companies with EDGAR fundamentals; ETFs excluded; 6-K tickers (ASML, CCEP, PDD, FER, NBIS) covered via the 6-K path since Nov 28, 2026; BRK.B handled manually on a Class B per-share basis.
- **171 rows beyond the Nov 27 build file (`adjusted_eps_all_records_2026-11-28.json`, 24,125 records):** CCEP 26, FER 9, NBIS 8, PDD 34 — Muse's 6-K build, Nov 28, 2026; ASML 42, BRK.A 51, SPCX 1 — from other work (Ronit/Codex-side), not from Muse's jobs.
- **HON Q2 2026 Quantinuum gain stripped Nov 28, 2026:** adjusted quarter 17.83 → 4.52 (Honeywell's own adjusted EPS), adjusted TTMs 21.81 → 8.50 (Q2 2026) and 21.03 → 7.72 (Q3 2026); reported untouched. See `ADJUSTED_QUARTER_EPS_OVERRIDES` below.

## Valuation review

- `valuation_history_review` holds 542 rows.
- **6-K issuers use the same valuation checks as other companies**; currency, input completeness, and history thresholds still apply. Review caches refreshed Nov 29, 2026: ASML 40 points (2016-12-31 to 2026-09-27; 10.1x current EV/NOPAT), PDD 19 (2022-03-31 to 2026-09-30), FER 7 (2024-09-30 to 2026-06-30), CCEP 3 (2017-12-31 to 2018-12-31), and NBIS 0 because trailing operating income is negative. PDD, FER, and CCEP remain below the five-year display threshold; CCEP's stored results also have semiannual gaps. No missing valuation inputs were estimated or filled.
- The old calculator still feeds `valuation_history` — live display does not use it. Codex has suggested retiring the legacy table (~0.09 MB); not yet done.

## Signal history

- `signal_history` holds 888 rows (up to 5 newest Graph Analysis signal changes per ticker).
- Rebuild with `node scripts/rebuild-signal-history.mjs` after applying `supabase/signal-history.sql`.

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
- **Price-history cap: 11y vs 15y.** Neil's take Nov 28, 2026: cap at ~11 years (10y display + buffer), since Marketstack Basic only goes back 10y. Still planning, pending the APILayer reply. Nothing the site computes needs more than ~11y.
- **Estimates source for the site.** Cheapest legitimate display licence still to be decided (FMP self-serve plans are personal-use only; EODHD Fundamentals feed from €59.99/mo is the cheapest listed price that contains consensus estimates — display rights to confirm in writing).
- **Marketstack Basic display confirmation** still awaiting APILayer's written reply (Ron's email, Nov 21, 2026). Do not pay until it confirms display to paying users is covered.
- **Forward P/E** still not covered by Marketstack/EDGAR.

## Storage

- **Free tier: 500 MB per database.** Exact byte count is not readable via the API — get it in the SQL Editor with `select pg_size_pretty(pg_database_size('postgres'));`.
- **Latest estimate (Codex audit, Nov 28, 2026): ~257 MB used.** Price history is ~220 MB (~86% of usage). This is an estimate from row counts, not an exact byte count.
- Growth: daily price refreshes ≈ +20 MB/yr. Bulk loads are the jumps (the ETF load added ~660k rows ≈ 60 MB). A full 10y→15y price extension ≈ +120 MB would approach the cap.
