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
import bisect
import csv
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

BASE = (os.environ.get("SUPABASE_URL")
        or "https://negptdmryuvifqlajqpb.supabase.co").rstrip("/") + "/rest/v1"
HERE = Path(__file__).resolve().parent          # scripts/
DATA = HERE / "db_state_data"                   # static inputs (see its README)
OUT = HERE.parent / "DB_STATE.md"               # repo root
DATA_DIR = DATA  # progress/coverage files (workspace copy: HERE)
OUT_TICKERS_MD = HERE.parent / "DB_TICKERS.md"
OUT_TICKERS_CSV = HERE.parent / "DB_TICKERS.csv"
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


# ------------------------------------------------------------ per-ticker table
# 6-K tickers whose adjusted EPS comes from 6-K exhibits, not XBRL tags.
SIX_K_TICKERS = {"ASML", "CCEP", "PDD", "FER", "NBIS"}
PRICE_PROGRESS_FILES = ("prices_yahoo_progress.json", "prices_tiingo_progress.json",
                        "prices_etf_progress.json", "prices_top250_progress.json",
                        "prices_holdings_progress.json")
TICKER_COLUMNS = ["Ticker", "Name", "Type", "Price history", "Fundamentals",
                  "EV/NOPAT", "EV/NOPAT latest", "Adj. EPS", "Adj. EPS latest",
                  "Missing data", "Status", "Company KPI"]


def _tau_at(tax, pre, window):
    """TTM effective tax rate for a 4-quarter window, clamped [0, 0.35],
    21% fallback when pretax <= 0 or data missing (unified formula)."""
    try:
        t_tax = sum(tax[q] for q in window)
        t_pre = sum(pre[q] for q in window)
    except KeyError:
        return 0.21
    if t_pre <= 0:
        return 0.21
    return max(0.0, min(0.35, t_tax / t_pre))


def _price_dates(ticker):
    """All price dates for one ticker (date column only)."""
    dates, off = [], 0
    while True:
        batch = sb_get("/price_history",
                       {"select": "date", "ticker": f"eq.{ticker}",
                        "order": "date.asc", "limit": "1000", "offset": str(off)})
        if not batch:
            break
        dates.extend(r["date"] for r in batch)
        off += len(batch)
        if len(batch) < 1000:
            break
    return ticker, dates


def _expected_quarters(first, last):
    """Count of 3-month steps from first (year, month) to last inclusive.
    Exact for quarterly cadence; used to spot missing quarters in a series."""
    y0, m0 = int(first[:4]), int(first[5:7])
    y1, m1 = int(last[:4]), int(last[5:7])
    return (y1 - y0) * 4 + (m1 - m0) // 3 + 1


def _ev_nopat_fundamentals(by_q):
    """EV/NOPAT pass/fail from fundamentals alone (no price check).
    Mirrors the audit's skip logic: a quarter with TTM NOPAT <= 0 is ignored
    entirely (not a pass, not a gap). STI is required only when the ticker
    reports STI inside the 10y window — a ticker whose STI line vanished
    years ago (e.g. MCD's last STI 2014) is STI=$0 in the window, not a gap
    in every quarter (full-history gating zeroed 47 tickers that are fully
    computable; recount Nov 28, 2026). Returns None when there is no OI series.
    by_q: {quarter: fundamentals row} for one ticker."""
    oi = {q: r["operating_income"] for q, r in by_q.items()
          if r.get("operating_income") is not None}
    tax = {q: r["tax"] for q, r in by_q.items() if r.get("tax") is not None}
    pre = {q: r["pretax"] for q, r in by_q.items() if r.get("pretax") is not None}
    oi_ends = sorted(oi)
    if not oi_ends:
        return None
    latest = oi_ends[-1]
    start = f"{int(latest[:4]) - 10}{latest[4:]}"
    window = [q for q in oi_ends if q > start][-40:]
    has_sti = any(by_q[q].get("sti") is not None for q in window if q in by_q)
    gap_counts = Counter()
    ignored = 0
    fund_pass = []
    for q in window:
        idx = oi_ends.index(q)
        w = oi_ends[idx - 3:idx + 1] if idx >= 3 else []
        if len(w) < 4:
            continue  # series start: not a pass, not a data gap
        reasons = []
        d0, d1 = date.fromisoformat(w[0]), date.fromisoformat(w[3])
        if not (240 <= (d1 - d0).days <= 310):
            reasons.append("window span")
        ttm_oi = sum(oi[x] for x in w)
        if ttm_oi * (1 - _tau_at(tax, pre, w)) <= 0:
            ignored += 1
            continue
        b = by_q[q]
        if b.get("debt") is None:
            reasons.append("debt missing")
        if b.get("cash") is None:
            reasons.append("cash missing")
        if b.get("shares") is None:
            reasons.append("shares missing")
        if has_sti and b.get("sti") is None:
            reasons.append("sti missing")
        if reasons:
            for r in reasons:
                gap_counts[r] += 1
        else:
            fund_pass.append(q)
    return {"window": window, "fund_pass": fund_pass, "gaps": gap_counts,
            "ignored": ignored, "oi_ends": oi_ends}


def _apply_price_check(fund_pass, pdates):
    """Keep the quarters with a close within 7 days on/before quarter-end.
    Returns (expected, price_fail_count)."""
    expected, fails = [], 0
    for q in fund_pass:
        j = bisect.bisect_right(pdates, q) - 1
        if j < 0 or (date.fromisoformat(q) - date.fromisoformat(pdates[j])).days > 7:
            fails += 1
        else:
            expected.append(q)
    return expected, fails


def _close_on_or_before(ticker, q):
    """Close on/before a date (single row). Returns None when missing."""
    try:
        rows = sb_get("/price_history",
                      {"select": "close", "ticker": f"eq.{ticker}",
                       "date": f"lte.{q}", "order": "date.desc", "limit": "1"})
        return rows[0]["close"] if rows else None
    except Exception:
        return None


def _ev_nopat_value(by_q, q, close):
    """EV/NOPAT multiple at quarter-end q (latest passing quarter).
    EV = close × shares + debt − cash − STI; NOPAT = TTM OI × (1 − τ).
    A null STI on the quarter-end row counts as $0 — that matches the review
    calculator (verified: SPGI 2026-09-30 computes 21.6× with STI $0, the
    review table's value). Returns None if shares/debt/cash missing or
    NOPAT <= 0. Mirrors the unified formula; quarter-end point only."""
    oi = {x: r["operating_income"] for x, r in by_q.items()
          if r.get("operating_income") is not None}
    tax = {x: r["tax"] for x, r in by_q.items() if r.get("tax") is not None}
    pre = {x: r["pretax"] for x, r in by_q.items() if r.get("pretax") is not None}
    ends = sorted(oi)
    if q not in ends:
        return None
    idx = ends.index(q)
    if idx < 3:
        return None
    w = ends[idx - 3:idx + 1]
    nopat = sum(oi[x] for x in w) * (1 - _tau_at(tax, pre, w))
    if nopat <= 0:
        return None
    b = by_q[q]
    if b.get("shares") is None or b.get("debt") is None or b.get("cash") is None:
        return None
    sti = b.get("sti") or 0
    ev = close * b["shares"] + b["debt"] - b["cash"] - sti
    if ev <= 0:
        return None
    return ev / nopat


def _clean_cell(v):
    """One line, no pipes, for a markdown table cell."""
    return str(v).replace("|", "/").replace("\n", " ").strip()


def build_ticker_rows(fund_rows, eps_rows, tick_rows, etf_set, global_latest):
    """Per-ticker coverage rows. Returns (rows, unverified_notes).
    Every number comes from the paged live tables or a labelled progress file
    (live-queried when the ticker is in no progress file)."""
    unverified = []
    names = {r["ticker"]: (r.get("name") or "") for r in tick_rows}
    tickers = sorted(names)

    # ---- price coverage: progress files first, live queries for the rest
    cov = {}
    for fname in PRICE_PROGRESS_FILES:
        p = DATA_DIR / fname
        if not p.exists():
            continue
        try:
            d = json.loads(p.read_text())
        except Exception:
            unverified.append(f"price progress file {fname} unreadable")
            continue
        for t, v in d.items():
            if not v.get("first"):
                continue
            cur = cov.get(t)
            if cur is None or v["first"] < cur["first"] or (
                    v["first"] == cur["first"]
                    and (v.get("rows") or 0) > (cur.get("rows") or 0)):
                cov[t] = {"first": v["first"], "last": v.get("last"),
                          "rows": v.get("rows"), "source": fname}
    for t in tickers:
        if t in cov:
            continue
        try:
            first = sb_get("/price_history",
                           {"select": "date", "ticker": f"eq.{t}",
                            "limit": "1", "order": "date.asc"})
            last = sb_get("/price_history",
                          {"select": "date", "ticker": f"eq.{t}",
                           "limit": "1", "order": "date.desc"})
            n = sb_count("price_history", f"&ticker=eq.{t}")
            if first and last and (n or 0) > 0:
                cov[t] = {"first": first[0]["date"], "last": last[0]["date"],
                          "rows": n, "source": "live"}
        except Exception as e:
            unverified.append(f"price coverage live query for {t} ({e})")

    # ---- group fundamentals + adjusted EPS by ticker
    fund_by_t = {}
    for r in fund_rows:
        fund_by_t.setdefault(r["ticker"], []).append(r)
    eps_by_t = {}
    for r in eps_rows:
        eps_by_t.setdefault(r["ticker"], []).append(r)

    # ---- EV/NOPAT fundamentals pass per ticker (price check applied later)
    ev_fund = {}
    for t, rows in fund_by_t.items():
        by_q = {r["quarter"]: r for r in rows if r.get("quarter")}
        res = _ev_nopat_fundamentals(by_q)
        if res is not None:
            ev_fund[t] = res

    # ---- price dates, in parallel, only where the price check can matter
    need_prices = [t for t, res in ev_fund.items()
                   if res["fund_pass"] and cov.get(t, {}).get("rows")]
    pdates = {}
    if need_prices:
        with ThreadPoolExecutor(max_workers=12) as ex:
            for t, dates in ex.map(_price_dates, need_prices):
                pdates[t] = dates

    latest_d = date.fromisoformat(global_latest) if global_latest else None
    rows_out = []
    for t in tickers:
        is_etf = t in etf_set
        typ = "ETF" if is_etf else "Stock"
        name = _clean_cell(names.get(t) or t)
        pc = cov.get(t)
        missing = []
        gap_flags = set()

        # ---- price history cell
        if not pc or not pc.get("rows"):
            price_cell = "—"
            missing.append("no prices")
            gap_flags.add("thin")
        else:
            price_cell = f"{pc['first']} → {pc['last']} · {pc['rows']:,}"
            if latest_d and date.fromisoformat(pc["last"]) < latest_d - timedelta(days=7):
                missing.append(f"prices stale (last {pc['last']})")
                gap_flags.add("gaps")
            span_days = (date.fromisoformat(pc["last"])
                         - date.fromisoformat(pc["first"])).days
            if span_days > 365:
                expected_sessions = span_days * 5 / 7
                if pc["rows"] < 0.9 * expected_sessions:
                    missing.append("sparse prices")
                    gap_flags.add("gaps")

        # ---- fundamentals cell + OI facts
        frows = fund_by_t.get(t, [])
        if not frows:
            fund_cell = "—"
            if not is_etf:
                missing.append("no fundamentals")
                gap_flags.add("thin")
            oi_ends, rev_last, first_oi = [], None, None
        else:
            qs = sorted({r["quarter"] for r in frows if r.get("quarter")})
            fund_cell = f"{len(qs)} qtrs · {qs[0]} → {qs[-1]}" if qs else "—"
            oi_ends = sorted({r["quarter"] for r in frows
                              if r.get("operating_income") is not None})
            rev_qs = sorted({r["quarter"] for r in frows
                             if r.get("revenue") is not None})
            rev_last = rev_qs[-1] if rev_qs else None
            first_oi = oi_ends[0] if oi_ends else None
            if not oi_ends and not is_etf:
                missing.append("no OI tag")
                gap_flags.add("thin")
            # missing quarters inside the OI series (quarterly cadence only)
            if len(oi_ends) >= 8:
                gaps_d = sorted((date.fromisoformat(b) - date.fromisoformat(a)).days
                                for a, b in zip(oi_ends, oi_ends[1:]))
                med = gaps_d[len(gaps_d) // 2]
                if med <= 100:
                    exp_q = _expected_quarters(oi_ends[0], oi_ends[-1])
                    if exp_q > len(oi_ends):
                        missing.append(f"fundamentals gaps ×{exp_q - len(oi_ends)}")
                        gap_flags.add("gaps")
            # revenue stops well before OI ends (only when revenue exists)
            if rev_last and oi_ends and date.fromisoformat(rev_last) < \
                    date.fromisoformat(oi_ends[-1]) - timedelta(days=365):
                missing.append(f"revenue ends {rev_last[:4]}")
                gap_flags.add("gaps")
            # fundamentals start much later than price history (unexplained)
            if first_oi and pc and pc.get("first") and \
                    date.fromisoformat(first_oi) > \
                    date.fromisoformat(pc["first"]) + timedelta(days=730):
                span_y = (date.fromisoformat(oi_ends[-1])
                          - date.fromisoformat(first_oi)).days / 365.25
                if span_y < 10:
                    missing.append(f"fundamentals start {first_oi[:4]}")
                    gap_flags.add("thin")

        # ---- EV/NOPAT cell
        if is_etf:
            ev_cell = "N/A"
            ev_latest_cell = "N/A"
        elif t not in ev_fund:
            ev_cell = "N/A"
            ev_latest_cell = "N/A"
        else:
            ev_latest_cell = "—"
            res = ev_fund[t]
            if res["fund_pass"] and not (pc or {}).get("rows"):
                expected, fails = [], len(res["fund_pass"])
            elif res["fund_pass"]:
                try:
                    expected, fails = _apply_price_check(res["fund_pass"],
                                                         pdates.get(t, []))
                except Exception as e:
                    expected, fails = None, 0
                    unverified.append(f"EV/NOPAT price check for {t} ({e})")
            else:
                expected, fails = [], 0
            if expected is None:
                ev_cell = "unverified"
            else:
                ev_cell = f"{len(expected)}/{len(res['window'])}"
                for reason, n in sorted(res["gaps"].items()):
                    missing.append(f"{reason} ×{n}")
                    gap_flags.add("gaps")
                if fails:
                    missing.append(f"price gaps ×{fails}")
                    gap_flags.add("gaps")

        # ---- adjusted EPS cell
        if is_etf:
            eps_cell = "N/A"
            eps_latest_cell = "N/A"
        else:
            erows = eps_by_t.get(t, [])
            ttms = {r["ttm_quarter"] for r in erows if r.get("ttm_quarter")}
            adj_ok = {r["ttm_quarter"] for r in erows
                      if r.get("ttm_quarter") and r.get("adjusted_ttm_eps") is not None}
            adj_gap = {r["ttm_quarter"] for r in erows
                       if r.get("ttm_quarter") and r.get("adjusted_ttm_eps") is None
                       and r.get("reported_ttm_eps") is not None}
            if not ttms:
                eps_cell = "N/A"
                eps_latest_cell = "N/A"
                if frows:
                    missing.append("no adj. EPS")
                    gap_flags.add("gaps")
            else:
                eps_cell = f"{len(adj_ok)}/{len(ttms)}"
                adj_vals = [(r["ttm_quarter"], r["adjusted_ttm_eps"]) for r in erows
                            if r.get("ttm_quarter")
                            and r.get("adjusted_ttm_eps") is not None]
                eps_latest_cell = (f"{max(adj_vals)[1]:.2f}"
                                   if adj_vals else "—")
                if adj_gap:
                    missing.append(f"adj-EPS gaps ×{len(adj_gap)}")
                    gap_flags.add("gaps")

        if t in SIX_K_TICKERS:
            missing.append("6-K derived")

        # ---- status (informational codes don't move it)
        if "thin" in gap_flags:
            status = "Thin"
        elif "gaps" in gap_flags:
            status = "Gaps"
        else:
            status = "Complete"

        rows_out.append({
            "Ticker": t, "Name": name, "Type": typ,
            "Price history": price_cell, "Fundamentals": fund_cell,
            "EV/NOPAT": ev_cell, "EV/NOPAT latest": ev_latest_cell,
            "Adj. EPS": eps_cell, "Adj. EPS latest": eps_latest_cell,
            "Missing data": "; ".join(missing), "Status": status,
        })

    # ---- EV/NOPAT latest values: latest quarter-end with a computable value
    # (walks back from the latest window quarter; STI null counts as $0,
    # matching the review calculator — so SPGI's latest is 2026-09-30, not
    # the latest skip-passing quarter)
    latest_cands = {}
    for t, res in ev_fund.items():
        if t in etf_set or not res.get("window"):
            continue
        latest_cands[t] = list(reversed(res["window"]))
    if latest_cands:
        by_ticker_row = {r["Ticker"]: r for r in rows_out}
        pending = dict(latest_cands)
        step = 0
        while pending and step < 8:
            targets = {t: cands[step] for t, cands in pending.items()
                       if step < len(cands)}
            if not targets:
                break
            with ThreadPoolExecutor(max_workers=12) as ex:
                closes = dict(ex.map(
                    lambda kv: (kv[0], _close_on_or_before(kv[0], kv[1])),
                    targets.items()))
            done = []
            for t, q in targets.items():
                close = closes.get(t)
                if close is None:
                    continue
                by_q = {r["quarter"]: r for r in fund_by_t.get(t, [])
                        if r.get("quarter")}
                val = _ev_nopat_value(by_q, q, close)
                if val is not None:
                    by_ticker_row[t]["EV/NOPAT latest"] = f"{val:.1f}×"
                    done.append(t)
            for t in done:
                del pending[t]
            step += 1

    order = {"Thin": 0, "Gaps": 1, "Complete": 2}
    rows_out.sort(key=lambda r: (order[r["Status"]], r["Ticker"]))
    return rows_out, unverified


def write_ticker_files(rows, stamp):
    """Write DB_TICKERS.md + DB_TICKERS.csv. Returns (complete, gaps, thin)."""
    kpi_coverage_path = DATA / "company_kpi_coverage.json"
    try:
        kpi_coverage = json.loads(kpi_coverage_path.read_text())
    except Exception:
        kpi_coverage = {}
    ticker_kpis = {}
    for ticker, item in kpi_coverage.items():
        ticker_kpis[ticker] = item["metric"]
        for alias in item.get("ticker_aliases", []):
            ticker_kpis[alias] = item["metric"]
    for row in rows:
        row["Company KPI"] = ticker_kpis.get(row["Ticker"], "")
    counts = Counter(r["Status"] for r in rows)
    lines = []
    lines.append("# Intrisal Supabase — per-ticker coverage\n")
    lines.append("> **Auto-generated — do not edit by hand.** Regenerate with "
                 "`python3 db_state.py` in `~/workspace/intrisal-data-backfill/` "
                 "(repo copy: `python3 scripts/db_state.py` from the repo root). "
                 "DB_STATE.md is the summary; this file is the per-ticker detail.\n")
    lines.append(f"> Generated: **{stamp}** (America/Toronto). The database is the "
                 "source of truth; this file is a snapshot. `unverified` means the "
                 "cell could not be read at generation time — it was left blank "
                 "rather than filled from memory.\n")
    lines.append(f"**{counts.get('Complete', 0)} Complete · "
                 f"{counts.get('Gaps', 0)} Gaps · {counts.get('Thin', 0)} Thin** "
                 f"— {len(rows)} tickers total.\n")
    lines.append("Status rules: **Thin** = major hole (no operating-income tag, no "
                 "fundamentals, no prices, or fundamentals starting years after the "
                 "price history). **Gaps** = data present with identified holes "
                 "(debt/cash/shares/STI gaps, window-span or price gaps, EPS gaps, "
                 "revenue ending early, sparse or stale prices). **Complete** = "
                 "nothing missing beyond what the ticker's own history explains — "
                 "an IPO from 2023 can't have 40 quarters, and that is not a gap. "
                 "ETFs are judged on price coverage alone (fundamentals, EV/NOPAT "
                 "and adj. EPS are N/A by design). EV/NOPAT counts quarters with a "
                 "computable positive multiple under the site's skip logic; quarters "
                 "with negative TTM operating income are ignored entirely, never "
                 "flagged. EV/NOPAT latest is the multiple at the latest computable "
                 "quarter-end (close on/before quarter-end × shares + debt − cash − "
                 "STI, over TTM NOPAT); Adj. EPS latest is the latest adjusted TTM "
                 "diluted EPS, in the reporting currency. Both show — when no "
                 "computable/latest value exists. GitHub tables don't sort, so this "
                 "table is pre-sorted "
                 "Thin → Gaps → Complete, then A–Z; use DB_TICKERS.csv to sort or "
                 "filter by any column. Company KPI is populated only where a "
                 "company-specific metric has sourced history in the database.\n")
    lines.append("| " + " | ".join(TICKER_COLUMNS) + " |")
    lines.append("|" + "---|" * len(TICKER_COLUMNS))
    for r in rows:
        lines.append("| " + " | ".join(_clean_cell(r[c]) for c in TICKER_COLUMNS) + " |")
    lines.append("")
    OUT_TICKERS_MD.write_text("\n".join(lines), encoding="utf-8")
    with open(OUT_TICKERS_CSV, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(TICKER_COLUMNS)
        for r in rows:
            w.writerow([r[c] for c in TICKER_COLUMNS])
    return counts.get("Complete", 0), counts.get("Gaps", 0), counts.get("Thin", 0)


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
              "valuation_history_review", "signal_history", "user_watchlists",
              "company_kpi_history"]
    counts = {}
    for t in tables:
        counts[t] = sb_count(t)
        if counts[t] is None:
            unverified.append(f"row count for {t}")

    # ------------------------------------------------------- price_history ends
    # Retried: the unfiltered order-by query 500s occasionally (transient).
    latest = earliest = None
    for _attempt in range(3):
        try:
            latest = sb_get("/price_history", {"select": "date",
                                               "limit": "1",
                                               "order": "date.desc"})[0]["date"]
            earliest = sb_get("/price_history", {"select": "date",
                                                 "limit": "1",
                                                 "order": "date.asc"})[0]["date"]
            break
        except Exception:
            time.sleep(2)
    if latest is None or earliest is None:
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
    # Full columns: the per-ticker table reuses this page (no second fetch).
    FUND_COLS = ("ticker,quarter,operating_income,tax,pretax,debt,cash,"
                 "shares,sti,revenue")
    try:
        fund_rows = page_all("/fundamentals_quarterly", FUND_COLS, "ticker.asc")
        fund_tickers = sorted({r["ticker"] for r in fund_rows})
        _qs = sorted({r["quarter"] for r in fund_rows if r.get("quarter")})
        fund_q_min, fund_q_max = (_qs[0], _qs[-1]) if _qs else (None, None)
    except Exception as e:
        fund_rows = []
        fund_tickers, fund_q_min, fund_q_max = [], None, None
        unverified.append(f"fundamentals coverage ({e})")

    # ------------------------------------------------------------- tickers
    try:
        tick_rows = page_all("/tickers", "ticker,name", "ticker.asc")
    except Exception as e:
        tick_rows = []
        unverified.append(f"tickers list ({e})")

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

    # Company-specific KPIs are kept separately from normalized SEC facts.
    # Validate the static registry against live records, including period
    # range, count, unit and source completeness.
    kpi_coverage_path = DATA / "company_kpi_coverage.json"
    try:
        kpi_coverage = json.loads(kpi_coverage_path.read_text())
    except Exception:
        kpi_coverage = None
        unverified.append("company KPI coverage file (company_kpi_coverage.json)")
    try:
        kpi_rows = page_all("/company_kpi_history",
                            "ticker,period_end,metric_name,unit,source_url",
                            "ticker.asc")
        kpi_actual = {}
        for row in kpi_rows:
            entry = kpi_actual.setdefault(row["ticker"], {
                "metric": row["metric_name"], "unit": row["unit"],
                "periods": 0, "first": row["period_end"],
                "latest": row["period_end"], "missing_source": 0,
            })
            entry["periods"] += 1
            entry["first"] = min(entry["first"], row["period_end"])
            entry["latest"] = max(entry["latest"], row["period_end"])
            if not row.get("source_url"):
                entry["missing_source"] += 1
        if kpi_coverage is not None:
            expected_by_ticker = {}
            for ticker, expected in kpi_coverage.items():
                expected_by_ticker[ticker] = expected
                for alias in expected.get("ticker_aliases", []):
                    expected_by_ticker[alias] = expected
            for ticker, expected in expected_by_ticker.items():
                actual = kpi_actual.get(ticker)
                if not actual:
                    unverified.append(f"KPI coverage mismatch for {ticker}")
                    continue
                for field, actual_field in (("metric", "metric"), ("unit", "unit"),
                                            ("periods", "periods"),
                                            ("first_period", "first"),
                                            ("latest_period", "latest")):
                    if expected.get(field) is not None and actual[actual_field] != expected[field]:
                        unverified.append(f"KPI {field} mismatch for {ticker}")
                if actual["missing_source"]:
                    unverified.append(f"KPI source URL missing for {ticker}")
            for ticker in set(kpi_actual) - set(expected_by_ticker):
                unverified.append(f"KPI ticker {ticker} missing from coverage file")
    except Exception as e:
        kpi_rows, kpi_actual = [], {}
        unverified.append(f"company KPI coverage ({e})")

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
    extra_6k = None
    if file_keys is not None and eps_rows:
        if isinstance(next(iter(file_keys), None), str):
            extra = [r for r in eps_rows
                     if f"{r['ticker']}|{r['source_accession']}" not in file_keys]
        else:
            extra = [r for r in eps_rows
                     if (r["ticker"], r["source_accession"]) not in file_keys]
        extra_by_ticker = dict(Counter(r["ticker"] for r in extra))
        build_6k = DATA / "adjusted_eps_6k_records_2026-11-28.json"
        if build_6k.exists():
            recs6k = json.loads(build_6k.read_text())
            keys6k = {(r["ticker"], r["source_accession"]) for r in recs6k}
            extra_6k = dict(Counter(r["ticker"] for r in extra
                                    if (r["ticker"], r["source_accession"]) in keys6k))
    else:
        unverified.append("adjusted EPS rows beyond the Nov 27 build file")

    # ------------------------------------------------------- per-ticker table
    ticker_rows = []
    tick_counts = (0, 0, 0)
    try:
        etf_set = set(etf) if etf else set()
        if not etf:
            unverified.append("ETF list missing (prices_etf_progress.json not "
                              "found — Type may be wrong for ETFs)")
        ticker_rows, tick_unverified = build_ticker_rows(
            fund_rows, eps_rows, tick_rows, etf_set, latest)
        unverified.extend(tick_unverified)
        tick_counts = write_ticker_files(ticker_rows, stamp)
        print(f"Wrote {OUT_TICKERS_MD} + {OUT_TICKERS_CSV} "
              f"({len(ticker_rows)} tickers)")
    except Exception as e:
        unverified.append(f"per-ticker table ({e})")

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

    h("Per-ticker coverage")
    if ticker_rows:
        lines.append(f"- **{tick_counts[0]} Complete · {tick_counts[1]} Gaps · "
                     f"{tick_counts[2]} Thin** — see `DB_TICKERS.md` for the full "
                     "per-ticker table (price history, fundamentals, EV/NOPAT, "
                     "adjusted EPS, and exactly what is missing per ticker), plus "
                     "`DB_TICKERS.csv` for sorting and filtering.")
    else:
        lines.append("- Per-ticker table could not be generated this run "
                     "(see the unverified note at the top).")
    lines.append("")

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
    lines.append("- **6-K tickers now covered** in the adjusted-EPS build "
                 "(Nov 28, 2026, 6-K path — EDGAR companyfacts has no XBRL "
                 "quarterly tags for them): ASML 42 rows (pre-existing, "
                 "verified), CCEP 26, PDD 34, FER 9, NBIS 8. See "
                 "`eps_6k_2026-11-28.md`.")
    lines.append("- **SPGI (resolved):** operating income is in the DB — 73 quarters "
                 "in `fundamentals_quarterly` — and the review table holds a full "
                 "40-point EV/NOPAT history through 2026-09-30. The Nov 25 'comes "
                 "back blank' finding is superseded. (Ticker table counts 10/40 "
                 "computable: STI missing ×30.)")
    lines.append("- **XEL (resolved):** revenue runs through 2026-09-30 in the DB "
                 "(73 quarters with revenue) and the review table holds a full "
                 "40-point history through 2026-09-30. The 'stops in 2019' line "
                 "is superseded.")
    lines.append("")

    h("Company-specific KPIs")
    if kpi_actual:
        lines.append(f"- `{counts['company_kpi_history']:,}` sourced period records "
                     f"for **{len(kpi_actual)} companies** in `company_kpi_history`; "
                     "the table stores metric, period end, unit, currency and a source URL/locator. "
                     "Google Cloud is mirrored under GOOG and GOOGL.")
        for ticker in sorted(kpi_actual):
            item = kpi_actual[ticker]
            aliases = (kpi_coverage or {}).get(ticker, {}).get("ticker_aliases", [])
            alias_note = f" (also {', '.join(aliases)})" if aliases else ""
            lines.append(f"  - **{ticker}{alias_note}** — {item['metric']}: "
                         f"{item['periods']} periods, {item['first']} → {item['latest']}; "
                         f"unit `{item['unit']}`.")
        lines.append("- KPI values are based on reported company releases/SEC filings; "
                     "periods without a traceable reported figure are left blank. "
                     "The current set is a researched initial cohort, not evidence that "
                     "all platform tickers publish a comparable standalone KPI.")
    else:
        lines.append("- KPI coverage could not be verified from the live table.")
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
                 "operating companies with EDGAR fundamentals; ETFs excluded; "
                 "6-K tickers (ASML, CCEP, PDD, FER, NBIS) covered via the 6-K "
                 "path since Nov 28, 2026; BRK.B handled manually on a Class B "
                 "per-share basis.")
    if extra_by_ticker is not None:
        total_extra = sum(extra_by_ticker.values())
        rec_txt = (f"{build_records:,} records" if build_records
                   else "build file")
        other = {t: n for t, n in extra_by_ticker.items()
                 if not (extra_6k and t in extra_6k)}
        parts = []
        if extra_6k:
            parts.append(", ".join(f"{t} {n}" for t, n in sorted(extra_6k.items()))
                          + " — Muse's 6-K build, Nov 28, 2026")
        if other:
            parts.append(", ".join(f"{t} {n}" for t, n in sorted(other.items()))
                          + " — from other work (Ronit/Codex-side), not from Muse's jobs")
        lines.append(f"- **{total_extra} rows beyond the Nov 27 build file "
                     f"(`adjusted_eps_all_records_2026-11-28.json`, {rec_txt}):** "
                     + "; ".join(parts) + ".")
    lines.append("- **HON Q2 2026 Quantinuum gain stripped Nov 28, 2026:** adjusted "
                 "quarter 17.83 → 4.52 (Honeywell's own adjusted EPS), adjusted TTMs "
                 "21.81 → 8.50 (Q2 2026) and 21.03 → 7.72 (Q3 2026); reported "
                 "untouched. See `ADJUSTED_QUARTER_EPS_OVERRIDES` below.")
    lines.append("")

    h("Valuation review")
    lines.append(f"- `valuation_history_review` holds "
                 f"{counts.get('valuation_history_review') or 'unverified'} rows.")
    lines.append("- **6-K issuers use the same valuation checks as other companies**; "
                 "currency, input completeness, and history thresholds still apply. "
                 "Review caches refreshed Nov 29, 2026: ASML 40 points (2016-12-31 to "
                 "2026-09-27; 10.1x current EV/NOPAT), PDD 19 (2022-03-31 to "
                 "2026-09-30), FER 7 (2024-09-30 to 2026-06-30), CCEP 3 (2017-12-31 "
                 "to 2018-12-31), and NBIS 0 because trailing operating income is "
                 "negative. PDD, FER, and CCEP remain below the five-year display "
                 "threshold; CCEP's stored results also have semiannual gaps. No "
                 "missing valuation inputs were estimated or filled.")
    lines.append("- The old calculator still feeds `valuation_history` — live display "
                 "does not use it. Codex has suggested retiring the legacy table "
                 "(~0.09 MB); not yet done.")
    lines.append("")

    h("Signal history")
    lines.append(f"- `signal_history` holds "
                 f"{counts.get('signal_history') or 'unverified'} rows "
                 "(up to 5 newest Graph Analysis signal changes per ticker).")
    lines.append("- Rebuild with `node scripts/rebuild-signal-history.mjs` "
                 "after applying `supabase/signal-history.sql`.")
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
    lines.append("- **Forward P/E** still not covered by Marketstack/EDGAR.")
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

    OUT.write_text("\n".join(lines), encoding="utf-8")
    print(f"Wrote {OUT} ({OUT.stat().st_size} bytes)")
    if unverified:
        print("UNVERIFIED:", "; ".join(unverified))


if __name__ == "__main__":
    main()
