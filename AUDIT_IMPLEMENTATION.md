# Audit implementation and benchmark results

The changes below are in the working tree. Validation used a local production build, synthetic PostgREST responses for HTTP tests, and a clean embedded Postgres database for migration and query tests. The live Supabase database, the Vercel firewall, and Stripe settings were left as they were.

## Measured results

| Measurement | Before | After | Change |
| --- | ---: | ---: | ---: |
| Sign-in compressed same-origin JavaScript | 355 KiB | 143 KiB | 60% smaller |
| Pricing compressed same-origin JavaScript | 348 KiB | 152 KiB | 56% smaller |
| Landing compressed same-origin JavaScript | 201 KiB | 194 KiB | 3% smaller |
| Simulation history requests for 12 holdings | 12 | 1 | 92% fewer |
| Simulation price-row queries for 12 holdings and 2,500 sessions each | 36 | 1 | 97% fewer |
| Simulation fixture gzip payload | 240,280 bytes | 157,760 bytes | 34% smaller |
| Simulation fixture median query and decoding time | 159.1 ms | 73.7 ms | 54% lower |

Browser sizes use the same cold Chromium sampling method as [the original audit](./SITE_AUDIT.md). Sizes exclude third-party transfers and are rounded. The Simulation fixture compares the old paginated price-row path with the new database routine. The data and sort order matched exactly for the series used by the simulator. The gzip comparison carries the previously delivered raw closes in the baseline and omits ancillary chart metadata from both sides. The time comparison is the median of seven local runs including query decoding, without network latency, authentication, or browser rendering. It measures neither production p95 nor real-user page speed. Run npm run bench:simulation to repeat.

Password reset now exchanges four post-verification data calls for one transactional RPC. Paid platform requests reuse the account row to check both session version and entitlement. Actual authenticated latency requires measurement after rollout, since budget recording adds work in report and enforce modes.

## What changed

- **Recovery and session access.** A server-only SQL function validates and claims a live reset token, changes the password, consumes sibling tokens and increments the account's session version in one transaction. Old sessions stop working on protected routes after reset. Existing unversioned cookies map to account version zero. Sign-in supports the existing signing configuration and can read accounts before the session-version migration. Mutating browser endpoints reject cross-origin requests, and authentication and Watchlist mutations use bounded body parsing and generic storage errors.
- **Traffic limits.** Search, research, heavier histories, account edits and checkout have separate per-account budgets. The Simulation history budget is weighted by its symbol count. The Vercel default is report mode. Enforcement returns 429 with Retry-After for over-budget requests. Auth endpoints retain their existing independent IP and email limits. The rate table stores hashed keys. It shares the existing daily cleanup.
- **Scheduled jobs and webhooks.** Every existing cron records a start and a completion status. Partial outcomes and durations appear in structured logs. The cron-authenticated health endpoint reports last outcomes and pending ratings and EDGAR work. Stripe uses an event claim and durable completion marker. Watchlist digest delivery uses a per-edition claim and a provider idempotency key and streams recipient pages. A durable marker helps deduplicate retries after completion. Provider failures with unknown outcomes still require reconciliation.
- **Market data.** Simulation reads prices with one bounded request for up to 12 symbols and reuses recently fetched series. Its browser payload carries dates and adjusted closes, with the same fallback to ordinary closes, and skips chart-specific metadata. Valuation requests start when the user opens the tab, interacts with the price chart's signal or uses comparison. The client deduplicates by ticker and source version.
- **Supabase layout.** New valuation projections write to a separate service-only table, with a revision guard and a no-change check. Reads can still use old projections until a ticker has populated its separate row. The workflow ledger and delivery claims also have RLS and service-only grants. The migration removes unused public read grants on signal history.
- **Release checks.** CI rebuilds a clean scratch database from reviewed base SQL and all checked-in migrations and runs the regression suite. Vercel and CI use npm consistently.

## Rollout and verification

Automatic Vercel deployments from `main` are paused in `vercel.json` while the production database is on its earlier schema. Remove the `main` deployment override after applying and verifying the audit migration in production.

1. **Stage the schema first.** Verify environment identity and recoverability. Compare the staging migration ledger to the source files and review actual objects for anything created outside recorded migrations. The embedded rebuild proves the repository SQL can bootstrap its test schema. It does not reconcile the hosted migration ledger or verify restores. Do not replay the bootstrap or repair the ledger against production as part of this change.
2. **Apply the additive audit migration to staging.** It requires the existing account, price and rating schemas. Verify private table and function grants and the PostgREST relationships for the new valuation table after its schema cache reload. Test old and new client versions during the migration window. A checked-in read model is no replacement for a tested hosted database restore.
3. **Configure a dedicated AUTH_SECRET** before using the new product request budgets or creating new signed digest links. Staging and production should use different values. Login and Google OAuth retain the existing fallback to CRON_SECRET. When switching signing secrets, plan for existing sessions and signed links to expire.
4. **Deploy to staging and run the smoke sequence.** Confirm recovery in a test account, an unpaid account's access, oldest-version session rejection, owner-scoped holdings and Watchlist reads, desktop and mobile navigation, Simulation at different portfolio sizes, valuation history consistency, and duplicate Stripe deliveries in test mode. Run a monitored scheduled job and inspect the health endpoint. Keep rate limits in report mode while reviewing at least one normal market week, then choose thresholds and enforce. Set Vercel IP rules separately. Add a monitoring alert for delayed jobs, missing closes, partially processed runs and outstanding deliveries, using the cron-authenticated health endpoint.
5. **Measure after deployment.** Compare route counts, p95, error rates, cache hits, payload size, dirty queue age, and table sizes at the same times of day. Confirm the new valuation table has coverage before planning any backfill or removing the legacy column. The initial transition can temporarily grow storage while old and new copies coexist. Leave authenticated Content Security Policy in report-only until the telemetry validates the policy and reporting endpoint. Verify Stripe and email provider behavior using their dashboards before enabling production monitoring.

Verification commands from the repository root are npm test, npm run typecheck, npm run build, and npm run bench:simulation. After a local build, node scripts/smoke-audit-routes.mjs runs the new HTTP guard paths against disposable loopback fixtures. The isolated regression suite passed 10 tests. The browser checks found no uncaught exceptions or horizontal overflow on the sampled public pages.

## Work remaining beyond this implementation

- Hosted migration history reconciliation, an actual backup restore rehearsal, rollout of production IP rules and alerts, and production performance sampling.
- Deeper route-by-route Dashboard and shared CSS decomposition, profiling Simulation before moving its calculations to a worker, and a keyboard and screen-reader review.
- Self-service vault and account deletion, per-device session management, and a smaller database credential model for individual jobs.
- Legacy projection retirement and production storage reclamation after coverage and rollback have been verified.

Reference documentation for the rollout includes [Supabase Data API grants](https://supabase.com/docs/guides/api/securing-your-api), [Vercel firewall custom rules](https://vercel.com/docs/vercel-firewall/vercel-waf/custom-rules), [Stripe webhook duplicates and ordering](https://docs.stripe.com/webhooks), and [Next.js Content Security Policy](https://nextjs.org/docs/app/guides/content-security-policy).
