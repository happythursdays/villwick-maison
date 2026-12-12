# Maison Vill-Wick Data Dictionary

Generated from `villwick_data_dictionary.xlsx` (version 0.2). Each section is one sheet of the workbook. The tables listed here are the version 1 design and may change before the first migration.

## Read me

Vill-Wick data dictionary v0.2

Plain-language definition of every table and column in the Vill-Wick (Maison Vill-Wick) database. A design document, not final DDL.

SHEETS

Tables: every table with its purpose, grain, and an estimated row count at the baseline volume.

Columns: every column with type, key, nullability, personal-data flag, description, and rules.

Allowed values: the fixed lists used by status-style columns.

Analytics models: the SQL views Power BI reads, with grain and purpose.

Metrics map: where each blueprint metric comes from.

Event catalog: every tracked event with its GA4 standard name (or marked custom), trigger, and parameters.

GA4 item mapping: how a Vill-Wick product line maps to GA4 item parameters.

CONVENTIONS

Types are Postgres types. Money is numeric(12,2) in PHP. Times are timestamptz in UTC. Every table also has created_at (timestamptz, default now()) unless the Columns sheet shows it is omitted.

Identifiers are bigint identity columns, except customers and staff (uuid, same as the Auth user) and sessions and anonymous IDs (client-generated uuid).

Personal data = Yes means the column holds data about an identifiable person. Those columns never appear in the analytics schema or reach Power BI.

Row estimates come from the baseline of about 100,000 sessions and the funnel assumptions A1 to A4. They are for planning the Supabase size check, not targets.

CHANGES FROM BLUEPRINT v0.4 (to carry back into the blueprint)

customer_id is NOT NULL on checkout_sessions and orders, because guests cannot check out.

Added: orders.data_origin, cart_items.bundle_id, events.bundle_id, payments.checkout_id, products.stone_note and image_credit, staff_profiles.invited_at and accepted_at, metal_prices.price_usd_per_oz and usd_php_rate.

order_items.bundle_discount is new (allocation of the set discount to each line).

customers.customer_id is now its own uuid, with a nullable unique auth_user_id linking to Supabase Auth. Only real sign-ups (`data_origin = 'live'`) and three demo accounts have a login; other synthetic customers do not.

NAMING RULE (decided)

Names follow published standards wherever one exists: GA4 recommended event and parameter names for events, ISO 4217 for currency (PHP), ISO 3166-1 alpha-2 for country (PH), UTC timestamps, and snake_case for database objects. A custom name is used only when no standard exists, and it follows GA4's naming rules.

GA4 reserves some parameter names for custom dimensions, including customer_id and session_id. This does not affect the database columns of those names. If GA4 is ever added, rename those two parameters in the GA4 payload.

SCOPE BASELINE v1.0

Version 1 builds what the blueprint scope baseline lists. Tables marked Phase 2 in the build_phase column of the Tables sheet are designed but not created in version 1 (audit_log, reviews). staff_profiles holds the version 1 roles super_admin, admin and data_scientist (migration 0017). The first Super Admin is set up by hand; every other staff account is created from the admin Team page.

RETURN WINDOW AND COMPLETION (decided)

The return window is exactly 7 x 24 hours in UTC, from orders.delivered_at to delivered_at + 7 days. A request inside the window moves the order to return_requested and pauses completion. With no request, completed_at = delivered_at + 7 days. A fully approved return ends as refunded; a rejected or partly approved one ends as completed at the resolution time. No late requests in version 1. An order counts toward revenue only when completed.

## Tables

| table | schema | group | purpose | grain | est_rows_baseline | columns | has_personal_data | build_phase |
|---|---|---|---|---|---|---|---|---|
| customers | app | Customers and staff | Registered shoppers. A guest is not a row here until they register. Only customers with an auth_user_id can sign in. | One row per customer | 3000 | 14 | Yes | v1 |
| customer_addresses | app | Customers and staff | Shipping, billing, and return addresses for a customer. | One row per saved address | 4500 | 14 | Yes | v1 |
| consent_log | app | Customers and staff | Proof of what each customer accepted and when. | One row per consent decision | 6000 | 6 | No | v1 |
| staff_profiles | app | Customers and staff | Staff accounts and their roles. Created by a Super Admin from the admin Team page. | One row per staff member | 5 | 15 | Yes | v1 (super_admin, admin, data_scientist) |
| audit_log | app | Customers and staff | Record of every staff action that changes data. | One row per action | 500 | 8 | No | Phase 2 (not created in v1) |
| categories | app | Catalog | Product categories. | One row per category | 4 | 4 | No | v1 |
| collections | app | Catalog | Named collections, a separate dimension from categories. | One row per collection | 6 | 5 | No | v1 |
| products | app | Catalog | Sellable designs. Size variants hang off a product. | One row per product | 40 | 14 | No | v1 |
| product_variants | app | Catalog | Size variants with current price and cost inputs. | One row per sellable size | 117 | 11 | No | v1 |
| inventory | app | Catalog | Stock on hand per variant. | One row per variant | 117 | 4 | No | v1 |
| bundles | app | Catalog | Matching sets bought as a set or piece by piece. | One row per set | 4 | 7 | No | v1 |
| bundle_items | app | Catalog | Which products make up each set. | One row per piece in a set | 12 | 2 | No | v1 |
| promotions | app | Pricing and campaigns | Campaigns and their discount rules. | One row per promotion | 12 | 9 | No | v1 |
| promotion_targets | app | Pricing and campaigns | Which categories or products a promotion covers. | One row per target | 30 | 4 | No | v1 |
| banners | app | Pricing and campaigns | Carousel slides and promo banners shown on the storefront. | One row per banner | 40 | 10 | No | v1 |
| metal_prices | app | Pricing and campaigns | Monthly metal price series, the cost driver. | One row per month and metal | 72 | 6 | No | v1 |
| price_changes | app | Pricing and campaigns | History of list price changes (repricing). | One row per variant price change | 936 | 6 | No | v1 |
| carts | app | Shopping | Shopping carts, for guests and customers. | One row per cart | 5500 | 6 | No | v1 |
| cart_items | app | Shopping | Items in a cart, kept after removal for analysis. | One row per item added | 8000 | 8 | No | v1 |
| wishlist_items | app | Shopping | Products customers saved. | One row per save | 6000 | 5 | No | v1 |
| checkout_sessions | app | Shopping | Progress of each checkout attempt. | One row per checkout started | 2750 | 9 | No | v1 |
| orders | app | Orders | Placed orders and their delivery lifecycle. | One row per order | 1500 | 23 | No | v1 |
| order_items | app | Orders | Order lines with prices and costs frozen at the time of sale. | One row per variant per order | 2400 | 13 | No | v1 |
| order_status_history | app | Orders | Every status change of an order. | One row per status change | 7500 | 4 | No | v1 |
| payments | app | Orders | Simulated payment attempts. | One row per payment attempt | 1800 | 7 | No | v1 |
| returns | app | Orders | Returned items and refunds. Version 1 allows returns only within 7 days of delivery. | One row per returned line | 150 | 8 | No | v1 |
| reviews | app | Orders | Product reviews (Next tier). | One row per review | 600 | 6 | No | Phase 2 (not created in v1) |
| sessions | app | Behavior | One row per visit. Created in the browser, so the ID is generated on the client. | One row per session | 100000 | 11 | No | v1 |
| events | app | Behavior | Append-only log of everything shoppers do. Largest table. | One row per event | 700000 | 14 | No | v1 |
| chat_conversations | app | Help chat | A help chat conversation between a signed-in customer and the team (migration 0027). Read only through the chat functions. | One row per conversation | 0 at baseline, plus 3 samples | 15 | Yes | v1 (added Dec 12, 2026) |
| chat_messages | app | Help chat | Messages in a help chat conversation (migration 0027). Read only through the chat functions. | One row per message | 0 at baseline, plus 4 samples (migration 0028 removes a fifth) | 6 | Yes | v1 (added Dec 12, 2026) |

## Columns

| table | column | data_type | key | nullable | personal_data | description | rules_and_notes |
|---|---|---|---|---|---|---|---|
| customers | customer_id | uuid | PK | No | No | Customer identifier. | Generated by the database (gen_random_uuid()). Not the same as the Auth user ID. |
| customers | auth_user_id | uuid | UQ, FK to auth.users.id | Yes | No | Link to the Supabase Auth login. Set only for accounts that can sign in: real sign-ups and the three demo accounts. | Null for every other synthetic customer. Row Level Security compares auth.uid() with this column. |
| customers | email | text | UQ | No | Yes | Login and order contact. | Must be verified before the first order. |
| customers | email_verified_at | timestamptz |  | Yes | No | When the email link was confirmed. | Null until verified. |
| customers | first_name | text |  | No | Yes | Given name. |  |
| customers | last_name | text |  | No | Yes | Family name. |  |
| customers | mobile_number | text |  | Yes | Yes | Delivery contact. |  |
| customers | age_confirmed_at | timestamptz |  | Yes | No | When the customer confirmed they are 18 or older. | Date of birth is never stored. |
| customers | identity_verification_status | text |  | No | No | Fraud-control status for high-value orders. | unverified, pending, verified. Status only, never ID images or numbers. |
| customers | verification_method | text |  | Yes | No | How the status was reached (for example email_link or manual_review). | No ID details. |
| customers | fraud_risk_flag | boolean |  | No | No | Set by rules (high value, new account, mismatched addresses). | Default false. |
| customers | signup_source | text |  | Yes | No | Traffic source at signup. | Same values as sessions.traffic_source. |
| customers | data_origin | text |  | No | No | Whether the record is synthetic or from a real sign-up. | synthetic (made by the simulator) or live (a real person who signed up on the storefront). Before migration 0014, live rows were tagged tester. |
| customers | created_at | timestamptz |  | No | No | When the row was created. | Default now(). |
| customers | theme_preference | text |  | No | No | Storefront color mode chosen in account settings. | light or dark. Default light. Added in migration 0013. |
| customer_addresses | address_id | bigint | PK | No | No | Address identifier. | Identity column. |
| customer_addresses | customer_id | uuid | FK to customers.customer_id | No | No | Owner. |  |
| customer_addresses | address_type | text |  | No | No | What the address is used for. | shipping, billing, return. |
| customer_addresses | recipient_name | text |  | No | Yes | Name on the parcel. |  |
| customer_addresses | line1 | text |  | No | Yes | Street address. |  |
| customer_addresses | line2 | text |  | Yes | Yes | Unit, building, or landmark. |  |
| customer_addresses | barangay | text |  | Yes | Yes | Philippine barangay. |  |
| customer_addresses | city | text |  | No | Yes | City or municipality. |  |
| customer_addresses | province | text |  | No | Yes | Province. |  |
| customer_addresses | region | text |  | No | No | Region only, safe for analytics. | Copied to orders.shipping_region. |
| customer_addresses | postal_code | text |  | Yes | Yes | ZIP code. |  |
| customer_addresses | country | text |  | No | No | Country code. | Default PH. |
| customer_addresses | is_default | boolean |  | No | No | Default address for its type. | At most one default per customer and type. |
| customer_addresses | created_at | timestamptz |  | No | No | When the row was created. | Default now(). |
| consent_log | consent_id | bigint | PK | No | No | Consent identifier. | Identity column. |
| consent_log | customer_id | uuid | FK to customers.customer_id | No | No | Who consented. |  |
| consent_log | consent_type | text |  | No | No | What was consented to. | terms, privacy, marketing. |
| consent_log | document_version | text |  | No | No | Version of the document shown. |  |
| consent_log | accepted | boolean |  | No | No | Accepted or declined. |  |
| consent_log | recorded_at | timestamptz |  | No | No | When the choice was made. | Append-only. |
| staff_profiles | staff_id | uuid | PK, FK to auth.users.id | No | No | Same ID as the Supabase Auth user. |  |
| staff_profiles | display_name | text |  | No | Yes | Name shown in the admin area and audit log. |  |
| staff_profiles | role | text |  | No | No | Staff role. | Version 1 uses super_admin, admin and data_scientist (migration 0017). Phase 2 adds merchandiser, support, analyst. Stored server-side, never in user-editable profile fields. |
| staff_profiles | role_level | smallint |  | No | No | Hierarchy level. | 0 super_admin, 1 admin and data_scientist, 2 merchandiser, support, analyst. A role manages only lower levels. |
| staff_profiles | is_active | boolean |  | No | No | Whether the account can sign in. | Default true. |
| staff_profiles | created_by | uuid | FK to staff_profiles.staff_id | Yes | No | The Super Admin who created the account. | Null only for accounts set up by hand, such as the first Super Admin. |
| staff_profiles | mfa_enabled | boolean |  | No | No | Whether multi-factor sign-in is on. | Required for super_admin and admin. |
| staff_profiles | invited_at | timestamptz |  | No | No | When the account was created. | Default now(). |
| staff_profiles | accepted_at | timestamptz |  | Yes | No | When the staff member first chose their own password. | Null until the temporary password is changed. |
| staff_profiles | must_change_password | boolean |  | No | No | Whether the account still uses its temporary password. | Default false. Set true by create-staff; cleared by a trigger when the password changes (migration 0017). |
| staff_profiles | theme_preference | text |  | No | No | Admin colour mode chosen in Settings. | light, dark or system (follows the device). Default light (migration 0018). |
| staff_profiles | is_demo | boolean |  | No | No | Portfolio demo account: every page of the role opens, and changes are refused. | Default false (migration 0024). Set by hand in the SQL editor. Staff can read their own value. |
| staff_profiles | chat_away | boolean |  | No | No | Away switch for the help chat, set in Settings. | Default false (migration 0029). While true, new chats skip this person; turning it on moves their open chats to the next Admin. |
| staff_profiles | chat_last_assigned_at | timestamptz |  | Yes | No | When this person last got a help chat. | Used to take turns: the Admin who waited longest gets the next chat (migration 0029). |
| staff_profiles | created_at | timestamptz |  | No | No | When the row was created. | Default now(). |
| audit_log | audit_id | bigint | PK | No | No | Audit identifier. | Identity column. |
| audit_log | staff_id | uuid | FK to staff_profiles.staff_id | No | No | Who acted. |  |
| audit_log | action | text |  | No | No | What was done. | insert, update, delete, role_change, invite. |
| audit_log | table_name | text |  | No | No | Table affected. |  |
| audit_log | record_id | text |  | No | No | Identifier of the affected row. |  |
| audit_log | before_value | jsonb |  | Yes | No | Row before the change. | Null for inserts. Must not hold customer personal data. |
| audit_log | after_value | jsonb |  | Yes | No | Row after the change. | Null for deletes. |
| audit_log | occurred_at | timestamptz |  | No | No | When it happened. | Append-only; no updates or deletes. |
| categories | category_id | bigint | PK | No | No | Category identifier. | Identity column. |
| categories | name | text | UQ | No | No | Rings, Necklaces, Earrings, Bracelets. |  |
| categories | description | text |  | Yes | No | Short description. |  |
| categories | created_at | timestamptz |  | No | No | When the row was created. | Default now(). |
| collections | collection_id | bigint | PK | No | No | Collection identifier. | Identity column. |
| collections | name | text | UQ | No | No | Classics, Bridal, Everyday, Valentine's, Mother's Day, Holiday. |  |
| collections | description | text |  | Yes | No | Short description. |  |
| collections | launch_date | date |  | Yes | No | When the collection first appeared. |  |
| collections | created_at | timestamptz |  | No | No | When the row was created. | Default now(). |
| products | product_id | bigint | PK | No | No | Product identifier. | Identity column. |
| products | sku_base | text | UQ | No | No | Base SKU, for example VW-RNG-001. |  |
| products | name | text |  | No | No | Product name. |  |
| products | description | text |  | Yes | No | Luxury-voice description. |  |
| products | category_id | bigint | FK to categories.category_id | No | No | Category. |  |
| products | collection_id | bigint | FK to collections.collection_id | No | No | Collection. |  |
| products | metal | text |  | No | No | Metal of the piece. | 18k yellow gold, 18k rose gold, 18k white gold, Sterling silver 925, Platinum 950. |
| products | primary_stone | text |  | No | No | Main stone. | Diamond, Sapphire, Emerald, Freshwater pearl, None. |
| products | stone_note | text |  | Yes | No | Stone detail, for example 0.50 ct round. |  |
| products | price_tier | text |  | No | No | Tier assigned at launch. | Entry, Core, Signature. Stays with the product when its price moves. |
| products | is_active | boolean |  | No | No | Whether it is on sale. | Default true. |
| products | image_url | text |  | Yes | No | Primary image. |  |
| products | image_credit | text |  | Yes | No | Source URL, photographer, and license of the image. | Feeds the image log; required once real images are used. |
| products | created_at | timestamptz |  | No | No | When the row was created. | Default now(). |
| product_variants | variant_id | bigint | PK | No | No | Variant identifier. | Identity column. |
| product_variants | product_id | bigint | FK to products.product_id | No | No | Parent product. |  |
| product_variants | sku | text | UQ | No | No | Variant SKU. |  |
| product_variants | size_label | text |  | No | No | US 7, 18 in, 7 in, S, or One size. |  |
| product_variants | metal_weight_g | numeric(6,2) |  | No | No | Metal weight in grams. | Greater than 0. |
| product_variants | stone_cost | numeric(12,2) |  | No | No | Cost of stones in PHP. | 0 or more. |
| product_variants | labor_cost | numeric(12,2) |  | No | No | Labor and finishing cost in PHP. | 0 or more. |
| product_variants | list_price | numeric(12,2) |  | No | No | Current list price in PHP. | Changes only through price_changes. |
| product_variants | current_unit_cost | numeric(12,2) |  | No | No | Metal weight times the current metal price, plus stone and labor. | Recalculated when metal prices change. Sales use the snapshot in order_items. |
| product_variants | is_active | boolean |  | No | No | Whether this size is on sale. | Default true. |
| product_variants | created_at | timestamptz |  | No | No | When the row was created. | Default now(). |
| inventory | variant_id | bigint | PK, FK to product_variants.variant_id | No | No | Variant. |  |
| inventory | quantity_on_hand | integer |  | No | No | Units in stock. | 0 or more. |
| inventory | reorder_level | integer |  | No | No | Threshold for restocking. |  |
| inventory | updated_at | timestamptz |  | No | No | Last change. |  |
| bundles | bundle_id | bigint | PK | No | No | Set identifier. | Identity column. |
| bundles | name | text | UQ | No | No | Celeste Set, Perle Set, Rosalie Set, Etoile Set. |  |
| bundles | discount_pct | numeric(5,4) |  | No | No | Set discount as a fraction. | 0.10 at baseline (assumption A13). Applied automatically when all pieces are in the cart. |
| bundles | is_active | boolean |  | No | No | Whether the set is offered. | Default true. |
| bundles | start_date | date |  | Yes | No | First day offered. |  |
| bundles | end_date | date |  | Yes | No | Last day offered. |  |
| bundles | created_at | timestamptz |  | No | No | When the row was created. | Default now(). |
| bundle_items | bundle_id | bigint | PK, FK to bundles.bundle_id | No | No | Set. |  |
| bundle_items | product_id | bigint | PK, FK to products.product_id | No | No | Piece in the set. | A set has one ring, one pendant, and one pair of earrings (checked by a data test). |
| promotions | promotion_id | bigint | PK | No | No | Promotion identifier. | Identity column. |
| promotions | name | text |  | No | No | Campaign name. |  |
| promotions | campaign_type | text |  | No | No | Kind of campaign. | seasonal, sitewide, category, clearance. |
| promotions | discount_type | text |  | No | No | How the discount is applied. | percent, fixed. |
| promotions | discount_value | numeric(12,4) |  | No | No | Percent as a fraction, or a PHP amount. |  |
| promotions | start_date | date |  | No | No | First day. |  |
| promotions | end_date | date |  | No | No | Last day. | On or after start_date. |
| promotions | min_order_value | numeric(12,2) |  | Yes | No | Minimum order to qualify. |  |
| promotions | created_at | timestamptz |  | No | No | When the row was created. | Default now(). |
| promotion_targets | target_id | bigint | PK | No | No | Target identifier. | Identity column. |
| promotion_targets | promotion_id | bigint | FK to promotions.promotion_id | No | No | Promotion. | No rows for a promotion means sitewide. |
| promotion_targets | category_id | bigint | FK to categories.category_id | Yes | No | Targeted category. | Exactly one of category_id and product_id is set. |
| promotion_targets | product_id | bigint | FK to products.product_id | Yes | No | Targeted product. |  |
| banners | banner_id | bigint | PK | No | No | Banner identifier. | Identity column. |
| banners | placement | text |  | No | No | Where it is shown. | hero_carousel, promo_slot. |
| banners | headline | text |  | No | No | Banner text. |  |
| banners | image_url | text |  | Yes | No | Banner image. |  |
| banners | link_target | text |  | Yes | No | Where a click goes. |  |
| banners | promotion_id | bigint | FK to promotions.promotion_id | Yes | No | Campaign the banner promotes. |  |
| banners | position | smallint |  | No | No | Order within its placement. |  |
| banners | start_date | date |  | No | No | First day shown. |  |
| banners | end_date | date |  | No | No | Last day shown. |  |
| banners | created_at | timestamptz |  | No | No | When the row was created. | Default now(). |
| metal_prices | price_date | date | PK | No | No | First day of the month the price applies to. |  |
| metal_prices | metal | text | PK | No | No | Which metal. | gold, silver, platinum. |
| metal_prices | price_usd_per_oz | numeric(10,2) |  | No | No | Monthly average in USD per troy ounce. | Added to the blueprint so the PHP price can be audited. |
| metal_prices | usd_php_rate | numeric(8,4) |  | No | No | Monthly average USD to PHP rate. | Added to the blueprint. |
| metal_prices | price_php_per_gram | numeric(12,4) |  | No | No | Pure metal price in PHP per gram. | price_usd_per_oz / 31.1035 x usd_php_rate. |
| metal_prices | source_note | text |  | Yes | No | Source and license note. | Source must have a clearly permissive license. |
| price_changes | price_change_id | bigint | PK | No | No | Change identifier. | Identity column. |
| price_changes | variant_id | bigint | FK to product_variants.variant_id | No | No | Variant repriced. |  |
| price_changes | old_list_price | numeric(12,2) |  | No | No | Price before. |  |
| price_changes | new_list_price | numeric(12,2) |  | No | No | Price after. |  |
| price_changes | effective_date | date |  | No | No | First day of the new price. |  |
| price_changes | reason | text |  | No | No | Why it changed. | metal_cost, seasonal, correction. |
| carts | cart_id | bigint | PK | No | No | Cart identifier. | Identity column. |
| carts | customer_id | uuid | FK to customers.customer_id | Yes | No | Owner once signed in. | Null for a guest cart. A guest cart merges into the customer's cart on login. |
| carts | session_id | uuid | FK to sessions.session_id | No | No | Session that created the cart. |  |
| carts | status | text |  | No | No | Cart state. | active, converted, expired. |
| carts | updated_at | timestamptz |  | No | No | Last cart activity. | Used for the 24-hour abandonment window. |
| carts | created_at | timestamptz |  | No | No | When the row was created. | Default now(). |
| cart_items | cart_item_id | bigint | PK | No | No | Cart item identifier. | Identity column. |
| cart_items | cart_id | bigint | FK to carts.cart_id | No | No | Cart. |  |
| cart_items | variant_id | bigint | FK to product_variants.variant_id | No | No | Size added. |  |
| cart_items | quantity | integer |  | No | No | Units. | Greater than 0. |
| cart_items | unit_price_at_add | numeric(12,2) |  | No | No | List price when added. |  |
| cart_items | bundle_id | bigint | FK to bundles.bundle_id | Yes | No | Set the item was added from, if any. | Added to the blueprint. |
| cart_items | added_at | timestamptz |  | No | No | When added. |  |
| cart_items | removed_at | timestamptz |  | Yes | No | When removed. | Null while still in the cart. |
| wishlist_items | wishlist_item_id | bigint | PK | No | No | Wishlist item identifier. | Identity column. |
| wishlist_items | customer_id | uuid | FK to customers.customer_id | No | No | Who saved it. |  |
| wishlist_items | product_id | bigint | FK to products.product_id | No | No | Product saved. |  |
| wishlist_items | added_at | timestamptz |  | No | No | When saved. |  |
| wishlist_items | removed_at | timestamptz |  | Yes | No | When removed. |  |
| checkout_sessions | checkout_id | bigint | PK | No | No | Checkout identifier. | Identity column. |
| checkout_sessions | cart_id | bigint | FK to carts.cart_id | No | No | Cart being checked out. |  |
| checkout_sessions | session_id | uuid | FK to sessions.session_id | No | No | Session. |  |
| checkout_sessions | customer_id | uuid | FK to customers.customer_id | No | No | Customer. | Not null: guests cannot check out (changed from the blueprint). |
| checkout_sessions | current_step | text |  | No | No | Furthest step reached. | cart_review, shipping, payment, review. |
| checkout_sessions | status | text |  | No | No | Outcome. | in_progress, completed, abandoned. |
| checkout_sessions | started_at | timestamptz |  | No | No | When checkout began. |  |
| checkout_sessions | updated_at | timestamptz |  | No | No | Last activity. |  |
| checkout_sessions | completed_at | timestamptz |  | Yes | No | When the order was placed. |  |
| orders | order_id | bigint | PK | No | No | Order identifier. | Identity column. Also sent on the purchase event. |
| orders | customer_id | uuid | FK to customers.customer_id | No | No | Buyer. | Not null: guests cannot check out. |
| orders | cart_id | bigint | FK to carts.cart_id | No | No | Source cart. |  |
| orders | checkout_id | bigint | FK to checkout_sessions.checkout_id | No | No | Source checkout. |  |
| orders | session_id | uuid | FK to sessions.session_id | No | No | Session that placed it. |  |
| orders | order_status | text |  | No | No | Lifecycle state. | placed, paid, shipped, delivered, completed, cancelled, return_requested, refunded. |
| orders | placed_at | timestamptz |  | No | No | When the order was placed. | Used for booked sales. |
| orders | shipped_at | timestamptz |  | Yes | No | When it was shipped. |  |
| orders | delivered_at | timestamptz |  | Yes | No | When the customer received it. | Reporting date for revenue, refunds, and returns. |
| orders | completed_at | timestamptz |  | Yes | No | When the order completed. | delivered_at + 7 days when no return is requested. After a resolved return request, the resolution time. |
| orders | subtotal_list | numeric(12,2) |  | No | No | Sum of list prices. |  |
| orders | discount_total | numeric(12,2) |  | No | No | Promotion and set discounts. |  |
| orders | shipping_fee | numeric(12,2) |  | No | No | Shipping charged. | Shipping revenue. |
| orders | tax | numeric(12,2) |  | No | No | Tax charged. | Tracked separately; kept out of revenue and AOV. |
| orders | order_total | numeric(12,2) |  | No | No | Amount charged. | subtotal_list - discount_total + shipping_fee + tax. |
| orders | currency | text |  | No | No | Currency code. | PHP. |
| orders | payment_method | text |  | No | No | Simulated method. | card, ewallet, cash_on_delivery (all simulated). |
| orders | shipping_address_id | bigint | FK to customer_addresses.address_id | No | No | Delivery address. |  |
| orders | billing_address_id | bigint | FK to customer_addresses.address_id | No | No | Billing address. |  |
| orders | shipping_region | text |  | No | No | Region copied from the address. | Safe for analytics. |
| orders | fraud_review_status | text |  | No | No | Review state. | none, flagged, cleared, rejected. |
| orders | data_origin | text |  | No | No | Synthetic or live. | Added so dashboards can filter without a join. |
| orders | created_at | timestamptz |  | No | No | When the row was created. | Default now(). |
| order_items | order_item_id | bigint | PK | No | No | Line identifier. | Identity column. |
| order_items | order_id | bigint | FK to orders.order_id | No | No | Order. |  |
| order_items | variant_id | bigint | FK to product_variants.variant_id | No | No | Size sold. |  |
| order_items | product_id | bigint | FK to products.product_id | No | No | Product sold. | Repeated from the variant for faster analysis. |
| order_items | quantity | integer |  | No | No | Units. | Greater than 0. |
| order_items | unit_list_price | numeric(12,2) |  | No | No | List price at sale. | Snapshot; never updated. |
| order_items | unit_discount | numeric(12,2) |  | No | No | Promotion discount per unit. | Snapshot. |
| order_items | unit_net_price | numeric(12,2) |  | No | No | list price minus promotion discount per unit. | Snapshot. |
| order_items | unit_cost | numeric(12,2) |  | No | No | Cost per unit at sale. | Snapshot of metal weight x metal price at the time, plus stone and labor. |
| order_items | promotion_id | bigint | FK to promotions.promotion_id | Yes | No | Promotion applied. |  |
| order_items | bundle_id | bigint | FK to bundles.bundle_id | Yes | No | Set whose discount applied. | Set only when all pieces of the set were bought together. |
| order_items | bundle_discount | numeric(12,2) |  | No | No | Set discount allocated to this line. | Default 0. Added to the blueprint. |
| order_items | line_net_total | numeric(12,2) |  | No | No | Net sales for the line. | quantity x unit_net_price - bundle_discount. |
| order_status_history | history_id | bigint | PK | No | No | History identifier. | Identity column. |
| order_status_history | order_id | bigint | FK to orders.order_id | No | No | Order. |  |
| order_status_history | status | text |  | No | No | New status. | Same values as orders.order_status. |
| order_status_history | changed_at | timestamptz |  | No | No | When it changed. | Append-only. |
| payments | payment_id | bigint | PK | No | No | Payment identifier. | Identity column. |
| payments | order_id | bigint | FK to orders.order_id | Yes | No | Order, once created. | Null for failed attempts before an order exists. |
| payments | checkout_id | bigint | FK to checkout_sessions.checkout_id | No | No | Checkout attempt. | Added so failed attempts can be tracked. |
| payments | method | text |  | No | No | Simulated method. | card, ewallet, cash_on_delivery. |
| payments | status | text |  | No | No | Result. | pending, succeeded, failed, refunded. |
| payments | amount | numeric(12,2) |  | No | No | Amount. |  |
| payments | paid_at | timestamptz |  | Yes | No | When it succeeded. |  |
| returns | return_id | bigint | PK | No | No | Return identifier. | Identity column. |
| returns | order_item_id | bigint | FK to order_items.order_item_id | No | No | Line returned. |  |
| returns | quantity | integer |  | No | No | Units returned. | Not more than the line quantity. |
| returns | reason_code | text |  | No | No | Why. | wrong_size, defect, not_as_described, changed_mind, other. |
| returns | requested_at | timestamptz |  | No | No | When requested. | Before orders.delivered_at + 7 days (the window is exactly 7 x 24 hours, UTC). Later requests are not accepted in version 1. |
| returns | resolved_at | timestamptz |  | Yes | No | When refunded or rejected. |  |
| returns | refund_amount | numeric(12,2) |  | Yes | No | Amount refunded. |  |
| returns | restocked | boolean |  | No | No | Whether the item went back to stock. | Restocked returns reverse cost of goods. |
| reviews | review_id | bigint | PK | No | No | Review identifier. | Identity column. |
| reviews | product_id | bigint | FK to products.product_id | No | No | Product reviewed. |  |
| reviews | customer_id | uuid | FK to customers.customer_id | Yes | No | Reviewer. |  |
| reviews | rating | smallint |  | No | No | Stars. | 1 to 5. |
| reviews | body | text |  | Yes | No | Review text. |  |
| reviews | created_at | timestamptz |  | No | No | When the row was created. | Default now(). |
| sessions | session_id | uuid | PK | No | No | Session identifier. | Generated client-side (and by the simulator). |
| sessions | anonymous_id | uuid |  | No | No | Persistent browser identifier. | Linked to customer_id at signup or login. |
| sessions | customer_id | uuid | FK to customers.customer_id | Yes | No | Customer if signed in. | Null until login. |
| sessions | started_at | timestamptz |  | No | No | First event time. | A new session starts after 30 minutes of inactivity. |
| sessions | ended_at | timestamptz |  | Yes | No | Last event time. |  |
| sessions | device_type | text |  | No | No | Device class. | desktop, tablet, mobile. |
| sessions | traffic_source | text |  | No | No | Where the visit came from. | direct, organic, social, referral, paid. |
| sessions | utm_campaign | text |  | Yes | No | Campaign tag. |  |
| sessions | landing_page | text |  | Yes | No | First page. |  |
| sessions | is_new_visitor | boolean |  | No | No | First visit for this anonymous_id. |  |
| sessions | data_origin | text |  | No | No | Synthetic or live. |  |
| events | event_id | bigint | PK | No | No | Event identifier. | Identity column. |
| events | session_id | uuid | FK to sessions.session_id | No | No | Session. |  |
| events | anonymous_id | uuid |  | No | No | Browser identifier. |  |
| events | customer_id | uuid | FK to customers.customer_id | Yes | No | Customer if signed in. |  |
| events | event_name | text |  | No | No | Event type. | Standard GA4 event name where one exists; custom events follow GA4 naming rules (starts with a letter, letters, numbers, and underscores only, 40 characters or fewer, no reserved names). See the Event catalog sheet. |
| events | event_timestamp | timestamptz |  | No | No | When it happened (UTC). |  |
| events | product_id | bigint | FK to products.product_id | Yes | No | Product involved. |  |
| events | variant_id | bigint | FK to product_variants.variant_id | Yes | No | Size involved. |  |
| events | cart_id | bigint | FK to carts.cart_id | Yes | No | Cart involved. | Required on cart and checkout events. |
| events | checkout_id | bigint | FK to checkout_sessions.checkout_id | Yes | No | Checkout involved. |  |
| events | order_id | bigint | FK to orders.order_id | Yes | No | Order created. | Required on the purchase event. |
| events | bundle_id | bigint | FK to bundles.bundle_id | Yes | No | Set page or set the piece came from. | Added to the blueprint. |
| events | properties | jsonb |  | Yes | No | GA4-style event parameters, for example currency, value, transaction_id, search_term, promotion_id, and the items array. | Parameter names follow GA4 names. See the Event catalog and GA4 item mapping sheets. |
| events | data_origin | text |  | No | No | Synthetic or live. |  |
| chat_conversations | conversation_id | uuid | PK | No | No | Conversation identifier. | gen_random_uuid(). |
| chat_conversations | customer_id | uuid | FK to customers.customer_id | No | Yes | Customer who wrote. | Only signed-in customers can start a conversation. |
| chat_conversations | topic | text |  | No | No | Help chat topic the customer started from. | See Allowed values. |
| chat_conversations | status | text |  | No | No | Open or resolved (shown as Closed). | A closed chat stays closed; the customer starts a new chat to write again (migration 0029). |
| chat_conversations | created_at | timestamptz |  | No | No | When the customer first wrote. | UTC. |
| chat_conversations | last_message_at | timestamptz |  | No | No | Time of the newest message. | Sorts the staff list. |
| chat_conversations | customer_read_at | timestamptz |  | No | No | When the customer last read the conversation. | Staff replies after this are unread for the customer. |
| chat_conversations | staff_read_at | timestamptz |  | Yes | No | When staff last read the conversation. | Customer messages after this count as unread on the staff site. Demo accounts never set it. |
| chat_conversations | resolved_at | timestamptz |  | Yes | No | When it closed. |  |
| chat_conversations | resolved_by | uuid | FK to staff_profiles.staff_id | Yes | No | Staff member who closed it. | Empty when it closed by itself. |
| chat_conversations | assigned_to | uuid | FK to staff_profiles.staff_id | Yes | No | Staff member who has the chat. | New chats go to Admins in turn (migration 0029). Empty means no Admin was available, so Super Admins answer it; a Super Admin who replies takes it over. Two samples belong to the demo Admin; the "Something else" sample is unassigned, so only Super Admins see it. |
| chat_conversations | assigned_at | timestamptz |  | Yes | No | When the current owner got the chat. |  |
| chat_conversations | moved_from | uuid | FK to staff_profiles.staff_id | Yes | No | Previous owner, when the chat moved because they switched to away. |  |
| chat_conversations | closed_reason | text |  | Yes | No | Why it closed. | staff, or quiet (no customer reply for 15 minutes after the team's last reply). Samples never close by themselves. |
| chat_conversations | is_sample | boolean |  | No | No | Sample conversation from a simulated customer. | Demo staff accounts see only these. |
| chat_messages | message_id | bigint | PK | No | No | Message identifier. | Generated always as identity. |
| chat_messages | conversation_id | uuid | FK to chat_conversations.conversation_id | No | No | Conversation the message belongs to. |  |
| chat_messages | sender | text |  | No | No | Who wrote it. | customer, staff, or note (a line for staff only, such as "This chat moved to Ana"; customers never see notes). |
| chat_messages | staff_id | uuid | FK to staff_profiles.staff_id | Yes | No | Staff member who replied. | Set only when sender is staff. |
| chat_messages | body | text |  | No | Yes | The message text. | 1 to 2,000 characters. Customers are asked not to share real personal details. |
| chat_messages | created_at | timestamptz |  | No | No | When it was sent. | UTC. |

## Allowed values

| table | column | allowed_values |
|---|---|---|
| customers | identity_verification_status | unverified, pending, verified |
| customers / sessions / events / orders | data_origin | synthetic, live |
| customer_addresses | address_type | shipping, billing, return |
| consent_log | consent_type | terms, privacy, marketing |
| staff_profiles | role | super_admin, admin, data_scientist, merchandiser, support, analyst |
| staff_profiles | role_level | 0 (super_admin), 1 (admin, data_scientist), 2 (merchandiser, support, analyst) |
| staff_profiles | theme_preference | light, dark, system |
| audit_log | action | insert, update, delete, role_change, invite |
| products | metal | 18k yellow gold, 18k rose gold, 18k white gold, Sterling silver 925, Platinum 950 |
| products | primary_stone | Diamond, Sapphire, Emerald, Freshwater pearl, None |
| products | price_tier | Entry, Core, Signature |
| promotions | campaign_type | seasonal, sitewide, category, clearance |
| promotions | discount_type | percent, fixed |
| banners | placement | hero_carousel, promo_slot |
| metal_prices | metal | gold, silver, platinum |
| price_changes | reason | metal_cost, seasonal, correction |
| carts | status | active, converted, expired |
| checkout_sessions | current_step | cart_review, shipping, payment, review |
| checkout_sessions | status | in_progress, completed, abandoned |
| orders | order_status | placed, paid, shipped, delivered, completed, cancelled, return_requested, refunded |
| orders / payments | payment_method | card, ewallet, cash_on_delivery (all simulated) |
| orders | fraud_review_status | none, flagged, cleared, rejected |
| payments | status | pending, succeeded, failed, refunded |
| returns | reason_code | wrong_size, defect, not_as_described, changed_mind, other |
| sessions | device_type | desktop, tablet, mobile |
| sessions | traffic_source | direct, organic, social, referral, paid |
| customers | theme_preference | light, dark |
| events | event_name | See the Event catalog sheet (23 events: 19 GA4 standard or recommended, 4 custom) |
| chat_conversations | topic | shipping, returns, sizing, my_order, other |
| chat_conversations | status | open, resolved |
| chat_conversations | closed_reason | staff, quiet |
| chat_messages | sender | customer, staff, note |

## Database functions

| function | called by | what it does |
|---|---|---|
| app.place_order(p_items, p_address, p_payment_method, p_payment_outcome, p_device, p_checkout_id) | Signed-in shoppers with a confirmed email (migration 0015) | Simulated checkout. Reads current list prices and unit costs, merges repeated sizes (1 to 5 each, up to 20 lines), applies the set discount when every piece of an active set is in the cart, then the best promotion running today (Manila date) to each other piece, as the simulator does (migration 0016), adds shipping (PHP 250, free from PHP 10,000 after discounts) and 12% VAT on the discounted value. Saves or reuses the shipping address, then writes sessions, carts, cart_items, checkout_sessions, payments, orders, order_items, order_status_history and events (begin_checkout, add_shipping_info, add_payment_info, purchase), all tagged live. A failed test card writes a failed payment and leaves the checkout in progress for a retry. Never receives card data. Limit: 20 orders per customer per day. |
| app.my_customer_id() | Row level security policies (migration 0015) | Returns the customer_id of the signed-in shopper, so policies can match rows without the shopper reading customers.auth_user_id. |
| app.my_staff_role() | Signed-in users and the create-staff function (migration 0017) | Returns the signed-in user's staff role, or null for customers and archived staff. |
| app.list_staff() | Super Admins (migration 0017) | Lists every staff account with its email, status, creator and last sign-in. Refuses anyone else. A demo Super Admin sees "Hidden in the demo" instead of the email of any non-demo account (migration 0024). |
| app.set_staff_role(target, new_role) | Super Admins (migration 0017) | Changes a staff account to admin or data_scientist. Refuses changes to oneself and to Super Admin accounts. |
| app.set_staff_active(target, active) | Super Admins (migration 0017) | Archives (false) or restores (true) a staff account. Nothing is deleted. Same limits as set_staff_role. |
| app.staff_list_products() | Super Admins and Admins, admin Products page (migration 0019) | Every product with category, collection, set, price, size counts and status, archived ones included. |
| app.staff_get_product(p_product_id) | Super Admins and Admins, admin Edit product page (migration 0019) | One product with its sizes, cost inputs and current unit cost. |
| app.staff_save_product(p) | Super Admins and Admins, admin Edit product page (migration 0019) | Adds or edits a product. One price and one set of cost inputs apply to every size; price_tier follows the price; unit cost = metal weight x latest metal price per gram x purity (18k 0.75, silver 0.925, platinum 0.95) + stone + labor. A price change on an existing size needs a reason and is written to price_changes. New products get the next code for their category, such as VW-RNG-041. |
| app.staff_set_product_active(p_product_id, p_active) | Super Admins and Admins (migration 0019) | Archives or restores a product. Nothing is deleted. |
| app.staff_unit_cost(p_metal, p_weight, p_stone_cost, p_labor_cost) | Super Admins and Admins, live on the Edit product page (migration 0019) | The unit cost the same inputs would give. |
| app.my_staff_is_demo() | Admin site and the demo triggers (migration 0024) | True when the signed-in person is a demo staff account. |
| app.refuse_demo_changes(), app.refuse_demo_staff_changes(), app.refuse_demo_password_change() | Triggers (migration 0024) | Refuse changes from demo accounts to products, product_variants and price_changes, to staff_profiles (including staff created by a demo Super Admin), and to a demo account's password through the sign-in service. Changes made in the SQL editor are allowed. |
| app.staff_catalog_overview() | Super Admins and Admins, admin overview (migration 0023) | Counts of active and archived products and sizes on sale, the average margin of sizes on sale at today's list price and unit cost, active products by category, and active products that need attention: a size below unit cost, a size with a margin under 50%, or no size on sale. Catalog tables only. |
| app.catalog_sizes(p_category_id) | Admin site (migration 0019) | The sizes a category is sold in. |
| app.update_my_staff_name(new_name) | Active staff, from the admin Settings page (migration 0018) | Renames the signed-in staff member (2 to 100 characters, extra spaces removed) and returns the saved name. Cannot touch anyone else's row. |
| app.set_my_staff_theme(new_theme) | Active staff, from the admin Settings page (migration 0018) | Saves the signed-in staff member's colour mode: light, dark or system. |
| app.analytics_summary(p_months, p_compare, p_device, p_source, p_origin) | Super Admins and Data Scientists, admin Analytics page, Summary tab (migration 0020) | Totals for the chosen months and the comparison months: revenue (net product sales of completed orders, by delivery date), completed orders, AOV, conversion, cart abandonment, return rate, revenue still in the return window, revenue by month with promotions, top five products, orders by device, set orders and promotions. p_months is 3, 6, 12 or 0 (all months), ending with the last month of the chosen data; p_compare is previous, last_year or none; p_device and p_source are null for all; p_origin is synthetic, live or both. Reads the analytics views only and returns no personal data. |
| app.analytics_sales(p_months, p_compare, p_device, p_source, p_origin) | Super Admins and Data Scientists, admin Analytics page, Sales tab (migration 0020) | Revenue components (gross sales, promotion and set discounts, refunds, net product revenue, product cost, gross margin, shipping, tax), revenue by month, revenue, margin and units by category with the comparison revenue, and set pieces bought as full sets or singly. Same filters and rules as analytics_summary. |
| app.analytics_products(p_months, p_compare, p_device, p_source, p_origin) | Super Admins and Data Scientists, admin Analytics page, Products tab (migration 0022) | Every product with visits that viewed it and added it to the cart (bots left out), units sold, revenue, gross margin, items delivered and refunded, and the comparison revenue; wishlist saves bought within 30 days by category; and orders with a set ring that also held the same set's pendant or earrings, or another ring. |
| app.analytics_funnel(p_months, p_compare, p_device, p_source, p_origin) | Super Admins and Data Scientists, admin Analytics page, Funnel and carts tab (migration 0022) | The funnel with its comparison, by device and by traffic source; checkout sign-in prompts and drop-off by device; checkouts by furthest step and outcome; decided carts by value band; and abandoned carts recovered within 7 days with the median days to the order. |
| app.analytics_pricing(p_months, p_compare, p_device, p_source, p_origin) | Super Admins and Data Scientists, admin Analytics page, Pricing tab (migration 0022) | Gross margin and list-price changes by month; units ordered of the repriced products in the 30 days before and after each repricing day, with promotion days in each window; units a day and margin on promotion days and other days; revenue, units and margin by price tier; and metal prices indexed to the first month shown. |
| analytics.rebuild_session_activity(p_sessions) | Triggers on app.events (migrations 0021 and 0022) | Rebuilds the session_activity and product_activity rows of the given sessions from their events. Inserts, updates and deletes on app.events call it once per statement; truncating app.events empties session_activity. Closed to the browser. |
| app.check_analytics_staff() | The analytics functions (migration 0020) | Refuses anyone who is not an active Super Admin or Data Scientist. The building blocks app.an_period, app.an_sales, app.an_sessions, app.an_carts, app.an_months and app.an_check_filters are closed to the browser. |
| create-staff (Edge Function) | Super Admins, from the admin Team page | Creates a confirmed staff login with a generated 16-character temporary password and a staff_profiles row with must_change_password = true. Returns the password once. Runs with the secret key on Supabase's servers. |
| app.chat_start(p_topic, p_body), app.chat_send(p_conversation_id, p_body) | Signed-in customers (migrations 0027 and 0029) | Start a help chat conversation, which goes to the next Admin in turn, or add to one of their own open chats. A closed chat is refused. Guests and staff are refused. At most 20 customer messages an hour. |
| app.my_chats(), app.my_chat_messages(p_conversation_id) | Signed-in customers (migrations 0027 and 0029) | List their own conversations with an unread flag and closing time, and read one, which marks the team's replies as read. Replies show as "first name · Vill-Wick team"; staff notes are left out. |
| app.staff_chats(p_status), app.staff_chat_messages(p_conversation_id) | Super Admins and Admins (migrations 0027 and 0029) | List open or closed chats with the customer's name, topic, last message, unread flag, order count, sign-up date, owner, previous owner and closing time, and read one. Admins see only their own chats; Super Admins see all, with unassigned chats first. Demo accounts see only the sample chats and never mark anything read. |
| app.staff_chat_reply(p_conversation_id, p_body), app.staff_chat_set_status(p_conversation_id, p_status) | Super Admins and Admins, not demo accounts (migrations 0027 and 0029) | Reply to an open chat they can see, or close it. A closed chat cannot be opened again. |
| app.staff_chat_unread_count() | Super Admins and Admins (migration 0027) | Number of open chats they can see with an unread customer message, shown beside Messages in the staff sidebar. |
| app.my_chat_away(), app.set_my_chat_away(p_away) | Super Admins and Admins; demo accounts can read but not change (migration 0029) | Read or change the away switch. Turning it on moves the person's open chats to the next Admin, or to the Super Admins when none is available, and returns how many moved. |

Signed-in shoppers may read their own rows in customer_addresses, orders and order_items (never order_items.unit_cost). Promotions and promotion_targets are readable by everyone, like the catalog (migration 0016), so the cart can show a discount before checkout. Signed-in shoppers may update only first_name, last_name, mobile_number and theme_preference in their own customers row (migration 0013), which the account page uses. They cannot insert or change these rows directly; place_order writes them.

Site photos (the web-sized `web-*.jpg` copies only) are stored in the public Supabase Storage bucket `product-photos` (migration 0025): JPG, PNG or WebP, at most 2 MB a file. Everyone can view them. Only active Super Admins and Admins can add, replace or remove them, and demo accounts cannot. The original photos are never uploaded.

Shipping regions on live orders use the 18 official region names (for example `NCR`, `Region IV-A (CALABARZON)`, `NIR (Negros Island Region)`). The simulator uses five of these plus `Other`.

## Monitor views

Read-only views in the private `monitor` schema (migration 0014) for checking sign-ups in the Supabase dashboard. The schema is not exposed to the website, and dashboards do not read it.

| view | rows | columns |
|---|---|---|
| monitor.customers | Real sign-ups (`data_origin = 'live'`), newest first | signed_up_at, first_name, last_name, email, mobile_number, email_confirmed, email_verified_at, age_confirmed, terms_version, marketing_opt_in, theme_preference, customer_id, auth_user_id |
| monitor.testers | Simulated customers (`data_origin = 'synthetic'`), newest first | signed_up_at, first_name, last_name, email, signup_source, email_confirmed, customer_id |

## Analytics models

| model | type | grain | key_contents | feeds |
|---|---|---|---|---|
| dim_date | dimension | One row per day | date, year, quarter, month, week, day of week, weekend flag, payday flag, promotion period | Every time-based metric and seasonality |
| dim_product | dimension | One row per product | product, category, collection, metal, stone, price tier, set name | Product, category, metal, and tier performance |
| dim_customer | dimension | One row per customer | customer_id, signup month, region, segment, data_origin. No names, emails, phones, or addresses | Repeat purchase, segments, region analysis |
| dim_promotion | dimension | One row per promotion | name, type, discount, dates, targets | Promotion and discount analysis |
| dim_channel | dimension | One row per device and traffic source pair | device_type, traffic_source | Funnel and conversion by channel |
| dim_bundle | dimension | One row per set | set name, discount, pieces | Set analysis |
| dim_metal_price | dimension | One row per month and metal | price_php_per_gram, usd price, FX rate | Margin and repricing analysis |
| fact_order_items | fact | One row per order line | net sales, cost, margin, discounts, set discount, return flag, delivery date, completion status | Net product sales, AOV, gross margin, return rate, set vs single purchases |
| fact_sessions | fact | One row per session | stage flags: view_item, add_to_cart, checkout_intent, sign_up or login, begin_checkout, purchase | Conversion rate, funnel, sign-in prompt drop-off |
| fact_carts | fact | One row per cart | item count, value, last activity, checkout started, purchased, abandoned in 24 hours, recovered, set completion | Cart abandonment, cart recovery, set completion |
| fact_checkouts | fact | One row per checkout | last step reached, outcome, payment failures | Checkout abandonment and step drop-off |
| fact_wishlist | fact | One row per wishlist add | removed, later purchased within window | Wishlist-to-purchase rate |
| fact_price_changes | fact | One row per variant repricing | old and new price, metal cost change, units sold before and after | Pricing and metal cost analysis |
| fact_banner_events | fact | One row per banner view or click | banner, placement, promotion, session | Banner and campaign effectiveness |
| session_activity | summary table | One row per session that has events | event count, first and last event, view_item, add_to_cart, begin_checkout and purchase flags, bot rule (migration 0021); checkout sign-in prompt and drop-off flags (migration 0022). Kept current by triggers on app.events | Fast funnel, conversion and sign-in prompt figures for the dashboards |
| product_activity | summary table | One row per session and product viewed or added to cart | viewed and added flags. Kept current by the same triggers (migration 0022) | Product views and view-to-cart rate |
| session_funnel | view | One row per session | data_origin, device, source, start time and date, bot rule and the four funnel flags from session_activity (migration 0021), plus the checkout sign-in prompt flags (migration 0022) | Summary and Funnel and carts tabs |
| cart_outcomes | view | One row per cart | data_origin, device, source, created date, decided and abandoned-in-24-hours flags, same rules as fact_carts (migration 0021), plus cart value, value band and days to the customer's next order within 7 days (migration 0022) | Cart abandonment, value bands and recovery |

## Metrics map

| metric | calculated_from | key_columns | notes |
|---|---|---|---|
| Net product sales | order_items.line_net_total for orders with status completed | orders.order_status, orders.delivered_at | Dated by delivery date. Excludes shipping and tax. |
| Shipping revenue | orders.shipping_fee for completed orders | orders.delivered_at | Own line. |
| Tax collected | orders.tax for completed orders | orders.delivered_at | Own line, excluded from revenue and AOV. |
| Booked sales | orders.order_total | orders.placed_at | Demand view; before delivery and returns. |
| Orders | count of orders with status completed | orders.completed_at | Pending while inside the 7-day window. |
| AOV | net product sales / completed orders | order_items, orders | Also report with shipping. |
| Gross margin | line_net_total minus quantity x unit_cost | order_items.unit_cost | Cost is the snapshot at sale. Restocked returns reverse cost. |
| Return rate | returned quantity / delivered quantity | returns, order_items, orders.delivered_at | By category and product. |
| Conversion rate | purchasing sessions / eligible sessions | fact_sessions (events, orders) | Eligible = non-bot sessions with at least one view_item event. |
| Cart abandonment rate | carts with no begin_checkout within 24h of last activity / eligible carts | carts.updated_at, events (begin_checkout) | Only carts older than the window. |
| Checkout abandonment rate | checkouts not completed / checkouts started | checkout_sessions.status, current_step | Report last step reached. |
| Sign-in prompt drop-off | guest sessions with signin_prompted and no sign_up or login afterward / guest sessions with signin_prompted | events |  |
| Cart recovery rate | abandoned carts later purchased within the window / abandoned carts | carts, orders | 7-day window to start. |
| Repeat purchase rate | customers with 2+ completed orders / customers with 1+ | orders | Add a cohort view. |
| Wishlist-to-purchase rate | wishlisted products later bought by the same customer / wishlisted products | wishlist_items, order_items | Window to be chosen. |
| Full-set share | orders containing all pieces of a set / orders containing any piece of it | order_items.bundle_id, bundle_items | New with sets. |

## Event catalog

| event_name | standard_or_custom | fired_when | key_parameters | replaces_blueprint_name |
|---|---|---|---|---|
| page_view | GA4 automatic (reserved name) | Any page loads | page_location, page_referrer | page_view |
| view_item_list | GA4 recommended | A category, collection, set, or search results list is shown | item_list_id, item_list_name, items | product_list_viewed |
| select_item | GA4 recommended | A product is clicked from a list | item_list_id, item_list_name, items | (new) |
| view_item | GA4 recommended | A product detail page loads | currency, value, items | product_viewed |
| search | GA4 recommended | A search is submitted | search_term (required) | search_performed |
| filter_applied | Custom (no GA4 equivalent) | A catalog filter changes | filter_name, filter_value | filter_applied |
| select_content | GA4 recommended | Reviews, shipping information, or the return policy is opened | content_type (product_reviews, shipping_information, return_policy), content_id (must contain a non-numeric character) | review_opened, shipping_info_viewed, return_policy_viewed |
| add_to_wishlist | GA4 recommended | A product is added to the wishlist | currency, value, items | wishlist_added |
| remove_from_wishlist | Custom (no GA4 equivalent) | A product is removed from the wishlist | items | wishlist_removed |
| add_to_cart | GA4 recommended | An item is added to the cart | currency, value, items | add_to_cart |
| remove_from_cart | GA4 recommended | An item is removed from the cart | currency, value, items | remove_from_cart |
| view_cart | GA4 recommended | The cart page opens | currency, value, items | cart_viewed |
| view_promotion | GA4 recommended | A carousel slide or promo banner is shown | promotion_id, promotion_name, creative_name, creative_slot (placement), items (optional) | banner_viewed |
| select_promotion | GA4 recommended | A banner or slide is clicked | promotion_id, promotion_name, creative_name, creative_slot, items (optional) | banner_clicked |
| checkout_intent | Custom (no GA4 equivalent) | Someone clicks Checkout in the cart | cart_id, cart_value, is_guest | checkout_intent |
| signin_prompted | Custom (no GA4 equivalent) | A guest is sent to register or log in | cart_id, cart_value | signin_prompted |
| sign_up | GA4 recommended | An account is created | method | account_created |
| login | GA4 recommended | A customer logs in | method | login |
| begin_checkout | GA4 recommended | Checkout begins (signed in) | currency, value, coupon, items | checkout_started |
| add_shipping_info | GA4 recommended | The shipping step is submitted | currency, value, shipping_tier, coupon, items | shipping_info_entered |
| add_payment_info | GA4 recommended | The payment step is submitted | currency, value, payment_type, coupon, items. Failed attempts are recorded in payments, not as an event | payment_attempted |
| purchase | GA4 recommended | An order is confirmed | transaction_id (= orders.order_id), currency, value, tax, shipping, coupon, items | purchase_completed |
| refund | GA4 recommended | A refund is issued (recorded server-side) | transaction_id, currency, value, items | (new) |
| Notes |  |  |  |  |
| value = sum of (price x quantity) for all items, excluding shipping and tax. currency is PHP (ISO 4217). Both follow GA4's definitions. |  |  |  |  |
| promo_applied was dropped: GA4 records discounts through the coupon parameter and the item-level discount parameter. |  |  |  |  |
| Custom events: no GA4 standard exists. Each follows GA4's naming rules (starts with a letter, letters, numbers, and underscores only, 40 characters or fewer, no reserved names). |  |  |  |  |
| Funnel stages: view_item, add_to_cart, begin_checkout, purchase. Sub-steps: add_shipping_info, add_payment_info. Guest gate: checkout_intent, signin_prompted. |  |  |  |  |

## GA4 item mapping

| ga4_item_parameter | vill_wick_source | notes |
|---|---|---|
| item_id | product_variants.sku | Required (item_id or item_name). |
| item_name | products.name | Required (item_id or item_name). |
| item_brand | Vill-Wick | Constant brand name. |
| item_category | categories.name | First category level. |
| item_category2 | collections.name | Second level, used for the collection. |
| item_variant | product_variants.size_label |  |
| price | discounted unit price | Per GA4: when a discount applies, price is the discounted unit price. |
| discount | unit discount | Unit monetary discount. |
| quantity | quantity | Defaults to 1 if not set. |
| coupon | promotions.name | Promotion applied, if any. |
| index | position in the list | Where the item appeared in the list. |
| item_list_id / item_list_name | list shown (category, collection, set, search) | Use a set's bundle name as item_list_name on set pages. |
| bundle_id (custom item parameter) | bundles.bundle_id | No GA4 equivalent. GA4 allows up to 27 custom item parameters. |
