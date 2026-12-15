# Muse Disruption Watch delivery

Post to `/api/integrations/muse/disruption` with `Content-Type: application/json` and an `Authorization: Bearer <secret>` header. Set `MUSE_DISRUPTION_IMPORT_SECRET` to a dedicated random secret of at least 32 characters in the production deployment and give Muse the same secret using its secret storage.

Send an envelope with `run_id`, `as_of` (ISO date), `rubric_version`, `kind`, and `tags`. Use `kind: "full"` for the quarterly export and `kind: "interim"` for a list of changed tickers. The existing `tags.json` array is the format for `tags`. An interim row replaces the entire record for its ticker, so send all fields. An interim run must use the active rubric version. Keep a unique run ID for each delivery and reuse the same ID and payload when retrying.

For source-backed evidence include a `source` object on the relevant row with `url` (HTTPS primary source), `date` (publication date), `quote` (brief supporting passage), `product`, and `event` (`exposure` or `early_pressure`). Only use `early_pressure` when the evidence documents a customer, pricing, or demand effect. Review the source before submitting. Muse should send its summary and diff through its own reporting workflow.

A successful delivery returns `published` or `duplicate`. A rejected delivery leaves the current snapshot live. The site reads the active snapshot fresh on each stock-page load. Existing stock signals remain independent.

## Roll back a published snapshot

Check the target run exists in `public.muse_disruption_snapshots`. In a database transaction, take advisory lock `70112736`, set the currently active row to inactive, activate the target run, and verify exactly one row is active before committing. Rollback preserves snapshot history. The next automated delivery still needs an as-of date at least as recent as the newest run in the ledger.
