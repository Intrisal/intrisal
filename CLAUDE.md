# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Project rules (UI, display names, Supabase) live in AGENTS.md:

@AGENTS.md

Intrisal is a stock research platform: company financials and SEC filings, watchlist signals, holdings, portfolio simulation and investing lessons.

## Commands

```bash
npm ci
npm run dev          # http://localhost:3000
npm run typecheck
npm test             # node --test tests/*.test.mjs
npm run build
npm run preview      # build, then serve on 127.0.0.1:3001
node --test tests/request-security.test.mjs              # one file
node --test --test-name-pattern="signal alerts" tests/request-security.test.mjs
node scripts/audit-market-data.mjs MSFT GOOG             # read-only; needs server env
```

- There is no lint script. CI (`.github/workflows/verify.yml`) runs `npm test` and `npm run build` on Node 24, for pull requests and pushes to `main`.
- If `typecheck` reports missing modules under `.next/types` after routes move, run `npx next typegen`. That also rewrites the import paths in `next-env.d.ts`; restore that file afterwards.
- Tests load TypeScript modules by transpiling them and injecting mocks for `@/lib/*` imports, so no server or live service is needed.
- Environment variable names are in `.env.example`. It does not list `APP_URL` or the `STRIPE_*` variables used by billing.
- Local env may point at live Supabase and Stripe. Confirm before exercising anything that writes.

## Architecture

Next.js App Router with React and TypeScript. `@/` maps to the repo root.

### Auth and access

- Auth is custom, not Supabase Auth: a signed `intrisal_session` cookie (`lib/authSession.ts`), revoked by bumping `app_users.session_version`. Logout bumps it, which signs out every device.
- Supabase is called over REST with the service role key, from server modules only. There is no Supabase client SDK.
- `proxy.ts` handles rate limits, cross-origin mutation checks, sign-in requirements and product budgets. It checks trial or subscription entitlement only for paid data APIs (the `paidDataRoute` pattern), so a new paid API must match that pattern. Platform pages require sign-in only; `components/Dashboard.tsx` redirects users without access to `/pricing`.
- Billing rules are in `lib/billing.ts`. The no-card trial is started explicitly; Stripe state reaches `app_users` through `app/api/billing/webhook`.

### Platform UI

`app/(platform)/layout.tsx` mounts one client `Dashboard` that stays mounted across sections. The pages under `(platform)` are mostly URL placeholders, so navigation and screen changes happen in `components/Dashboard.tsx`. A new section needs its path there and in `proxy.ts`, including the `matcher`.

### Data

- Request paths mostly read stored data through `lib/stockStore.ts`. Scheduled jobs (`vercel.json`, `app/api/cron/`) ingest SEC EDGAR and Marketstack data and recompute ratings. Cron routes require `Authorization: Bearer $CRON_SECRET`; `lib/monitoredCron.ts` records runs in `workflow_runs`.
- Marketstack requests are paused by `MARKETSTACK_PAUSE_ACTIVE` in `lib/marketstack.ts`.
- Schema changes are in `supabase/migrations/`; older base schemas are the `.sql` files directly under `supabase/`.

### What syncs across devices

- Account (Supabase): profile, security and notification settings, main watchlist and its sort, signal alerts, encrypted holdings and display currency, setup progress.
- Browser only (`localStorage`): theme, the `intrisal-display` settings (chart colors, text size, motion, default range), extra named watchlists, shortcuts, recent searches, investor experience, fundamentals currency, lesson progress.

Extra named watchlists are therefore not included in email or in-app notices.

## Design

- Public site: warm cream, gold accents, serif headlines, layered graphics, scroll animations (GSAP and Lenis).
- Platform: yellow accent in light mode, blue in dark (`--account-accent` in `components/platform-theme.css` for account surfaces).
- Settings keeps the same size across tabs. Appearance previews share the stock chart's `--stock-green` and `--stock-red`.
- Look for an existing component or CSS rule before adding one.

## Verifying UI changes

Open the affected page locally, exercise the interaction, capture screenshots, and check console errors and failed requests. Test desktop and mobile for layout changes, both themes for color changes, and the initial frame for motion or hover changes.
