# Analytics views

The `analytics` schema is the only layer the dashboards read. It holds plain SQL views over the `app` schema, arranged as a star schema: dimensions describe things (days, products, customers), facts record events (order lines, sessions, carts). No data is stored twice, and no view contains personal data.

This page is for anyone building a dashboard or checking a number. It covers what each view holds, which view answers which metric, the rules behind the numbers, and the known limits.

## Apply the views

The views are migrations 0010 and 0011 in `supabase/migrations`. Run them in order in the Supabase SQL editor, after migrations 0001 to 0009. Both files can be run again safely.

1. `0010_analytics_dimensions.sql`: the date helper, `data_window`, and the dimension views.
2. `0011_analytics_facts.sql`: the fact views. It also removes access for the anonymous and signed-in roles until M6 grants it.

Then run `supabase/tests/analytics_checks.sql`. Each row is one check, and `failing_rows` must be 0 on every row.

## Rules that apply to every view

- **Local days.** Dates are Philippine local days (UTC+8). Timestamps stay in UTC. `analytics.ph_date(timestamptz)` converts one to the other.
- **Revenue dating.** Net product sales, refunds and returns are dated by the delivery date. Booked sales are dated by the order date.
- **Recognition.** An order counts toward net product sales only when its 7-day return window has closed: status `completed`, or `refunded` after a fully approved return. Orders in transit, inside the window, or cancelled carry no net sales.
- **Money.** All amounts are PHP. Shipping and tax are separate columns and are never part of net product sales or average order value.
- **Data origin.** Every fact has `data_origin` (`synthetic` or `live`, where `live` is a real sign-up) where the source has it. Filter on it so simulated results are never presented as real behavior.

## Views

| View | One row per | Use it for |
| --- | --- | --- |
| `dim_date` | local day | Calendar, promotion days, repricing days, history year |
| `dim_product` | product | Category, collection, metal, stone, price tier, set membership |
| `dim_bundle` | matching set | Set name, discount, ring, pendant and earrings products |
| `dim_promotion` | campaign | Discount, dates, scope (sitewide, category, product) |
| `dim_channel` | device and traffic source | Segmenting by device and source (`channel_key`) |
| `dim_customer` | customer | Signup month, source, region, order count, segment |
| `dim_metal_price` | month and metal | Metal price in PHP per gram, monthly change, index |
| `data_window` | (one row) | First and last day of the data, and the instant it ends |
| `fact_order_items` | order line | Sales, discounts, cost, margin, refunds, returns |
| `fact_orders` | order | Orders, AOV, shipping, tax, delivery times, repeat purchases |
| `fact_sessions` | session | Funnel stages, conversion, sign-in prompt drop-off, bot flag |
| `fact_carts` | cart | Cart value, abandonment, recovery |
| `fact_checkouts` | checkout attempt | Last step reached, outcome, failed payments |
| `fact_wishlist` | wishlist save | Whether and how fast a saved product was bought |
| `fact_price_changes` | variant price change | Repricing size and the metal price behind it |
| `fact_banner_events` | day and promotion | Banner impressions and clicks |

Dimension keys: `date_key` in `dim_date` matches the date columns of the facts (`placed_date`, `delivered_date`, `started_date`). `channel_key` is `device / traffic source`, for example `mobile / paid`.

## Metric to view

| Metric (blueprint section 9) | View and columns |
| --- | --- |
| Net product sales | `fact_order_items.net_sales`, by `delivered_date` |
| Booked sales | `fact_order_items.booked_sales`, by `placed_date` |
| Shipping revenue, tax collected | `fact_orders.shipping_revenue`, `tax_collected` (completed orders, by `delivered_date`) |
| Orders | `fact_orders` where `is_completed` |
| AOV | `sum(net_product_sales)` divided by the count of completed orders, from `fact_orders` |
| Gross margin | `fact_order_items.gross_margin`; amount and `gross_margin / net_sales` |
| Return rate | `sum(refunded_qty)` divided by `sum(delivered_qty)` in `fact_order_items`, by `delivered_date` |
| Conversion rate | purchasing sessions divided by sessions where `viewed_product` and not `is_bot_suspect`, from `fact_sessions` |
| Cart abandonment rate | `fact_carts`: count of `abandoned_24h` divided by count of `is_decided` |
| Checkout abandonment rate | `fact_checkouts`: `outcome = 'abandoned'` divided by all checkouts; report `abandoned_at_step` |
| Sign-in prompt drop-off | `fact_sessions`: `signin_prompt_dropped` divided by `checkout_signin_prompted` |
| Cart recovery rate | `fact_carts`: `recovered_7d` divided by `abandoned_24h` |
| Repeat purchase rate | `dim_customer`: repeat buyers divided by customers with at least one order |
| Wishlist-to-purchase rate | `fact_wishlist`: `purchased_90d` divided by saves, where `is_decided_90d` |

## Definitions chosen in M5

- **Cost of goods sold.** `quantity x unit_cost` from the sale-time snapshot. A restocked, refunded return puts its cost back; a refunded return that was not restocked does not.
- **Refunds.** A return with no `refund_amount` was rejected and has no effect on sales. `return_requested_qty` counts requests, `refunded_qty` counts approved returns.
- **Cart abandonment.** A cart is abandoned when no checkout began within 24 hours of its last activity. A cart is judged only when those 24 hours fit inside the data (`is_decided`).
- **Cart recovery.** An abandoned cart is recovered when its customer places an order within 7 days after the last cart activity.
- **Sign-in prompt.** A prompt for checkout is a `signin_prompted` event without the reason `wishlist`. A prompt dropped when no sign-up or login came at or after it.
- **Purchasing session.** `fact_sessions.purchased` is true when the session has a `purchase` event, including orders cancelled later.
- **Customer segments.** `registered, no purchase`, `one-time buyer` and `repeat buyer`, counting orders that are not cancelled.
- **Bot or internal-test sessions.** The app tables carry no bot tag. `is_bot_suspect` marks a session with at least 15 events, an average gap of 3 seconds or less, and no add-to-cart. On the baseline data the rule finds every injected bot session and no others. A real site needs the thresholds checked again against its own traffic.

## Known limits

- **Cart recovery is zero.** The simulator does not plant shoppers who return later and buy an abandoned cart, so `recovered_7d` is false everywhere. The view is ready for live data.
- **Banner events have no placement.** Events carry the promotion ID only. `fact_banner_events` cannot separate the carousel from the promo slot or count the evergreen slides.
- **Some event properties are blank on purpose.** About 0.5% of events have no properties, so a few prompts and banner views lose their reason or promotion ID. The effect is small and is stated here instead of corrected.
- **Orders near the end are pending.** Orders delivered in the last 7 days and orders still in transit show `revenue_state = 'pending'` and carry no net sales.
- **Views run with owner rights.** They ignore row level security on the `app` tables, so they stay closed to the browser. The dashboards reach them through the functions below.

## Dashboard functions

Migration 0020 adds the functions the admin Analytics page calls. They run with the owner's rights, check that the caller is an active Super Admin or Data Scientist, and return totals as JSON. No row-level data or personal data leaves the database.

| Function | Tab | Views read |
| --- | --- | --- |
| `app.analytics_summary` | Summary | `fact_order_items`, `fact_orders`, `session_funnel`, `cart_outcomes`, `dim_product`, `dim_promotion` |
| `app.analytics_sales` | Sales | `fact_order_items`, `fact_orders`, `dim_product`, `dim_promotion` |
| `app.analytics_products` | Products | `product_activity`, `session_funnel`, `fact_order_items`, `dim_product`, `fact_wishlist`, `dim_customer` |
| `app.analytics_funnel` | Funnel and carts | `session_funnel`, `cart_outcomes`, `fact_checkouts` |
| `app.analytics_pricing` | Pricing | `fact_order_items`, `fact_price_changes`, `dim_product`, `dim_date`, `dim_metal_price` |

- **Speed.** Counting the funnel from `fact_sessions` reads every row of `app.events` (about 700,000 on the baseline data) and took about 6 seconds on Supabase, past the 8-second limit for requests from the site. Migration 0021 adds `analytics.session_activity`, a table with one row per session (event count, first and last event, the four funnel flags and the bot rule), kept current by statement triggers on `app.events`, and two lean views: `session_funnel` (sessions with those flags) and `cart_outcomes` (the cart abandonment columns of `fact_carts`). They give the same numbers as `fact_sessions` and `fact_carts`; all 92 filter combinations were compared on the baseline data. On a local database, each tab answers in under a second: Summary about 0.7 seconds, Funnel and carts and Sales about 0.5, Pricing about 0.2 for six months and 0.6 for all months, and Products about 0.2. Reloading the simulation takes about 4 seconds longer because of the triggers.
- **More summary data (migration 0022).** `session_activity` also keeps the checkout sign-in prompt flags, with the same rule as `fact_sessions`. `product_activity` keeps one row per session and product viewed or added to cart, so product views do not read `app.events` either. `cart_outcomes` gains the cart value, its band and the days to the customer's next order within 7 days. The sign-in prompt counts every session prompted at checkout; only guests see the prompt.
- **Pricing windows.** Units before and after a repricing day count order lines by order date (cancelled orders left out) for the repriced products, over 30 days each side, or fewer where the data ends. Promotion days inside each window are reported with the result, because promotions and the December holidays can move units on their own.
- **Period.** The chosen number of calendar months ends with the month of the last session in the chosen data (`synthetic`, `live` or both), so simulated and real data each get their own window. A comparison period that falls before the first session is left out, and one that is only partly covered is flagged.
- **Filters.** Device and channel split `channel_key` (`device / source`) on the order and cart facts and use `device_type` and `traffic_source` on `fact_sessions`.
- **Metric rules** are the ones in "Metric to view": revenue is `net_sales` with `revenue_state = 'recognized'`, orders are `is_completed`, conversion uses non-bot sessions that viewed a product, cart abandonment uses decided carts, and the return rate is `refunded_qty / delivered_qty`.

## Tests

- `supabase/tests/analytics_checks.sql` runs 56 checks in five groups: keys, values, lifecycle, reconciliation and privacy. All pass on the baseline data.
- `simulator/tests/test_analytics_views.py` loads a small simulation into a scratch database and compares each view with the simulator's own records: order counts, net sales, cost, margin, shipping, tax, funnel stages, cart abandonment, segments and the bot rule. It runs only when `TEST_DATABASE_URL` is set.
- The dashboard functions were checked on the baseline data against sums taken straight from the `app` tables: revenue and completed orders for the chosen and comparison months, with and without a device filter, and for all months. Monthly revenue, orders by device and revenue by category add up to the totals, and the revenue components reconcile (gross sales less discounts and refunds equals net product revenue). The later tabs agree with them: product revenue and units, price tier revenue and monthly margin add up to the Sales totals, and the funnel splits by device, source and cart value add up to the Funnel totals. The sign-in flags, product views and cart columns match `fact_sessions`, `app.events` and `fact_carts` row for row.
