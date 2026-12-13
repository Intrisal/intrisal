# Agent rulebook

Read this file before changing this project. Anyone who pulls this code and writes prompts should follow this file.

## Mobile and desktop

Every code change must leave the site looking good on a desktop webpage and on a phone.

A phone visitor must see a clean landing page. The phone layout may vary slightly from the desktop layout when that keeps the page clean.

## Typography

Use Outfit for all new user-facing UI on the landing page and throughout the platform, in both light and dark mode. Inherit the surrounding typography where possible. When an element needs an explicit font family, use the shared `var(--font-display), system-ui, sans-serif` stack from `app/layout.tsx`.

Make buttons, form controls, chart labels, and portaled menus or dialogs inherit the same font. Use the sizes and weights of comparable existing elements and verify the rendered typography on desktop and mobile.

## Company and fund display names

Use the shortest recognizable name for each company in search results, stock pages, watchlists, and any new UI. Use the shared `displayCompanyName` helper in `lib/market.ts` so the same ticker has a consistent label.

Remove legal suffixes such as Inc., Corp., and Ltd. and filing qualifiers such as `/CAN/` and `/DE/` from display names. Preserve brand capitalization and meaningful fund details such as CAD hedging. Keep the original source names in Supabase and support useful search aliases.

Display GOOG and GOOGL as **Google**, with **Alphabet** as a search alias. Display CM as **Canadian Imperial Bank Of Commerce**.

## Supabase

- Before changing anything in the Supabase database, read `DB_STATE.md` at the repo root — it is the current snapshot of what's in the database.
- After any database change (load, backfill, fix, deletion, schema change), update the state files in the same change: regenerate with `python3 scripts/db_state.py` from the repo root. That one command rewrites `DB_STATE.md`, `DB_TICKERS.md` and `DB_TICKERS.csv` — commit all three. If you can't run it, edit the files with numbers verified by live queries only — never from memory.
- A genuinely new dataset needs more than a regeneration: add a section for it in `DB_STATE.md`, make sure its tickers appear in `DB_TICKERS.md` / `DB_TICKERS.csv`, and extend `scripts/db_state.py` to read its progress/coverage file (drop the file in `scripts/db_state_data/`).

## Changing this file

Do not add rules to this file unless the project owners explicitly approve the addition, or they write the rule themselves.
