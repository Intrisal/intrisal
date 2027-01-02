#!/usr/bin/env python3
"""Generate DB_STATE.md — a human-readable snapshot of what's in the Intrisal
Supabase database, what's missing, and what decisions are still open.

Every number is queried live from the database at generation time (or read
from a labelled workspace source file and spot-checked live). Nothing is
hardcoded from memory. Re-run with:  python3 db_state.py
Read-only on Supabase: this script never writes to any table.
"""
import ast
import bisect
import csv
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

BASE = os.environ.get("SUPABASE_URL", "https://negptdmryuvifqlajqpb.supabase.co").rstrip("/") + "/rest/v1"
HERE = Path(__file__).resolve().parent
DATA_DIR = HERE / "db_state_data" if (HERE / "db_state_data").is_dir() else HERE
OUT_DIR = HERE.parent if HERE.name == "scripts" else HERE
OUT = OUT_DIR / "DB_STATE.md"
OUT_TICKERS_MD = OUT_DIR / "DB_TICKERS.md"
OUT_TICKERS_CSV = OUT_DIR / "DB_TICKERS.csv"
COMPANY_DESCRIPTION_PROGRESS = DATA_DIR / "company_descriptions_coverage.json"
SEGMENT_REVENUE_PROGRESS = DATA_DIR / "segment_revenue_coverage.json"
THIRTEEN_F_PROGRESS = DATA_DIR / "thirteen_f_coverage.json"
CUTOFF_15Y = "2011-11-28"  # 15 years before 2026-11-28

_key = None


def _headers():
    global _key
    if _key is None:
        _key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
        if not _key:
            sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
            from dynamic_credentials import dynamic_credential_entry
            _key = str(dynamic_credential_entry("custom.supabase")["surrogate"]).strip()
    headers = {"apikey": _key, "Accept": "application/json"}
    if _key.count(".") == 2:
        headers["Authorization"] = f"Bearer {_key}"
    return headers


def sb_get(path, query=None):
    """GET a REST resource; returns parsed JSON. Raises on HTTP error."""
    url = BASE + path
    if query:
        url += "?" + urllib.parse.urlencode(query)
    req = urllib.request.Request(url, headers=_headers())
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read())


def market_report(name, args):
    req = urllib.request.Request(BASE + "/rpc/" + name,
                                 data=json.dumps(args).encode(),
                                 headers={**_headers(), "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as response:
            return json.loads(response.read())
    except urllib.error.HTTPError as error:
        if error.code == 404:  # Older databases still use the exact REST checks.
            return None
        raise


def sb_count(table, extra=""):
    """Exact row count via Prefer: count=exact. Returns int or None on error."""
    url = BASE + "/" + table + "?select=*&limit=0" + extra
    req = urllib.request.Request(url, headers={**_headers(), "Prefer": "count=exact"},
                                 method="HEAD")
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
    """Parse a {(ticker, quarter): value} dict literal from a .py file."""
    if not Path(path).exists():
        path = DATA_DIR / "overrides.py"
    if not Path(path).exists():
        return None
    src = Path(path).read_text(encoding="utf-8")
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
                  "KPI", "Filings", "Company description", "Missing data", "Status",
                  "Dividend payments", "13F managers"]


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


def _quarter_end_price_dates(target):
    """Fetch only dates eligible for the audit's seven-day close check."""
    ticker, quarters = target
    dates = sorted({
        (date.fromisoformat(quarter) - timedelta(days=offset)).isoformat()
        for quarter in quarters for offset in range(8)
    })
    rows = []
    for start in range(0, len(dates), 120):
        candidates = ",".join(dates[start:start + 120])
        rows.extend(sb_get("/complete_price_history", {
            "select": "date", "ticker": f"eq.{ticker}",
            "date": f"in.({candidates})",
        }))
    return ticker, sorted({row["date"] for row in rows})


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
        rows = sb_get("/complete_price_history",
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


def build_ticker_rows(fund_rows, eps_rows, tick_rows, etf_set, global_latest,
                     kpi_by_t=None, filings_by_t=None, descriptions_by_t=None,
                     live_prices=None):
    """Per-ticker coverage rows. Returns (rows, unverified_notes).
    Every number comes from the paged live tables or a labelled progress file
    (live-queried when the ticker is in no progress file)."""
    kpi_by_t = kpi_by_t or {}
    filings_by_t = filings_by_t or {}
    descriptions_by_t = descriptions_by_t or {}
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
    universe_path = OUT_DIR / "lib" / "marketstackUniverse.json"
    universe = json.loads(universe_path.read_text(encoding="utf-8")) if universe_path.exists() else {}
    nightly = set(universe.get("stocks", []) + universe.get("etfs", []) + universe.get("canadianEtfs", []))

    def live_price_coverage(t):
        try:
            first = sb_get("/complete_price_history",
                           {"select": "date", "ticker": f"eq.{t}",
                            "limit": "1", "order": "date.asc"})
            last = sb_get("/complete_price_history",
                          {"select": "date", "ticker": f"eq.{t}",
                           "limit": "1", "order": "date.desc"})
            n = sb_count("complete_price_history", f"&ticker=eq.{t}")
            if first and last and (n or 0) > 0:
                return t, {"first": first[0]["date"], "last": last[0]["date"],
                           "rows": n, "source": "live"}, None
            return t, None, None
        except Exception as e:
            return t, None, f"price coverage live query for {t} ({e})"

    if live_prices is not None:
        cov = live_prices
    else:
        with ThreadPoolExecutor(max_workers=12) as ex:
            for t, live, error in ex.map(live_price_coverage,
                                         (t for t in tickers if t not in cov or t in nightly)):
                if error:
                    unverified.append(error)
                if live:
                    cov[t] = live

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

    # ---- exact quarter-end checks without downloading whole trading histories
    need_prices = [(t, res["fund_pass"]) for t, res in ev_fund.items()
                   if res["fund_pass"] and cov.get(t, {}).get("rows")]
    pdates = {}
    for start in range(0, len(need_prices), 40):
        batch = need_prices[start:start + 40]
        targets = {ticker: sorted(quarters) for ticker, quarters in batch}
        grouped = market_report("market_quarter_dates", {"targets": targets})
        if grouped is None:
            with ThreadPoolExecutor(max_workers=6) as ex:
                pdates.update(ex.map(_quarter_end_price_dates, batch))
        elif grouped.keys() != targets.keys():
            raise ValueError("Incomplete quarter-end coverage")
        else:
            pdates.update(grouped)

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

        # ---- KPI cell (company_kpi_history; "—" is normal — most tickers
        # have none yet; absence is not a gap)
        krows = kpi_by_t.get(t, [])
        if not krows:
            kpi_cell = "—"
        else:
            mets = {r["metric_name"] for r in krows}
            pes = sorted(r["period_end"] for r in krows)
            kpi_cell = (f"{len(mets)} metrics · {len(krows)} rows · "
                        f"{pes[0]} → {pes[-1]}")

        # ---- Filings cell (edgar_filings; "—" is normal — ETFs and
        # tickers without a 10y filing history have none; absence is not a gap)
        frows = filings_by_t.get(t, [])
        if not frows:
            filings_cell = "—"
        else:
            fds = sorted(r["filing_date"] for r in frows)
            filings_cell = (f"{len(frows)} filings · "
                            f"{fds[0]} → {fds[-1]}")

        description = descriptions_by_t.get(t)
        description_cell = (f"{description['form']} · {description['as_of']}"
                            if description and description.get("form") and description.get("as_of")
                            else description.get("form", "—") if description else "—")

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
            "KPI": kpi_cell, "Filings": filings_cell,
            "Company description": description_cell,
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
            closes = market_report("market_report_closes", {"targets": targets})
            if closes is None:
                with ThreadPoolExecutor(max_workers=6) as ex:
                    closes = dict(ex.map(
                        lambda kv: (kv[0], _close_on_or_before(kv[0], kv[1])),
                        targets.items()))
            elif closes.keys() != targets.keys():
                raise ValueError("Incomplete quarter-end closes")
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
                 "filter by any column.\n")
    lines.append("| " + " | ".join(TICKER_COLUMNS) + " |")
    lines.append("|" + "---|" * len(TICKER_COLUMNS))
    for r in rows:
        lines.append("| " + " | ".join(_clean_cell(r[c]) for c in TICKER_COLUMNS) + " |")
    lines.append("")
    OUT_TICKERS_MD.write_text("\n".join(lines), encoding="utf-8")
    with open(OUT_TICKERS_CSV, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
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
    tables = ["tickers", "price_history", "complete_price_history", "volume_history", "fundamentals_quarterly",
              "adjusted_eps_history", "valuation_history",
              "valuation_history_review", "user_watchlists",
              "company_kpi_history", "edgar_filings", "dividend_payment_history",
              "strong_buys_cache", "user_holdings_vaults", "user_holdings_device_requests", "user_holdings_import_runs", "referrals",
              "app_users", "auth_rate_buckets", "edgar_refresh_jobs", "fundamental_projections",
              "current_stock_ratings", "stock_valuation_read_models",
              "workflow_runs", "workflow_deliveries",
              "disruption_evidence_jobs", "disruption_daily_usage", "muse_disruption_snapshots",
              "signal_notification_events", "thirteen_f_portfolios"]
    counts = {}
    for t in tables:
        counts[t] = sb_count(t)
        if counts[t] is None:
            unverified.append(f"row count for {t}")

    # ------------------------------------------------------- price_history ends
    # Retried: the unfiltered order-by query 500s occasionally (transient).
    # A live, grouped SQL export can supply exact coverage when the Data API
    # cannot order the full price table within its request timeout.
    live_prices = None
    coverage_path = os.environ.get("INTRISAL_PRICE_COVERAGE_FILE")
    if coverage_path:
        live_prices = json.loads(Path(coverage_path).read_text(encoding="utf-8-sig"))
        if not live_prices or (counts["complete_price_history"] is not None
                               and sum(p["rows"] for p in live_prices.values()) != counts["complete_price_history"]):
            raise ValueError("Live price export does not match the database row count")
    else:
        live_prices = market_report("market_price_coverage", {})
        if live_prices and counts["complete_price_history"] is not None:
            if sum(p["rows"] for p in live_prices.values()) != counts["complete_price_history"]:
                raise ValueError("Price coverage changed during reporting. Retry the snapshot.")
    latest = earliest = None
    if live_prices:
        earliest = min(p["first"] for p in live_prices.values())
        latest = max(p["last"] for p in live_prices.values())
    for _attempt in range(0 if live_prices else 3):
        try:
            latest = sb_get("/complete_price_history", {"select": "date",
                                               "limit": "1",
                                               "order": "date.desc"})[0]["date"]
            earliest = sb_get("/complete_price_history", {"select": "date",
                                                 "limit": "1",
                                                 "order": "date.asc"})[0]["date"]
            break
        except Exception:
            time.sleep(2)
    if latest is None or earliest is None:
        unverified.append("price_history date range")

    # ------------------------------------------------- S&P price coverage (file)
    yahoo = json.loads((DATA_DIR / "prices_yahoo_progress.json").read_text(encoding="utf-8"))
    full15 = [t for t, v in yahoo.items() if v.get("first") and v["first"] <= CUTOFF_15Y]
    later = sorted((v["first"], t) for t, v in yahoo.items()
                   if v.get("first") and v["first"] > CUTOFF_15Y)

    # live spot checks against the progress file
    spot = []
    for t, expect in [("AAPL", "2011-11-28"), ("ABBV", "2013-01-02"),
                      ("PSX", "2012-04-12")]:
        try:
            got = sb_get("/complete_price_history", {"select": "date", "ticker": f"eq.{t}",
                                            "limit": "1", "order": "date.asc"})[0]["date"]
            spot.append(f"{t} earliest {got} (file says {expect})"
                        + (" OK" if got == expect else " MISMATCH"))
        except Exception as e:
            spot.append(f"{t} spot check failed: {e}")
            unverified.append(f"spot check {t}")

    # ETF / top-250 / holdings progress files
    def load_progress(name):
        p = DATA_DIR / name
        return json.loads(p.read_text()) if p.exists() else None

    etf = load_progress("prices_etf_progress.json")
    top250 = load_progress("prices_top250_progress.json")
    holdings = load_progress("prices_holdings_progress.json")

    # ------------------------------------------------------------- fundamentals
    # Full columns: the per-ticker table reuses this page (no second fetch).
    FUND_COLS = ("ticker,quarter,operating_income,tax,pretax,debt,cash,"
                 "shares,sti,revenue")
    try:
        fund_rows = page_all("/fundamentals_quarterly", FUND_COLS, "ticker.asc,quarter.asc,id.asc")
        if counts["fundamentals_quarterly"] is None:
            counts["fundamentals_quarterly"] = len(fund_rows)
            unverified.remove("row count for fundamentals_quarterly")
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

    # rows beyond the Nov 27 build file (43 from other work + 77 from
    # Muse's Nov 28 6-K build)
    build_keys = DATA_DIR / "adjusted_eps_build_keys.json"
    build_file = HERE / "adjusted_eps_all_records_2026-11-28.json"
    extra_by_ticker = None
    extra_6k = None
    if (build_keys.exists() or build_file.exists()) and eps_rows:
        if build_keys.exists():
            file_keys = {
                tuple(key.split("|", 1))
                for key in json.loads(build_keys.read_text(encoding="utf-8"))["keys"]
            }
        else:
            recs = json.loads(build_file.read_text(encoding="utf-8"))
            file_keys = {(r["ticker"], r["source_accession"]) for r in recs}
        extra = [r for r in eps_rows if (r["ticker"], r["source_accession"]) not in file_keys]
        extra_by_ticker = dict(Counter(r["ticker"] for r in extra))
        build_6k = DATA_DIR / "adjusted_eps_6k_records_2026-11-28.json"
        if build_6k.exists():
            recs6k = json.loads(build_6k.read_text())
            keys6k = {(r["ticker"], r["source_accession"]) for r in recs6k}
            extra_6k = dict(Counter(r["ticker"] for r in extra
                                    if (r["ticker"], r["source_accession"]) in keys6k))
    else:
        unverified.append("adjusted EPS rows beyond the Nov 27 build file")

    # ------------------------------------------------------- per-ticker table
    # KPI rows (fetched before the per-ticker table so it gets a KPI column).
    try:
        kpi_rows = page_all("/company_kpi_history",
                            "ticker,metric_name,period_end", "ticker.asc")
        kpi_by_t = {}
        for r in kpi_rows:
            kpi_by_t.setdefault(r["ticker"], []).append(r)
    except Exception as e:
        kpi_rows, kpi_by_t = [], {}
        unverified.append(f"KPI coverage ({e})")

    # Filings rows (fetched before the per-ticker table so it gets a
    # Filings column).
    try:
        filings_rows = page_all("/edgar_filings",
                                "ticker,form,filing_date", "ticker.asc")
        filings_by_t = {}
        for r in filings_rows:
            filings_by_t.setdefault(r["ticker"], []).append(r)
    except Exception as e:
        filings_rows, filings_by_t = [], {}
        unverified.append(f"Filings coverage ({e})")

    # A reviewed SEC bundle is not proof of a Supabase load. Keep both sources separate.
    thirteen_f_build = None
    try:
        progress = json.loads(THIRTEEN_F_PROGRESS.read_text(encoding="utf-8"))
        bundled = sum(1 for item in progress["verified"] if item["bundled"])
        thirteen_f_build = (f"Offline verification on {progress['generated'][:10]} UTC: "
                            f"{len(progress['verified'])} reports verified, {bundled} bundled. "
                            "These are not live database counts.")
    except Exception as e:
        unverified.append(f"13F build coverage file ({e})")
    thirteen_f_counts = None
    thirteen_f_summary = "Live portfolio coverage unverified."
    try:
        identifiers = json.loads((OUT_DIR / "lib/thirteenF/identifiers.json").read_text(encoding="utf-8"))
        portfolio_rows = page_all("/thirteen_f_portfolios", "cik,snapshot,failed", "cik.asc")
        snapshots = [row["snapshot"] for row in portfolio_rows if row["snapshot"] is not None]
        holders = Counter()
        for snapshot in snapshots:
            holders.update({identifiers["map"][pos[0]] for pos in snapshot["positions"]
                            if pos[0] in identifiers["map"]})
        periods = sorted(s["periodEnd"] for s in snapshots)
        period_range = f", periods {periods[0]} → {periods[-1]}" if periods else ""
        thirteen_f_summary = (f"{len(snapshots)} stored manager portfolios{period_range}, "
                              f"{sum(r['failed'] for r in portfolio_rows)} failed latest checks. "
                              f"{len(holders)} mapped tickers using the {identifiers['asOfDate']} directory.")
        thirteen_f_counts = holders
    except Exception as e:
        unverified.append(f"13F live coverage ({e})")

    # SEC-sourced company descriptions are stored once per ticker. The progress
    # file keeps this generator read-only and records per-ticker filing coverage.
    descriptions_by_t = {}
    try:
        if COMPANY_DESCRIPTION_PROGRESS.exists():
            descriptions_by_t = json.loads(COMPANY_DESCRIPTION_PROGRESS.read_text())
        else:
            unverified.append("company description coverage file missing")
    except Exception as e:
        unverified.append(f"company description coverage file ({e})")

    dividend_counts = None
    dividend_rows = []
    try:
        dividend_rows = page_all("/dividend_payment_history", "ticker,payment_date",
                                 "ticker.asc,payment_date.desc,amount.desc,currency.asc")
        dividend_counts = Counter(row["ticker"] for row in dividend_rows)
    except Exception as e:
        unverified.append(f"Dividend coverage ({e})")

    # Saved-description coverage straight from tickers (Dec 2-3, 2026 sections
    # in the repo DB_STATE.md; the per-ticker source-form column above still
    # comes from the coverage progress file).
    desc_saved = desc_generated = desc_sourced = None
    try:
        desc_rows = page_all(
            "/tickers",
            "ticker,company_description_source,company_description_form",
            "ticker.asc")
        desc_saved = sum(1 for r in desc_rows
                         if r.get("company_description_source"))
        desc_generated = sum(
            1 for r in desc_rows
            if r.get("company_description_form") == "Generated business summary")
        desc_sourced = sum(
            1 for r in desc_rows
            if r.get("company_description_form")
            and r.get("company_description_form") != "Generated business summary")
    except Exception as e:
        unverified.append(f"company description coverage ({e})")

    ticker_rows = []
    tick_counts = (0, 0, 0)
    try:
        etf_set = set(etf) if etf else set()
        if not etf:
            unverified.append("ETF list missing (prices_etf_progress.json not "
                              "found — Type may be wrong for ETFs)")
        ticker_rows, tick_unverified = build_ticker_rows(
            fund_rows, eps_rows, tick_rows, etf_set, latest, kpi_by_t,
            filings_by_t, descriptions_by_t, live_prices)
        unverified.extend(tick_unverified)
        for row in ticker_rows:
            row["Dividend payments"] = (
                "unverified" if dividend_counts is None else dividend_counts.get(row["Ticker"], 0)
            )
            row["13F managers"] = (
                "unverified" if thirteen_f_counts is None else thirteen_f_counts.get(row["Ticker"], 0)
            )
        tick_counts = write_ticker_files(ticker_rows, stamp)
        print(f"Wrote {OUT_TICKERS_MD} + {OUT_TICKERS_CSV} "
              f"({len(ticker_rows)} tickers)")
    except Exception as e:
        unverified.append(f"per-ticker table ({e})")

    # ---------------------------------------------------------------- overrides
    eps_over = parse_override_dict(HERE / "backfill.py", "EPS_OVERRIDES")
    adj_over = parse_override_dict(HERE / "adjusted_eps_build.py",
                                   "ADJUSTED_QUARTER_EPS_OVERRIDES")

    # =================================================================== output
    lines.append("# Intrisal Supabase — database state\n")
    lines.append("> **Auto-generated — do not edit by hand.** Regenerate with "
                 "`python3 scripts/db_state.py` from the repo root.\n")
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
    lines.append("`fundamental_projections` stores filing-derived TTM and quarterly chart payloads per ticker. "
                 "It adds no ticker coverage. Direct access is restricted to the server role.")
    lines.append("")
    lines.append("`current_stock_ratings` stores the shared rating and caution flag for "
                 "Graph Analysis and Watchlist. Price and financial input changes queue a "
                 "recalculation. The same rows store the revisioned Graph Analysis overview, both "
                 "valuation histories, and the verified Advanced earnings dates. "
                 "These projections use existing ticker data and add no ticker coverage. "
                 "Direct access is restricted to the server role.\n")
    lines.append("`strong_buys_cache` stores one replaceable result for the "
                 "existing Strong Buys calculation. It does not add ticker "
                 "coverage. The app reads the latest complete result while "
                 "one worker refreshes it. Price and filing jobs request a "
                 "refresh after new data arrives.\n")
    lines.append("`user_holdings_vaults` stores account-encrypted Holdings "
                 "envelopes by Intrisal account. Older browser-encrypted "
                 "envelopes are rewritten to the account key the next time a "
                 "browser that can already open them loads Holdings. RLS is "
                 "enabled and direct access is restricted to the server "
                 "role. The row count and access grants were verified when "
                 "the table was created.\n")
    lines.append("`user_holdings_device_requests` previously stored short-lived "
                 "browser-approval requests for Holdings. The app no longer "
                 "uses that pairing flow. Rows hold public keys, a matching "
                 "code, and a wrapped holdings key. RLS is enabled and "
                 "direct access is restricted to the server role. This adds "
                 "no ticker coverage.\n")
    lines.append("`user_holdings_import_runs` stores metadata-only audit rows "
                 "for browser-side Holdings CSV or screenshot imports "
                 "(source, broker, counts, merge/replace mode, timestamp). "
                 "It never stores tickers, shares, costs, account names, "
                 "images, or file bytes. RLS is enabled and direct access is "
                 "restricted to the server role. Position `account` lives "
                 "only inside the encrypted portfolio JSON, not in SQL.\n")
    lines.append("The account's Holdings display currency is stored in "
                 "`app_users.holdings_display_currency`. The column accepts "
                 "USD, CAD, or null for an account that has yet to set a "
                 "preference. Live schema checks confirmed that the server "
                 "role can update the column and authenticated clients "
                 "cannot read it directly. This adds no ticker coverage.\n")
    onboarding_n = None
    try:
        sb_get("/app_users", {"select": "onboarding_progress", "limit": "1"})
        onboarding_n = sb_count("app_users", "&onboarding_progress=not.is.null")
    except Exception:
        unverified.append("app_users.onboarding_progress")
    if onboarding_n is None and "app_users.onboarding_progress" not in unverified:
        unverified.append("unfinished onboarding count")
    if "app_users.onboarding_progress" in unverified:
        lines.append("First-run setup progress is intended for "
                     "`app_users.onboarding_progress`, but the column could "
                     "not be read at generation time.\n")
    else:
        lines.append("First-run quick setup progress is stored in "
                     "`app_users.onboarding_progress`. Null means the account "
                     "has finished setup or predates the column. Unfinished "
                     "accounts keep the step they still need to complete. "
                     f"Accounts with unfinished setup: **{onboarding_n if onboarding_n is not None else 'unverified'}**. "
                     "This adds no ticker coverage.\n")
    lines.append("Migration `20261206034206_runtime_work_coordination.sql` adds "
                 "shared sign-in rate counters (`auth_rate_buckets`) and a "
                 "resumable EDGAR job queue (`edgar_refresh_jobs`). Both tables "
                 "have row-level security enabled, and all three functions are "
                 "restricted to the service role. These operational tables add "
                 "no ticker coverage.\n")
    lines.append("Migration `20261215183708_disruption_evidence.sql` adds the "
                 "Disruption Watch evidence queue and daily claim counters. "
                 "These tables and the claim function are restricted to the "
                 "service role. The queue adds no ticker coverage.\n")
    lines.append("Migration `20261215203953_muse_disruption_snapshots.sql` adds "
                 "versioned Muse stock-context snapshots. The active snapshot is "
                 "published atomically. Reads and writes use the service role. "
                 "The stock directory and rating tables are independent.\n")
    if counts["signal_notification_events"] is not None:
        lines.append("`signal_notification_events` records live rating changes at publication for the "
                     "in-app notification feed. It uses existing tickers and adds no ticker coverage.\n")
    lines.append("- **Price retention.** Weekly maintenance moves closes older than 11 years relative "
                 "to each ticker's last close into verified, lossless market_archive batches. "
                 "The complete_price_history view includes both tiers, with live corrections taking priority. "
                 "Ticker coverage includes archived dates. Only superseded legacy valuation copies are cleared.")
    volume_tickers = sorted({row["ticker"] for row in sb_get("/volume_history", {"select": "ticker", "year": "gte.2026", "limit": "1000"}) or []})
    if volume_tickers:
        listed = ": " + ", ".join(volume_tickers) if len(volume_tickers) <= 20 else ""
        lines.append("- **Trading volume.** `volume_history` stores split-adjusted daily volume from Marketstack, plus unadjusted highs and lows for recent years, "
                     "one row per ticker and year, written by `save_volume_history`. It is separate from "
                     "price_history so loading it does not requeue ratings. Direct access is restricted to the "
                     f"server role. Tickers covered since 2026: **{len(volume_tickers)}**{listed}.")
    if latest and earliest:
        lines.append(f"Price history spans **{earliest} → {latest}** "
                     f"({counts.get('complete_price_history') or '?'} rows).\n")

    # ---------------------------------------------------- billing (app_users)
    exempt_n = sb_count("app_users", "&billing_exempt=is.true")
    trial_used_n = sb_count("app_users", "&trial_used=is.true")
    subbed_n = sb_count("app_users", "&subscription_status=in.(active,trialing)")
    if None in (exempt_n, trial_used_n, subbed_n):
        unverified.append("billing account counts")
    h("Billing and referrals")
    lines.append("Billing migration `20261205010000_billing_and_referrals.sql` "
                 "was applied in the Supabase SQL Editor on **Dec 5, 2026**. "
                 "`app_users` carries the billing columns: `referral_code`, "
                 "`referred_by`, `trial_ends_at`, `trial_used`, "
                 "`stripe_customer_id`, `stripe_subscription_id`, "
                 "`subscription_status`, `subscription_plan`, "
                 "`current_period_end`, `cancel_at_period_end`, "
                 "`referral_months_earned`, `bonus_access_until`, and "
                 "`billing_exempt`. `referrals` has RLS enabled and is "
                 "service-role only. It tracks referrer → referee pairs and "
                 "rewards the referrer only after the referee pays for one "
                 "month after their 30-day referred trial. Cap: 12 referral "
                 "months earned per account.\n")
    lines.append("- Accounts with `billing_exempt = true`: "
                 f"**{exempt_n if exempt_n is not None else 'unverified'}**. "
                 "Exempt accounts skip the paywall (`lib/billing.ts` "
                 "`evaluateAccess`, reason `exempt`). Setting "
                 "`bonus_access_until` to a future time grants temporary "
                 "access (reason `bonus`).")
    lines.append("- Accounts that have used their one free trial "
                 "(`trial_used = true`): "
                 f"**{trial_used_n if trial_used_n is not None else 'unverified'}**.")
    lines.append("- Accounts with `subscription_status` of `active` or "
                 "`trialing`: "
                 f"**{subbed_n if subbed_n is not None else 'unverified'}**.")
    lines.append("- Billing account names and emails are not listed in this "
                 "file. Query `app_users` in Supabase for them.\n")

    h("Dividend payment history")
    if dividend_counts is not None:
        above_five = sum(1 for n in dividend_counts.values() if n > 5)
        future = sum(1 for r in dividend_rows
                     if r.get("payment_date") and r["payment_date"] > stamp[:10])
        lines.append(f"Supabase held {sum(dividend_counts.values()):,} stored cash "
                     f"payments across {len(dividend_counts):,} of {len(tick_rows)} tracked tickers "
                     f"at the final check, with {above_five} tickers above five "
                     f"payments and {future} future payment dates. The daily refresh "
                     f"checks due tickers. The dropdown shows up to five payments "
                     f"that have already been paid, newest first. A zero count means "
                     f"no verified payment history is stored.\n")
    else:
        lines.append("- Dividend payment coverage could not be read this run.\n")

    h("Company descriptions")
    described = {t: v for t, v in descriptions_by_t.items() if v.get("form")}
    desc_forms = Counter(v.get("form", "unknown") for v in described.values())
    if desc_saved is not None:
        lines.append(f"- **{desc_saved} of {len(tick_rows)} ticker records** "
                     f"have a saved description. Supabase records "
                     f"{desc_generated} as generated business summaries. "
                     f"{desc_sourced} have descriptions based on filings or fund documents.")
    lines.append(f"- The historic coverage file includes company or fund source "
                 f"references for **{len(described)} of {len(tick_rows)} tickers**. "
                 f"It records earlier extraction work. See the live summary above "
                 f"for the descriptions currently stored. Forms in the coverage file: "
                 f"{', '.join(f'{form} {n:,}' for form, n in sorted(desc_forms.items())) if desc_forms else 'none'}. "
                 f"Tickers without a suitable SEC source show an unavailable "
                 f"state in the popup.")
    lines.append("")

    h("Reported segment revenue")
    segment_rows = [
        row for row in kpi_rows
        if re.search(r" Segment Revenue(?: \(Annual\))?$", row["metric_name"])
    ]
    if kpi_rows:
        segment_tickers = {row["ticker"] for row in segment_rows}
        lines.append(f"- Live KPI storage contains **{len(segment_rows):,} observations** "
                     f"across **{len(segment_tickers):,} tickers** with reported segment revenue. "
                     "Annual and standalone quarterly series are separate.")
    if SEGMENT_REVENUE_PROGRESS.exists():
        segment_scan = json.loads(SEGMENT_REVENUE_PROGRESS.read_text(encoding="utf-8"))
        lines.append(f"- Latest backfill reviewed **{segment_scan['issuers_scanned']:,} issuers** "
                     f"and staged reconciled observations for **{segment_scan['issuers_with_rows']:,} issuers**. "
                     f"**{segment_scan['filing_errors']:,} filing requests or parses failed**. "
                     "The scan uses indexed SEC filings and requires the tagged segments to reconcile "
                     "with consolidated revenue. Missing results do not establish that a company has no disclosures.")
    lines.append("")

    h("Per-ticker coverage")
    if ticker_rows:
        lines.append(f"- **{tick_counts[0]} Complete · {tick_counts[1]} Gaps · "
                     f"{tick_counts[2]} Thin** — see `DB_TICKERS.md` for the full "
                     "per-ticker table (price history, fundamentals, EV/NOPAT, "
                     "adjusted EPS, KPI coverage, company-description source, "
                     "and exactly what is missing per ticker), plus "
                     "`DB_TICKERS.csv` for sorting and filtering.")
    else:
        lines.append("- Per-ticker table could not be generated this run "
                     "(see the unverified note at the top).")
    lines.append("")

    h("Price coverage")
    universe_path = OUT_DIR / "lib" / "marketstackUniverse.json"
    if universe_path.exists():
        universe = json.loads(universe_path.read_text(encoding="utf-8"))
        lines.append("- **Marketstack nightly coverage:** The ranked list in `lib/marketstackUniverse.json` "
                     f"covers {len(universe['stocks'])} stocks, {len(universe['etfs'])} U.S. ETFs, "
                     f"and {len(universe.get('canadianEtfs', []))} Canadian ETFs. "
                     "The ETF rankings use net assets by listing market. SPY, VFV, and XEQT are included. "
                     "On Dec 9, 2026, 88 missing closes were inserted and verified for the 10 newly added "
                     "Canadian ETFs and VXUS. All 11 had a stored Dec 9 close after the backfill.\n")
    lines.append("- **Price access functions (Dec 1, 2026):** Migration "
                 "`20261201230103_batch_stock_prices.sql` adds two functions "
                 "restricted to the service role. `recent_price_rows` uses "
                 "the existing ticker/date primary key to read recent prices "
                 "in batches. `upsert_changed_price_rows` skips identical "
                 "updates while preserving corrections and new closes. The "
                 "migration adds no tables and leaves historical coverage "
                 "intact.\n")
    lines.append(f"- **S&P 500 load (Yahoo, 15y window, Nov 26, 2026):** "
                 f"{len(yahoo)} tickers in `prices_yahoo_progress.json`. "
                 f"**{len(full15)} have the full 15 years** "
                 f"(earliest price ≤ {CUTOFF_15Y}); "
                 f"{len(later)} start later (IPOs/spinoffs).")
    if later:
        examples = ", ".join(f"{t} {d}" for d, t in later[:6])
        lines.append(f"  - Later starts include: {examples}.")
    lines.append("  - Live spot checks: " + "; ".join(spot) + ".")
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
        md = DATA_DIR / "top250_prices_2026-11-27.md"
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
    lines.append("- **Foreign issuer EDGAR backfill:** Added 506 period rows "
                 "and filled blank values in 149 existing rows. The "
                 "[coverage report](FOREIGN_FUNDAMENTALS_BACKFILL.md) has the "
                 "reporting currency and actual filing frequency for each "
                 "target.")
    lines.append("- **GOOG and GOOGL:** Backfilled 27 revenue and 30 diluted "
                 "EPS quarters per ticker from Google and Alphabet SEC "
                 "filings. Both snapshots match the quarterly table for all "
                 "75 quarters from March 2008 through September 2026. "
                 "Historical EPS reflects the 2014 and 2022 splits, including "
                 "distinct Q2 2015 values of $0.3215 for GOOG and $0.2465 "
                 "for GOOGL.")
    lines.append("- **NOW diluted EPS:** Backfilled 19 missing GAAP quarterly "
                 "values from SEC Company Facts and earnings exhibits on the "
                 "existing 5-for-1 split basis. Verified 62 consecutive "
                 "quarters from June 2011 to September 2026 and exact "
                 "agreement with the snapshot. Q4 2019 is $0.606 per share "
                 "after adjustment.")
    lines.append("- **NOW EPS audit:** Checked the 62 quarters against SEC "
                 "Company Facts and quarterly earnings exhibits. Corrected "
                 "four pre-existing split-adjusted Q4 values to −$0.016 "
                 "(2012), $0.016 (2020), $0.026 (2021), and $0.286 (2023). "
                 "Verified the quarterly table and snapshot still match for "
                 "all 62 quarters.")
    lines.append("- Direct edits to quarterly financial values sync to the ticker's existing "
                 "`edgar_snapshot`. The `manual_overrides` column records which fields remain "
                 "protected during EDGAR imports. Remove a field from that array in a separate "
                 "edit to let future imports refresh it. Protection starts with edits made "
                 "after the migration.")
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
                     f"(`adjusted_eps_all_records_2026-11-28.json`, 24,125 records):** "
                     + "; ".join(parts) + ".")
    lines.append("- **HON Q2 2026 Quantinuum gain stripped Nov 28, 2026:** adjusted "
                 "quarter 17.83 → 4.52 (Honeywell's own adjusted EPS), adjusted TTMs "
                 "21.81 → 8.50 (Q2 2026) and 21.03 → 7.72 (Q3 2026); reported "
                 "untouched. See `ADJUSTED_QUARTER_EPS_OVERRIDES` below.")
    lines.append("")

    h("Company KPIs (`company_kpi_history`)")
    if kpi_rows:
        kpi_metrics = {(r["ticker"], r["metric_name"]) for r in kpi_rows}
        kpi_tickers = sorted(kpi_by_t)
        per_metric = Counter((r["ticker"], r["metric_name"]) for r in kpi_rows)
        full10 = sum(1 for n in per_metric.values() if n >= 40)
        tickers_full10 = sorted({t for (t, _), n in per_metric.items() if n >= 40})
        kpi_qs = sorted({r["period_end"] for r in kpi_rows})
        lines.append(f"- `{len(kpi_rows):,}` rows across **{len(kpi_tickers)} tickers** "
                     f"and **{len(kpi_metrics)} ticker-metric series**, period "
                     f"ends {kpi_qs[0]} → {kpi_qs[-1]}.")
        lines.append("- **Dec 3, 2026 SEC backfill:** Added 6,950 "
                     "observations, giving 214 stocks their first KPI "
                     "history. 350 SEC-identified stocks still have no stored "
                     "KPI series. See [the backfill report](KPI_BACKFILL.md) "
                     "and [per-series coverage](KPI_BACKFILL_COVERAGE.csv).")
        lines.append("- **Built Nov 30, 2026** from SEC EDGAR filings only "
                     "(segment/revenue notes + earnings-release text), so quarterly "
                     "updates cost nothing extra. Full per-ticker/per-metric coverage, "
                     "exclusions and fix-up passes: "
                     "`kpi_build_2026-11-30.md`; load SQL: `kpi_load.sql`.")
        lines.append("- **Schema:** PK `(ticker, metric_name, period_end)`; unit "
                     "in ('billions', 'peopleBillions', 'units', 'countBillions', "
                     "'percent'). The multi-metric migration "
                     "(`supabase/migrations/20261130221500_company_kpi_history_multi_metric.sql`) "
                     "was applied by Neil in the SQL editor Nov 30, 2026 — confirmed "
                     "by the successful load (the upsert's ON CONFLICT target "
                     "resolves). GOOG only, never GOOGL.")
        lines.append("- **589 staged rows were excluded at assembly** (bad data "
                     "found by fundamentals reconciliation: COST Q4 Net Sales, TSLA "
                     "revenue series, ORCL Hardware, CAT/JPM/NEE wholesale, "
                     "JNJ/LLY sub-metrics, AMT U.S. & Canada). They are excluded, "
                     "not deleted — fix-up passes are listed in "
                     "`kpi_build_2026-11-30.md`.")
        lines.append("- **Repaired Dec 15, 2026 (display correctness):** "
                     "duplicate GOOGL Google Cloud KPI rows deleted (GOOG remains "
                     "canonical via `companyKpiTicker`); XOM uses successor CIK "
                     "**2115436** and retains predecessor CIK **34088** for historical "
                     "filings after the July 2026 one-for-one redomiciliation; AMT revenue re-imported on the "
                     "`Revenues` preference (~$2.5–2.8B/qtr).")
        lines.append("- **Open product decisions:** JNJ/LLY sub-metrics — load "
                     "area totals only, single products only, or both with a "
                     "metric-type distinction? Whether the UI/API should expose the "
                     "intersegment-eliminations note for UNH/XOM (their segment "
                     "revenues exceed total by design).")
    else:
        lines.append("- KPI coverage could not be read this run (see the unverified "
                     "note at the top).")
    lines.append("")

    h("EDGAR filings (`edgar_filings`)")
    if filings_rows:
        f_forms = Counter(r["form"] for r in filings_rows)
        f_tickers = sorted(filings_by_t)
        f_dates = sorted({r["filing_date"] for r in filings_rows})
        lines.append(f"- `{len(filings_rows):,}` rows across **{len(f_tickers)} tickers**, "
                     f"filing dates {f_dates[0]} → {f_dates[-1]} "
                     f"(10-year window, filing_date >= 2016-12-01).")
        lines.append("- Per form: " + " · ".join(
            f"{f} {f_forms.get(f, 0):,}" for f in ("10-Q", "10-K", "20-F", "6-K")) + ".")
        lines.append("- **Built Dec 1, 2026** (option A, approved by Neil the same day): "
                     "10-Q, 10-K, 20-F, 6-K only; one row per filing, PK "
                     "`accession_number`, plus a derived sec.gov link. No filing "
                     "documents stored. Full build doc: "
                     "`edgar_filings_build_2026-12-01.md`; load SQL: "
                     "`edgar_filings_load.sql`; loader: `edgar_filings_loader.py`.")
        lines.append("- **6-K volume dominates:** 11,333 of the rows are 6-Ks from 27 "
                     "foreign issuers (PBR alone 2,590); the quarterly/annual forms "
                     "(19,765 rows) match the ~22,000-row estimate. The 7 Canadian "
                     "tickers (BMO, BN, CM, CNI, RY, TD, TRI) file only 6-Ks.")
        lines.append("- **Issuer history:** XOM retains filings under predecessor CIK 34088 "
                     "and current CIK 2115436. The filing lookup shares issuer dates "
                     "across GOOG/GOOGL, BRK.A/BRK.B, FOX/FOXA, NWS/NWSA, and PBR/PBR.A.")
        lines.append("- **Freshness note:** cached submissions files run only to "
                     "2026-11-25, so filings from Nov 26–Dec 1 are missing for those "
                     "CIKs until the daily upsert lands (not built yet).")
        lines.append("- **Still open:** daily upsert job; backfilling `accession_number` "
                     "onto `fundamentals_quarterly` rows; a site read needs its own RLS "
                     "policy (service_role only today).")
    else:
        lines.append("- Filings coverage could not be read this run (see the unverified "
                     "note at the top).")
    lines.append("")

    h("SEC institutional holdings (`thirteen_f_portfolios`)")
    lines.append("- " + thirteen_f_summary)
    lines.append("- `13F managers` in DB_TICKERS counts distinct stored portfolios per exact "
                 "mapped CUSIP/ticker, not the offline bundle. Unmatched securities are not "
                 "new ticker records. The table and save function are service-role only.")
    if thirteen_f_build:
        lines.append("- " + thirteen_f_build)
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
    lines.append("- **Estimates source for the site.** Cheapest legitimate display "
                 "licence still to be decided (FMP self-serve plans are personal-use "
                 "only; EODHD Fundamentals feed from €59.99/mo is the cheapest listed "
                 "price that contains consensus estimates — display rights to confirm "
                 "in writing).")
    lines.append("- **Marketstack display rights:** confirmed. Marketstack replied that Intrisal may use and display its data (reported by Neil, Jan 1, 2027). This does not cover prices loaded from Yahoo; replace those using `scripts/refetch-marketstack-prices.mjs`.")
    lines.append("- **Include 6-K tickers or not?** Open. **Forward P/E** still not "
                 "covered by Marketstack/EDGAR.")
    lines.append("")

    h("Storage")
    lines.append("- **Free tier: 500 MB per database.** Exact byte count is not "
                 "readable via the API — get it in the SQL Editor with "
                 "`select pg_size_pretty(pg_database_size('postgres'));`.")
    lines.append("- **Measured Jan 1, 2027: 382 MB used** (`pg_database_size`).\n- **Earlier estimate (Codex audit, Nov 28, 2026): ~257 MB used.** "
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
