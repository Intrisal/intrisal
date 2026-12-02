alter table public.tickers
  add column if not exists company_description text,
  add column if not exists company_description_source text,
  add column if not exists company_description_form text,
  add column if not exists company_description_as_of date,
  add column if not exists company_description_updated_at timestamptz;

comment on column public.tickers.company_description is
  'Short company or fund description extracted from the latest available official SEC filing.';
comment on column public.tickers.company_description_source is
  'SEC filing URL used as the source for company_description.';
comment on column public.tickers.company_description_form is
  'SEC filing form used as the source for company_description.';
comment on column public.tickers.company_description_as_of is
  'Filing date of the source used for company_description.';
