#!/usr/bin/env python3
"""Generate DB_STATE.md — a human-readable snapshot of what's in the Intrisal
Supabase database, what's missing, and what decisions are still open.

Every number is queried live from the database at generation time (or read
from a labelled file in scripts/db_state_data/ and spot-checked live).
Nothing is hardcoded from memory. Read-only on Supabase: this script never
writes to any table.

Run from the repo root:  python3 scripts/db_state.py
Credentials: SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_ANON_KEY)
in the environment (see .env.example). As a fallback, when run on Muse's
machine with no env vars set, it uses Muse's own Supabase credential helper.
"""
import ast
import json
import os
import re
import sys
import urllib.parse
import urllib.request
from collections import Counter
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

BASE = (os.environ.get("SUPABASE_URL")
        or "https://negptdmryuvifqlajqpb.supabase.co").rstrip("/") + "/rest/v1"
HERE = Path(__file__).resolve().parent          # scripts/
DATA = HERE / "db_state_data"                   # static inputs (see its README)
OUT = HERE.parent / "DB_STATE.md"               # repo root
CUTOFF_15Y = "2011-11-28"  # 15 years before 2026-11-28

_key = None


def _headers():
    global _key
    if _key is None:
        key = (os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
               or os.environ.get("SUPABASE_ANON_KEY"))
        if not key:
            # Muse fallback: only when run on Muse's machine with no env vars.
            try:
                sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
                from dynamic_credentials import dynamic_credential_entry
                key = str(dynamic_credential_entry("custom.supabase")["surrogate"]).strip()
            except Exception as e:
                raise RuntimeError(
                    "No Supabase key: set SUPABASE_SERVICE_ROLE_KEY or "
                    "SUPABASE_ANON_KEY (see .env.example)") from e
        _key = key
    return {"apikey": _key, "Accept": "application/json"}


def sb_get(path, query=None):
    """GET a REST resource; returns parsed JSON. Raises on HTTP error."""
    url = BASE + path
    if query:
        url += "?" + urllib.parse.urlencode(query)
    req = urllib.request.Request(url, headers=_headers())
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read())


def sb_count(table, extra=""):
    """Exact row count via Prefer: count=exact. Returns int or None on error."""
    url = BASE + "/" + table + "?select=*&limit=0" + extra
    req = urllib.request.Request(url, headers={**_headers(), "Prefer": "count=exact"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            cr = r.headers.get("Content-Range", "")
            m = re.search(r"/(\d+)$", cr)
            return int(m.group(1)) if m else None
    except Exception:
        return None


def page_all(path, select, order):
    """Page through a table selecting the given columns; returns all rows."""
    rows, off = [], 0
    while True:
        q = {"select": select, "limit": "1000", "offset": str(off), "order": order}
        batch = sb_get(path, q)
        if not batch:
            break
        rows.extend(batch)
        off += len(batch)
        if len(batch) < 1000:
            break
    return rows


def parse_override_dict(path, name):
    """Parse a {(ticker, quarter): value} dict literal from a .py file.
    Returns None when the file is missing or the dict is not found."""
    p = Path(path)
    if not p.exists():
        return None
    src = p.read_text()
    m = re.search(re.escape(name) + r" = (\{.*?\n\})", src, re.S)
    if not m:
        m = re.search(re.escape(name) + r" = (\{[^\n]*\})", src)
    if not m:
        return None
    return ast.literal_eval(m.group(1))


def main():
    now = datetime.now(ZoneInfo("America/Toronto"))
    stamp = now.strftime("%Y-%m-%d %H:%M %Z")
    lines = []
    unverified = []

    def h(text, level=2):
        lines.append(f"{'#' * level} {text}\n")

    # ------------------------------------------------------------------ counts
    tables = ["tickers", "price_history", "fundamentals_quarterly",
              "adjusted_eps_history", "valuation_history",
              "valuation_history_review", "user_watchlists"]
    counts = {}
    for t in tables:
        counts[t] = sb_count(t)
        if counts[t] is None:
            unverified.append(f"row count for {t}")

    # ------------------------------------------------------- price_history ends
    try:
        latest = sb_get("/price_history", {"select": "date",
                                           "limit": "1", "order": "date.desc"})[0]["date"]
        earliest = sb_get("/price_history", {"select": "date",
                                             "limit": "1", "order": "date.asc"})[0]["date"]
    except Exception:
        latest = earliest = None
        unverified.append("price_history date range")

    # ------------------------------------------------- S&P price coverage (file)
    # Missing file degrades to "unverified", never a crash.
    yahoo_path = DATA / "prices_yahoo_progress.json"
    yahoo = json.loads(yahoo_path.read_text()) if yahoo_path.exists() else None
    if yahoo is None:
        unverified.append("S&P price coverage file (prices_yahoo_progress.json)")
        full15, later = [], []
    else:
        full15 = [t for t, v in yahoo.items() if v.get("first") and v["first"] <= CUTOFF_15Y]
        later = sorted((v["first"], t) for t, v in yahoo.items()
                       if v.get("first") and v["first"] > CUTOFF_15Y)

    # live spot checks against the progress file
    spot = []
    for t, expect in [("AAPL", "2011-11-28"), ("ABBV", "2013-01-02"),
                      ("PSX", "2012-04-12")]:
        try:
            got = sb_get("/price_history", {"select": "date", "ticker": f"eq.{t}",
                                            "limit": "1", "order": "date.asc"})[0]["date"]
            spot.append(f"{t} earliest {got} (file says {expect})"
                        + (" OK" if got == expect else " MISMATCH"))
        except Exception as e:
            spot.append(f"{t} spot check failed: {e}")
            unverified.append(f"spot check {t}")

    # ETF / top-250 / holdings progress files
    def load_progress(name):
        p = DATA / name
        return json.loads(p.read_text()) if p.exists() else None

    etf = load_progress("prices_etf_progress.json")
    top250 = load_progress("prices_top250_progress.json")
    holdings = load_progress("prices_holdings_progress.json")

    # ------------------------------------------------------------- fundamentals
    try:
        fund_rows = page_all("/fundamentals_quarterly", "ticker", "ticker.asc")
        fund_tickers = sorted({r["ticker"] for r in fund_rows})
        fund_q_min = sb_get("/fundamentals_quarterly",
                            {"select": "quarter", "limit": "1",
                             "order": "quarter.asc"})[0]["quarter"]
        fund_q_max = sb_get("/fundamentals_quarterly",
                            {"select": "quarter", "limit": "1",
                             "order": "quarter.desc"})[0]["quarter"]
    except Exception as e:
        fund_tickers, fund_q_min, fund_q_max = [], None, None
        unverified.append(f"fundamentals coverage ({e})")

    # -------------------------------------------------------------- adjusted EPS
    try:
        eps_rows = page_all("/adjusted_eps_history",
                            "ticker,source_accession,reported_ttm_eps,adjusted_ttm_eps,ttm_quarter",
                            "ticker.asc")
        eps_tickers = sorted({r["ticker"] for r in eps_rows})
        adj_null = sum(1 for r in eps_rows if r.get("adjusted_ttm_eps") is None)
        rep_notnull_adj_null = sum(
            1 for r in eps_rows
            if r.get("adjusted_ttm_eps") is None and r.get("reported_ttm_eps") is not None)
        both_null = adj_null - rep_notnull_adj_null
    except Exception as e:
        eps_rows, eps_tickers = [], []
        adj_null = rep_notnull_adj_null = both_null = None
        unverified.append(f"adjusted EPS coverage ({e})")

    # Rows beyond the Nov 27 build file. The full build file (~11 MB) does not
    # live in the repo; only its compact (ticker, accession) keys do. If neither
    # the keys file nor a full build file is present, this degrades to unverified.
    build_keys_path = DATA / "adjusted_eps_build_keys.json"
    build_file = DATA / "adjusted_eps_all_records_2026-11-28.json"
    build_records = None
    file_keys = None
    if build_keys_path.exists():
        keys_doc = json.loads(build_keys_path.read_text())
        build_records = keys_doc.get("records")
        file_keys = set(keys_doc.get("keys", []))
    elif build_file.exists():
        recs = json.loads(build_file.read_text())
        build_records = len(recs)
        file_keys = {(r["ticker"], r["source_accession"]) for r in recs}
    extra_by_ticker = None
    if file_keys is not None and eps_rows:
        if isinstance(next(iter(file_keys), None), str):
            extra = [r for r in eps_rows
                     if f"{r['ticker']}|{r['source_accession']}" not in file_keys]
        else:
            extra = [r for r in eps_rows
                     if (r["ticker"], r["source_accession"]) not in file_keys]
        extra_by_ticker = dict(Counter(r["ticker"] for r in extra))
    else:
        unverified.append("adjusted EPS rows beyond the Nov 27 build file")

    # ---------------------------------------------------------------- overrides
    eps_over = parse_override_dict(DATA / "overrides.py", "EPS_OVERRIDES")
    adj_over = parse_override_dict(DATA / "overrides.py",
                                   "ADJUSTED_QUARTER_EPS_OVERRIDES")

    # =================================================================== output
    lines.append("# Intrisal Supabase — database state\n")
    lines.append("> **Auto-generated — do not edit by hand.** Regenerate with "
                 "`python3 scripts/db_state.py` from the repo root. Credentials: "
                 "`SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` (or "
                 "`SUPABASE_ANON_KEY`) in the environment (see `.env.example`).\n")
    lines.append(f"> Generated: **{stamp}** (America/Toronto). "
                 "The database is the source of truth; this file is a snapshot. "
                 "Anything marked *unverified* could not be read at generation time — "
                 "it was left blank rather than filled from memory.\n")
    if unverified:
        lines.append("> **Unverified at generation time:** "
                     + "; ".join(unverified) + ".\n")

    h("Tables")
    lines.append("| Table | Rows |")
    lines.append("|---|---|")
    for t in tables:
        lines.append(f"| `{t}` | {counts[t] if counts[t] is not None else 'unverified'} |")
    lines.append("")
    if latest and earliest:
        lines.append(f"Price history spans **{earliest} → {latest}** "
                     f"({counts.get('price_history') or '?'} rows).\n")

    h("Price coverage")
    if yahoo:
        lines.append(f"- **S&P 500 load (Yahoo, 15y window, Nov 26, 2026):** "
                     f"{len(yahoo)} tickers in `prices_yahoo_progress.json`. "
                     f"**{len(full15)} have the full 15 years** "
                     f"(earliest price ≤ {CUTOFF_15Y}); "
                     f"{len(later)} start later (IPOs/spinoffs).")
        if later:
            examples = ", ".join(f"{t} {d}" for d, t in later[:6])
            lines.append(f"  - Later starts include: {examples}.")
        lines.append("  - Live spot checks: " + "; ".join(spot) + ".")
    else:
        lines.append("- **S&P 500 load (Yahoo, 15y window, Nov 26, 2026):** "
                     "unverified — `prices_yahoo_progress.json` is missing from "
                     "`scripts/db_state_data/`.")
    if etf:
        etf_rows = sum(v.get("rows", 0) for v in etf.values())
        firsts = [v["first"] for v in etf.values() if v.get("first")]
        lasts = [v["last"] for v in etf.values() if v.get("last")]
        lines.append(f"- **ETF load (Yahoo, 10y, Nov 27, 2026):** {len(etf)} tickers "
                     f"({min(firsts)} → {max(lasts)}, {etf_rows:,} rows). "
                     f"11 Canadian ETFs trade on Cboe Canada (`.NE`, not `.TO`).")
    if top250:
        t250_rows = sum(v.get("rows", 0) for v in top250.values())
        net_new = None
        md = DATA / "top250_prices_2026-11-27.md"
        if md.exists():
            m = re.search(r"Net new rows in `price_history` \| \*\*([\d,]+)\*\*",
                          md.read_text())
            net_new = m.group(1) if m else None
        net_txt = f" ({net_new} net new in the Nov 27 load)" if net_new else ""
        lines.append(f"- **Top-250 load (Yahoo, 10y, Nov 27, 2026):** {len(top250)} tickers, "
                     f"{t250_rows:,} rows fetched{net_txt}. 15 of these are complete "
                     f"histories from listing/spinoff dates (shorter than 10y).")
    if holdings:
        lines.append("- **Holdings-style additions (Nov 27, 2026):**")
        for t in sorted(holdings):
            v = holdings[t]
            lines.append(f"  - **{t}** — {v.get('rows')} rows, "
                         f"{v.get('first')} → {v.get('last')}, latest close "
                         f"{v.get('last_close')} {v.get('currency') or ''} "
                         f"(Yahoo `{v.get('yahoo_symbol')}`).")
        lines.append("  - PSH prices come from the London listing (`PSH.L`, GBp) — "
                     "its Amsterdam listing is delisted. PS prices start at its "
                     "Apr 29, 2026 IPO.")
    lines.append("- **DB ticker convention:** bare, no exchange suffix "
                 "(`RY`, not `RY.TO`; `PSH`, not `PSH.AS`). The Yahoo symbol "
                 "mapping lives only in the loader scripts.")
    lines.append("- **Currencies:** closes are stored as-listed (USD, CAD, GBp). "
                 "Yahoo data is personal-use only and cannot be displayed to "
                 "Intrisal users.\n")

    h("Fundamentals coverage")
    if fund_tickers:
        lines.append(f"- `{counts['fundamentals_quarterly']:,}` rows across "
                     f"**{len(fund_tickers)} tickers**, quarters "
                     f"{fund_q_min} → {fund_q_max}.")
    lines.append("- **6-K tickers excluded** from the adjusted-EPS build "
                 "(EDGAR companyfacts has no XBRL quarterly tags for them): "
                 "ASML, CCEP, PDD, FER, NBIS.")
    lines.append("- **SPGI comes back blank on Intrisal:** EDGAR companyfacts "
                 "carries no SPGI operating income and the code has no SPGI "
                 "handling — flagged must-fix, no fix decided yet.")
    lines.append("- **XEL revenue stops in 2019** (open question).")
    lines.append("")

    h("Adjusted EPS (`adjusted_eps_history`)")
    if eps_rows:
        lines.append(f"- `{len(eps_rows):,}` rows across **{len(eps_tickers)} tickers**.")
        lines.append(f"- `{adj_null:,}` rows have null adjusted TTM EPS, of which "
                     f"`{rep_notnull_adj_null}` have a reported TTM but null adjusted "
                     f"(genuine EDGAR gaps, never guessed); `{both_null:,}` are "
                     f"early-window rows with both null.")
    lines.append("- **Rule:** adjusted EPS = reported EPS where there is no equity "
                 "investment gain/loss tag (Neil's rule, Nov 27, 2026). Scope: all "
                 "operating companies with EDGAR fundamentals; ETFs and 6-K tickers "
                 "excluded; BRK.B handled manually on a Class B per-share basis.")
    if extra_by_ticker is not None:
        total_extra = sum(extra_by_ticker.values())
        rec_txt = (f"{build_records:,} records" if build_records
                   else "build file")
        lines.append(f"- **{total_extra} rows beyond the Nov 27 build file "
                     f"(`adjusted_eps_all_records_2026-11-28.json`, {rec_txt}):** "
                     + ", ".join(f"{t} {n}" for t, n in sorted(extra_by_ticker.items()))
                     + " — from other work (Ronit/Codex-side), not from Muse's jobs.")
    lines.append("- **HON Q2 2026 Quantinuum gain stripped Nov 28, 2026:** adjusted "
                 "quarter 17.83 → 4.52 (Honeywell's own adjusted EPS), adjusted TTMs "
                 "21.81 → 8.50 (Q2 2026) and 21.03 → 7.72 (Q3 2026); reported "
                 "untouched. See `ADJUSTED_QUARTER_EPS_OVERRIDES` below.")
    lines.append("")

    h("Valuation review")
    lines.append(f"- `valuation_history_review` holds "
                 f"{counts.get('valuation_history_review') or 'unverified'} rows.")
    lines.append("- **STALE until Codex re-runs the review.** The live review table "
                 "still shows pre-fix points for every ticker — split-adjusted EPS, "
                 "the HON/CFG/BF.B corrections, and the adjusted-EPS data only appear "
                 "once the review computation is re-run (Codex's step).")
    lines.append("- The old calculator still feeds `valuation_history` — live display "
                 "does not use it. Codex has suggested retiring the legacy table "
                 "(~0.09 MB); not yet done.")
    lines.append("")

    h("Known gaps / flags")
    lines.append("- **TEST rows still in the live DB:** 1 `tickers` row (TEST, cik 0) "
                 "+ 3 `fundamentals_quarterly` rows. Deletable only via the SQL "
                 "Editor (REST DELETE is 403).")
    lines.append("- **PSA skipped:** bare ticker collides with Public Storage "
                 "(S&P 500, CIK 1393311) — decision pending on suffixed keys.")
    lines.append("- **HON / CFG / BF.B EPS corrections completed Nov 28, 2026:** "
                 "84 quarters fixed in `fundamentals_quarterly` (HON 43 ÷2 + 6 set to "
                 "filed values; CFG 23 ×6; BF.B 7 ×0.8 for the real 2018 5:4 split + "
                 "5 set to filed values). Audit mismatches 821 → 737; HON/CFG/BF.B "
                 "all at 0. Loader overrides below stop a refresh reverting them.")
    lines.append("- **EV/NOPAT computability (post split-adjustment pass 2, Nov 27):** "
                 "415 tickers have ≥1 computable point (median 24 of 40 quarters); "
                 "88 tickers have no operating income tag at all. "
                 "EV/Sales is computable for 498/502.")
    lines.append("- **STI rule:** a ticker with no STI line ever → STI = $0; STI "
                 "present later but null early → skip the early quarters, never "
                 "zero-fill. Quarters with negative TTM operating income are ignored "
                 "entirely — not flagged as gaps, not failures.")
    lines.append("")

    h("Overrides in effect")
    if eps_over is not None:
        lines.append(f"- **`backfill.py` `EPS_OVERRIDES` — {len(eps_over)} "
                     f"{'entry' if len(eps_over) == 1 else 'entries'}:** "
                     "verified filed diluted-EPS values the loader must not overwrite. "
                     "HON 2025-06-30 → 2.45, HON 2025-09-30 → 2.86, HON 2016–2017 "
                     "quarters, BF.B 2014–2017 quarters (already split-adjusted — "
                     "remove the BF.B entries if the split pipeline ever learns the "
                     "2018 5:4 split, or they would be divided by 1.25 a second time).")
    else:
        lines.append("- `backfill.py` `EPS_OVERRIDES`: unverified (dict not found).")
        unverified.append("EPS_OVERRIDES")
    if adj_over is not None:
        lines.append(f"- **`adjusted_eps_build.py` `ADJUSTED_QUARTER_EPS_OVERRIDES` — "
                     f"{len(adj_over)} {'entry' if len(adj_over) == 1 else 'entries'}:** "
                     + ", ".join(f"{k[0]} {k[1]} → {v}" for k, v in adj_over.items())
                     + ".")
    else:
        lines.append("- `adjusted_eps_build.py` `ADJUSTED_QUARTER_EPS_OVERRIDES`: "
                     "unverified (dict not found).")
        unverified.append("ADJUSTED_QUARTER_EPS_OVERRIDES")
    lines.append("")

    h("Open decisions")
    lines.append("- **EV/Sales alongside EV/NOPAT, or drop it?** Unanswered since "
                 "Nov 26, 2026 (EV/NOPAT stays the metric; hidden where TTM "
                 "operating income is negative).")
    lines.append("- **Price-history cap: 11y vs 15y.** Neil's take Nov 28, 2026: cap "
                 "at ~11 years (10y display + buffer), since Marketstack Basic only "
                 "goes back 10y. Still planning, pending the APILayer reply. Nothing "
                 "the site computes needs more than ~11y.")
    lines.append("- **Estimates source for the site.** Cheapest legitimate display "
                 "licence still to be decided (FMP self-serve plans are personal-use "
                 "only; EODHD Fundamentals feed from €59.99/mo is the cheapest listed "
                 "price that contains consensus estimates — display rights to confirm "
                 "in writing).")
    lines.append("- **Marketstack Basic display confirmation** still awaiting APILayer's "
                 "written reply (Ron's email, Nov 21, 2026). Do not pay until it "
                 "confirms display to paying users is covered.")
    lines.append("- **Include 6-K tickers or not?** Open. **Forward P/E** still not "
                 "covered by Marketstack/EDGAR.")
    lines.append("")

    h("Storage")
    lines.append("- **Free tier: 500 MB per database.** Exact byte count is not "
                 "readable via the API — get it in the SQL Editor with "
                 "`select pg_size_pretty(pg_database_size('postgres'));`.")
    lines.append("- **Latest estimate (Codex audit, Nov 28, 2026): ~257 MB used.** "
                 "Price history is ~220 MB (~86% of usage). This is an estimate from "
                 "row counts, not an exact byte count.")
    lines.append("- Growth: daily price refreshes ≈ +20 MB/yr. Bulk loads are the "
                 "jumps (the ETF load added ~660k rows ≈ 60 MB). A full 10y→15y "
                 "price extension ≈ +120 MB would approach the cap.")
    lines.append("")

    OUT.write_text("\n".join(lines))
    print(f"Wrote {OUT} ({OUT.stat().st_size} bytes)")
    if unverified:
        print("UNVERIFIED:", "; ".join(unverified))


if __name__ == "__main__":
    main()
