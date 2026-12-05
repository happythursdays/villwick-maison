-- 0022_dashboard_funnel_products_pricing.sql
-- Maison Vill-Wick (villwick-maison), milestone M6 (in-site dashboards, part 2).
--
-- Gives the admin Analytics page its Funnel and carts, Products and Pricing tabs.
--
--   1. analytics.session_activity gains the checkout sign-in prompt flags, and a
--      new table, analytics.product_activity, keeps one row per visit and product
--      viewed or added to cart. The same triggers from 0021 keep both current.
--   2. analytics.session_funnel and analytics.cart_outcomes gain the extra
--      columns these tabs need (sign-in prompt, cart value band, recovery).
--   3. app.analytics_funnel(): the Funnel and carts tab.
--   4. app.analytics_products(): the Products tab.
--   5. app.analytics_pricing(): the Pricing tab.
--
-- Like 0020, the tab functions check for a Super Admin or Data Scientist, read
-- the analytics layer only and return totals, never customer details.
-- Requires 0001 to 0021. Run once in the Supabase SQL editor; the first run
-- fills the new columns and table from the stored clicks, which can take a minute.

-- ---------------------------------------------------------------------------
-- 1. Summary tables
-- ---------------------------------------------------------------------------

alter table analytics.session_activity
  add column if not exists checkout_signin_prompted boolean not null default false,
  add column if not exists signin_prompt_dropped boolean not null default false;

comment on column analytics.session_activity.signin_prompt_dropped is
  'Prompted to sign in for checkout, with no sign_up or login afterward. Same rule as analytics.fact_sessions.';

create table if not exists analytics.product_activity (
  session_id  uuid not null references app.sessions (session_id) on delete cascade,
  product_id  bigint not null,
  viewed      boolean not null,
  added       boolean not null,
  primary key (session_id, product_id)
);

comment on table analytics.product_activity is
  'One row per visit and product the visit viewed or added to cart. Kept current by triggers on app.events (migration 0022).';

alter table analytics.product_activity enable row level security;
revoke all on analytics.product_activity from public, anon, authenticated;

-- The rebuild from 0021, now filling the sign-in columns and the product rows too
create or replace function analytics.rebuild_session_activity(p_sessions uuid[])
returns void
language sql
security definer
set search_path = ''
as $$
  delete from analytics.session_activity a
   where a.session_id = any (p_sessions)
     and not exists (select 1 from app.events e where e.session_id = a.session_id);

  insert into analytics.session_activity as a
    (session_id, event_count, first_event_at, last_event_at, viewed_product, added_to_cart,
     began_checkout, purchased, checkout_signin_prompted, signin_prompt_dropped)
  select g.session_id, g.event_count, g.first_event_at, g.last_event_at, g.viewed_product, g.added_to_cart,
         g.began_checkout, g.purchased, g.prompted,
         g.prompted and not coalesce(g.last_auth_at >= g.prompt_at, false)
    from (
      select e.session_id,
             count(*)::int                                   as event_count,
             min(e.event_timestamp)                          as first_event_at,
             max(e.event_timestamp)                          as last_event_at,
             bool_or(e.event_name = 'view_item')             as viewed_product,
             bool_or(e.event_name = 'add_to_cart')           as added_to_cart,
             bool_or(e.event_name = 'begin_checkout')        as began_checkout,
             bool_or(e.event_name = 'purchase')              as purchased,
             -- a checkout prompt has no reason; a wishlist prompt says so
             bool_or(e.event_name = 'signin_prompted'
                     and coalesce(e.properties ->> 'reason', '') <> 'wishlist') as prompted,
             min(e.event_timestamp) filter (where e.event_name = 'signin_prompted'
                     and coalesce(e.properties ->> 'reason', '') <> 'wishlist') as prompt_at,
             max(e.event_timestamp) filter (where e.event_name in ('sign_up', 'login')) as last_auth_at
        from app.events e
       where e.session_id = any (p_sessions)
       group by e.session_id
    ) g
  on conflict (session_id) do update set
    event_count              = excluded.event_count,
    first_event_at           = excluded.first_event_at,
    last_event_at            = excluded.last_event_at,
    viewed_product           = excluded.viewed_product,
    added_to_cart            = excluded.added_to_cart,
    began_checkout           = excluded.began_checkout,
    purchased                = excluded.purchased,
    checkout_signin_prompted = excluded.checkout_signin_prompted,
    signin_prompt_dropped    = excluded.signin_prompt_dropped;

  delete from analytics.product_activity p where p.session_id = any (p_sessions);

  insert into analytics.product_activity (session_id, product_id, viewed, added)
  select e.session_id, e.product_id,
         bool_or(e.event_name = 'view_item'),
         bool_or(e.event_name = 'add_to_cart')
    from app.events e
   where e.session_id = any (p_sessions)
     and e.product_id is not null
     and e.event_name in ('view_item', 'add_to_cart')
   group by e.session_id, e.product_id;
$$;

revoke execute on function analytics.rebuild_session_activity(uuid[]) from public, anon, authenticated;

create or replace function analytics.events_truncated()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  truncate analytics.session_activity;
  truncate analytics.product_activity;
  return null;
end;
$$;

-- Fill the new columns and table from the stored clicks
with g as (
  select e.session_id,
         bool_or(e.event_name = 'signin_prompted'
                 and coalesce(e.properties ->> 'reason', '') <> 'wishlist') as prompted,
         min(e.event_timestamp) filter (where e.event_name = 'signin_prompted'
                 and coalesce(e.properties ->> 'reason', '') <> 'wishlist') as prompt_at,
         max(e.event_timestamp) filter (where e.event_name in ('sign_up', 'login')) as last_auth_at
    from app.events e
   where e.event_name in ('signin_prompted', 'sign_up', 'login')
   group by e.session_id
)
update analytics.session_activity a
   set checkout_signin_prompted = g.prompted,
       signin_prompt_dropped = g.prompted and not coalesce(g.last_auth_at >= g.prompt_at, false)
  from g
 where g.session_id = a.session_id;

insert into analytics.product_activity (session_id, product_id, viewed, added)
select e.session_id, e.product_id,
       bool_or(e.event_name = 'view_item'),
       bool_or(e.event_name = 'add_to_cart')
  from app.events e
 where e.product_id is not null
   and e.event_name in ('view_item', 'add_to_cart')
 group by e.session_id, e.product_id
on conflict (session_id, product_id) do update set viewed = excluded.viewed, added = excluded.added;

analyze analytics.session_activity;
analyze analytics.product_activity;

-- ---------------------------------------------------------------------------
-- 2. Views with the extra columns (new columns go at the end)
-- ---------------------------------------------------------------------------

create or replace view analytics.session_funnel as
select
  s.session_id,
  s.data_origin,
  s.device_type,
  s.traffic_source,
  s.started_at,
  analytics.ph_date(s.started_at)              as started_date,
  coalesce(a.is_bot_suspect, false)            as is_bot_suspect,
  coalesce(a.viewed_product, false)            as viewed_product,
  coalesce(a.added_to_cart, false)             as added_to_cart,
  coalesce(a.began_checkout, false)            as began_checkout,
  coalesce(a.purchased, false)                 as purchased,
  coalesce(a.checkout_signin_prompted, false)  as checkout_signin_prompted,
  coalesce(a.signin_prompt_dropped, false)     as signin_prompt_dropped
from app.sessions s
left join analytics.session_activity a on a.session_id = s.session_id;

create or replace view analytics.cart_outcomes as
select
  c.cart_id,
  s.data_origin,
  s.device_type,
  s.traffic_source,
  analytics.ph_date(c.created_at)                           as created_date,
  (c.updated_at + interval '24 hours' <= w.data_end)        as is_decided,
  (c.updated_at + interval '24 hours' <= w.data_end
   and not exists (
     select 1 from app.checkout_sessions cs
      where cs.cart_id = c.cart_id
        and cs.started_at <= c.updated_at + interval '24 hours'))  as abandoned_24h,
  v.cart_value,
  -- same bands as analytics.fact_carts
  case
    when v.cart_value < 10000 then '1: under 10,000'
    when v.cart_value < 30000 then '2: 10,000 to 30,000'
    when v.cart_value < 80000 then '3: 30,000 to 80,000'
    else                           '4: 80,000 and over'
  end                                                       as value_band,
  -- days from the last cart activity to the customer's next order within 7 days
  (select extract(epoch from (min(o.placed_at) - c.updated_at)) / 86400
     from app.orders o
    where c.customer_id is not null
      and o.customer_id = c.customer_id
      and o.order_status <> 'cancelled'
      and o.placed_at > c.updated_at
      and o.placed_at <= c.updated_at + interval '7 days')  as days_to_next_order
from app.carts c
join app.sessions s on s.session_id = c.session_id
cross join analytics.data_window w
cross join lateral (
  select coalesce(sum(ci.quantity * ci.unit_price_at_add) filter (where ci.removed_at is null), 0) as cart_value
    from app.cart_items ci
   where ci.cart_id = c.cart_id
) v;

revoke all on analytics.session_funnel from public, anon, authenticated;
revoke all on analytics.cart_outcomes from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Funnel and carts tab
-- ---------------------------------------------------------------------------

create or replace function app.analytics_funnel(
  p_months integer default 6,
  p_compare text default 'previous',
  p_device text default null,
  p_source text default null,
  p_origin text default 'synthetic'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_period jsonb;
  v_from date;
  v_to date;
  v_pfrom date;
  v_pto date;
  v_lo timestamptz;
  v_hi timestamptz;
  v_sessions jsonb;
  v_carts jsonb;
begin
  perform app.check_analytics_staff();
  perform app.an_check_filters(p_device, p_source);
  v_period := app.an_period(p_months, p_compare, p_origin);
  if not (v_period ->> 'has_data')::boolean then
    return jsonb_build_object('period', v_period);
  end if;
  v_from := (v_period ->> 'from')::date;
  v_to := (v_period ->> 'to')::date;
  v_pfrom := (v_period ->> 'prev_from')::date;
  v_pto := (v_period ->> 'prev_to')::date;
  -- a wider instant range lets the started_at index narrow the visits first
  v_lo := (v_from - 1)::timestamp at time zone 'Asia/Manila';
  v_hi := (v_to + 2)::timestamp at time zone 'Asia/Manila';
  v_sessions := app.an_sessions(v_from, v_to, v_pfrom, v_pto, p_device, p_source, p_origin);
  v_carts := app.an_carts(v_from, v_to, v_pfrom, v_pto, p_device, p_source, p_origin);

  return jsonb_build_object(
    'period', v_period,
    'now', (v_sessions -> 'now') || (v_carts -> 'now'),
    'before', (v_sessions -> 'before') || (v_carts -> 'before'),
    -- funnel steps by device and by traffic source, and the checkout sign-in prompt,
    -- from one pass over the period's visits (bots left out)
    'visits', (
      with v as materialized (
        select f.device_type, f.traffic_source, f.viewed_product, f.added_to_cart, f.began_checkout,
               f.purchased, f.checkout_signin_prompted, f.signin_prompt_dropped
          from analytics.session_funnel f
         where f.started_at >= v_lo and f.started_at < v_hi
           and f.started_date between v_from and v_to
           and not f.is_bot_suspect
           and (f.viewed_product or f.checkout_signin_prompted)
           and (p_origin = 'both' or f.data_origin = p_origin)
           and (p_device is null or f.device_type = p_device)
           and (p_source is null or f.traffic_source = p_source)
      )
      select jsonb_build_object(
        'devices', (
          select coalesce(jsonb_agg(t order by t.viewed desc), '[]'::jsonb)
            from (select device_type as device, count(*)::int as viewed,
                         count(*) filter (where added_to_cart)::int  as added_to_cart,
                         count(*) filter (where began_checkout)::int as began_checkout,
                         count(*) filter (where purchased)::int      as purchased
                    from v where viewed_product group by device_type) t),
        'sources', (
          select coalesce(jsonb_agg(t order by t.viewed desc), '[]'::jsonb)
            from (select traffic_source as source, count(*)::int as viewed,
                         count(*) filter (where purchased)::int as purchased
                    from v where viewed_product group by traffic_source) t),
        -- visits asked to sign in at checkout (guests only see the prompt), and how many left without signing in
        'signin', (
          select jsonb_build_object(
                   'prompted', count(*),
                   'dropped', count(*) filter (where signin_prompt_dropped),
                   'by_device', coalesce((
                      select jsonb_agg(d order by d.device)
                        from (select device_type as device, count(*)::int as prompted,
                                     count(*) filter (where signin_prompt_dropped)::int as dropped
                               from v where checkout_signin_prompted group by device_type) d), '[]'::jsonb))
            from v where checkout_signin_prompted)
      )
    ),
    -- checkouts started in the period: how far each got, and how many ended without a purchase
    'checkout', (
      select jsonb_build_object(
               'started', count(*),
               'decided', count(*) filter (where c.outcome in ('purchased', 'abandoned')),
               'abandoned', count(*) filter (where c.outcome = 'abandoned'),
               'cart_review', count(*) filter (where c.last_step_number >= 1),
               'shipping', count(*) filter (where c.last_step_number >= 2),
               'payment', count(*) filter (where c.last_step_number >= 3),
               'review', count(*) filter (where c.last_step_number >= 4),
               'purchased', count(*) filter (where c.outcome = 'purchased'))
        from analytics.fact_checkouts c
       where c.started_date between v_from and v_to
         and (p_origin = 'both' or c.data_origin = p_origin)
         and (p_device is null or split_part(c.channel_key, ' / ', 1) = p_device)
         and (p_source is null or split_part(c.channel_key, ' / ', 2) = p_source)
    ),
    -- decided carts by value band, and recovery of abandoned carts within 7 days
    'bands', (
      select coalesce(jsonb_agg(t order by t.band), '[]'::jsonb)
        from (
          select c.value_band as band, count(*)::int as decided,
                 count(*) filter (where c.abandoned_24h)::int as abandoned
            from analytics.cart_outcomes c
           where c.created_date between v_from and v_to and c.is_decided
             and (p_origin = 'both' or c.data_origin = p_origin)
             and (p_device is null or c.device_type = p_device)
             and (p_source is null or c.traffic_source = p_source)
           group by c.value_band
        ) t
    ),
    'recovery', (
      select jsonb_build_object(
               'abandoned', count(*),
               'recovered', count(*) filter (where c.days_to_next_order is not null),
               'median_days', round((percentile_cont(0.5) within group (order by c.days_to_next_order))::numeric, 1))
        from analytics.cart_outcomes c
       where c.created_date between v_from and v_to and c.abandoned_24h
         and (p_origin = 'both' or c.data_origin = p_origin)
         and (p_device is null or c.device_type = p_device)
         and (p_source is null or c.traffic_source = p_source)
    )
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Products tab
-- ---------------------------------------------------------------------------

create or replace function app.analytics_products(
  p_months integer default 6,
  p_compare text default 'previous',
  p_device text default null,
  p_source text default null,
  p_origin text default 'synthetic'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_period jsonb;
  v_from date;
  v_to date;
  v_pfrom date;
  v_pto date;
begin
  perform app.check_analytics_staff();
  perform app.an_check_filters(p_device, p_source);
  v_period := app.an_period(p_months, p_compare, p_origin);
  if not (v_period ->> 'has_data')::boolean then
    return jsonb_build_object('period', v_period);
  end if;
  v_from := (v_period ->> 'from')::date;
  v_to := (v_period ->> 'to')::date;
  v_pfrom := (v_period ->> 'prev_from')::date;
  v_pto := (v_period ->> 'prev_to')::date;

  return jsonb_build_object(
    'period', v_period,
    -- every product: visits that viewed it, how many of those added it, units, revenue and margin
    'products', (
      with views as (
        select pa.product_id,
               count(*) filter (where pa.viewed)::int               as viewed,
               count(*) filter (where pa.viewed and pa.added)::int  as added
          from analytics.product_activity pa
          join analytics.session_funnel f on f.session_id = pa.session_id
         where f.started_at >= (v_from - 1)::timestamp at time zone 'Asia/Manila'
           and f.started_at <  (v_to + 2)::timestamp at time zone 'Asia/Manila'
           and f.started_date between v_from and v_to
           and not f.is_bot_suspect
           and (p_origin = 'both' or f.data_origin = p_origin)
           and (p_device is null or f.device_type = p_device)
           and (p_source is null or f.traffic_source = p_source)
         group by pa.product_id
      ),
      sales as (
        select i.product_id,
               -- units of completed orders, net of refunds, as on the Sales tab
               coalesce(sum(i.quantity - i.refunded_qty) filter (where i.delivered_date between v_from and v_to
                                                              and i.revenue_state = 'recognized'), 0)::int as units,
               coalesce(sum(i.net_sales) filter (where i.delivered_date between v_from and v_to), 0)    as revenue,
               coalesce(sum(i.gross_margin) filter (where i.delivered_date between v_from and v_to), 0) as gross_margin,
               case when v_pfrom is null then null
                    else coalesce(sum(i.net_sales) filter (where i.delivered_date between v_pfrom and v_pto), 0) end as revenue_before,
               coalesce(sum(i.delivered_qty) filter (where i.delivered_date between v_from and v_to), 0)::int as delivered_units,
               coalesce(sum(i.refunded_qty) filter (where i.delivered_date between v_from and v_to), 0)::int  as refunded_units
          from analytics.fact_order_items i
         where (i.delivered_date between v_from and v_to
                or (v_pfrom is not null and i.delivered_date between v_pfrom and v_pto))
           and (p_origin = 'both' or i.data_origin = p_origin)
           and (p_device is null or split_part(i.channel_key, ' / ', 1) = p_device)
           and (p_source is null or split_part(i.channel_key, ' / ', 2) = p_source)
         group by i.product_id
      )
      select coalesce(jsonb_agg(jsonb_build_object(
               'product_id', d.product_id,
               'product_name', d.product_name,
               'category', d.category,
               'collection', d.collection,
               'metal', d.metal_family,
               'price_tier', d.price_tier,
               'set_name', d.set_name,
               'is_active', d.is_active,
               'viewed', coalesce(v.viewed, 0),
               'added', coalesce(v.added, 0),
               'units', coalesce(s.units, 0),
               'revenue', coalesce(s.revenue, 0),
               'gross_margin', coalesce(s.gross_margin, 0),
               'revenue_before', s.revenue_before,
               'delivered_units', coalesce(s.delivered_units, 0),
               'refunded_units', coalesce(s.refunded_units, 0)
             ) order by coalesce(s.revenue, 0) desc, d.product_name), '[]'::jsonb)
        from analytics.dim_product d
        left join views v on v.product_id = d.product_id
        left join sales s on s.product_id = d.product_id
    ),
    -- wishlist saves in the period, and how many the same customer bought within 30 days;
    -- saves less than 30 days before the end of the data are left out
    'wishlist', (
      select coalesce(jsonb_agg(t order by t.category), '[]'::jsonb)
        from (
          select d.category,
                 count(*)::int as saved,
                 count(*) filter (where w.purchased_30d)::int as bought
            from analytics.fact_wishlist w
            join analytics.dim_product d on d.product_id = w.product_id
            join analytics.dim_customer c on c.customer_id = w.customer_id
           where w.added_date between v_from and v_to
             and w.added_date + 30 <= (v_period ->> 'last_day')::date
             and (p_origin = 'both' or c.data_origin = p_origin)
           group by d.category
        ) t
    ),
    -- orders with a set ring: share that also hold the same set's pendant or earrings, or another ring
    'with_ring', (
      with orders as (
        select i.order_id, d.product_id, d.bundle_id, d.category, d.is_set_piece
          from analytics.fact_order_items i
          join analytics.dim_product d on d.product_id = i.product_id
         where i.revenue_state = 'recognized'
           and i.delivered_date between v_from and v_to
           and (p_origin = 'both' or i.data_origin = p_origin)
           and (p_device is null or split_part(i.channel_key, ' / ', 1) = p_device)
           and (p_source is null or split_part(i.channel_key, ' / ', 2) = p_source)
      ),
      ring_orders as (
        select distinct o.order_id, o.product_id, o.bundle_id
          from orders o
         where o.category = 'Rings' and o.is_set_piece
      )
      select jsonb_build_object(
               'orders', count(distinct r.order_id),
               'pendant', count(distinct r.order_id) filter (where exists (
                   select 1 from orders o where o.order_id = r.order_id and o.bundle_id = r.bundle_id and o.category = 'Necklaces')),
               'earrings', count(distinct r.order_id) filter (where exists (
                   select 1 from orders o where o.order_id = r.order_id and o.bundle_id = r.bundle_id and o.category = 'Earrings')),
               'another_ring', count(distinct r.order_id) filter (where exists (
                   select 1 from orders o where o.order_id = r.order_id and o.category = 'Rings' and o.product_id <> r.product_id)))
        from ring_orders r
    )
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Pricing tab
-- ---------------------------------------------------------------------------

create or replace function app.analytics_pricing(
  p_months integer default 6,
  p_compare text default 'previous',
  p_device text default null,
  p_source text default null,
  p_origin text default 'synthetic'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_period jsonb;
  v_from date;
  v_to date;
  v_first date;
  v_last date;
begin
  perform app.check_analytics_staff();
  perform app.an_check_filters(p_device, p_source);
  v_period := app.an_period(p_months, p_compare, p_origin);
  if not (v_period ->> 'has_data')::boolean then
    return jsonb_build_object('period', v_period);
  end if;
  v_from := (v_period ->> 'from')::date;
  v_to := (v_period ->> 'to')::date;
  v_first := (v_period ->> 'first_day')::date;
  v_last := (v_period ->> 'last_day')::date;

  return jsonb_build_object(
    'period', v_period,
    -- gross margin by delivery month, and the list-price changes that took effect that month
    'months', (
      with months as (
        select generate_series(v_from, v_to, interval '1 month')::date as month
      ),
      m as (
        select date_trunc('month', i.delivered_date)::date as month,
               sum(i.net_sales) as revenue, sum(i.gross_margin) as gross_margin
          from analytics.fact_order_items i
         where i.revenue_state = 'recognized'
           and i.delivered_date between v_from and v_to
           and (p_origin = 'both' or i.data_origin = p_origin)
           and (p_device is null or split_part(i.channel_key, ' / ', 1) = p_device)
           and (p_source is null or split_part(i.channel_key, ' / ', 2) = p_source)
         group by 1
      ),
      pc as (
        select date_trunc('month', c.effective_date)::date as month,
               count(*) filter (where c.is_increase)::int as increases,
               count(*) filter (where not c.is_increase)::int as decreases,
               round(avg(c.change_pct), 1) as avg_change_pct
          from analytics.fact_price_changes c
         where c.effective_date between v_from and v_to
         group by 1
      )
      select coalesce(jsonb_agg(jsonb_build_object(
               'month', mo.month,
               'revenue', coalesce(m.revenue, 0),
               'gross_margin', coalesce(m.gross_margin, 0),
               'margin_pct', case when m.revenue > 0 then round(m.gross_margin / m.revenue * 100, 1) end,
               'increases', coalesce(pc.increases, 0),
               'decreases', coalesce(pc.decreases, 0),
               'avg_change_pct', pc.avg_change_pct
             ) order by mo.month), '[]'::jsonb)
        from months mo
        left join m on m.month = mo.month
        left join pc on pc.month = mo.month
    ),
    -- each repricing day: average change, and units per day of the repriced products
    -- in the 30 days before and after, by order date (cancelled orders left out)
    'repricings', (
      with days as (
        select c.effective_date,
               count(*)::int as variants,
               count(*) filter (where c.is_increase)::int as increases,
               round(avg(c.change_pct), 1) as avg_change_pct,
               array_agg(distinct c.product_id) as products
          from analytics.fact_price_changes c
         where c.effective_date between v_from and v_to
         group by c.effective_date
      )
      select coalesce(jsonb_agg(jsonb_build_object(
               'date', d.effective_date,
               'variants', d.variants,
               'increases', d.increases,
               'avg_change_pct', d.avg_change_pct,
               'units_before', u.before_units,
               'units_after', u.after_units,
               'days_before', least(30, d.effective_date - v_first),
               'days_after', least(30, v_last - d.effective_date + 1),
               -- promotion days inside each window, so the text can flag them
               'promo_days_before', (select count(*) from analytics.dim_date dd
                                      where dd.has_promotion and dd.date_key >= d.effective_date - 30 and dd.date_key < d.effective_date),
               'promo_days_after', (select count(*) from analytics.dim_date dd
                                     where dd.has_promotion and dd.date_key >= d.effective_date and dd.date_key < d.effective_date + 30)
             ) order by d.effective_date), '[]'::jsonb)
        from days d
        cross join lateral (
          select coalesce(sum(i.quantity) filter (where i.placed_date >= d.effective_date - 30 and i.placed_date < d.effective_date), 0)::int as before_units,
                 coalesce(sum(i.quantity) filter (where i.placed_date >= d.effective_date and i.placed_date < d.effective_date + 30), 0)::int as after_units
            from analytics.fact_order_items i
           where i.product_id = any (d.products)
             and i.order_status <> 'cancelled'
             and i.placed_date >= d.effective_date - 30 and i.placed_date < d.effective_date + 30
             and (p_origin = 'both' or i.data_origin = p_origin)
             and (p_device is null or split_part(i.channel_key, ' / ', 1) = p_device)
             and (p_source is null or split_part(i.channel_key, ' / ', 2) = p_source)
        ) u
    ),
    -- order days with a promotion running against the other days, by order date
    'promo_days', (
      with days as (
        select dd.date_key, dd.has_promotion
          from analytics.dim_date dd
         where dd.date_key between greatest(v_from, v_first) and least(v_to, v_last)
      ),
      sold as (
        select i.placed_date,
               sum(i.quantity) as units,
               sum(i.net_before_returns) as net,
               sum(i.cost_before_returns) as cost
          from analytics.fact_order_items i
         where i.order_status <> 'cancelled'
           and i.placed_date between v_from and v_to
           and (p_origin = 'both' or i.data_origin = p_origin)
           and (p_device is null or split_part(i.channel_key, ' / ', 1) = p_device)
           and (p_source is null or split_part(i.channel_key, ' / ', 2) = p_source)
         group by i.placed_date
      )
      select coalesce(jsonb_agg(jsonb_build_object(
               'promotion', t.has_promotion,
               'days', t.days,
               'units', t.units,
               'units_per_day', round(t.units::numeric / nullif(t.days, 0), 2),
               'margin_pct', case when t.net > 0 then round((t.net - t.cost) / t.net * 100, 1) end
             ) order by t.has_promotion desc), '[]'::jsonb)
        from (
          select d.has_promotion, count(*)::int as days, coalesce(sum(s.units), 0)::int as units,
                 coalesce(sum(s.net), 0) as net, coalesce(sum(s.cost), 0) as cost
            from days d
            left join sold s on s.placed_date = d.date_key
           group by d.has_promotion
        ) t
    ),
    'tiers', (
      select coalesce(jsonb_agg(t order by t.sort), '[]'::jsonb)
        from (
          select d.price_tier as tier,
                 case d.price_tier when 'Entry' then 1 when 'Core' then 2 else 3 end as sort,
                 coalesce(sum(i.net_sales), 0) as revenue,
                 coalesce(sum(i.quantity - i.refunded_qty), 0)::int as units,
                 coalesce(sum(i.gross_margin), 0) as gross_margin
            from analytics.fact_order_items i
            join analytics.dim_product d on d.product_id = i.product_id
           where i.revenue_state = 'recognized'
             and i.delivered_date between v_from and v_to
             and (p_origin = 'both' or i.data_origin = p_origin)
             and (p_device is null or split_part(i.channel_key, ' / ', 1) = p_device)
             and (p_source is null or split_part(i.channel_key, ' / ', 2) = p_source)
           group by d.price_tier
        ) t
    ),
    -- metal prices for the months shown, indexed to the first month shown = 100
    'metals', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'month', m.price_date, 'metal', m.metal,
               'php_per_gram', m.price_php_per_gram,
               'index', round(m.price_php_per_gram / nullif(b.price_php_per_gram, 0) * 100, 1)
             ) order by m.metal, m.price_date), '[]'::jsonb)
        from analytics.dim_metal_price m
        join lateral (
          select b0.price_php_per_gram from analytics.dim_metal_price b0
           where b0.metal = m.metal and b0.price_date >= v_from
           order by b0.price_date limit 1
        ) b on true
       where m.price_date between v_from and v_to
    )
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------

revoke execute on function app.analytics_funnel(integer, text, text, text, text) from public, anon;
revoke execute on function app.analytics_products(integer, text, text, text, text) from public, anon;
revoke execute on function app.analytics_pricing(integer, text, text, text, text) from public, anon;

grant execute on function app.analytics_funnel(integer, text, text, text, text) to authenticated;
grant execute on function app.analytics_products(integer, text, text, text, text) to authenticated;
grant execute on function app.analytics_pricing(integer, text, text, text, text) to authenticated;
