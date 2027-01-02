# Muse Risk Outlook delivery

Use Muse's existing GitHub connection to read `parseMuseDelivery` from `lib/museDisruption.ts` on `main`. Run that validator on each export before publishing through Muse's existing production Supabase connection.

Send an envelope with `run_id`, `as_of` (ISO date), `rubric_version`, `kind`, and `tags`. Use `kind: "full"` for the quarterly export and `kind: "interim"` for a list of changed tickers. The existing `tags.json` array is the format for `tags`. An interim row replaces the entire record for its ticker, so send all fields. An interim run must use the active rubric version. Keep a unique run ID for each delivery and reuse the same ID and payload when retrying.

For source-backed evidence include a `source` object on the relevant row with `url` (HTTPS primary source), `date` (publication date), `quote` (brief supporting passage), `product`, and `event` (`exposure` or `early_pressure`). Only use `early_pressure` when the evidence documents a customer, pricing, or demand effect. Review the source before submitting. Muse should send its summary and diff through its own reporting workflow.

A successful delivery returns `published` or `duplicate`. A rejected delivery leaves the current snapshot live. The site reads the active snapshot fresh on each stock-page load. Existing stock signals remain independent.

## Risk Outlook rubric v2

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

A small pilot cannot replace the active full snapshot.

## Risk Outlook rubric v3

For scored reviews, include an integer `business_risk_score` from 1 to 10. Set both `business_model_risk` and `exposure` from the score. Use 1–2 for `very-low`, 3–4 for `low`, 5–7 for `med`, and 8–10 for `high`. Omit the score for insufficient data. Review any change to High before publishing because it triggers the force-sell rule.

Send the Muse v3 envelope with `run_id`, `as_of_date`, `rubric_version: "rubric-v3"`, `model`, `diff_summary`, and `updates`. Set `run_type` to `quarterly_snapshot` for a full snapshot or `interim_update` for whole records for the affected tickers. Publish the full v3 snapshot before sending v3 interim updates.

Each row uses the v2 risk levels under `business_model_risk` and mirrors the same value in `exposure`. Include `primary_risk_driver`, `reason`, `counterpoint`, `escalation_trigger`, `de_escalation_trigger`, and `rating_change_explanation`. Sources have `title`, `date` (publication date), and an HTTPS `url`. Medium and High require a dated primary source. Watch applies to sourced High ratings.

Write an `overview` for each rated stock. Use a short, specific phrase for `primary_risk_driver` (95 characters). Use one complete sentence each for `reason` (155), `counterpoint` (145), `escalation_trigger` and `de_escalation_trigger` (110 each), and `cyclicality_reason` when there is a supported sensitivity rating (125). Include a key number only when it clarifies the point. Use plain terms, such as “large cloud providers” or “custom chips.” Keep rubric notes, extra metrics, and detailed evidence in the full text. The panel can still display an older export. It surfaces readable sentences as available and keeps the rest under **Full analysis and sources**.

### Cyclicality review

Use `entering_downturn` when dated evidence shows that a recurring external cycle has begun to weaken a material part of the business. A High cyclicality rating paired with `near_peak` or `entering_downturn` caps Strong Buy at Buy. High Business Model Risk still forces Sell. Historical signals use the cycle position recorded on each date.

### Historical business risk replay

`data/business-risk-backfill.json` dates High Business Model Risk ratings to the evidence behind them, so graph history can apply the force-sell rule before the rating was published. Use the evidence's publication date and make it effective no earlier than that date. Do not apply a rating to dates before its evidence was public. Set `rescored` when a stored score lands in a different band after the December 30, 2026 range change. A rescored entry also replaces the band published before that date. Add entries when the score ranges change again.

### Historical cycle replay

Run `node scripts/backfill-cycle-history.mjs` to refresh the checked-in filing replay for the active snapshot's High cyclicality cohort. The script reads Supabase and SEC Company Facts. It uses original filing accessions and currencies, builds trailing revenue and operating income from comparable reports, and applies a new observation after its filing date. Published assessments take precedence starting with the first published rating for the ticker.

The replay is a financial proxy for cycle position. It requires a prior revenue and operating income drawdown and a subsequent recovery before identifying a new peak or early downturn. Peak requires operating income within 5% of its trailing three-year high, revenue within 5% of its high, and operating margin within two percentage points of the prior observation. Early downturn requires lower revenue and operating income after a qualifying position, with operating income still at least 75% of its recent high. Weak or missing evidence leaves the signal uncapped. The cap expires after 150 days without a new comparable filing.

Rate recurring exposure to external drivers that affect a meaningful part of the company, such as customer spending, commodity prices, inventory cycles, credit losses, or financing conditions. A company's own expansion spending, restructuring, litigation, impairments, accounting changes, and one-time shocks do not count as cycle evidence. Capital spending by the company's customers can count when recurring changes in their budgets affect its orders or sales.

Use comparable periods and continuing operations. Distinguish seasonality, permanent competitive losses, and temporary events from recurring shifts in demand, prices, or volumes. Document the operating measure that moves with the external driver and how the business mix or contracts offset the swings. Use `insufficient-data` when the comparable evidence is too thin to rate. Leave `cycle_position` at `unknown` unless comparable operating history supports it after major distortions are accounted for. Keep reported financial metrics for reference.

Include `cyclicality_segment`, `cyclicality_measure`, `cyclicality_cushion`, and `cyclicality_sources` on Moderate and High rows in new evidence-backed deliveries. Use dated HTTPS sources with the same `title`, `date`, and `url` fields as `primary_sources`. Low and Unavailable rows may include a complete evidence block when it helps explain the decision. Keep this evidence separate from the Business Model Risk sources. Older snapshots without these fields still render with their original notes.

For an Early Pressure update set `early_pressure: true` and provide `early_pressure_evidence` with `affected_product`, `what_changed`, `why_it_matters`, `supporting_quote`, `publication_date`, and `primary_source_url`. Keep the underlying rating evidence in the regular fields.

AES stays in historical snapshots. Leave it out of the active export and interim updates. The importer filters it out of v3 full deliveries and rejects v3 interim updates that include it.

Use `parseMuseDelivery` to validate the schema and normalize the export without writing to Supabase. A null result means validation failed. Database checks for existing tickers, baseline coverage, run history, and concurrent changes run on publish.

To preview a validated v3 full export on stock pages before publishing it, set `MUSE_STOCK_CONTEXT_PREVIEW_FILE` in `.env.local` to the absolute path of the JSON file. The development server reads that file and marks the modal as a local preview. Production builds continue to read the active Supabase snapshot.

## Scheduled Muse deliveries

Use the latest active snapshot as the baseline for the quarterly full audit and weekly interim audit. Carry forward reviewed corrections unless new primary-source evidence supports a change.

For each scheduled delivery, validate the export and call `public.publish_muse_disruption` automatically when validation succeeds. Use a Supabase connection authorized to execute the function. Map the normalized fields `run_id`, `as_of`, `rubric_version`, `kind`, and `tags` to `p_run_id`, `p_as_of`, `p_rubric`, `p_kind`, and `p_tags`.

Verify the active run after publication and report the counts, rating changes, sources, and delivery result. If validation or publication fails, report the error and leave the last published version live. Reuse the same run ID and payload for retries.

Supabase activates one snapshot in a transaction and retains earlier snapshots in history. The stock page and Watchlist read the active snapshot when opened or refreshed. Future data-only updates do not require a deploy.

## Roll back a published snapshot

Check the target run exists in `public.muse_disruption_snapshots`. In a database transaction, take advisory lock `70112736`, set the currently active row to inactive, activate the target run, and verify exactly one row is active before committing. Rollback preserves snapshot history. The next automated delivery still needs an as-of date at least as recent as the newest run in the ledger.
