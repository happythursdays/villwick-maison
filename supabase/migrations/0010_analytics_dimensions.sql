-- 0010_analytics_dimensions.sql
-- M5, part 1: the analytics schema helper and the dimension views of the star schema.
--
-- Rules for everything in the analytics schema (blueprint section 7.3):
--   * Plain SQL views over the app schema. Nothing is stored twice.
--   * No personal data: no names, emails, phone numbers or addresses. customer_id is a
--     random uuid and stays; region comes from the default shipping address.
--   * Dates are Philippine local days (UTC+8), the same rule the simulator uses.
--     Timestamps stay in UTC. Use analytics.ph_date(timestamptz) to get the local day.
--   * Dashboards read these views and nothing else. Access is granted in M6.

comment on schema analytics is
  'Star-schema views for the in-site dashboards. Contains no personal data. Read through the dashboards only.';

-- ---------------------------------------------------------------------------
-- Helper: Philippine local day of a timestamp
-- ---------------------------------------------------------------------------
create or replace function analytics.ph_date(ts timestamptz)
returns date
language sql
immutable
parallel safe
as $$ select (ts at time zone 'Asia/Manila')::date $$;

comment on function analytics.ph_date(timestamptz) is
  'Philippine local day (UTC+8) of a timestamp. Every date in the analytics schema uses it.';

-- ---------------------------------------------------------------------------
-- data_window: first and last day of the loaded history
-- ---------------------------------------------------------------------------
create or replace view analytics.data_window as
select
  min(analytics.ph_date(started_at))                          as first_day,
  max(analytics.ph_date(started_at))                          as last_day,
  -- end of the last local day, as a timestamp: carts and returns are judged against it
  ((max(analytics.ph_date(started_at)) + 1)::timestamp at time zone 'Asia/Manila') as data_end
from app.sessions;

comment on view analytics.data_window is
  'First and last local day of the loaded sessions, and the instant the data ends. Windowed metrics (cart abandonment, recovery) only judge items old enough to be decided by data_end.';

-- ---------------------------------------------------------------------------
-- dim_date: one row per local day
-- ---------------------------------------------------------------------------
create or replace view analytics.dim_date as
with bounds as (
  select
    least(w.first_day,
          (select min(analytics.ph_date(placed_at)) from app.orders)) as lo,
    greatest(w.last_day,
             (select max(analytics.ph_date(coalesce(completed_at, delivered_at, placed_at))) from app.orders)) as hi
  from analytics.data_window w
),
days as (
  select d::date as date_key, b.lo
  from bounds b, generate_series(b.lo, b.hi, interval '1 day') as d
)
select
  d.date_key,
  extract(year  from d.date_key)::int                         as year,
  extract(quarter from d.date_key)::int                       as quarter,
  extract(month from d.date_key)::int                         as month_number,
  to_char(d.date_key, 'FMMonth')                              as month_name,
  to_char(d.date_key, 'YYYY-MM')                              as year_month,
  date_trunc('month', d.date_key)::date                       as month_start,
  date_trunc('week',  d.date_key)::date                       as week_start,   -- Monday
  extract(isodow from d.date_key)::int                        as day_of_week,  -- 1 = Monday
  to_char(d.date_key, 'FMDay')                                as day_name,
  extract(isodow from d.date_key) in (6, 7)                   as is_weekend,
  extract(day from d.date_key)::int                           as day_of_month,
  -- Typical Philippine pay days: the 15th and the last day of the month.
  (extract(day from d.date_key) = 15
     or d.date_key = (date_trunc('month', d.date_key) + interval '1 month - 1 day')::date) as is_payday,
  -- 1 = first 12 months of history, 2 = the next 12.
  ((extract(year from d.date_key)::int * 12 + extract(month from d.date_key)::int)
     - (extract(year from d.lo)::int * 12 + extract(month from d.lo)::int)) / 12 + 1 as history_year,
  pr.promotion_names,
  pr.promotion_names is not null                              as has_promotion,
  exists (select 1 from app.price_changes pc where pc.effective_date = d.date_key) as is_repricing_day,
  exists (select 1 from app.price_changes pc
           where pc.effective_date = d.date_key and pc.new_list_price > pc.old_list_price) as is_price_increase_day
from days d
left join lateral (
  select string_agg(p.name, ', ' order by p.start_date) as promotion_names
  from app.promotions p
  where d.date_key between p.start_date and p.end_date
) pr on true;

comment on view analytics.dim_date is
  'One row per Philippine local day from the first session to the last order event. history_year 1 = first 12 months, 2 = next 12.';

-- ---------------------------------------------------------------------------
-- dim_product: one row per product (size variants roll up to the product)
-- ---------------------------------------------------------------------------
create or replace view analytics.dim_product as
select
  p.product_id,
  p.sku_base,
  p.name                       as product_name,
  c.name                       as category,
  col.name                     as collection,
  p.metal,
  case
    when p.metal like '18k%'      then 'Gold'
    when p.metal like 'Sterling%' then 'Silver'
    when p.metal like 'Platinum%' then 'Platinum'
  end                          as metal_family,
  p.primary_stone,
  p.price_tier,
  p.is_active,
  (c.name = 'Rings')           as is_ring,
  b.bundle_id,
  b.name                       as set_name,
  (b.bundle_id is not null)    as is_set_piece,
  v.variant_count,
  v.min_list_price,
  v.max_list_price
from app.products p
join app.categories  c   on c.category_id   = p.category_id
join app.collections col on col.collection_id = p.collection_id
left join app.bundle_items bi on bi.product_id = p.product_id
left join app.bundles b       on b.bundle_id = bi.bundle_id
left join lateral (
  select count(*)::int as variant_count,
         min(list_price) as min_list_price,
         max(list_price) as max_list_price
  from app.product_variants pv
  where pv.product_id = p.product_id
) v on true;

comment on view analytics.dim_product is
  'One row per product with category, collection, metal, stone, price tier and set membership. Prices are the current catalog prices; sale prices live in fact_order_items.';

-- ---------------------------------------------------------------------------
-- dim_bundle: the four matching sets
-- ---------------------------------------------------------------------------
create or replace view analytics.dim_bundle as
select
  b.bundle_id,
  b.name                        as set_name,
  b.discount_pct,
  b.is_active,
  b.start_date,
  b.end_date,
  count(*)::int                 as piece_count,
  max(p.product_id) filter (where c.name = 'Rings')     as ring_product_id,
  max(p.product_id) filter (where c.name = 'Necklaces') as pendant_product_id,
  max(p.product_id) filter (where c.name = 'Earrings')  as earrings_product_id
from app.bundles b
join app.bundle_items bi on bi.bundle_id = b.bundle_id
join app.products p      on p.product_id = bi.product_id
join app.categories c    on c.category_id = p.category_id
group by b.bundle_id;

comment on view analytics.dim_bundle is
  'One row per matching set with its discount and the three product IDs (ring, pendant, earrings).';

-- ---------------------------------------------------------------------------
-- dim_promotion: one row per campaign
-- ---------------------------------------------------------------------------
create or replace view analytics.dim_promotion as
select
  pr.promotion_id,
  pr.name                        as promotion_name,
  pr.campaign_type,
  pr.discount_type,
  pr.discount_value,
  (pr.discount_value > 0)        as has_discount,
  pr.start_date,
  pr.end_date,
  (pr.end_date - pr.start_date + 1) as duration_days,
  pr.min_order_value,
  case
    when t.target_count = 0 then 'sitewide'
    when t.product_targets > 0 then 'product'
    else 'category'
  end                            as target_scope,
  t.target_categories,
  t.target_product_count
from app.promotions pr
left join lateral (
  select count(*)                              as target_count,
         count(pt.product_id)                  as product_targets,
         count(pt.product_id)::int             as target_product_count,
         string_agg(distinct c.name, ', ')     as target_categories
  from app.promotion_targets pt
  left join app.categories c on c.category_id = pt.category_id
  where pt.promotion_id = pr.promotion_id
) t on true;

comment on view analytics.dim_promotion is
  'One row per campaign. target_scope is sitewide, category (whole categories) or product (named products); target_product_count is the number of named products. has_discount is false for campaigns that ran with no price cut.';

-- ---------------------------------------------------------------------------
-- dim_channel: device x traffic source
-- ---------------------------------------------------------------------------
create or replace view analytics.dim_channel as
select
  d.device_type || ' / ' || s.traffic_source as channel_key,
  d.device_type,
  s.traffic_source
from (values ('desktop'), ('tablet'), ('mobile')) as d(device_type)
cross join (values ('direct'), ('organic'), ('social'), ('referral'), ('paid'), ('(not set)')) as s(traffic_source);

comment on view analytics.dim_channel is
  'Every device and traffic source combination. channel_key joins to fact_sessions.channel_key.';

-- ---------------------------------------------------------------------------
-- dim_customer: no personal data
-- ---------------------------------------------------------------------------
create or replace view analytics.dim_customer as
select
  cu.customer_id,
  date_trunc('month', cu.created_at at time zone 'Asia/Manila')::date as signup_month,
  cu.signup_source,
  coalesce(ad.region, 'Unknown')            as region,
  cu.data_origin,
  coalesce(oc.order_count, 0)               as order_count,
  oc.first_order_date,
  case
    when coalesce(oc.order_count, 0) = 0 then 'registered, no purchase'
    when oc.order_count = 1              then 'one-time buyer'
    else 'repeat buyer'
  end                                        as segment
from app.customers cu
left join lateral (
  select a.region
  from app.customer_addresses a
  where a.customer_id = cu.customer_id and a.address_type = 'shipping'
  order by a.is_default desc, a.address_id
  limit 1
) ad on true
left join lateral (
  select count(*)::int as order_count,
         min(analytics.ph_date(o.placed_at)) as first_order_date
  from app.orders o
  where o.customer_id = cu.customer_id and o.order_status <> 'cancelled'
) oc on true;

comment on view analytics.dim_customer is
  'One row per registered customer: signup month, source, shipping region, order count and segment. Names, emails, phone numbers and addresses are not included. Cancelled orders are not counted.';

-- ---------------------------------------------------------------------------
-- dim_metal_price: the monthly cost driver
-- ---------------------------------------------------------------------------
create or replace view analytics.dim_metal_price as
select
  mp.price_date,
  mp.metal,
  mp.price_usd_per_oz,
  mp.usd_php_rate,
  mp.price_php_per_gram,
  round((mp.price_php_per_gram / nullif(lag(mp.price_php_per_gram) over w, 0) - 1) * 100, 2) as change_pct_vs_prev_month,
  round(mp.price_php_per_gram / first_value(mp.price_php_per_gram) over w * 100, 1)           as index_first_month_100
from app.metal_prices mp
window w as (partition by mp.metal order by mp.price_date);

comment on view analytics.dim_metal_price is
  'Monthly simulated metal prices in PHP per gram, with the month-on-month change and an index where the first month is 100.';
