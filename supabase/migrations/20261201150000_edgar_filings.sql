-- edgar_filings: one row per SEC EDGAR filing (option A scope: 10-Q, 10-K,
-- 20-F, 6-K only). No filing documents are stored — only the index row plus
-- a derived link out to sec.gov.
--
-- This table is the provenance layer the fundamentals tables lack:
-- fundamentals_quarterly (34,347 rows, 546 tickers) carries no accession
-- number, form type, or filing date per row. With this table, every
-- fundamentals row becomes linkable to its source filing (join on ticker +
-- report_date + form), the Intrisal timeline gets real filing dates, and
-- new-filing detection can run from one feed instead of polling
-- companyfacts.
--
-- Source: EDGAR submissions feed (https://data.sec.gov/submissions/),
-- free and public domain. Loader reuses the existing fetch_submissions
-- helper and the 528 cached submissions files; backfill is a one-time
-- job, then a daily idempotent upsert by accession_number.
--
-- Scope decision (Neil, Dec 1, 2026): option A — 10-Q, 10-K, 20-F, 6-K
-- only, ~40 filings/ticker over 10 years, ~22,000 rows for 546 tickers.
-- Earnings 8-Ks (option B) and all-forms (option C) are explicitly out.

create table if not exists public.edgar_filings (
  accession_number text primary key,
  ticker text not null references public.tickers(ticker),
  cik text not null,
  form text not null check (form in ('10-Q', '10-K', '20-F', '6-K')),
  filing_date date not null,
  report_date date,
  primary_document text,
  filing_url text not null,
  items text,
  is_xbrl boolean,
  fetched_at timestamptz not null default now()
);

create index if not exists edgar_filings_ticker_filing_date_idx
  on public.edgar_filings (ticker, filing_date desc);
create index if not exists edgar_filings_ticker_form_report_idx
  on public.edgar_filings (ticker, form, report_date);

alter table public.edgar_filings enable row level security;
revoke all on public.edgar_filings from anon, authenticated;
grant select, insert, update, delete on public.edgar_filings to service_role;
-- No permissive policies: service_role only, same as company_kpi_history.
-- A site read (filing timeline / source links) is a separate decision and
-- adds its own policy then.
