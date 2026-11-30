# db_state_data — inputs for `scripts/db_state.py`

These files are the static inputs the generator reads alongside its live
Supabase queries. Everything here is a snapshot of a past load, not live
data — the generator spot-checks the coverage files against the live DB at
run time and marks anything it cannot verify as *unverified*.

| File | What it is |
|---|---|
| `prices_yahoo_progress.json` | Per-ticker first/last/rows for the Nov 26, 2026 S&P 500 Yahoo price load (15y window). Source of the "366 tickers have the full 15 years" count. |
| `prices_etf_progress.json` | Per-ticker first/last/rows for the Nov 27, 2026 ETF Yahoo price load (10y, 299 tickers). |
| `prices_top250_progress.json` | Per-ticker first/last/rows for the Nov 27, 2026 top-250 Yahoo price load (10y, 78 tickers). |
| `top250_prices_2026-11-27.md` | Load report for the top-250 job; the generator reads the "net new rows" figure from it. |
| `prices_holdings_progress.json` | Per-ticker first/last/rows for the Nov 27, 2026 holdings-style additions (PS, MKL, PSH, FFH). |
| `overrides.py` | Copies of the loader override dicts: `EPS_OVERRIDES` (from `backfill.py`) and `ADJUSTED_QUARTER_EPS_OVERRIDES` (from `adjusted_eps_build.py`) in Muse's workspace. The loaders are the authority — if an override changes there, update this file too. |
| `adjusted_eps_build_keys.json` | Compact `(ticker, source_accession)` keys of the Nov 27, 2026 adjusted-EPS build (24,125 records). Used only to count live `adjusted_eps_history` rows added since that build. Replace if the build is re-run (the full build file is ~11 MB, so only the keys live here). |
| `adjusted_eps_6k_records_2026-11-28.json` | The 77 adjusted-EPS records from Muse's Nov 28, 2026 6-K build (ASML 42 pre-existing rows are NOT in this file — it holds only the 77 new CCEP/FER/NBIS/PDD records; the ASML split is identified from the `6-K derived` ticker set). Used to split the "rows beyond the Nov 27 build file" attribution. |
| `prices_tiingo_progress.json` | Per-ticker first/last/rows for the Nov 26, 2026 Nasdaq 100 Tiingo price load (split-adjusted closes, 101 tickers). Source for the per-ticker table's price coverage of those tickers. |
| `company_kpi_coverage.json` | Company-to-KPI labels, units, and expected periods for sourced custom-KPI histories in `company_kpi_history`. `db_state.py` checks ticker/metric labels, units, period counts, date ranges, and source URLs against live Supabase rows. |

If a file is missing, the generator degrades to an *unverified* note for
that section instead of crashing. Nothing here contains credentials.
