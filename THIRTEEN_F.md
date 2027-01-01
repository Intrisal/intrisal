# SEC Form 13F peer portfolios

## What is available

The initial list in `lib/thirteenF/managers.json` uses the [SEC 2026 Q4 master index](https://www.sec.gov/Archives/edgar/full-index/2026/QTR4/master.idx) and curated short manager names. Each retained CIK was checked against SEC submissions and the original filing. The December 18, 2026 UTC verification covered **61 managers** reporting September 30, 2026. The offline bundle includes **53 complete portfolios** (2,116 positions, of which 1,134 have exact tracked tickers). The other eight are available through ingestion after migration. No database load is implied. `scripts/db_state_data/thirteen_f_coverage.json` records the verification date, accessions, counts and bundle membership. The bundle omits portfolios above 150 positions and those with no mapped security. No individual portfolio is truncated.

The SEC filings are delayed disclosures, not current portfolios or a manager’s net exposure. They can omit confidential holdings, non-reportable securities, cash, shorts, etc. Reports may cover multiple affiliated managers. The data is for comparison, not trade replication.

## API

`GET /api/invest/peer-portfolios` takes no parameters. A signed session, current account version and product entitlement are required, including for the fallback. Uses the shared bulk request budget (weight 6) and `Cache-Control: private, no-store`. Success returns:

```ts
{ managers: Array<{
  cik: string;       // 10 digits, zero-padded
  name: string;      // manager
  periodEnd: string; // YYYY-MM-DD quarter end
  filedAt: string;   // YYYY-MM-DD latest filing used
  url: string;       // SEC index for that accession
  holdings: Array<{ ticker: string | null; name: string; weight: number }>;
}> }
```

`weight` is in percentage points (0–100), using the full eligible dollar denominator, including unknown tickers. Only exact CUSIPs match. A `null` ticker is not a cash position. The URL for an amended portfolio points to the latest amendment; the complete accession chain stays in the snapshot. No scoring or per-user holdings are processed here.

Missing/revoked session → 401; no entitlement → 403; rate limit → 429 with `Retry-After`; unavailable authorization → 503. If portfolio storage is missing, empty or unavailable, the route can use recent verified bundle entries. It picks the newest complete snapshot for each CIK and never merges periods. Both sources expire 150 days after the report period. With no eligible data, it returns 503 with `managers: []` and an error. A user request never triggers an SEC download.

## Activate refresh

1. Review `AGENTS.md` and `DB_STATE.md`. Apply `supabase/migrations/20261218021000_thirteen_f_portfolios.sql` through the approved Supabase migration process. The table and function are service-role only. The existing workflow ledger and `audit_claim_delivery` migration are prerequisites. The initial bundle works without the 13F migration; existing account/billing storage is still required.
2. Configure `SEC_USER_AGENT` with organization and contact email, the normal Supabase server settings and `CRON_SECRET`. Keep them server-side. `saxen` 11.2.0 is the runtime XML parser. Run Node 24 for the offline scripts.
3. Enable `GET /api/cron/thirteen-f` with the usual bearer cron secret, twice hourly (`11,41 * * * *` UTC). The monitored job claims a ten-minute lease, processes at most eight least-recently checked CIKs sequentially, and checkpoints after each attempt. A normal 61-manager sweep takes eight invocations, about four hours. The next run resumes from durable timestamps, not an in-memory cursor. HTTP 403/429/503 from SEC pauses the batch. The worker spaces requests 350 ms apart and has an 85-second work budget inside the 120-second runtime. This is a worker-local throttle; coordinate other EDGAR jobs and offline runs to stay below SEC's aggregate limit.
4. Review `workflow_runs` for job `thirteen-f` and `thirteen_f_portfolios.failed` for CIK-level errors. A failed check retains the last complete dated snapshot, subject to expiry. An unchanged accession chain avoids re-downloading XML. A missing table cannot be refreshed; migrate before scheduling. Check the per-manager period, filing date and latest index link after the first full sweep.
5. Following any approved database change, regenerate from the repository root with `python3 scripts/db_state.py` using the normal authorized environment. Review and commit all of `DB_STATE.md`, `DB_TICKERS.md`, `DB_TICKERS.csv` together. The generator reports live 13F coverage separately from the offline manifest; the per-ticker count uses only stored snapshots. No new stock records are created.

## Verification and rebuilds

- Run `node scripts/audit-invest.mjs` to check the current stock screen and the offline manager bundle together. It reads market inputs only. Each tier must return 10–15 distinct non-Sell stocks and four qualifying manager matches both with and without synthetic holdings. It checks that each match's weights reconcile to 100%. If coverage falls short, investigate the source data; the product deliberately shows fewer matches instead of filling gaps.
- The browser ranks at most four managers. At least 60% of the disclosed share value must have risk bands. Each covered position contributes its weight multiplied by `1 - abs(band - tier) / 3`. With a fully valued, unlocked or local portfolio, the score is 65% risk affinity and 35% overlap (sum of the smaller weight for each shared ticker, excluding cash). Otherwise the rank uses risk affinity alone. The displayed percentage in a band is the actual disclosed weight in that band, not a confidence score.
- Run `node scripts/thirteen-f.mjs --identifiers` to refresh the exact security directory from [Vanguard VTI holdings](https://investor.vanguard.com/irr/funds/profile/VTI-AdditionalFundData). The initial November 30 directory has 523 checked mappings. Keep only valid CUSIP check digits with a one-to-one stock ticker in `DB_TICKERS.csv`, preserving share classes. Review changes, especially ticker reuse, acquisitions and class changes. No issuer-name guesses, prefix matching or automatic ETF assignments. ADRs and non-US listings that the directory omits go in `lib/thirteenF/reviewed.json`, one hand-checked CUSIP at a time; the rest remain unmatched. `node scripts/thirteen-f-symbols.mjs` looks up a display `symbol` for those through OpenFIGI (`lib/thirteenF/symbols.json`); it drives logos and stock page links only, never scoring. Rerun it after each quarter. Common stocks and funds it has no record for go in `symbols` in `reviewed.json`, checked by hand; warrants and preferred shares are left unmatched. Review redistribution terms for third-party identifiers before external distribution.
- Run `node scripts/thirteen-f.mjs --bundle` with the existing SEC contact setting. This reads `data.sec.gov/submissions/CIK##########.json`, then the original `www.sec.gov/Archives/edgar/data/…/*.txt` filings, and rewrites the bundle and coverage file. No Supabase reads/writes. Review the generated changes and update the bundle after each quarter or directory change. Avoid overlapping the cron. Review candidate additions against the master index and original filing first.
- Run `node --test tests/thirteen-f.test.mjs` and `npm run typecheck`. SQL tests use isolated PGlite. No production credentials are needed for tests.

The parser verifies the filing identity, calendar period, live cover, row count and overall reported value before excluding options, principal amounts, explicit rights, warrants, debt and zero-value rows. Repeated share rows aggregate by full CUSIP. SEC value units changed from thousands to dollars for submissions beginning January 3, 2023. Late amendments to older quarters do not supersede a newer reporting period. Restatements replace the portfolio; `NEW HOLDINGS` supplements a complete same-period chain only when CUSIPs do not overlap. Notices, missing or ambiguous chains, more than eight accessions, more than 1,000 eligible holdings, oversized downloads and unreconciled reports are not published. During initial review, Duquesne and Altimeter failed exact value reconciliation; Matrix had no positive long-share value. Reassess them against later reports.
