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

Send the pilot as files for review. A small pilot cannot replace the active full snapshot. After approval, deliver a complete `rubric-v2` full snapshot through the existing import endpoint before sending any v2 interim updates. The importer accepts JSON bodies up to 1,500,000 bytes, so keep reviews concise.

## Roll back a published snapshot

Check the target run exists in `public.muse_disruption_snapshots`. In a database transaction, take advisory lock `70112736`, set the currently active row to inactive, activate the target run, and verify exactly one row is active before committing. Rollback preserves snapshot history. The next automated delivery still needs an as-of date at least as recent as the newest run in the ledger.
