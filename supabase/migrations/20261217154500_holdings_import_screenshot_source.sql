-- Allow screenshot imports in the metadata-only audit table (still no file bytes).
begin;

alter table public.user_holdings_import_runs
  drop constraint if exists user_holdings_import_runs_source_check;

alter table public.user_holdings_import_runs
  add constraint user_holdings_import_runs_source_check
  check (source in ('csv', 'paste', 'screenshot'));

notify pgrst, 'reload schema';
commit;
