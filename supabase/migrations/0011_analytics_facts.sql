-- 0011_analytics_facts.sql
-- M5, part 2: the fact views of the star schema.
--
-- Conventions (see 0010 for the shared rules):
--   * Dates are Philippine local days. Revenue, refunds and returns are dated by the
--     delivery date (blueprint section 9). Booked sales are dated by the order date.
--   * Money is PHP. Tax and shipping are kept out of net product sales.
--   * An order counts toward revenue only when its return window has closed
--     (status completed, or refunded after a fully approved return).
--     Orders still in transit or inside the window are "pending".
--   * Bots and internal tests are not tagged in the app schema, on purpose.
--     fact_sessions flags them with a rule (many events, very fast, no cart).

-- ---------------------------------------------------------------------------
-- fact_order_items: one row per order line
-- ---------------------------------------------------------------------------
create or replace view analytics.fact_order_items as
with ret as (
  select
    r.order_item_id,
    sum(r.quantity)::int                                              as return_requested_qty,
    coalesce(sum(r.quantity) filter (where r.refund_amount is not null), 0)::int as refunded_qty,
    coalesce(sum(r.refund_amount), 0)                                 as refund_amount,
    coalesce(sum(r.quantity) filter (where r.refund_amount is not null and r.restocked), 0)::int as restocked_qty,
    min(r.reason_code)                                                as return_reason,
    min(analytics.ph_date(r.requested_at))                            as return_requested_date
  from app.returns r
  group by r.order_item_id
)
select
  oi.order_item_id,
  oi.order_id,
  o.customer_id,
  o.session_id,
  oi.product_id,
  oi.variant_id,
  pv.size_label,
  oi.promotion_id,
  oi.bundle_id,
  s.device_type || ' / ' || s.traffic_source                          as channel_key,
  o.shipping_region,
  o.payment_method,
  o.data_origin,
  analytics.ph_date(o.placed_at)                                      as placed_date,
  analytics.ph_date(o.delivered_at)                                   as delivered_date,
  analytics.ph_date(o.completed_at)                                   as completed_date,
  o.order_status,
  case
    when o.order_status in ('completed', 'refunded') then 'recognized'
    when o.order_status = 'cancelled'                 then 'cancelled'
    else 'pending'
  end                                                                 as revenue_state,
  oi.quantity,
  oi.unit_list_price,
  oi.unit_discount,
  oi.unit_net_price,
  oi.unit_cost,
  oi.quantity * oi.unit_list_price                                    as gross_sales,
  oi.quantity * oi.unit_discount                                      as promotion_discount,
  oi.bundle_discount                                                  as set_discount,
  oi.line_net_total                                                   as net_before_returns,
  oi.quantity * oi.unit_cost                                          as cost_before_returns,
  -- booked sales: demand view, by order date, before delivery and returns
  case when o.order_status <> 'cancelled' then oi.line_net_total else 0 end as booked_sales,
  coalesce(ret.return_requested_qty, 0)                               as return_requested_qty,
  coalesce(ret.refunded_qty, 0)                                       as refunded_qty,
  coalesce(ret.refund_amount, 0)                                      as refund_amount,
  coalesce(ret.restocked_qty, 0)                                      as restocked_qty,
  ret.return_reason,
  ret.return_requested_date,
  -- net product sales: recognized orders only, refunded items taken out
  case when o.order_status in ('completed', 'refunded')
       then oi.line_net_total - coalesce(ret.refund_amount, 0) else 0 end as net_sales,
  -- cost of goods sold: restocked returns put their cost back
  case when o.order_status in ('completed', 'refunded')
       then oi.quantity * oi.unit_cost - coalesce(ret.restocked_qty, 0) * oi.unit_cost else 0 end as cogs,
  case when o.order_status in ('completed', 'refunded')
       then (oi.line_net_total - coalesce(ret.refund_amount, 0))
            - (oi.quantity * oi.unit_cost - coalesce(ret.restocked_qty, 0) * oi.unit_cost)
       else 0 end                                                     as gross_margin,
  -- items delivered and items refunded count toward the return rate
  case when o.delivered_at is not null and o.order_status <> 'cancelled' then oi.quantity else 0 end as delivered_qty
from app.order_items oi
join app.orders o            on o.order_id = oi.order_id
join app.product_variants pv on pv.variant_id = oi.variant_id
join app.sessions s          on s.session_id = o.session_id
left join ret                on ret.order_item_id = oi.order_item_id;

comment on view analytics.fact_order_items is
  'One row per order line. net_sales, cogs and gross_margin count recognized orders only and are dated by delivered_date. booked_sales is dated by placed_date. Join dim_product, dim_promotion, dim_bundle, dim_date, dim_channel, dim_customer.';

-- ---------------------------------------------------------------------------
-- fact_orders: one row per order
-- ---------------------------------------------------------------------------
create or replace view analytics.fact_orders as
with lines as (
  select
    order_id,
    count(*)::int                         as line_count,
    sum(quantity)::int                    as units,
    sum(net_sales)                        as net_product_sales,
    sum(cogs)                             as cogs,
    sum(gross_margin)                     as gross_margin,
    sum(refund_amount)                    as refund_amount,
    sum(refunded_qty)::int                as refunded_units,
    bool_or(bundle_id is not null)        as has_set_discount,
    bool_or(promotion_id is not null)     as has_promotion,
    count(distinct bundle_id)::int        as sets_in_order
  from analytics.fact_order_items
  group by order_id
),
numbered as (
  select
    order_id,
    row_number() over (partition by customer_id order by placed_at, order_id) as order_number
  from app.orders
  where order_status <> 'cancelled'
)
select
  o.order_id,
  o.customer_id,
  o.session_id,
  o.cart_id,
  o.checkout_id,
  s.device_type || ' / ' || s.traffic_source                          as channel_key,
  o.shipping_region,
  o.payment_method,
  o.fraud_review_status,
  o.data_origin,
  analytics.ph_date(o.placed_at)                                      as placed_date,
  analytics.ph_date(o.shipped_at)                                     as shipped_date,
  analytics.ph_date(o.delivered_at)                                   as delivered_date,
  analytics.ph_date(o.completed_at)                                   as completed_date,
  o.order_status,
  (o.order_status = 'completed')                                      as is_completed,
  case
    when o.order_status in ('completed', 'refunded') then 'recognized'
    when o.order_status = 'cancelled'                 then 'cancelled'
    else 'pending'
  end                                                                 as revenue_state,
  l.line_count,
  l.units,
  o.subtotal_list,
  o.discount_total,
  o.shipping_fee,
  o.tax,
  o.order_total,
  l.net_product_sales,
  l.cogs,
  l.gross_margin,
  l.refund_amount,
  l.refunded_units,
  -- shipping and tax follow the same recognition rule, completed orders only
  case when o.order_status = 'completed' then o.shipping_fee else 0 end as shipping_revenue,
  case when o.order_status = 'completed' then o.tax else 0 end          as tax_collected,
  l.has_set_discount,
  l.has_promotion,
  (l.refunded_units > 0)                                              as has_refund,
  extract(epoch from (o.shipped_at   - o.placed_at))   / 86400.0      as days_to_ship,
  extract(epoch from (o.delivered_at - o.placed_at))   / 86400.0      as days_to_deliver,
  coalesce(n.order_number, 0)                                         as customer_order_number,
  (coalesce(n.order_number, 0) > 1)                                   as is_repeat_purchase
from app.orders o
join app.sessions s on s.session_id = o.session_id
join lines l        on l.order_id = o.order_id
left join numbered n on n.order_id = o.order_id;

comment on view analytics.fact_orders is
  'One row per order. net_product_sales excludes shipping, tax and refunded items; shipping_revenue and tax_collected count completed orders only. AOV = sum(net_product_sales) / count of is_completed orders.';

-- ---------------------------------------------------------------------------
-- fact_sessions: one row per session, with funnel stage flags
-- ---------------------------------------------------------------------------
create or replace view analytics.fact_sessions as
with ev as (
  select
    e.session_id,
    count(*)::int                                                        as event_count,
    min(e.event_timestamp)                                               as first_event_at,
    max(e.event_timestamp)                                               as last_event_at,
    bool_or(e.event_name = 'view_item')                                  as viewed_product,
    bool_or(e.event_name = 'add_to_cart')                                as added_to_cart,
    bool_or(e.event_name = 'view_cart')                                  as viewed_cart,
    bool_or(e.event_name = 'checkout_intent')                            as checkout_intent,
    bool_or(e.event_name = 'begin_checkout')                             as began_checkout,
    bool_or(e.event_name = 'add_shipping_info')                          as added_shipping,
    bool_or(e.event_name = 'add_payment_info')                           as added_payment,
    bool_or(e.event_name = 'purchase')                                   as purchased,
    -- sign-in prompts: a prompt for checkout has no reason, a wishlist prompt says so
    bool_or(e.event_name = 'signin_prompted'
            and coalesce(e.properties ->> 'reason', '') <> 'wishlist')   as checkout_signin_prompted,
    bool_or(e.event_name = 'signin_prompted'
            and e.properties ->> 'reason' = 'wishlist')                  as wishlist_signin_prompted,
    max(e.event_timestamp) filter (where e.event_name in ('sign_up', 'login')) as last_auth_at,
    min(e.event_timestamp) filter (where e.event_name = 'signin_prompted'
            and coalesce(e.properties ->> 'reason', '') <> 'wishlist')   as checkout_prompt_at,
    bool_or(e.event_name = 'sign_up')                                    as signed_up,
    bool_or(e.event_name = 'login')                                      as logged_in,
    bool_or(e.event_name = 'add_to_wishlist')                            as added_to_wishlist,
    bool_or(e.event_name = 'search')                                     as searched,
    bool_or(e.event_name = 'filter_applied')                             as used_filters,
    bool_or(e.event_name = 'select_content')                             as opened_info_content,
    bool_or(e.event_name = 'view_promotion')                             as saw_promotion,
    bool_or(e.event_name = 'select_promotion')                           as clicked_promotion,
    count(*) filter (where e.event_name = 'view_item')::int              as product_views,
    count(distinct e.product_id) filter (where e.event_name = 'view_item')::int as distinct_products_viewed
  from app.events e
  group by e.session_id
),
ord as (
  select session_id, count(*)::int as orders_placed
  from app.orders
  where order_status <> 'cancelled'
  group by session_id
)
select
  s.session_id,
  s.anonymous_id,
  s.customer_id,
  s.data_origin,
  s.device_type,
  s.traffic_source,
  s.device_type || ' / ' || s.traffic_source                          as channel_key,
  s.utm_campaign,
  s.landing_page,
  s.is_new_visitor,
  s.started_at,
  analytics.ph_date(s.started_at)                                     as started_date,
  extract(hour from s.started_at at time zone 'Asia/Manila')::int     as started_hour,
  extract(epoch from (s.ended_at - s.started_at))::int                as duration_seconds,
  coalesce(ev.event_count, 0)                                         as event_count,
  -- Bot or internal-test rule: at least 15 events, on average 3 seconds or less apart, no cart.
  coalesce(
    ev.event_count >= 15
    and not ev.added_to_cart
    and (extract(epoch from (ev.last_event_at - ev.first_event_at)) / nullif(ev.event_count - 1, 0)) <= 3,
    false)                                                            as is_bot_suspect,
  coalesce(ev.viewed_product, false)                                  as viewed_product,
  coalesce(ev.added_to_cart, false)                                   as added_to_cart,
  coalesce(ev.viewed_cart, false)                                     as viewed_cart,
  coalesce(ev.checkout_intent, false)                                 as checkout_intent,
  coalesce(ev.checkout_signin_prompted, false)                        as checkout_signin_prompted,
  -- sign-in prompt drop-off: prompted for checkout and no sign-up or login afterward
  coalesce(ev.checkout_signin_prompted, false)
    and not coalesce(ev.last_auth_at >= ev.checkout_prompt_at, false) as signin_prompt_dropped,
  coalesce(ev.began_checkout, false)                                  as began_checkout,
  coalesce(ev.added_shipping, false)                                  as added_shipping,
  coalesce(ev.added_payment, false)                                   as added_payment,
  coalesce(ev.purchased, false)                                       as purchased,
  coalesce(ord.orders_placed, 0)                                      as orders_placed,
  coalesce(ev.signed_up, false)                                       as signed_up,
  coalesce(ev.logged_in, false)                                       as logged_in,
  coalesce(ev.wishlist_signin_prompted, false)                        as wishlist_signin_prompted,
  coalesce(ev.added_to_wishlist, false)                               as added_to_wishlist,
  coalesce(ev.searched, false)                                        as searched,
  coalesce(ev.used_filters, false)                                    as used_filters,
  coalesce(ev.opened_info_content, false)                             as opened_info_content,
  coalesce(ev.saw_promotion, false)                                   as saw_promotion,
  coalesce(ev.clicked_promotion, false)                               as clicked_promotion,
  coalesce(ev.product_views, 0)                                       as product_views,
  coalesce(ev.distinct_products_viewed, 0)                            as distinct_products_viewed
from app.sessions s
left join ev  on ev.session_id  = s.session_id
left join ord on ord.session_id = s.session_id;

comment on view analytics.fact_sessions is
  'One row per session with funnel stage flags, from events. is_bot_suspect marks bot or internal-test sessions by rule. Conversion rate = purchasing sessions / sessions where viewed_product and not is_bot_suspect.';

-- ---------------------------------------------------------------------------
-- fact_carts: one row per cart
-- ---------------------------------------------------------------------------
create or replace view analytics.fact_carts as
with items as (
  select
    ci.cart_id,
    count(*)::int                                                     as lines_added,
    count(*) filter (where ci.removed_at is null)::int                as lines_kept,
    coalesce(sum(ci.quantity * ci.unit_price_at_add), 0)              as value_added,
    coalesce(sum(ci.quantity * ci.unit_price_at_add) filter (where ci.removed_at is null), 0) as cart_value,
    coalesce(sum(ci.quantity) filter (where ci.removed_at is null), 0)::int as units_kept,
    bool_or(c.name = 'Rings') filter (where ci.removed_at is null)   as has_ring,
    bool_or(ci.bundle_id is not null) filter (where ci.removed_at is null) as has_set_piece
  from app.cart_items ci
  join app.product_variants pv on pv.variant_id = ci.variant_id
  join app.products p          on p.product_id = pv.product_id
  join app.categories c        on c.category_id = p.category_id
  group by ci.cart_id
),
co as (
  select
    cart_id,
    min(started_at) as first_checkout_at,
    count(*)::int   as checkout_count
  from app.checkout_sessions
  group by cart_id
),
od as (
  select cart_id, min(placed_at) as first_order_at, count(*)::int as order_count
  from app.orders
  where order_status <> 'cancelled'
  group by cart_id
),
base as (
  select
    c.*,
    w.data_end,
    it.lines_added, it.lines_kept, it.value_added, it.cart_value, it.units_kept, it.has_ring, it.has_set_piece,
    co.first_checkout_at, co.checkout_count,
    od.first_order_at,
    -- decided only when the 24 hours after the last activity fit inside the data
    (c.updated_at + interval '24 hours' <= w.data_end)                as is_decided,
    -- began checkout no later than 24 hours after the last cart activity
    coalesce(co.first_checkout_at <= c.updated_at + interval '24 hours', false) as began_checkout_24h
  from app.carts c
  cross join analytics.data_window w
  left join items it on it.cart_id = c.cart_id
  left join co       on co.cart_id = c.cart_id
  left join od       on od.cart_id = c.cart_id
)
select
  b.cart_id,
  b.session_id,
  b.customer_id,
  (b.customer_id is not null)                                         as is_signed_in,
  s.data_origin,
  s.device_type || ' / ' || s.traffic_source                          as channel_key,
  b.status,
  b.created_at,
  b.updated_at                                                        as last_activity_at,
  analytics.ph_date(b.created_at)                                     as created_date,
  coalesce(b.lines_added, 0)                                          as lines_added,
  coalesce(b.lines_kept, 0)                                           as lines_kept,
  coalesce(b.units_kept, 0)                                           as units_kept,
  coalesce(b.value_added, 0)                                          as value_added,
  coalesce(b.cart_value, 0)                                           as cart_value,
  case
    when coalesce(b.cart_value, 0) < 10000  then '1: under 10,000'
    when b.cart_value < 30000               then '2: 10,000 to 30,000'
    when b.cart_value < 80000               then '3: 30,000 to 80,000'
    else                                         '4: 80,000 and over'
  end                                                                 as value_band,
  coalesce(b.has_ring, false)                                         as has_ring,
  coalesce(b.has_set_piece, false)                                    as has_set_piece,
  (b.first_checkout_at is not null)                                   as started_checkout,
  (b.first_order_at is not null)                                      as purchased,
  b.is_decided,
  -- cart abandonment: decided carts with no begin_checkout within 24 hours of last activity
  (b.is_decided and not b.began_checkout_24h)                         as abandoned_24h,
  -- recovery: an abandoned cart whose customer places an order within 7 days of the last activity
  (b.is_decided and not b.began_checkout_24h and b.customer_id is not null and exists (
     select 1 from app.orders o2
      where o2.customer_id = b.customer_id
        and o2.order_status <> 'cancelled'
        and o2.placed_at >  b.updated_at
        and o2.placed_at <= b.updated_at + interval '7 days'))        as recovered_7d
from base b
join app.sessions s on s.session_id = b.session_id;

comment on view analytics.fact_carts is
  'One row per cart. cart_value counts lines still in the cart. abandoned_24h is judged only for decided carts (is_decided). recovered_7d: the customer placed an order within 7 days after the last cart activity.';

-- ---------------------------------------------------------------------------
-- fact_checkouts: one row per checkout attempt
-- ---------------------------------------------------------------------------
create or replace view analytics.fact_checkouts as
with pay as (
  select
    checkout_id,
    count(*)::int                                          as payment_attempts,
    count(*) filter (where status = 'failed')::int         as failed_payment_attempts
  from app.payments
  group by checkout_id
)
select
  cs.checkout_id,
  cs.cart_id,
  cs.session_id,
  cs.customer_id,
  s.data_origin,
  s.device_type || ' / ' || s.traffic_source                          as channel_key,
  analytics.ph_date(cs.started_at)                                    as started_date,
  cs.started_at,
  cs.completed_at,
  cs.current_step                                                     as last_step_reached,
  case cs.current_step
    when 'cart_review' then 1 when 'shipping' then 2
    when 'payment' then 3 when 'review' then 4
  end                                                                 as last_step_number,
  cs.status,
  case
    when o.order_id is not null then 'purchased'
    when cs.status = 'abandoned' then 'abandoned'
    else 'in progress'
  end                                                                 as outcome,
  case when o.order_id is null and cs.status = 'abandoned' then cs.current_step end as abandoned_at_step,
  o.order_id,
  coalesce(pay.payment_attempts, 0)                                   as payment_attempts,
  coalesce(pay.failed_payment_attempts, 0)                            as failed_payment_attempts,
  fc.cart_value,
  fc.has_ring,
  fc.value_band,
  extract(epoch from (cs.completed_at - cs.started_at)) / 60.0        as minutes_to_complete
from app.checkout_sessions cs
join app.sessions s       on s.session_id = cs.session_id
left join app.orders o    on o.checkout_id = cs.checkout_id
left join pay             on pay.checkout_id = cs.checkout_id
left join analytics.fact_carts fc on fc.cart_id = cs.cart_id;

comment on view analytics.fact_checkouts is
  'One row per checkout attempt with the furthest step reached and the outcome. Checkout abandonment = abandoned / started. last_step_reached is the step to report for drop-off.';

-- ---------------------------------------------------------------------------
-- fact_wishlist: one row per wishlist save
-- ---------------------------------------------------------------------------
create or replace view analytics.fact_wishlist as
select
  wi.wishlist_item_id,
  wi.customer_id,
  wi.product_id,
  analytics.ph_date(wi.added_at)                                      as added_date,
  analytics.ph_date(wi.removed_at)                                    as removed_date,
  (wi.removed_at is not null)                                         as is_removed,
  pu.first_purchase_at,
  analytics.ph_date(pu.first_purchase_at)                             as first_purchase_date,
  extract(epoch from (pu.first_purchase_at - wi.added_at)) / 86400.0  as days_to_purchase,
  (pu.first_purchase_at is not null)                                  as purchased_ever,
  coalesce(pu.first_purchase_at <= wi.added_at + interval '30 days', false) as purchased_30d,
  coalesce(pu.first_purchase_at <= wi.added_at + interval '90 days', false) as purchased_90d,
  -- decided only when the 90 days after the save fit inside the data
  (wi.added_at + interval '90 days' <= w.data_end)                    as is_decided_90d
from app.wishlist_items wi
cross join analytics.data_window w
left join lateral (
  select min(o.placed_at) as first_purchase_at
  from app.orders o
  join app.order_items oi on oi.order_id = o.order_id
  where o.customer_id = wi.customer_id
    and oi.product_id = wi.product_id
    and o.order_status <> 'cancelled'
    and o.placed_at >= wi.added_at
) pu on true;

comment on view analytics.fact_wishlist is
  'One row per wishlist save: whether the same customer later bought the same product, and how fast. The 30-day and 90-day flags are only meaningful where is_decided_90d is true.';

-- ---------------------------------------------------------------------------
-- fact_price_changes: one row per variant repricing
-- ---------------------------------------------------------------------------
create or replace view analytics.fact_price_changes as
select
  pc.price_change_id,
  pc.variant_id,
  pv.product_id,
  pc.effective_date,
  pc.old_list_price,
  pc.new_list_price,
  pc.new_list_price - pc.old_list_price                               as change_amount,
  round((pc.new_list_price / nullif(pc.old_list_price, 0) - 1) * 100, 2) as change_pct,
  (pc.new_list_price > pc.old_list_price)                             as is_increase,
  pc.reason,
  dp.metal_family,
  mp.price_php_per_gram                                               as metal_price_php_per_gram,
  mp.change_pct_vs_prev_month                                         as metal_change_pct_vs_prev_month
from app.price_changes pc
join app.product_variants pv on pv.variant_id = pc.variant_id
join analytics.dim_product dp on dp.product_id = pv.product_id
left join analytics.dim_metal_price mp
  on mp.metal = lower(dp.metal_family)
 and mp.price_date = date_trunc('month', pc.effective_date)::date;

comment on view analytics.fact_price_changes is
  'One row per variant list-price change, with the metal price that month. Pair it with fact_order_items by variant and date to see demand before and after an increase.';

-- ---------------------------------------------------------------------------
-- fact_banner_events: impressions and clicks per promotion and day
-- ---------------------------------------------------------------------------
create or replace view analytics.fact_banner_events as
select
  analytics.ph_date(e.event_timestamp)                                as event_date,
  (e.properties ->> 'promotion_id')::bigint                           as promotion_id,
  count(*) filter (where e.event_name = 'view_promotion')::int        as impressions,
  count(*) filter (where e.event_name = 'select_promotion')::int      as clicks,
  count(distinct e.session_id) filter (where e.event_name = 'view_promotion')::int   as sessions_with_impression,
  count(distinct e.session_id) filter (where e.event_name = 'select_promotion')::int as sessions_with_click
from app.events e
where e.event_name in ('view_promotion', 'select_promotion')
group by 1, 2;

comment on view analytics.fact_banner_events is
  'Banner impressions and clicks per day and promotion. Events carry the promotion ID only, so placement (carousel or promo slot) and evergreen slides cannot be told apart. promotion_id is null where the property was missing.';

-- ---------------------------------------------------------------------------
-- Access: nothing is exposed until M6 grants it
-- ---------------------------------------------------------------------------
revoke all on all tables in schema analytics from public, anon, authenticated;
revoke all on schema analytics from public, anon, authenticated;
