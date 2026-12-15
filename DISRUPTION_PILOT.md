# Disruption Watch pilot

The daily Vercel job at `/api/cron/disruption-watch` checks the SEC daily filing indexes against the tracked company directory. It includes periodic reports and 8-K and 6-K disclosures with a 15-day lookback. The run reports eligible tickers, companies without an SEC identifier, and failed indexes. The queue deduplicates by SEC accession.

The worker prioritizes Adobe and Intuit filings. It can also surface evidence about these two companies from another tracked issuer's SEC disclosure when the supporting quote names the company or one of its pilot products. Coverage comes from SEC filings and exhibits. Wider competitor and non-SEC press monitoring are outside this pilot.

## Activation

Apply the `disruption_evidence` Supabase migration before deploying the scheduled job. Set `DISRUPTION_GEMINI_API_KEY` as a server-only secret from a dedicated free-tier Gemini project. With no key, the cron still queues filings and reports the model worker as paused. The model is `gemini-3.1-flash-lite`. The queue makes up to 20 claims per Pacific day and also respects the cron time budget. Review stalls and errors appear in the workflow ledger. A provider quota response defers the affected job.

## Review

Run the reviewer with credentials for the intended environment. Read the original filing and verify the quoted statement, product, reasoning and classification before approval.

```powershell
node --env-file=.env.local scripts/review-disruption-evidence.mjs list
node --env-file=.env.local scripts/review-disruption-evidence.mjs approve ACCESSION
node --env-file=.env.local scripts/review-disruption-evidence.mjs dismiss ACCESSION
```

The stock page displays only approved evidence. The screener and existing fundamental warning rules use their existing inputs. The pilot does not update signal ratings.
