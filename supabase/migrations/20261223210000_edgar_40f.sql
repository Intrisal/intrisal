alter table public.edgar_filings
  drop constraint edgar_filings_form_check,
  add constraint edgar_filings_form_check check (form in ('10-Q', '10-K', '20-F', '6-K', '40-F'));
