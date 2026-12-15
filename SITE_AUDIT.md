# Intrisal frontend, backend, and Supabase audit

Reviewed December 15, 2026 against commit 34b3337. This is a read-only review of application and database behavior. Recommendations are ordered by risk and measured cost.

## Executive summary

| Priority | Recommendation | Evidence |
| --- | --- | --- |
| High | Make password reset atomic and sessions revocable | Reset writes the password and consumes the token in separate requests. Session verification uses a signature and expiry without a revocation check. |
| High | Limit expensive signed-in API traffic | Distributed auth throttling exists. Paid market endpoints check entitlement, while the application has no shared per-user budget for expensive reads. |
| High | Make a clean Supabase rebuild and restore reproducible | The repository mixes standalone SQL and versioned migrations. Live migration history contains 23 entries, with version and name differences relative to the repository. |
| High | Cut repeat price-history reads and valuation rewrites | Two price-history query shapes recorded about 540,000 calls and 3.92 hours of cumulative execution. The ratings relation occupies 65 MB for about 900 rows, dominated by large stored projections. |
| High | Make freshness and job failures observable | The database snapshot showed 420 dirty ratings and 21 ready EDGAR jobs. The oldest queued EDGAR job was from December 10. Some batch routes return HTTP 200 with failures in their response body. |
| Medium | Reduce mobile JavaScript and separate route responsibilities | The local production sign-in page downloaded 355 KiB of same-origin JavaScript and decoded about 1.15 MiB. The shared product layout mounts the Dashboard for all platform routes. |

## What was checked

- Reviewed source for navigation, Watchlist, Holdings, company analysis, Signal Screener, Simulation, Learn, auth and recovery, billing, email, market APIs, research ingest and scheduled jobs. Checked the deployment configuration, GitHub workflow, migration files and schema documentation.
- Queried live Supabase catalog metadata, estimated table statistics, aggregate job counts and normalized query statistics. Ran the project security, performance and health advisors. No customer records were exported.
- Ran TypeScript, a production build, and the npm production dependency audit. All passed. The npm registry returned zero known production dependency findings at review time.
- Exercised local production public routes at desktop and mobile widths and sampled anonymous access outcomes. Exercised Home, company analysis, Watchlist, Holdings, Signal Screener, Simulation and Learn route mounts at 390 and 1,440 pixels in an isolated authenticated preview. Each mounted without document overflow or an uncaught page error. These are smoke checks, with browser and network timings scoped to the local environment.
- Vercel firewall rules, production browser telemetry, backup schedules, Stripe dashboard settings and vendor quotas were outside the verified evidence. The review used defensive source and configuration analysis, with no production load testing or penetration testing.

## 1. Security and abuse prevention

### Account recovery and sessions — high

**Verified.** [Password reset](./lib/passwordReset.ts#L161) checks a reset token, updates the user's password hash, marks the token used, then invalidates other tokens in separate requests. A partial failure can leave the flow inconsistent. [Session verification](./lib/authSession.ts#L79) accepts a signed cookie until expiry, up to 30 days, without checking whether the session was revoked. Logout clears the browser cookie. The signing secret can fall back to the cron secret.

**Recommendation.** Use one transaction to consume the token conditionally, write the password hash and revoke prior sessions. Store an opaque session ID with revocation state, or start with an account session version to invalidate all devices after password changes and account recovery. Keep an absolute expiry and add an explicit session lifetime policy for sensitive actions. Separate the session signing and scheduler secrets and document rotation. Require fresh authentication for account deletion and other high-impact changes. Confirm old sessions fail after reset, duplicate reset attempts have one successful outcome and rollback leaves both records consistent.

### Rate limiting and request costs — high

**Verified.** [Auth throttling](./lib/authRateLimit.ts) already uses shared Supabase counters in Vercel. Login has separate IP and email limits, and signup, recovery and Google OAuth have IP controls. [The proxy](./proxy.ts#L52) checks paid entitlement on stock, market, fundamentals and signal APIs. Those checks control who can call them. The reviewed app code lacks a shared request budget covering paid data and lacks a weighted cap on expensive history, valuation and filings work. In-flight entitlement deduplication is local to one process.

**Recommendation.** Keep the existing auth rules. Add path-based IP controls at the edge to absorb bursts before invoking the application. Add shared account limits after authentication, using separate budgets for cheap search and quotes, expensive history and valuation calls, and mutations such as checkout. Weight bulk calls by symbols or result size. Apply maximum ranges, symbol counts and response sizes near request parsing. Put strict timeouts and concurrency limits on provider fetches. Measure first in log mode, then tune against normal Dashboard prefetches, multi-stock simulations and shared networks. Return 429 with Retry-After when the budget is exhausted. Keep scheduler calls and signed Stripe events on their own rules. Avoid writing one rate counter to the primary database for every ordinary market read if traffic warrants a dedicated shared store. [Vercel WAF rules](https://vercel.com/docs/vercel-firewall/vercel-waf/custom-rules)

**Acceptance.** A single paid account cannot tie up heavy API work. Opening a watchlist or running a normal simulation stays within its expected budget. Metrics show limiter decisions, route cost, downstream failures and vendor quota consumption. Confirm whether equivalent edge rules already exist before adding them.

### Browser policies, account mutations and logs — medium

- **Verified.** [The current CSP](./next.config.ts#L9) covers framing, base URLs and plugins. It has no script or connection policy. Introduce a report-only policy, inventory Stripe, fonts, analytics, logos and bundled scripts, then enforce it in stages. Use route-scoped nonces where justified and keep static rendering where practical. Prioritize authenticated pages because unlocked holdings are available in browser memory. [Next.js CSP guide](https://nextjs.org/docs/app/guides/content-security-policy)
- **Verified.** [Holdings vault writes](./app/api/holdings/vault/route.ts) already derive the owner from the session, cap streamed body size, validate ciphertext and detect revision conflicts. Apply consistent request-size limits and explicit same-origin checks to other browser mutations. Preserve Stripe signature verification on its callback and OAuth state on its callback. Make the handler-level authorization contract explicit for route families that depend on the proxy so new routes cannot silently miss policy.
- **Verified.** [Watchlist errors](./app/api/watchlist/route.ts) return exception messages and [the store](./lib/watchlistStore.ts) may include a snippet of the upstream error. Return a generic client message and a request ID. Redact reset and unsubscribe tokens, credentials, raw provider errors, vault payloads and customer identifiers from routine logs.
- **Verified.** The privacy page refers to vault deletion, while the reviewed vault route exposes GET and PUT and the repository search found no self-service delete handler. Document the actual support process if one exists and add a verified removal flow for the encrypted cloud copy, including multi-device conflict behavior. Verify account deletion, retention and recovery steps end to end against the product's stated policy. [Privacy page](./app/privacy/page.tsx#L169)

## 2. Supabase organization and operations

### Preserve the existing access boundary — high

**Verified live.** All 21 public app tables have RLS enabled. There are no public-schema policies, and none of the enumerated public-schema functions is executable by anon or authenticated roles. The advisors return 21 informational notices for RLS enabled without policies. That fits the current server-only design. The catalog did show SELECT grants to anon and authenticated on signal_history, with RLS and no policy blocking rows through that path. Review and remove the unused grants after confirming no other consumer relies on them. This review did not find a public-table data exposure through those grants.

**Recommendation.** Document an explicit matrix for each table and RPC with owner, caller, retention, backup classification, and access rules. Keep browser traffic behind narrow app endpoints. Add deployment checks for unexpected grants and exposed schemas. Split account and vault data, canonical market data, calculated read models, and job state by ownership. Start with code modules and documentation, then move truly internal objects to private schemas only after checking PostgREST configuration, cache invalidation and worker compatibility. Ruthlessly minimize routine use of the service-role credential by giving jobs and application components narrower database privileges where the chosen access path supports it. Keep privileged modules server-only and never pass elevated credentials to the client. [Supabase Data API security](https://supabase.com/docs/guides/api/securing-your-api)

### Reproducible migrations and recovery — high

**Verified.** The repository mixes base SQL outside the migration directory with timestamped migrations. The live history has 23 entries, including differently named and timestamped equivalents. Several tables and columns exist live despite ledger identifiers that differ from the repo. Migration count alone does not prove a missing schema change.

**Recommendation.** Capture and diff schema-only state in a scratch environment. Reconcile the ledger against actual objects. Create an approved baseline that can boot an empty local or staging database, and apply any remaining migrations in CI. Avoid editing the live ledger until the mapping is reviewed. Make production migration rollout explicit, with backwards-compatible expand and contract steps. Verify the restore path in an isolated environment with a documented recovery-time and data-loss target. Include roles, schema, flags, encrypted vault ciphertext and job state where appropriate. Keep any restore keys and credentials outside the backup. Confirm the actual backup retention and recovery features with the hosting plan.

### Storage and SQL workload

| Live measurement | Interpretation |
| --- | --- |
| 356 MB database | Use the measured database size in capacity tracking. The repository's older estimate was about 257 MB. |
| Price history 212 MB total, including 75 MB index storage | Largest table. Its ticker/date primary index already supports the largest query shapes and showed substantial use. |
| Price history about 2.19M live rows and 411K dead tuples by statistics estimate | Check autovacuum settings and row churn. These are estimates and do not translate directly into recoverable bytes. |
| Current stock ratings 65 MB total, about 900 rows | Chart and projection payloads dominate. Valuation projections alone accounted for approximately 49 MB by column size. |
| Fundamentals quarterly 23 MB, about 8,600 dead tuples by statistics estimate | Review repeated writes and vacuum cadence before adding storage infrastructure. |
| Advisor flagged the missing app_users.referred_by index | Low priority at current scale. Add if referral queries or foreign-key maintenance justify it. The health advisor returned no findings during the review. |

Measure bloat and autovacuum health before scheduling any maintenance that takes locks. Prefer no-op write avoidance and per-table vacuum tuning first. Use real query plans before adding indexes or partitioning. Verify provider quotas and retention requirements before deleting history. [Supabase query statistics](https://supabase.com/docs/guides/database/extensions/pg_stat_statements)

## 3. Backend performance and job reliability

### Price history — highest measured performance opportunity

**Verified.** Two normalized PostgREST price-history reads recorded 316,836 and 222,833 calls with means of 28.33 ms and 23.04 ms. Together those are about 3.92 cumulative execution hours over the available statistics window. This is aggregate SQL time, including work unrelated to any one user session. [Stock storage](./lib/stockStore.ts#L751) pages long series with sequential calls, while the default chart already has a compact 512-row warm-up path. [Simulation](./components/Simulation.tsx#L115) issues per-symbol reads, and some alternate paths request the same histories again.

**Recommendation.** Instrument caller, range, rows and cache state. Keep the existing short chart response. Add a bounded batch endpoint for simulation reads and a range-aware longer-history path. Reuse history by ticker, window and data revision across consumers. Use conditional browser validation after the authorization check where useful, with private caching for personalized responses. Share server-side projections keyed by their non-user inputs. Invalidate only the symbols and ranges touched by a price or filing revision where feasible. Compare REST calls per simulation, bytes, and warm and cold p95. Preserve raw and adjusted close semantics, moving-average warm-up, split handling and market-session dates.

### Valuation projections and request fan-out

**Verified.** The normalized valuation projection update averaged around 525 ms over 1,082 calls, and full projection reads averaged about 206 ms over 1,615 calls in collected SQL statistics. [The storage layer](./lib/stockStore.ts#L165) keeps blob projections on mutable ratings rows. [Dashboard](./components/Dashboard.tsx#L1020) starts valuation histories for most stock visits. A subsequent price or filing version can trigger another load.

**Recommendation.** Separate compact, frequently updated rating fields from larger versioned chart read models. Publish new generations when their underlying data changes and make the write idempotent. Benchmark storing range-specific projections and choosing a smaller initial resolution. Lazy-load valuation on tab intent or view, and retain a short per-ticker cache so revisits stay fast. Keep prior valid projections available with a timestamp while a refresh is pending. Measure query duration, response bytes, updates per ticker, and database size before and after. Preserve completeness and current-value semantics through any dual-write and cutover.

### Jobs, billing and email

- **Verified.** Existing EDGAR claims use a lease and the full screener rebuild has lease protection. [The ratings job](./app/api/cron/current-stock-ratings/route.ts) still processes a bounded list per run and reserves time for other work afterward. In the sampled live state, 420 ratings were marked dirty and 21 EDGAR jobs were ready. This is an observation at one moment and needs a trend before judging job service levels. Store a run ledger with timestamps, attempt counts, queue age, successful and failed symbols and freshness by dataset. Separate downstream work queues for ratings and projections, drain them in resumable units, and quarantine repeatedly failing issuers. Monitor oldest ready work and partial failure rates. Vercel documents concurrent invocations and the absence of built-in retry for failed schedules, so preserve leases and add explicit retry policy. [Vercel cron documentation](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs)
- **Verified.** [The digest job](./app/api/cron/watchlist-digest/route.ts#L65) checks a sent timestamp, sends email, and then records completion. Add a durable send record keyed to a recipient and edition, guarded by a claim and a unique constraint. Account for the case where the provider accepted a send but returned no response. Move recipient scans to paginated work, cap batch sizes, and validate opt-outs at send time.
- **Verified.** [Stripe webhook handling](./app/api/billing/webhook/route.ts#L63) verifies signatures and retrieves current subscription state. It parses Stripe event IDs, with no durable event-ID dedupe in the reviewed handler. Add an event ledger with bounded retry and retention, and acknowledge after durable acceptance when introducing asynchronous processing. Test duplicate, out-of-order and delayed events in Stripe test mode. Keep existing customer ownership and referral safeguards. [Stripe webhook guidance](https://docs.stripe.com/webhooks)
- **Workflow.** Attach a data freshness timestamp and last-good result indicator to market datasets. Prioritize equity and ETF prices, valuation projections, filing and dividend updates, and screener rows. Verify each dataset against a small representative group across exchanges. Pin parsers to saved issuer fixtures and alert when parsing unexpectedly yields zero rows or fails reconciliation. Distinguish source delay, pending refresh and confirmed unavailable data.

## 4. Frontend performance and maintainability

### What the local production browser downloaded

Numbers below are same-origin resource sizes recorded by Chromium during a cold page load. They include resources requested by the app during that sample and exclude third-party transfers. KiB figures are rounded. They are resource measurements without production Core Web Vitals.

| Route | JavaScript encoded | JavaScript decoded | CSS encoded | CSS decoded |
| --- | ---: | ---: | ---: | ---: |
| Landing | 201 KiB | 670 KiB | 58 KiB | 286 KiB |
| Sign-in | 355 KiB | 1,175 KiB | 58 KiB | 286 KiB |
| Pricing | 348 KiB | 1,155 KiB | 58 KiB | 286 KiB |

- **First split by route and actual use.** [Platform layout](./app/%28platform%29/layout.tsx) deliberately holds Dashboard state across sections. Preserve shell navigation and useful shared state while moving feature controllers into route-owned boundaries. [Dashboard](./components/Dashboard.tsx) contains navigation, session and billing effects, search, onboarding, Watchlist persistence and stock state. [Panels](./components/Panels.tsx), Holdings and Simulation are sizeable feature surfaces. The repo's global CSS source is about 307 KiB. Move route-only styling out of the shared CSS and keep public marketing and auth imports lightweight. Profile the resource initiators to identify which sign-in and pricing chunks can defer. Measure bytes and responsiveness after each change.
- **Consolidate startup reads.** Map the request waterfall for billing status, watchlist, alert preferences, chart overview and valuations. Share a single bootstrapped session result between the shell and feature surfaces, and let one data client dedupe in-flight requests and carry prior data through soft refreshes. Keep user-specific data private and respect entitlement changes. Assess whether entitlement lookup on individual requests should use a short, measured, server-side cache with revocation-compatible invalidation. Avoid a long TTL for a canceled subscription.
- **Reduce expensive interaction work.** Measure Simulation on a mid-tier phone and 10–30 positions, then move CPU-bound calculations to a worker if profiling confirms long tasks. Test Watchlist edits with slow connections and conflicting devices. Profile filtering and chart redraws before adding virtualization or memoization. Keep the current animations responsive and honor reduced-motion preferences.
- **Accessibility and UX.** Add automated checks for keyboard navigation, visible focus, dialog focus return, chart summaries, chart alternatives, phone overflow, zoom, and light/dark contrast. Test the screener with empty results and loading, and the holdings chart with tiny allocations. Validate error, stale and empty states on Watchlist and Simulation so a failed request cannot look like a missing portfolio. The public pages in the browser sample had no overflow or uncaught page errors. A full screen-reader conformance audit remains a separate test pass.

## 5. Release workflow and sequence

Current CI uses pinned actions, read-only permissions, npm ci and a production build. There are two lockfiles, npm and pnpm. Make npm the single supported install path if it matches deployment, and remove the extra lockfile after verifying Vercel detection. Document runtime versions. Add a typecheck command, linting, focused tests of business rules, and preview smoke tests. Run test fixtures that reset a scratch database, verify owner isolation and verify the proxy's access matrix for every endpoint family. Keep provider sync scripts in a dry-run and apply workflow that clearly identifies target environment and changes. Fixtures should include duplicate events, interrupted writes and stale data.

| Sequence | Deliverables | Evidence to collect |
| --- | --- | --- |
| First | Atomic recovery and session revocation, access matrix and bounded heavy APIs, job failure and freshness alerts | Recovery test with simultaneous requests, canceled entitlement tests, normal-navigation rate observations, job alerts exercised with synthetic failures |
| Next | Clean Supabase baseline and restore rehearsal, bounded simulation history, single valuation load per revision | Staging build from zero, recorded restore duration, price rows and requests per simulation, p95 and payload comparisons |
| After baseline | Separate valuation blobs from ratings, tune table churn, split CSS and client bundles by route, complete a keyboard/mobile pass | Smaller hot table and write volume, reduced JS and CSS on sign-in, accessibility regression tests and stable mobile visual baselines |

Keep a weekly scorecard for p75 mobile LCP and INP, CLS, p95 API latency and payloads, delayed job count and age, cache hit rates, provider quota, and database growth. For threshold selection, use a full market week with both cold and warm paths and preserve historical baselines before changing settings.
