CREATE OR REPLACE FUNCTION public.recent_price_rows(symbols text[], per_symbol integer)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT coalesce(jsonb_agg(to_jsonb(p)), '[]'::jsonb)
  FROM (SELECT DISTINCT unnest(symbols) AS ticker) AS requested
  CROSS JOIN LATERAL (
    SELECT h.ticker, h.date, h.close, h.adjusted_close
    FROM public.price_history AS h
    WHERE h.ticker = requested.ticker
    ORDER BY h.date DESC
    LIMIT greatest(0, least(per_symbol, 252))
  ) AS p;
$$;

REVOKE EXECUTE ON FUNCTION public.recent_price_rows(text[], integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recent_price_rows(text[], integer) TO service_role;

CREATE OR REPLACE FUNCTION public.upsert_changed_price_rows(bars jsonb)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  INSERT INTO public.price_history AS old (ticker, date, close, adjusted_close)
  SELECT ticker, date, close, adjusted_close
  FROM jsonb_to_recordset(bars) AS incoming(ticker text, date date, close double precision, adjusted_close double precision)
  ON CONFLICT (ticker, date) DO UPDATE
  SET close = excluded.close, adjusted_close = excluded.adjusted_close
  WHERE (old.close, old.adjusted_close) IS DISTINCT FROM (excluded.close, excluded.adjusted_close);
$$;

REVOKE EXECUTE ON FUNCTION public.upsert_changed_price_rows(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_changed_price_rows(jsonb) TO service_role;
