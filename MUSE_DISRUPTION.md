# Muse Disruption Watch delivery

Post to `/api/integrations/muse/disruption` with `Content-Type: application/json` and an `Authorization: Bearer <secret>` header. Set `MUSE_DISRUPTION_IMPORT_SECRET` to a dedicated random secret of at least 32 characters in the production deployment and give Muse the same secret using its secret storage.

Send an envelope with `run_id`, `as_of` (ISO date), `rubric_version`, `kind`, and `tags`. Use `kind: "full"` for the quarterly export and `kind: "interim"` for a list of changed tickers. The existing `tags.json` array is the format for `tags`. An interim row replaces the entire record for its ticker, so send all fields. An interim run must use the active rubric version. Keep a unique run ID for each delivery and reuse the same ID and payload when retrying.

For source-backed evidence include a `source` object on the relevant row with `url` (HTTPS primary source), `date` (publication date), `quote` (brief supporting passage), `product`, and `event` (`exposure` or `early_pressure`). Only use `early_pressure` when the evidence documents a customer, pricing, or demand effect. Review the source before submitting. Muse should send its summary and diff through its own reporting workflow.

A successful delivery returns `published` or `duplicate`. A rejected delivery leaves the current snapshot live. The site reads the active snapshot fresh on each stock-page load. Existing stock signals remain independent.

## Stock Context rubric v2

Use `rubric-v2` in the envelope and on every tag. Keep the existing `exposure` field for delivery. It represents disruption risk after weighing the company's defenses over the next three to five years.

| Disruption risk | `exposure` | Decision |
| --- | --- | --- |
| Very Low | `very-low` | The review found no credible path to material harm over the review horizon. |
| Low | `low` | A credible threat exists, but its likely impact is limited by adoption, the part of the business exposed, or the company's ability to defend or adapt. |
| Medium | `med` | Evidence of adoption, customer switching, or pricing pressure supports a credible path to material harm. |
| High | `high` | Strong evidence shows a direct threat to a core business, with meaningful adoption or displacement underway. |
| Unavailable | `insufficient-data` | Evidence is too thin to rate the business. |

For a rated business, include `escalation_trigger` (up to 600 characters) describing an observable development that would increase risk. Use `reason` for the business at risk and why it earns the rating, `counterpoint` for the defenses or adaptations, and `evidence` for the supporting facts. Include a dated primary `source` for every Medium or High rating. Set `flag` to `watch` only for a sourced High rating. Use the existing early-pressure source event only for documented customer, pricing, or demand effects.

Keep economic sensitivity in `cyclicality` using `low`, `med` (Moderate), `high`, or `insufficient-data`. Consider how revenue and operating earnings react to a named economic or industry cycle. Use comparable quarterly or TTM history, looking for repeated sensitivity where the data allows. Separate durable growth, one-off events, and business mix changes from cyclical effects. Use `cycle_position: "unknown"` when the position is unsupported or sensitivity is Low. Preserve the existing financial checks and their reporting periods.

The importer accepts JSON bodies up to 1,500,000 bytes. A small pilot cannot replace the active full snapshot.

## Stock Context rubric v3

Send the Muse v3 envelope with `run_id`, `as_of_date`, `rubric_version: "rubric-v3"`, `model`, `diff_summary`, and `updates`. Set `run_type` to `quarterly_snapshot` for a full snapshot or `interim_update` for whole records for the affected tickers. Publish the full v3 snapshot before sending v3 interim updates.

Each row uses the v2 risk levels under `business_model_risk` and mirrors the same value in `exposure`. Include `primary_risk_driver`, `reason`, `counterpoint`, `escalation_trigger`, `de_escalation_trigger`, and `rating_change_explanation`. Sources have `title`, `date` (publication date), and an HTTPS `url`. Medium and High require a dated primary source. Watch applies to sourced High ratings.

For concise panel copy, add an optional `overview` object with one plain-language sentence per field. The limits are 95 characters for `primary_risk_driver`, 155 for `reason`, 145 for `counterpoint`, 110 for each trigger, and 125 for `cyclicality_reason`. Keep the full reasoning and source evidence on the record. The panel shows a short excerpt when an overview field is missing, with the full text still available under **Full analysis and sources**.

For an Early Pressure update set `early_pressure: true` and provide `early_pressure_evidence` with `affected_product`, `what_changed`, `why_it_matters`, `supporting_quote`, `publication_date`, and `primary_source_url`. Keep the underlying rating evidence in the regular fields.

AES stays in historical snapshots. Leave it out of the active export and interim updates. The importer filters it out of v3 full deliveries and rejects v3 interim updates that include it.

Use the same authenticated POST with `?dry_run=1` to validate the schema and get active counts without calling Supabase. This check validates the request. Database checks for existing tickers, baseline coverage, run history, and concurrent changes run on publish.

To preview a validated v3 full export on stock pages before publishing it, set `MUSE_STOCK_CONTEXT_PREVIEW_FILE` in `.env.local` to the absolute path of the JSON file. The development server reads that file and marks the modal as a local preview. Production builds continue to read the active Supabase snapshot.

## Roll back a published snapshot

Check the target run exists in `public.muse_disruption_snapshots`. In a database transaction, take advisory lock `70112736`, set the currently active row to inactive, activate the target run, and verify exactly one row is active before committing. Rollback preserves snapshot history. The next automated delivery still needs an as-of date at least as recent as the newest run in the ledger.
