"""One-off PDF for the 2026-12-15 data correctness report."""
from pathlib import Path

from fpdf import FPDF

OUT = Path(__file__).resolve().parent.parent / "data-correctness-report-2026-12-15.pdf"


class Report(FPDF):
    def header(self):
        if self.page_no() == 1:
            return
        self.set_font("Helvetica", "I", 9)
        self.set_text_color(100, 100, 100)
        self.cell(0, 8, "Intrisal data correctness report - 15 Dec 2026", align="R")
        self.ln(6)

    def footer(self):
        self.set_y(-15)
        self.set_font("Helvetica", "I", 8)
        self.set_text_color(120, 120, 120)
        self.cell(0, 10, f"Page {self.page_no()}", align="C")

    def h1(self, text: str):
        self.set_font("Helvetica", "B", 18)
        self.set_text_color(20, 20, 20)
        self.multi_cell(0, 9, text)
        self.ln(2)

    def h2(self, text: str):
        self.ln(4)
        self.set_x(self.l_margin)
        self.set_font("Helvetica", "B", 13)
        self.set_text_color(30, 30, 30)
        self.multi_cell(0, 7, text)
        self.ln(1)

    def h3(self, text: str):
        self.ln(2)
        self.set_x(self.l_margin)
        self.set_font("Helvetica", "B", 11)
        self.set_text_color(40, 40, 40)
        self.multi_cell(0, 6, text)
        self.ln(1)

    def body(self, text: str):
        self.set_x(self.l_margin)
        self.set_font("Helvetica", "", 10)
        self.set_text_color(40, 40, 40)
        self.multi_cell(0, 5.5, text)
        self.ln(1)

    def bullet(self, text: str):
        self.set_x(self.l_margin)
        self.set_font("Helvetica", "", 10)
        self.set_text_color(40, 40, 40)
        self.multi_cell(0, 5.5, f"-  {text}")

    def table(self, headers: list[str], rows: list[list[str]], col_widths: list[float]):
        self.set_x(self.l_margin)
        line_h = 5

        def draw_header():
            self.set_font("Helvetica", "B", 9)
            self.set_fill_color(240, 240, 240)
            self.set_x(self.l_margin)
            for i, header in enumerate(headers):
                self.cell(col_widths[i], 7, header, border=1, fill=True)
            self.ln()

        draw_header()
        self.set_font("Helvetica", "", 9)
        for row in rows:
            heights = []
            for i, cell in enumerate(row):
                lines = self.multi_cell(
                    col_widths[i], line_h, str(cell), dry_run=True, output="LINES",
                )
                heights.append(max(len(lines), 1) * line_h)
            row_h = max(heights)
            if self.get_y() + row_h > self.page_break_trigger:
                self.add_page()
                draw_header()
                self.set_font("Helvetica", "", 9)
            x0 = self.l_margin
            y0 = self.get_y()
            for i, cell in enumerate(row):
                self.set_xy(x0 + sum(col_widths[:i]), y0)
                self.multi_cell(col_widths[i], line_h, str(cell), border=1)
            self.set_xy(self.l_margin, y0 + row_h)
        self.ln(2)


def main():
    pdf = Report()
    pdf.set_auto_page_break(auto=True, margin=18)
    pdf.add_page()

    pdf.h1("Intrisal data correctness report")
    pdf.body("Date: 15 December 2026")
    pdf.body(
        "Scope: Fix incorrect display data and signals. Did not expand "
        "Marketstack coverage or change Yahoo/Tiingo history."
    )

    pdf.h2("1. Live Supabase fixes")
    pdf.table(
        ["Item", "Before", "After"],
        [
            [
                "XOM CIK / name",
                "Holdings-style identity risk (SEC map -> 2115436)",
                "Operating filer 34088; name Exxon Mobil Corporation; snapshot CIK aligned",
            ],
            [
                "AMT revenue",
                "~$0.2B/qtr sub-line on some quarters",
                "Re-imported consolidated Revenues (~$2.5-2.8B/qtr)",
            ],
            [
                "GOOGL KPIs",
                "8 duplicate Google Cloud rows",
                "Deleted (GOOG remains canonical)",
            ],
            [
                "BAC name",
                "BofA Finance LLC",
                "Bank of America Corporation",
            ],
            [
                "TEST ratings",
                "Could surface",
                "Rating cleared (still in DB; no prices -> no signal)",
            ],
        ],
        [32, 70, 88],
    )

    pdf.h3("Former quarantine tickers - ratings restored")
    pdf.body(
        "These had ratings cleared during an intermediate repair, then "
        "recomputed after quarantine was removed:"
    )
    pdf.table(
        ["Ticker", "Signal"],
        [
            ["SPCX", "Hold (caution)"],
            ["ANT", "Hold (caution)"],
            ["SKHY", "Buy (caution)"],
            ["VYLR", "Buy (caution)"],
            ["SKYD", "Sell (caution)"],
            ["PSH", "Hold (caution)"],
            ["P", "Hold (caution)"],
            ["NEE-PN", "none (no price history)"],
            ["TEST", "none (no price history)"],
        ],
        [40, 150],
    )
    pdf.body("Docs regenerated: DB_STATE.md, DB_TICKERS.md, DB_TICKERS.csv.")

    pdf.h2("2. Code that stayed")
    pdf.h3("lib/edgar.ts")
    pdf.bullet(
        "CIK_OVERRIDES: XOM -> 34088 (SEC ticker map still points at Holdings 2115436)."
    )
    pdf.h3("lib/companyData.ts")
    pdf.bullet(
        "Filing refresh prefers resolveCik over a stale snapshot CIK so XOM "
        "cannot drift back to Holdings."
    )
    pdf.h3("lib/stockSignal.ts")
    pdf.bullet(
        "SMA gates: below 50/200 only if there are >=50 / >=200 closes "
        "(stops stub histories from acting like a full 200-day cross)."
    )
    pdf.h3("lib/market.ts + wiring")
    pdf.bullet(
        "isDisplayQuarantinedTicker helper remains, but the denylist is empty "
        "(owner request)."
    )
    pdf.bullet(
        "Still hooked in search/directory/screener/companyData for optional future use."
    )
    pdf.h3("scripts/repair-data-defects.mjs (new, untracked)")
    pdf.bullet("One-shot repair script for XOM / AMT / GOOGL / TEST.")
    pdf.h3("scripts/db_state.py")
    pdf.bullet(
        "Known-issue blurb updated to repaired Dec 15 instead of the old "
        "XOM/AMT/GOOGL bugs."
    )

    pdf.h2("3. Explicitly reverted (per owner)")
    pdf.bullet(
        "Display quarantine - TEST, ANT, SPCX, SKHY, VYLR, SKYD, NEE-PN, PSH, P "
        "are not hidden anymore."
    )
    pdf.bullet(
        "EV/NOPAT and P/E <=200 caps - removed from chart and signal paths; "
        "multiples used as computed again."
    )

    pdf.h2("4. Not changed (by design)")
    pdf.bullet("Yahoo / Tiingo history labeling and backfill")
    pdf.bullet("~400-ticker Marketstack update universe")
    pdf.bullet(
        "No mass delete of junk tickers from Supabase "
        "(rows kept; signals restored where possible)"
    )

    pdf.h2("5. Also in working tree (earlier site-audit work)")
    pdf.body(
        "Uncommitted alongside the data work: auth/billing/rate-limit hardening, "
        "bootstrap API, vault DELETE route + migration, platform CSS split, "
        "dashboard/onboarding polish, and related files (~33 modified paths plus "
        "untracked assets). Not part of the data-correctness pass above."
    )

    pdf.h2("6. Key files touched for data correctness")
    for line in [
        "lib/edgar.ts - XOM CIK override",
        "lib/companyData.ts - prefer resolved CIK on refresh",
        "lib/stockSignal.ts - full SMA window requirement",
        "lib/market.ts - empty display quarantine helper",
        "lib/stockStore.ts - quarantine hooks (inactive while set empty)",
        "lib/strongBuys.ts - quarantine hooks (inactive while set empty)",
        "scripts/repair-data-defects.mjs - repair runner",
        "scripts/db_state.py, DB_STATE.md, DB_TICKERS.* - state docs",
    ]:
        pdf.bullet(line)

    pdf.output(OUT)
    print(OUT)


if __name__ == "__main__":
    main()
