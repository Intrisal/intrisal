create function public.pending_advanced_kpi_projections(batch_size integer)
returns table(ticker text) language sql stable set search_path = '' as $$
  select r.ticker from public.current_stock_ratings r
  where r.kpi_projection is null
    and exists (select 1 from public.company_kpi_history k where k.ticker = r.ticker)
  order by r.ticker limit greatest(0, least(batch_size, 40));
$$;
revoke execute on function public.pending_advanced_kpi_projections(integer) from public, anon, authenticated;
grant execute on function public.pending_advanced_kpi_projections(integer) to service_role;
