# intrisal
The next billion dollar company

## Market data audits

Run `node scripts/audit-market-data.mjs MSFT GOOG` from the repository root with the server environment configured. This read-only command reports the dates, valuation availability and decoded database response bytes. For a local or Muse audit, import `readAuditData(ticker)` from that module in a server-side Node script. It returns full daily price history and the current EV/NOPAT and adjusted P/E series. Treat a null series as pending or unavailable. Standalone scripts that query Supabase directly bypass this cache.

The server checks each month's price data against Supabase and checks valuation revisions on each audit. The ignored `.cache/market-v1` directory contains only market data. Serverless instances use temporary storage, so a cold worker may need to reload data. The read helpers are defined in `supabase/migrations/20261222214500_market_read_egress.sql`.

## Monitoring scheduled jobs

The `workflow_runs.metrics` fields `dbRequests`, `dbResponseBytes`, `priceBytes` and `valuationBytes` measure instrumented database responses inside each monitored job. These are decoded payload sizes. Use the Supabase dashboard for billed transfer. Check `current_stock_ratings.dirty_at` for remaining work and `retry_after` for delayed retries. The authenticated retry route processes only due work and preserves the previous published rating on failure.
