-- Allow self-service encrypted vault deletion from the holdings API.
grant delete on public.user_holdings_vaults to service_role;
