# Vill-Wick Simulator Specification

*Version 0.3 · Draft for review before any code · Companion to the Maison Vill-Wick Project Blueprint (v0.6) and the data dictionary*

Items marked **(proposed)** are suggestions to confirm. Assumption IDs A1 to A14 refer to the blueprint's assumptions register. New ones are listed in Section 14.

## 1. Purpose

The simulator generates 24 months of believable Maison Vill-Wick history: customers, sessions, events, carts, checkouts, orders, deliveries, returns, wishlists, reviews, price changes, and banner views. The data fills the tables in the data dictionary, tagged `data_origin = 'synthetic'`, so the analytics layer and dashboards have something real to analyze.

This is the foundation of the project's credibility. Its job is to produce data with a coherent business story and known, planted patterns, not random numbers.

## 2. Principles

- **Reproducible.** One seed and one configuration file produce identical output.
- **Assumptions are explicit.** Every tunable number lives in one configuration file and maps to an ID in the assumptions register.
- **Consistent by construction.** Timestamps, keys, prices, and totals agree across tables (Section 11 tests this).
- **Planted patterns are documented but hidden.** Effects are written to a ground-truth file that stays unopened until the analysis is written.
- **No real people.** Names come from a fake-data library, emails use reserved example domains (example.com), and nothing is scraped.
- **Permissive references only.** Outside data informs shapes and ratios, following the license policy in the blueprint.

## 3. Inputs

| Input | Source | Notes |
| --- | --- | --- |
| Catalog | villwick\_catalog\_design.xlsx (40 products, 117 variants, 4 sets) | Exported to seed files |
| Metal prices | Simulated monthly series for gold, silver, platinum and USD to PHP (seeded in migration 0008) | No external source, so no license applies |
| Promotion calendar | Section 7 | Planned in advance, not random |
| Assumptions | assumptions.yaml | Holds A1 to A24 |
| Seasonality shape | U.S. Census jewelry-store monthly sales, adjusted | Terms to confirm on census.gov |
| Repeat timing | UCI Online Retail (CC BY 4.0) | Shape only, not levels |
| Window | 24 months ending the last full month before generation | Nov 2024 to Oct 2026 if run now |

## 4. Time and demand model

Daily sessions = base level × trend × seasonality × weekday factor × payday factor × promotion factor × random noise.

**Basis:** this is a multiplicative decomposition, y_t = S_t × T_t × R_t (seasonal × trend-cycle × remainder), the standard form when seasonal swings grow with the level of the series (Hyndman and Athanasopoulos, [Forecasting: Principles and Practice, section 6.1](https://otexts.com/fpp2/components.html)). Mapping: T_t = base level × trend; S_t = seasonality × weekday factor × payday factor; R_t = random noise. The promotion factor is an added multiplier for known campaigns. It is a design choice and is not part of the textbook form.

- **Base level:** about 137 sessions a day (100,000 sessions over 730 days) (proposed).
- **Trend:** traffic grows steadily across the window (A15).
- **Seasonality (A6):** demand peaks around Valentine's, Mother's Day, and the Christmas season, which in the Philippines often starts early. Half the seasonal effect acts on traffic and half on conversion (proposed).
- **Weekday and payday (A16):** mild weekend and evening effects, plus bumps around mid-month and end-of-month paydays, a common Philippine pay schedule (assumption to test).
- **Promotion factor:** lifts traffic and conversion for targeted categories during a campaign, with a smaller dip afterward (pull-forward).
- **Noise:** day-to-day randomness so the series is not a smooth curve.

**Seasonality adaptation and limits (decided)**

The monthly shape comes from U.S. jewelry-store sales, which include physical stores, so it is a starting shape and not a Philippine measurement.

- **Adaptation (proposed):** keep the Valentine's, Mother's Day, and year-end peaks; start the Christmas build-up earlier, from about September; add the payday bumps (A16); and soften the January and summer dips.
- **Limits:** the store mix and gifting culture differ, local events such as graduation season are not modeled, and the size of each peak is an assumption.
- **Sensitivity:** key findings are re-run with the seasonal amplitude at 50%, 100%, and 150% of the baseline.
- **Terms:** confirm the Census Bureau's terms before using its data, and use only the derived monthly shape.

## 5. Visitors, sessions, and customers

- **Visitors:** each has an `anonymous_id`. A share of sessions are returning visitors who reuse it (A19).
- **Session attributes:** device (A17), traffic source (A18), landing page, new or returning visitor, and hour of day.
- **Customers:** a visitor becomes a customer when they register, usually at the sign-in prompt (`sign_up`), and their earlier anonymous sessions are linked to them. Target: about 3,000 customers, of whom about 1,200 buy at least once (proposed).
- **Hidden shopper types:** each simulated visitor has an intent type that drives behavior but is not stored in the app tables: browser, self-purchaser, gift or occasion shopper, set shopper (A19). Types are recorded only in the ground-truth file.
- **Identity details:** fake names, example.com emails, Philippine regions weighted toward NCR and the large urban regions (A22), and made-up addresses.

## 6. Behavior model

Each session follows a path through the events in the blueprint's event plan (GA4 standard names):

`page_view` → `view_item_list` → `select_item` → `view_item` → optionally `select_content`, `add_to_wishlist`, `search`, `filter_applied` → `add_to_cart` → `view_cart` → `checkout_intent` → for guests `signin_prompted` → `sign_up` or `login` → `begin_checkout` → `add_shipping_info` → `add_payment_info` → `purchase`

Banner impressions (`view_promotion`) and clicks (`select_promotion`) occur at the start of sessions that land on pages with banners.

**Funnel decomposition (proposed starting values; ranges are in the assumptions register)**

| Step | Starting rate | Assumption |
| --- | --- | --- |
| Sessions with a product view | 55% | A1 |
| Product-viewing sessions that add to cart | 10% (8% to 12%) | A2 |
| Carts reaching checkout intent | 70% | Part of A3 |
| Guests who pass the sign-in prompt | 60% | A5 |
| Carts reaching `begin_checkout` overall | About 50% (customers pass automatically, guests at 60%) | A3 |
| Shipping step passed | 85% | Part of A4 |
| Payment step passed | 85% | Part of A4 |
| Final confirmation passed | 76% | Part of A4 |
| Checkouts completing | About 55% | A4 |

At 100,000 sessions this gives about 55,000 product-viewing sessions, 5,500 carts, 2,750 checkouts, and 1,500 orders (about 1.5% conversion).

**Modifiers (proposed):** mobile converts lower and drops more at the sign-in prompt; returning visitors convert higher; higher cart value lowers completion and raises `select_content` use; rings drop more at the shipping step; promotions lift add-to-cart; set pages raise the chance of adding all three pieces; heavily wishlisted products convert poorly.

**Timing:** gaps between events follow skewed (log-normal) distributions in seconds. A session ends after 30 minutes of inactivity. Guest carts persist with the `anonymous_id`, so a visitor can return days later and buy, which creates cart recovery.

## 7. Pricing, promotions, and sets

**Metal costs and repricing.** Each variant's unit cost is metal weight × that month's simulated metal price (PHP per gram, from metal\_prices) plus stone and labor. List prices change quarterly (January, April, July, October). Each repricing passes a share (A8, 70% to 100%) of the metal cost change since the last repricing into list prices, in proportion to the metal's share of the product's cost. Each change is recorded in `price_changes`. Before an announced increase, demand rises slightly, and after it, demand dips (A20).

**Promotion calendar (proposed).** It is designed so promotions and seasonality can be told apart: some seasonal events run without a discount in year 1 and with one in year 2, and some discounts apply to only some categories.

| Campaign | Dates | Scope | Discount |
| --- | --- | --- | --- |
| Holiday Collection | Nov 15 to Dec 24, 2024 | Holiday pieces | 10% |
| Valentine's Collection | Feb 1 to 14, 2025 | Valentine's pieces | None (launch only) |
| Mother's Day Collection | May 1 to 11, 2025 | Mother's Day pieces | None (launch only) |
| Midyear Sale | Not held in year 1 | None | None |
| Holiday Collection | Nov 15 to Dec 24, 2025 | Holiday pieces and all necklaces | 15% |
| Valentine's Collection | Feb 1 to 14, 2026 | Valentine's pieces and all rings | 10% |
| Mother's Day Collection | May 1 to 10, 2026 | Mother's Day pieces | 10% |
| Midyear Sale | Jun 1 to 30, 2026 | Earrings and bracelets only | 15% |

This also fits the metal story: in year 1 costs climb steeply, so discounts are scarce, while in year 2 margin has been rebuilt and shoppers face higher prices.

**Sets.** The four sets get the automatic 10% set discount (A13) when all three pieces are in the cart. Set shoppers add pieces from a set page, partly all at once and partly over several visits (A14).

**Banners.** Hero carousel slides and promo slots follow the promotion calendar.

## 8. Orders, delivery, and returns

- **Order creation:** a completed checkout creates the order, its lines (with price, cost, discount, and set-discount snapshots), a payment record, and status history.
- **Payment:** a mix of card, e-wallet, and cash on delivery, all simulated, with a failure rate (A21).
- **Lifecycle:** placed → paid → shipped (1 to 3 days) → delivered (2 to 7 days, faster in Metro Manila) (A12) → completed at delivered\_at + 7 days if no return was requested (see the blueprint's return window rules).
- **Returns:** requested before the window closes at delivered\_at + 7 days (exactly 7 × 24 hours), at a higher rate for rings because of sizing (A10). A request pauses completion until it is resolved: fully approved returns end as refunded, and rejected or partly approved ones end as completed at the resolution time. No requests are accepted after the window in version 1. Restocked returns reverse cost of goods.
- **Cancellations:** a small share before shipment (A21).
- **End of window:** orders delivered less than 7 days before the end stay pending, and orders not yet shipped keep their earlier status. This matches how real dashboards behave.
- **Fraud flags:** rule-based (high value, new account, mismatched addresses), producing a small flagged share.
- **Inventory:** not simulated in version 1, so there are no stockouts. Questions about stockout losses, inventory turnover, and supply cannot be answered in version 1. Revisit in Phase 2.
- **Reviews and wishlists:** a share of buyers leave reviews (A23), and wishlist adds concentrate on a few planted products.

**Consistency rules:** session start ≤ its events ≤ session end; cart created ≤ checkout ≤ order placed ≤ shipped ≤ delivered ≤ completed; every foreign key exists; order totals equal the sum of their lines plus shipping and tax minus discounts.

## 9. Planted patterns and the ground-truth file

| ID | Pattern | Assumption |
| --- | --- | --- |
| P1 | Seasonal demand peaks (Feb, May, Nov to Dec) | A6 |
| P2 | Mobile converts lower than desktop and drops more at the sign-in prompt | A5, A17 |
| P3 | Rings have high abandonment at the shipping step | A4 |
| P4 | A few products are wishlisted heavily but rarely bought | A9 |
| P5 | Rings are returned more often (sizing) | A10 |
| P6 | Discounts lift units but cut margin, with a post-promotion dip | A9 |
| P7 | The no-discount seasonal events in year 1 still show lifts, separating seasonality from discounts | A6, A9 |
| P8 | Margin is squeezed between repricings in year 1 and recovers in year 2 | A7, A8 |
| P9 | Demand bump before announced price increases and a dip after | A20 |
| P10 | Sets: some buyers buy the full set, some complete it over several visits | A13, A14 |
| P11 | Repeat purchases are low and cluster around occasions | A11 |
| P12 | Payday bumps in mid-month and end-of-month | A16 |
| P13 | Two decoys: patterns produced by chance or a confounder, not a real effect | A9, A15 |
| P14 | Two weak effects close to the noise level | A9 |

At generation the simulator writes `ground_truth.json` (seed, every parameter used, planted effect sizes, shopper types, run date, code version). The file stays in the repository but is not opened until the findings are written. The analysis then reports whether its methods recovered each planted pattern.

### Making the data non-trivial (required)

The data must not be so clean that the analysis becomes trivial.

- **Random variation:** every effect size is drawn with randomness, so no effect is identical across months or segments.
- **Overlap:** effects stack (for example a promotion in a payday week of a peak month), so no cause can be read off directly.
- **Segment-specific effects:** some effects hold for only some devices or regions, and two planted effects are weak, close to the noise level (P14).
- **Decoys:** two patterns look meaningful but come from chance or from a confounder. The ground-truth file lists them (P13).
- **Data quality problems to clean (A24):** about 2% bot or internal-test sessions, a small share of duplicate or out-of-order events, and occasional missing values in optional fields (proposed values). Visits with no usable source are not an error: they carry the valid traffic source (not set), about 2% of sessions (A18).
- **Acceptance test:** a simple month-by-month comparison must not recover every planted pattern at full strength. Some require controlling for season, device, or promotion.

## 10. Outputs and loading

1. The simulator writes one file per table (CSV or Parquet) to a local, git-ignored folder. Output is reproducible from the seed, so the data files are not committed.
2. A validation step (Section 11) runs on the files before anything is loaded.
3. A loader bulk-inserts into Supabase in dependency order: categories, collections, products, product\_variants, bundles, bundle\_items, promotions, promotion\_targets, banners, metal\_prices, price\_changes, customers, customer\_addresses, consent\_log, sessions, carts, cart\_items, checkout\_sessions, orders, order\_items, order\_status\_history, payments, returns, wishlist\_items, reviews, events.
4. Reruns delete only rows tagged `synthetic`, so live data from real sign-ups is never touched.

**Schema decision (decided):** the data dictionary links `customers.customer_id` to the Supabase Auth user. Loading 3,000 synthetic customers into Auth would fill it with fake login accounts that mix with the accounts of real sign-ups. Decision: `customer_id` becomes its own uuid, plus a nullable, unique `auth_user_id` that links to Auth for real sign-ups and three demo accounts (customers 1 to 3) only. Synthetic customers have no Auth user, and security rules use `auth_user_id`.

## 11. Validation (acceptance tests)

- **Integrity:** no orphan keys, no negative prices or quantities, and order totals reconcile with their lines.
- **Time order:** all lifecycle timestamps are in order and within the window.
- **Funnel:** stage rates fall inside the assumption ranges (A1 to A5).
- **Shape:** monthly order counts correlate with the target seasonality shape.
- **Planted patterns:** each effect from Section 9 is present in the generated data at about its configured size.
- **Privacy:** no real-looking emails or names, and every email uses a reserved example domain.
- **Determinism:** the same seed and configuration give an identical output hash.
- **Volumes:** row counts are within 20% of the data dictionary estimates.

## 12. Size and egress plan

- **Before the full load:** generate and load a 5% sample, measure each table's size including indexes, then extrapolate to full volume.
- **Target:** at most 400 MB, which is 80% of the free plan's 500 MB, leaving room for live data from real sign-ups.
- **Levers if too big:** fewer sessions (60,000 to 80,000), drop non-essential indexes, shrink the `properties` JSON, and omit `page_view` events from synthetic data.
- **Egress (5 GB a month on the free plan):** Power BI reads only the small analytics views and refreshes manually, and product images are served from the frontend's static files, not Supabase storage.

## 13. Code layout (design only)

- A `simulator/` folder with configuration (assumptions.yaml), a catalog loader, a calendar and demand model, a session and event builder, an order builder, a writer, a validator, a loader, and a command-line entry point.
- Python with NumPy for batch random draws, the standard csv module for files, and psycopg for loading, a fake-data library for names (using its Philippine locale if the installed version has one), and a test runner for the validation tests.
- One random generator seeded from the configuration, with separate streams per component so changing one assumption does not reshuffle everything else.

## 14. New assumptions to add to the register (proposed)

| ID | Assumption | Starting value |
| --- | --- | --- |
| A15 | Traffic growth across the window | Steady growth, set in M4 |
| A16 | Weekday and payday pattern | Mild weekend effect; paydays on the 15th and 30th |
| A17 | Device mix | Mobile majority, for example 60% mobile, 35% desktop, 5% tablet |
| A18 | Traffic source mix | For example 29% direct, 34% organic, 20% social, 10% referral, 5% paid, 2% (not set) |
| A19 | Shopper types and returning visitors | Set in M4 |
| A20 | Price-change demand response | Small bump before, dip after |
| A21 | Payment failure and cancellation rates | Small, set in M4 |
| A22 | Customer region mix | Weighted toward NCR and large urban regions |
| A23 | Share of buyers who leave reviews | Small, set in M4 |
| A24 | Bot or test sessions, duplicate events, missing fields | About 2%, under 1%, under 1% (proposed) |

## 15. M4 checklist

- [ ] Approve this specification
- [ ] Customer and Auth link decided (Section 10); create the three demo accounts
- [ ] Write `assumptions.yaml` with A1 to A24
- [ ] Check the catalog and metal price seeds (migrations 0007 and 0008) against the loaders
- [ ] Build the demand model and promotion calendar
- [ ] Build the session and event sequencer
- [ ] Build the order, delivery, and return generator (exact return-window rules)
- [ ] Add the realism rules (noise, overlap, decoys, bots and duplicates), build the validator, and run it
- [ ] Run the 5% sample and the size test
- [ ] Generate the full dataset and write `ground_truth.json`
- [ ] Load into Supabase and re-run the checks on the loaded data

## 16. Open decisions

1. The customer and Auth link (Section 10; decided: nullable `auth_user_id`).
2. Whether to omit `page_view` events from the synthetic data.
3. Whether to simulate inventory and stockouts later.
4. Final volume, after the size test.
5. The starting values for A15 to A23.
