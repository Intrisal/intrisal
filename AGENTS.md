# Intrisal agent rules

## UI

- Verify desktop and mobile. Adapt the mobile landing layout as needed.
- Use the Motion library (`motion/react`, formerly framer-motion) for all animations.
- Never teleport elements across state updates. Keep component keys stable, add `layout` or a matching `layoutId` to elements that move, wrap conditional renders in `<AnimatePresence>`, and animate with x/y transforms instead of toggling `display` or layout classes.
- Use Outfit for new UI in both themes. Inherit it in controls, chart labels, and portaled menus and dialogs. Use `var(--font-display), system-ui, sans-serif` from `app/layout.tsx` when setting it explicitly. Match existing sizes and weights, and verify typography on desktop and mobile.

## Display names

- Use `displayCompanyName` from `lib/market.ts` across the UI. Use the shortest recognizable name. Strip legal suffixes and filing qualifiers such as `/CAN/` and `/DE/`. Preserve brand casing, meaningful fund details such as CAD hedging, source names in Supabase, and useful search aliases.
- GOOG and GOOGL display as **Google** with **Alphabet** as a search alias. CM displays as **Canadian Imperial Bank Of Commerce**.

## Supabase

- Read `DB_STATE.md` before any database change.
- Verify exact table names, column names, and types against the relevant migrations or live schema before writing queries.
- Keep Supabase database queries and credentials in server-side modules. Reuse `lib/stockStore.ts` for stock data. In UI components, use existing data hooks or app API routes.
- Keep financial and signal calculations in pure functions in the relevant `lib/` module. Share signal logic between current ratings and historical replay. When changing signal rules, verify that the latest history entry agrees with the current signal for the same inputs, including after a backfill.
- After any database change, run `python3 scripts/db_state.py` from the repo root. Commit `DB_STATE.md`, `DB_TICKERS.md`, and `DB_TICKERS.csv` with the change. If regeneration is unavailable, update them using figures verified by live queries.
- For a new dataset, also document it in `DB_STATE.md`, include its tickers in both ticker files, and extend the script to read its coverage file from `scripts/db_state_data/`.

Only project owners may add or explicitly approve new rules.
