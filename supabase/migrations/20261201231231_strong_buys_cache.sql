CREATE TABLE IF NOT EXISTS public.strong_buys_cache (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  rows jsonb CHECK (rows IS NULL OR jsonb_typeof(rows) = 'array'),
  ticker_count integer NOT NULL DEFAULT 0 CHECK (ticker_count >= 0),
  computed_at timestamptz,
  refresh_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz
);
ALTER TABLE public.strong_buys_cache ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.strong_buys_cache FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.strong_buys_cache TO service_role;
INSERT INTO public.strong_buys_cache (id) VALUES (true) ON CONFLICT DO NOTHING;
