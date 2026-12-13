"""Import reconciled segment revenue from SEC Inline XBRL into company KPIs.

Run with py scripts/backfill-segment-revenue.py --output PATH to stage a report.
Add --ticker PWR --ticker SPCX for a pilot. Apply by passing --apply PATH.
Use --foreign-annual to focus on 20-Fs or --missing-index to check issuers
without indexed filings against SEC submissions (including 40-Fs).
Reads .env.local when credentials are not already present in the environment.
"""
import argparse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
import csv
from datetime import date
from decimal import Decimal
from html import unescape
import json
import os
from pathlib import Path
import re
import threading
import time
from urllib.request import Request, urlopen


REVENUE = {
    "revenuefromcontractwithcustomerexcludingassessedtax",
    "revenuefromcontractwithcustomerincludingassessedtax",
    "revenues", "salesrevenuenet", "revenue",
}
SEGMENT_AXES = {"us-gaap:statementbusinesssegmentsaxis", "ifrs-full:segmentsaxis"}
ATTR = re.compile(r"""([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')""")
SEC_LOCK = threading.Lock()
last_request = 0.0


def attrs(text):
    return {key.lower(): double or single for key, double, single in ATTR.findall(text)}


def elements(text, name):
    return re.findall(rf"<{name}\b([^>]*)>(.*?)</{name}\s*>", text, re.I | re.S)


def content(text, name):
    nodes = elements(text, name)
    return nodes[0][1].strip() if nodes else ""


def local(name):
    return name.split(":")[-1]


def label(member):
    name = local(member).removesuffix("Member")
    name = re.sub(r"(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])", " ", name)
    return name.removesuffix(" Segment")


def extract(html, filing):
    contexts = {}
    for attr, body in elements(html, r"(?:xbrli:)?context"):
        start = content(body, r"(?:xbrli:)?startDate")
        end = content(body, r"(?:xbrli:)?endDate")
        if not start or not end or end > filing["report_date"]:
            continue
        days = (date.fromisoformat(end) - date.fromisoformat(start)).days + 1
        if not (75 <= days <= 105 or 350 <= days <= 380):
            continue
        dimensions = elements(body, r"(?:xbrldi:)?explicitMember")
        if len(dimensions) > 1 or "typedmember" in body.lower():
            continue
        member = ""
        if dimensions:
            dim, member = dimensions[0]
            if attrs(dim).get("dimension", "").lower() not in SEGMENT_AXES:
                continue
            if re.search(r"elimination|corporate|unallocated|reconciliation|allsegments", member, re.I):
                continue
        contexts[attrs(attr).get("id")] = (start, end, days > 105, member.strip())

    currencies = {}
    for attr, body in elements(html, r"(?:xbrli:)?unit"):
        measure = content(body, r"(?:xbrli:)?measure")
        if re.fullmatch(r"iso4217:[A-Z]{3}", measure):
            currencies[attrs(attr).get("id")] = local(measure)

    groups = defaultdict(lambda: defaultdict(set))
    for attr, value in elements(html, "ix:nonFraction"):
        meta = attrs(attr)
        concept = meta.get("name", "")
        ctx = contexts.get(meta.get("contextref"))
        currency = currencies.get(meta.get("unitref"))
        if not ctx or not currency or local(concept).lower() not in REVENUE:
            continue
        number = unescape(re.sub(r"<[^>]+>", "", value)).strip().replace(",", "")
        if not re.fullmatch(r"\d+(?:\.\d+)?", number) or meta.get("sign") == "-":
            continue
        start, end, annual, member = ctx
        scale = int(meta.get("scale", "0"))
        groups[(start, end, annual, currency, concept)][member].add(Decimal(number).scaleb(scale))

    rows = []
    for (start, end, annual, currency, concept), values in groups.items():
        total = values.get("", set())
        segments = {member: amounts for member, amounts in values.items() if member}
        if len(total) != 1 or len(segments) < 2 or any(len(amounts) != 1 for amounts in segments.values()):
            continue
        consolidated = next(iter(total))
        if consolidated <= 0 or abs(sum(next(iter(v)) for v in segments.values()) - consolidated) > max(10, consolidated * Decimal(".001")):
            continue
        for member, amounts in segments.items():
            rows.append({
                "ticker": filing["ticker"], "period_end": end,
                "metric_name": label(member) + " Segment Revenue" + (" (Annual)" if annual else ""),
                "value": float(next(iter(amounts)) / 10**9), "unit": "billions", "currency": currency,
                "source_name": "SEC filings · segment revenue", "source_url": filing["url"],
                "source_locator": f"{concept} / {member} / {start} to {end}",
                "filed_on": filing["filing_date"],
            })
    return rows


def fetch_sec(url):
    global last_request
    for attempt in range(3):
        with SEC_LOCK:
            time.sleep(max(0, .22 - (time.monotonic() - last_request)))
            last_request = time.monotonic()
        try:
            with urlopen(Request(url, headers={"User-Agent": os.environ["SEC_USER_AGENT"]}), timeout=25) as response:
                return response.read()
        except OSError as error:
            if getattr(error, "code", None) == 404:
                raise
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)


def get_rows(filing):
    if not filing.get("primary_document") or not filing.get("report_date"):
        return []
    accession = filing["accession_number"].replace("-", "")
    filing["url"] = f'https://www.sec.gov/Archives/edgar/data/{int(filing["cik"])}/{accession}/{filing["primary_document"]}'
    return extract(fetch_sec(filing["url"]).decode("utf-8", errors="replace"), filing)


def direct_filings(ticker, cik):
    url = f"https://data.sec.gov/submissions/CIK{int(cik):010d}.json"
    recent = json.loads(fetch_sec(url))["filings"]["recent"]
    columns = ("form", "accessionNumber", "filingDate", "reportDate", "primaryDocument", "isInlineXBRL")
    rows = []
    for form, accession, filed, period, document, inline in zip(*(recent[key] for key in columns)):
        if inline and period and form in {"10-Q", "10-K", "20-F", "40-F", "6-K"}:
            rows.append({"ticker": ticker, "cik": cik, "accession_number": accession,
                         "filing_date": filed, "report_date": period, "primary_document": document})
    return sorted(rows, key=lambda row: (row["report_date"], row["filing_date"]), reverse=True)


def load_env():
    path = Path(__file__).resolve().parents[1] / ".env.local"
    if path.exists():
        for line in path.read_text(encoding="utf-8-sig").splitlines():
            key, sep, value = line.partition("=")
            if sep and re.fullmatch(r"[A-Z_][A-Z_0-9]*", key.strip()):
                os.environ.setdefault(key.strip(), value.strip().strip("\"'"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--ticker", action="append", default=[])
    parser.add_argument("--foreign-annual", action="store_true", help="Review foreign annual reports only")
    parser.add_argument("--missing-index", action="store_true",
                        help="Use SEC submissions for stocks without a local filings index")
    parser.add_argument("--periods", type=int, default=6, help="Most recent filings per issuer")
    parser.add_argument("--apply", type=Path, action="append",
                        help="Insert rows from one or more staged reports, keeping existing observations")
    args = parser.parse_args()
    if not args.apply and not args.output:
        parser.error("provide --output or --apply")
    if args.periods < 1:
        parser.error("--periods must be positive")
    load_env()
    import db_state
    if args.apply:
        reports = [json.loads(path.read_text(encoding="utf-8")) for path in args.apply]
        candidates = sorted(
            (row for report in reports for row in report["rows"]),
            key=lambda row: row["filed_on"], reverse=True,
        )
        unique = {}
        for row in candidates:
            row["metric_name"] = row["metric_name"].replace(" Segment Segment Revenue", " Segment Revenue")
            unique.setdefault((row["ticker"], row["metric_name"], row["period_end"]), row)
        rows = list(unique.values())
        inserted = 0
        for offset in range(0, len(rows), 500):
            request = Request(
                db_state.BASE + "/company_kpi_history?on_conflict=ticker,metric_name,period_end",
                data=json.dumps(rows[offset:offset + 500]).encode(),
                headers={**db_state._headers(), "Content-Type": "application/json",
                         "Prefer": "resolution=ignore-duplicates,return=representation"},
                method="POST",
            )
            with urlopen(request, timeout=60) as response:
                inserted += len(json.load(response))
        progress = db_state.DATA_DIR / "segment_revenue_coverage.json"
        progress.write_text(json.dumps({
            "issuers_scanned": len({ticker for report in reports for ticker in report["issuers"]}),
            "issuers_with_rows": len({row["ticker"] for row in rows}),
            "filing_errors": len({(error["ticker"], error["accession"])
                                   for report in reports for error in report["errors"]}),
        }, indent=2) + "\n", encoding="utf-8")
        print(f"Inserted {inserted} new observations from {len(rows)} staged observations")
        return
    if not os.environ.get("SEC_USER_AGENT", "").strip():
        parser.error("set SEC_USER_AGENT to an organization and contact email")

    columns = "ticker,cik,form,accession_number,filing_date,report_date,primary_document"
    filings = []
    for offset in range(0, 0 if args.missing_index else 100000, 1000):
        query = {"select": columns, "form": "eq.20-F" if args.foreign_annual else "in.(10-Q,10-K,20-F,6-K)",
                 "order": "ticker,report_date.desc.nullslast,filing_date.desc,accession_number",
                 "limit": "1000", "offset": str(offset)}
        if args.ticker:
            query["ticker"] = "in.(" + ",".join(args.ticker) + ")"
        batch = db_state.sb_get("/edgar_filings", query)
        filings.extend(batch)
        if len(batch) < 1000:
            break
    issuers = defaultdict(list)
    for filing in filings:
        if filing["report_date"] and filing["primary_document"] and filing["ticker"] != "GOOGL":
            issuers[filing["ticker"]].append(filing)
    fallback_ciks = {}
    if args.missing_index:
        with (db_state.OUT_DIR / "DB_TICKERS.csv").open(encoding="utf-8-sig", newline="") as file:
            missing = {row["Ticker"] for row in csv.DictReader(file)
                       if row["Type"] == "Stock" and row["Filings"] == "—"}
        fallback_ciks = {row["ticker"]: row["cik"]
                         for row in db_state.page_all("/tickers", "ticker,cik", "ticker")
                         if row["cik"] and row["ticker"] in missing and row["ticker"] != "GOOGL"}
        issuers.update({ticker: [] for ticker in fallback_ciks})
    unique = {}
    errors = []

    def scan(ticker):
        rows = []
        ticker_errors = []
        try:
            documents = direct_filings(ticker, fallback_ciks[ticker]) if ticker in fallback_ciks else issuers[ticker]
        except (OSError, ValueError) as error:
            return [], [{"ticker": ticker, "accession": "submissions", "error": str(error)}]
        for filing in documents[:args.periods]:
            try:
                rows.extend(get_rows(filing))
            except (OSError, ValueError) as error:
                ticker_errors.append({"ticker": ticker, "accession": filing["accession_number"], "error": str(error)})
        return rows, ticker_errors

    with ThreadPoolExecutor(max_workers=8) as pool:
        for index, (rows, ticker_errors) in enumerate(pool.map(scan, issuers), 1):
            for row in sorted(rows, key=lambda row: row["filed_on"], reverse=True):
                key = row["ticker"], row["metric_name"], row["period_end"]
                unique.setdefault(key, row)
            errors.extend(ticker_errors)
            if index % 25 == 0:
                print(f"Scanned {index}/{len(issuers)} issuers, {len(unique)} observations, {len(errors)} filing errors", flush=True)
    args.output.write_text(json.dumps({"issuers": list(issuers), "errors": errors, "rows": list(unique.values())}, indent=2), encoding="utf-8")
    print(f"Scanned {len(issuers)} issuers, staged {len(unique)} observations, {len(errors)} filing errors")


if __name__ == "__main__":
    main()
