-- company_kpi_history: allow multiple metrics per ticker per quarter.
--
-- The table as created (20261130160000) has PRIMARY KEY (ticker, period_end),
-- so each ticker can hold only ONE metric per quarter. Adding a second metric
-- (e.g. GOOG YouTube ads alongside Google Cloud for 2026-09-30) fails on the PK.
-- The unit check also has no 'percent', which blocks growth-rate KPIs
-- (ISRG procedures growth, MA cross-border volume growth, Azure growth).
--
-- This migration:
--   1. Widens the PK to (ticker, metric_name, period_end).
--   2. Adds 'percent' to the allowed units.
-- Existing rows are unaffected: no (ticker, metric_name, period_end) duplicates
-- exist today (each ticker has exactly one metric), and no values change.

-- 1. Widen the primary key.
ALTER TABLE public.company_kpi_history
  DROP CONSTRAINT IF EXISTS company_kpi_history_pkey;
ALTER TABLE public.company_kpi_history
  ADD CONSTRAINT company_kpi_history_pkey
  PRIMARY KEY (ticker, metric_name, period_end);

-- 2. Allow percent units (growth rates).
ALTER TABLE public.company_kpi_history
  DROP CONSTRAINT IF EXISTS company_kpi_history_unit_check;
ALTER TABLE public.company_kpi_history
  ADD CONSTRAINT company_kpi_history_unit_check
  CHECK (unit IN ('billions', 'peopleBillions', 'units', 'countBillions', 'percent'));

-- NOTE (separate data fix, not in this migration — run after review):
-- The GOOGL rows duplicate GOOG's Google Cloud Revenue (same company, same
-- values). Keep GOOG (the dashboard ticker) and drop the GOOGL copies:
--   DELETE FROM public.company_kpi_history WHERE ticker = 'GOOGL';
