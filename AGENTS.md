# Intrisal agent rules

## UI

- Verify desktop and mobile. Adapt the mobile landing layout as needed.
- Use Outfit for new UI in both themes. Inherit it in controls, chart labels, and portaled menus and dialogs. Use `var(--font-display), system-ui, sans-serif` from `app/layout.tsx` when setting it explicitly. Match existing sizes and weights, and verify typography on desktop and mobile.

## Display names

- Use `displayCompanyName` from `lib/market.ts` across the UI. Use the shortest recognizable name. Strip legal suffixes and filing qualifiers such as `/CAN/` and `/DE/`. Preserve brand casing, meaningful fund details such as CAD hedging, source names in Supabase, and useful search aliases.
- GOOG and GOOGL display as **Google** with **Alphabet** as a search alias. CM displays as **Canadian Imperial Bank Of Commerce**.

## Supabase

- Read `DB_STATE.md` before any database change.
- After any database change, run `python3 scripts/db_state.py` from the repo root. Commit `DB_STATE.md`, `DB_TICKERS.md`, and `DB_TICKERS.csv` with the change. If regeneration is unavailable, update them using figures verified by live queries.
- For a new dataset, also document it in `DB_STATE.md`, include its tickers in both ticker files, and extend the script to read its coverage file from `scripts/db_state_data/`.

Only project owners may add or explicitly approve new rules.
