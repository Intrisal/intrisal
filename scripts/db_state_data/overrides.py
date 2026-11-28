# Override dicts copied from the loader scripts in Muse's workspace
# (backfill.py -> EPS_OVERRIDES, adjusted_eps_build.py ->
# ADJUSTED_QUARTER_EPS_OVERRIDES). The loaders are the authority: if an
# override changes there, update this file too, or the next
# `python3 scripts/db_state.py` run will report stale counts.
# db_state.py parses these two assignments with a regex; keep the
# `NAME = {...}` shape intact.

EPS_OVERRIDES = {
    # (ticker, quarter) -> verified filed diluted EPS. See fetch_fundamentals
    # for why each entry exists. 19 quarters where the loader's own
    # derivation is wrong AND the DB fix was approved (Nov 28 2026):
    # 8 in the first fix, plus the 11 held-out quarters approved the same day.
    ("HON", "2025-06-30"): 2.45,
    ("BF.B", "2014-01-31"): 0.328,
    ("BF.B", "2014-07-31"): 0.28,
    ("BF.B", "2014-10-31"): 0.388,
    ("BF.B", "2015-01-31"): 0.348,
    ("BF.B", "2016-01-31"): 0.376,
    ("BF.B", "2016-07-31"): 0.288,
    ("BF.B", "2016-10-31"): 0.4,
    # 11 held-out quarters, set to the builder's filed values Nov 28 2026:
    ("HON", "2016-03-31"): 1.53,
    ("HON", "2016-06-30"): 1.66,
    ("HON", "2017-03-31"): 1.71,
    ("HON", "2017-09-30"): 1.75,
    ("HON", "2017-12-31"): -3.18,
    ("HON", "2025-09-30"): 2.86,
    ("BF.B", "2015-04-30"): 0.268,
    ("BF.B", "2015-07-31"): 0.3,
    ("BF.B", "2015-10-31"): 0.388,
    ("BF.B", "2016-04-30"): 1.024,
    ("BF.B", "2017-04-30"): 0.304,
}

ADJUSTED_QUARTER_EPS_OVERRIDES = {("HON", "2026-06-30"): 4.52}
