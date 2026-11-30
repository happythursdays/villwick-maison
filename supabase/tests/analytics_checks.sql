-- analytics_checks.sql
-- Data tests for the analytics schema (M5). Run in the Supabase SQL editor or with psql.
-- Every row is one check. failing_rows must be 0 for every check; the last query shows the verdict.
--
-- Groups: keys (nothing orphaned), values (nothing impossible), lifecycle (valid order of
-- dates and statuses), reconciliation (the views add up to the source tables),
-- privacy (no personal data in the analytics schema).

with checks(check_group, check_name, failing_rows) as (

  -- ---- keys: every fact row finds its dimension row -------------------------------------
  select 'keys', 'fact_order_items.product_id in dim_product',
    (select count(*) from analytics.fact_order_items f left join analytics.dim_product d using (product_id) where d.product_id is null)
  union all select 'keys', 'fact_order_items.customer_id in dim_customer',
    (select count(*) from analytics.fact_order_items f left join analytics.dim_customer d using (customer_id) where d.customer_id is null)
  union all select 'keys', 'fact_order_items.promotion_id in dim_promotion (when set)',
    (select count(*) from analytics.fact_order_items f left join analytics.dim_promotion d using (promotion_id) where f.promotion_id is not null and d.promotion_id is null)
  union all select 'keys', 'fact_order_items.bundle_id in dim_bundle (when set)',
    (select count(*) from analytics.fact_order_items f left join analytics.dim_bundle d using (bundle_id) where f.bundle_id is not null and d.bundle_id is null)
  union all select 'keys', 'fact_order_items.channel_key in dim_channel',
    (select count(*) from analytics.fact_order_items f left join analytics.dim_channel d using (channel_key) where d.channel_key is null)
  union all select 'keys', 'fact_order_items.placed_date in dim_date',
    (select count(*) from analytics.fact_order_items f left join analytics.dim_date d on d.date_key = f.placed_date where d.date_key is null)
  union all select 'keys', 'fact_order_items.delivered_date in dim_date (when set)',
    (select count(*) from analytics.fact_order_items f left join analytics.dim_date d on d.date_key = f.delivered_date where f.delivered_date is not null and d.date_key is null)
  union all select 'keys', 'fact_sessions.channel_key in dim_channel',
    (select count(*) from analytics.fact_sessions f left join analytics.dim_channel d using (channel_key) where d.channel_key is null)
  union all select 'keys', 'fact_sessions.started_date in dim_date',
    (select count(*) from analytics.fact_sessions f left join analytics.dim_date d on d.date_key = f.started_date where d.date_key is null)
  union all select 'keys', 'fact_carts.channel_key in dim_channel',
    (select count(*) from analytics.fact_carts f left join analytics.dim_channel d using (channel_key) where d.channel_key is null)
  union all select 'keys', 'fact_wishlist.product_id in dim_product',
    (select count(*) from analytics.fact_wishlist f left join analytics.dim_product d using (product_id) where d.product_id is null)
  union all select 'keys', 'fact_price_changes.product_id in dim_product',
    (select count(*) from analytics.fact_price_changes f left join analytics.dim_product d using (product_id) where d.product_id is null)
  union all select 'keys', 'fact_price_changes finds its metal price',
    (select count(*) from analytics.fact_price_changes where metal_price_php_per_gram is null)
  union all select 'keys', 'fact_banner_events.promotion_id in dim_promotion (when set)',
    (select count(*) from analytics.fact_banner_events f left join analytics.dim_promotion d using (promotion_id) where f.promotion_id is not null and d.promotion_id is null)

  -- ---- keys: primary keys are unique -----------------------------------------------------
  union all select 'keys', 'fact_order_items.order_item_id is unique',
    (select count(*) - count(distinct order_item_id) from analytics.fact_order_items)
  union all select 'keys', 'fact_orders.order_id is unique',
    (select count(*) - count(distinct order_id) from analytics.fact_orders)
  union all select 'keys', 'fact_sessions.session_id is unique',
    (select count(*) - count(distinct session_id) from analytics.fact_sessions)
  union all select 'keys', 'fact_carts.cart_id is unique',
    (select count(*) - count(distinct cart_id) from analytics.fact_carts)
  union all select 'keys', 'fact_checkouts.checkout_id is unique',
    (select count(*) - count(distinct checkout_id) from analytics.fact_checkouts)
  union all select 'keys', 'dim_date.date_key is unique',
    (select count(*) - count(distinct date_key) from analytics.dim_date)
  union all select 'keys', 'dim_product.product_id is unique',
    (select count(*) - count(distinct product_id) from analytics.dim_product)
  union all select 'keys', 'dim_customer.customer_id is unique',
    (select count(*) - count(distinct customer_id) from analytics.dim_customer)
  union all select 'keys', 'dim_date has no gaps',
    (select (max(date_key) - min(date_key) + 1) - count(*) from analytics.dim_date)

  -- ---- values: nothing impossible ---------------------------------------------------------
  union all select 'values', 'no negative prices, costs or quantities in fact_order_items',
    (select count(*) from analytics.fact_order_items
      where unit_list_price < 0 or unit_net_price < 0 or unit_cost < 0 or quantity <= 0 or unit_discount < 0)
  union all select 'values', 'no negative net_sales or cogs',
    (select count(*) from analytics.fact_order_items where net_sales < 0 or cogs < 0)
  union all select 'values', 'net price never above list price',
    (select count(*) from analytics.fact_order_items where unit_net_price > unit_list_price)
  union all select 'values', 'refund never above the line total',
    (select count(*) from analytics.fact_order_items where refund_amount > net_before_returns)
  union all select 'values', 'refunded quantity never above quantity sold',
    (select count(*) from analytics.fact_order_items where refunded_qty > quantity)
  union all select 'values', 'unit cost below net price on at least 99% of lines (margin is positive)',
    (select case when count(*) filter (where unit_cost >= unit_net_price) <= 0.01 * count(*) then 0 else 1 end from analytics.fact_order_items)
  union all select 'values', 'pending and cancelled orders carry no net sales',
    (select count(*) from analytics.fact_order_items where revenue_state <> 'recognized' and (net_sales <> 0 or cogs <> 0))
  union all select 'values', 'no negative list prices in fact_price_changes',
    (select count(*) from analytics.fact_price_changes where old_list_price < 0 or new_list_price < 0)
  union all select 'values', 'every price change moved the price',
    (select count(*) from analytics.fact_price_changes where old_list_price = new_list_price)
  union all select 'values', 'cart value is never negative',
    (select count(*) from analytics.fact_carts where cart_value < 0 or value_added < cart_value)

  -- ---- lifecycle: dates and statuses in a valid order --------------------------------------
  union all select 'lifecycle', 'placed <= shipped <= delivered <= completed',
    (select count(*) from analytics.fact_orders
      where shipped_date < placed_date or delivered_date < shipped_date or completed_date < delivered_date)
  union all select 'lifecycle', 'delivered orders have a delivery date; others do not',
    (select count(*) from analytics.fact_orders
      where (order_status in ('delivered', 'completed', 'return_requested', 'refunded') and delivered_date is null)
         or (order_status in ('placed', 'paid', 'shipped', 'cancelled') and delivered_date is not null))
  union all select 'lifecycle', 'completed and refunded orders have a completion date',
    (select count(*) from analytics.fact_orders where order_status in ('completed', 'refunded') and completed_date is null)
  union all select 'lifecycle', 'completed orders closed the 7-day window with no return pending',
    (select count(*) from app.orders o
      where o.order_status = 'completed' and o.completed_at < o.delivered_at + interval '7 days'
        and not exists (select 1 from app.returns r join app.order_items oi using (order_item_id) where oi.order_id = o.order_id))
  union all select 'lifecycle', 'returns are requested inside the 7 x 24 hour window',
    (select count(*) from app.returns r
      join app.order_items oi using (order_item_id) join app.orders o using (order_id)
      where r.requested_at < o.delivered_at or r.requested_at > o.delivered_at + interval '7 days')
  union all select 'lifecycle', 'order status history is in valid order',
    (select count(*) from (
        select order_id, status, changed_at,
               lag(changed_at) over (partition by order_id order by changed_at, history_id) as prev_at,
               first_value(status) over (partition by order_id order by changed_at, history_id) as first_status
          from app.order_status_history) h
      where h.prev_at > h.changed_at or h.first_status <> 'placed')
  union all select 'lifecycle', 'current order status equals the last status in history',
    (select count(*) from app.orders o
      where o.order_status <> (select h.status from app.order_status_history h
                                where h.order_id = o.order_id order by h.changed_at desc, h.history_id desc limit 1))
  union all select 'lifecycle', 'checkout outcome agrees with orders',
    (select count(*) from analytics.fact_checkouts
      where (outcome = 'purchased') <> (order_id is not null))

  -- ---- reconciliation: the views add up to the source tables -------------------------------
  union all select 'reconciliation', 'fact_order_items has one row per order_items row',
    (select abs((select count(*) from analytics.fact_order_items) - (select count(*) from app.order_items)))
  union all select 'reconciliation', 'fact_orders has one row per order',
    (select abs((select count(*) from analytics.fact_orders) - (select count(*) from app.orders)))
  union all select 'reconciliation', 'fact_sessions has one row per session',
    (select abs((select count(*) from analytics.fact_sessions) - (select count(*) from app.sessions)))
  union all select 'reconciliation', 'fact_carts has one row per cart',
    (select abs((select count(*) from analytics.fact_carts) - (select count(*) from app.carts)))
  union all select 'reconciliation', 'fact_checkouts has one row per checkout',
    (select abs((select count(*) from analytics.fact_checkouts) - (select count(*) from app.checkout_sessions)))
  union all select 'reconciliation', 'fact_wishlist has one row per wishlist save',
    (select abs((select count(*) from analytics.fact_wishlist) - (select count(*) from app.wishlist_items)))
  union all select 'reconciliation', 'order line totals add up to the order (subtotal - discount)',
    (select count(*) from app.orders o
      where o.subtotal_list - o.discount_total <> (select sum(line_net_total) from app.order_items oi where oi.order_id = o.order_id))
  union all select 'reconciliation', 'fact_orders.net_product_sales equals the sum of its lines',
    (select count(*) from analytics.fact_orders fo
      where fo.net_product_sales <> (select sum(net_sales) from analytics.fact_order_items f where f.order_id = fo.order_id))
  union all select 'reconciliation', 'net sales = line totals minus refunds on recognized orders',
    (select case when
        (select sum(net_sales) from analytics.fact_order_items)
        = (select coalesce(sum(oi.line_net_total), 0) from app.order_items oi join app.orders o using (order_id) where o.order_status in ('completed', 'refunded'))
        - (select coalesce(sum(r.refund_amount), 0) from app.returns r join app.order_items oi using (order_item_id) join app.orders o using (order_id) where o.order_status in ('completed', 'refunded'))
      then 0 else 1 end)
  union all select 'reconciliation', 'sessions that placed an order = orders (one order per session)',
    (select abs((select sum(orders_placed) from analytics.fact_sessions) - (select count(*) from app.orders where order_status <> 'cancelled')))
  union all select 'reconciliation', 'purchase events = orders',
    (select abs((select count(*) from app.events where event_name = 'purchase') - (select count(*) from app.orders)))
  union all select 'reconciliation', 'stage flags never skip ahead (purchase needs begin_checkout needs add_to_cart)',
    (select count(*) from analytics.fact_sessions
      where (purchased and not began_checkout) or (began_checkout and not added_to_cart))
  union all select 'reconciliation', 'each set has 3 pieces: one ring, one pendant, one pair of earrings',
    (select count(*) from analytics.dim_bundle
      where piece_count <> 3 or ring_product_id is null or pendant_product_id is null or earrings_product_id is null)

  -- ---- privacy: no personal data in the analytics schema -----------------------------------
  union all select 'privacy', 'no personal-data column names in the analytics schema',
    (select count(*) from information_schema.columns
      where table_schema = 'analytics'
        and (column_name ~* '(^|_)(email|first_name|last_name|mobile|phone|line1|line2|barangay|postal|recipient|address)(_|$)'))
  union all select 'privacy', 'dim_customer region is a region, not an address line',
    (select count(*) from analytics.dim_customer where region ~ '[0-9]{3,}')
)
select * from checks order by check_group, check_name;

-- Verdict: run this on its own after the query above. It returns one row.
-- select case when count(*) filter (where failing_rows <> 0) = 0 then 'all checks pass'
--             else count(*) filter (where failing_rows <> 0) || ' check(s) failed' end as verdict
--   from (<the query above>) c;
