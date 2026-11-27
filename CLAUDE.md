# Maison Vill-Wick (villwick-maison)

Fictional premium jewelry store plus an analytics platform, built as a data
portfolio project. All data is simulated. Never present it as real.

## Read first
- docs/blueprint.md is the source of truth. Check the scope baseline v1.0
  before building anything. Phase 2 items are not built in version 1.
- docs/data-dictionary.md defines every table and column.

## Rules
- Names: Vill-Wick in text, VILL•WICK in the wordmark, villwick in files,
  code and handles. Use GA4 standard event names where one exists.
- Money is PHP, numeric(12,2). Times are UTC timestamptz.
- Return window is exactly 7 x 24 hours from delivered_at.
  An order counts toward revenue only when completed.
- Personal data stays in the app schema. Power BI sees analytics only.
- Every database change is a numbered SQL file in supabase/migrations.
- Never commit secrets, the service-role key, generated bulk data or raw
  outside data. Only the Supabase public key is used in the browser.
- Only CC0, CC BY, public domain, Apache or MIT sources. Log credits in
  CREDITS.md.
- Update docs in the same change as the behavior they describe.

## Process
- Settle the design with the owner before implementing. Ask before changing
  the schema or the scope baseline.

## Commands
(Filled in as they exist: simulator, migrations, storefront.)
