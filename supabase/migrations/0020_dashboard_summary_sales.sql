-- 0020_dashboard_summary_sales.sql
-- Maison Vill-Wick (villwick-maison), milestone M6 (in-site dashboards, part 1).
--
-- Gives the admin Analytics page its Summary and Sales numbers.
--
--   1. app.check_analytics_staff(): only a Super Admin or Data Scientist passes.
--   2. Building blocks (not callable from the browser). Each one totals the
--      analytics views for one date range and one set of filters:
--      app.an_period(), app.an_sales(), app.an_sessions(), app.an_carts(),
--      app.an_months().
--   3. app.analytics_summary(): the Summary tab.
--   4. app.analytics_sales(): the Sales tab.
--
-- The dashboards read the analytics views only, and only totals leave the
-- database: no customer IDs, names, emails or addresses. The views stay closed
-- to the browser (0011); these functions run with the owner's rights and check
-- the staff role first.
--
-- Filters
--   p_months   3, 6 or 12 calendar months ending with the last month of data,
--              or 0 for every month of data.
--   p_compare  'previous' (the months just before), 'last_year' (the same
--              months a year earlier) or 'none'.
--   p_device   'mobile', 'desktop', 'tablet', or null for all devices.
--   p_source   a traffic source such as 'organic', or null for all channels.
--   p_origin   'synthetic' (simulated), 'live' (real sign-ups and orders) or
--              'both'. The period ends at the last day of the chosen data.
--
-- Metric rules follow blueprint section 9: revenue is net product sales of
-- completed orders, dated by delivery; orders are completed orders; AOV is
-- revenue / orders; conversion is purchasing sessions / non-bot sessions that
-- viewed a product; cart abandonment counts decided carts only; return rate is
-- items refunded / items delivered.
--
-- Requires 0001 to 0019. Run once in the Supabase SQL editor.

-- ---------------------------------------------------------------------------
-- 1. Role check
-- ---------------------------------------------------------------------------

create or replace function app.check_analytics_staff()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if app.my_staff_role() is null or app.my_staff_role() not in ('super_admin', 'data_scientist') then
    raise exception 'Only a Super Admin or Data Scientist can open the dashboards.' using errcode = '42501';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Building blocks
-- ---------------------------------------------------------------------------

-- The months to show and the months to compare with
create or replace function app.an_period(p_months integer, p_compare text, p_origin text)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_first date;
  v_last date;
  v_months integer;
  v_to date;
  v_from date;
  v_prev_from date;
  v_prev_to date;
begin
  if p_months is null or p_months not in (0, 3, 6, 12) then
    raise exception 'Choose 3, 6 or 12 months, or all data.' using errcode = '22023';
  end if;
  if p_compare is null or p_compare not in ('previous', 'last_year', 'none') then
    raise exception 'Compare with the previous period, the same period last year, or nothing.' using errcode = '22023';
  end if;
  if p_origin is null or p_origin not in ('synthetic', 'live', 'both') then
    raise exception 'Choose simulated data, real data or both.' using errcode = '22023';
  end if;

  select min(s.started_date), max(s.started_date) into v_first, v_last
    from analytics.fact_sessions s
   where p_origin = 'both' or s.data_origin = p_origin;

  if v_last is null then
    return jsonb_build_object('has_data', false);
  end if;

  v_to := (date_trunc('month', v_last) + interval '1 month - 1 day')::date;
  v_months := case when p_months = 0
                   then (extract(year from age(date_trunc('month', v_last), date_trunc('month', v_first))) * 12
                         + extract(month from age(date_trunc('month', v_last), date_trunc('month', v_first))))::int + 1
                   else p_months end;
  v_from := (date_trunc('month', v_last) - make_interval(months => v_months - 1))::date;

  if p_compare = 'previous' then
    v_prev_from := (v_from - make_interval(months => v_months))::date;
  elsif p_compare = 'last_year' then
    v_prev_from := (v_from - interval '12 months')::date;
  end if;
  if v_prev_from is not null then
    v_prev_to := (v_prev_from + make_interval(months => v_months) - interval '1 day')::date;
  end if;

  return jsonb_build_object(
    'has_data', true,
    'first_day', v_first,
    'last_day', v_last,
    'months', v_months,
    'from', v_from,
    'to', v_to,
    -- a comparison needs data in its months; partly covered periods are flagged
    'prev_from', case when v_prev_to >= v_first then v_prev_from end,
    'prev_to', case when v_prev_to >= v_first then v_prev_to end,
    'prev_complete', coalesce(v_prev_from >= date_trunc('month', v_first)::date, false)
  );
end;
$$;

-- The building blocks below total the chosen months ('now') and the comparison
-- months ('before') in one pass over each view. With no comparison, p_pfrom and
-- p_pto are null and only 'now' is filled.

-- Money and order totals for completed orders delivered in the range
create or replace function app.an_sales(p_from date, p_to date, p_pfrom date, p_pto date,
                                        p_device text, p_source text, p_origin text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with items as (
    select case when i.delivered_date between p_from and p_to then 'now' else 'before' end as tag, i.*
      from analytics.fact_order_items i
     where (i.delivered_date between p_from and p_to or i.delivered_date between p_pfrom and p_pto)
       and (p_origin = 'both' or i.data_origin = p_origin)
       and (p_device is null or split_part(i.channel_key, ' / ', 1) = p_device)
       and (p_source is null or split_part(i.channel_key, ' / ', 2) = p_source)
  ),
  orders as (
    select case when o.delivered_date between p_from and p_to then 'now' else 'before' end as tag, o.*
      from analytics.fact_orders o
     where (o.delivered_date between p_from and p_to or o.delivered_date between p_pfrom and p_pto)
       and (p_origin = 'both' or o.data_origin = p_origin)
       and (p_device is null or split_part(o.channel_key, ' / ', 1) = p_device)
       and (p_source is null or split_part(o.channel_key, ' / ', 2) = p_source)
  ),
  tags as (
    select 'now' as tag union all select 'before' where p_pfrom is not null
  ),
  i as (
    select
      tag,
      coalesce(sum(net_sales) filter (where revenue_state = 'recognized'), 0)          as revenue,
      coalesce(sum(gross_sales) filter (where revenue_state = 'recognized'), 0)        as gross_sales,
      coalesce(sum(promotion_discount) filter (where revenue_state = 'recognized'), 0) as promotion_discount,
      coalesce(sum(set_discount) filter (where revenue_state = 'recognized'), 0)       as set_discount,
      coalesce(sum(refund_amount) filter (where revenue_state = 'recognized'), 0)      as refunds,
      coalesce(sum(cogs) filter (where revenue_state = 'recognized'), 0)               as cogs,
      coalesce(sum(gross_margin) filter (where revenue_state = 'recognized'), 0)       as gross_margin,
      coalesce(sum(quantity - refunded_qty) filter (where revenue_state = 'recognized'), 0) as units,
      coalesce(sum(delivered_qty), 0)                                                  as delivered_units,
      coalesce(sum(refunded_qty), 0)                                                   as refunded_units,
      -- delivered but still inside the 7-day return window
      coalesce(sum(net_before_returns) filter (where revenue_state = 'pending'), 0)    as pending_revenue
    from items
    group by tag
  ),
  o as (
    select
      tag,
      count(*) filter (where is_completed)                as orders,
      coalesce(sum(shipping_revenue), 0)                  as shipping,
      coalesce(sum(tax_collected), 0)                     as tax
    from orders
    group by tag
  ),
  t as (
    select tags.tag,
           coalesce(i.revenue, 0) as revenue, coalesce(i.gross_sales, 0) as gross_sales,
           coalesce(i.promotion_discount, 0) as promotion_discount, coalesce(i.set_discount, 0) as set_discount,
           coalesce(i.refunds, 0) as refunds, coalesce(i.cogs, 0) as cogs, coalesce(i.gross_margin, 0) as gross_margin,
           coalesce(i.units, 0) as units, coalesce(i.delivered_units, 0) as delivered_units,
           coalesce(i.refunded_units, 0) as refunded_units, coalesce(i.pending_revenue, 0) as pending_revenue,
           coalesce(o.orders, 0) as orders, coalesce(o.shipping, 0) as shipping, coalesce(o.tax, 0) as tax
      from tags
      left join i on i.tag = tags.tag
      left join o on o.tag = tags.tag
  )
  select jsonb_object_agg(tag, jsonb_build_object(
    'revenue', revenue,
    'orders', orders,
    'aov', case when orders > 0 then round(revenue / orders, 2) end,
    'aov_with_shipping', case when orders > 0 then round((revenue + shipping) / orders, 2) end,
    'units', units,
    'gross_sales', gross_sales,
    'promotion_discount', promotion_discount,
    'set_discount', set_discount,
    'refunds', refunds,
    'cogs', cogs,
    'gross_margin', gross_margin,
    'margin_pct', case when revenue > 0 then round(gross_margin / revenue * 100, 1) end,
    'shipping', shipping,
    'tax', tax,
    'delivered_units', delivered_units,
    'refunded_units', refunded_units,
    'return_rate', case when delivered_units > 0 then round(refunded_units::numeric / delivered_units * 100, 1) end,
    'pending_revenue', pending_revenue
  ))
  from t;
$$;

-- Funnel and conversion for sessions that started in the range (bots left out)
create or replace function app.an_sessions(p_from date, p_to date, p_pfrom date, p_pto date,
                                           p_device text, p_source text, p_origin text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with s as (
    select case when started_date between p_from and p_to then 'now' else 'before' end as tag, *
      from analytics.fact_sessions
     where (started_date between p_from and p_to or started_date between p_pfrom and p_pto)
       and not is_bot_suspect
       and viewed_product
       and (p_origin = 'both' or data_origin = p_origin)
       and (p_device is null or device_type = p_device)
       and (p_source is null or traffic_source = p_source)
  ),
  tags as (
    select 'now' as tag union all select 'before' where p_pfrom is not null
  ),
  t as (
    select tags.tag,
           count(s.tag)                             as viewed,
           count(*) filter (where s.added_to_cart)  as added,
           count(*) filter (where s.began_checkout) as checkout,
           count(*) filter (where s.purchased)      as purchased
      from tags
      left join s on s.tag = tags.tag
     group by tags.tag
  )
  select jsonb_object_agg(tag, jsonb_build_object(
    'viewed', viewed,
    'added_to_cart', added,
    'began_checkout', checkout,
    'purchased', purchased,
    'conversion', case when viewed > 0 then round(purchased::numeric / viewed * 100, 2) end
  ))
  from t;
$$;

-- Cart abandonment for carts created in the range that are old enough to judge
create or replace function app.an_carts(p_from date, p_to date, p_pfrom date, p_pto date,
                                        p_device text, p_source text, p_origin text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with c as (
    select case when created_date between p_from and p_to then 'now' else 'before' end as tag, *
      from analytics.fact_carts
     where (created_date between p_from and p_to or created_date between p_pfrom and p_pto)
       and is_decided
       and (p_origin = 'both' or data_origin = p_origin)
       and (p_device is null or split_part(channel_key, ' / ', 1) = p_device)
       and (p_source is null or split_part(channel_key, ' / ', 2) = p_source)
  ),
  tags as (
    select 'now' as tag union all select 'before' where p_pfrom is not null
  ),
  t as (
    select tags.tag,
           count(c.tag)                            as decided,
           count(*) filter (where c.abandoned_24h) as abandoned
      from tags
      left join c on c.tag = tags.tag
     group by tags.tag
  )
  select jsonb_object_agg(tag, jsonb_build_object(
    'decided', decided,
    'abandoned', abandoned,
    'abandonment', case when decided > 0 then round(abandoned::numeric / decided * 100, 1) end
  ))
  from t;
$$;

-- Revenue and completed orders for each month, empty months included
create or replace function app.an_months(p_from date, p_to date, p_device text, p_source text, p_origin text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with months as (
    select generate_series(p_from, p_to, interval '1 month')::date as month
  ),
  rev as (
    select date_trunc('month', delivered_date)::date as month, sum(net_sales) as revenue
      from analytics.fact_order_items
     where revenue_state = 'recognized'
       and delivered_date between p_from and p_to
       and (p_origin = 'both' or data_origin = p_origin)
       and (p_device is null or split_part(channel_key, ' / ', 1) = p_device)
       and (p_source is null or split_part(channel_key, ' / ', 2) = p_source)
     group by 1
  ),
  ord as (
    select date_trunc('month', delivered_date)::date as month, count(*) as orders
      from analytics.fact_orders
     where is_completed
       and delivered_date between p_from and p_to
       and (p_origin = 'both' or data_origin = p_origin)
       and (p_device is null or split_part(channel_key, ' / ', 1) = p_device)
       and (p_source is null or split_part(channel_key, ' / ', 2) = p_source)
     group by 1
  ),
  promo as (
    select m.month, string_agg(p.promotion_name, ', ' order by p.start_date) as promotions
      from months m
      join analytics.dim_promotion p
        on p.start_date <= (m.month + interval '1 month - 1 day')::date and p.end_date >= m.month
     group by m.month
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'month', m.month,
           'revenue', coalesce(r.revenue, 0),
           'orders', coalesce(o.orders, 0),
           'promotions', pr.promotions
         ) order by m.month), '[]'::jsonb)
    from months m
    left join rev r on r.month = m.month
    left join ord o on o.month = m.month
    left join promo pr on pr.month = m.month;
$$;

-- Shared input check for the device and channel filters
create or replace function app.an_check_filters(p_device text, p_source text)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_device is not null and p_device not in ('mobile', 'desktop', 'tablet') then
    raise exception 'Choose mobile, desktop, tablet or all devices.' using errcode = '22023';
  end if;
  if p_source is not null and not exists (select 1 from analytics.dim_channel c where c.traffic_source = p_source) then
    raise exception 'That channel is not in the data.' using errcode = '22023';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Summary tab
-- ---------------------------------------------------------------------------

create or replace function app.analytics_summary(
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
  v_sales jsonb;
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
  v_sales := app.an_sales(v_from, v_to, v_pfrom, v_pto, p_device, p_source, p_origin);
  v_sessions := app.an_sessions(v_from, v_to, v_pfrom, v_pto, p_device, p_source, p_origin);
  v_carts := app.an_carts(v_from, v_to, v_pfrom, v_pto, p_device, p_source, p_origin);

  return jsonb_build_object(
    'period', v_period,
    'now', (v_sales -> 'now') || (v_sessions -> 'now') || (v_carts -> 'now'),
    'before', (v_sales -> 'before') || (v_sessions -> 'before') || (v_carts -> 'before'),
    'trend', app.an_months(v_from, v_to, p_device, p_source, p_origin),
    'trend_before', case when v_pfrom is not null then app.an_months(v_pfrom, v_pto, p_device, p_source, p_origin) end,
    -- top five products by revenue; units are net of refunded items
    'top_products', (
      select coalesce(jsonb_agg(t order by t.revenue desc), '[]'::jsonb)
        from (
          select d.product_name, d.category, d.set_name,
                 sum(i.quantity - i.refunded_qty)::int as units,
                 sum(i.net_sales) as revenue
            from analytics.fact_order_items i
            join analytics.dim_product d on d.product_id = i.product_id
           where i.revenue_state = 'recognized'
             and i.delivered_date between v_from and v_to
             and (p_origin = 'both' or i.data_origin = p_origin)
             and (p_device is null or split_part(i.channel_key, ' / ', 1) = p_device)
             and (p_source is null or split_part(i.channel_key, ' / ', 2) = p_source)
           group by d.product_name, d.category, d.set_name
           order by revenue desc
           limit 5
        ) t
    ),
    -- completed orders by the device they were placed on
    'devices', (
      select coalesce(jsonb_agg(t order by t.orders desc), '[]'::jsonb)
        from (
          select split_part(o.channel_key, ' / ', 1) as device, count(*)::int as orders
            from analytics.fact_orders o
           where o.is_completed
             and o.delivered_date between v_from and v_to
             and (p_origin = 'both' or o.data_origin = p_origin)
             and (p_device is null or split_part(o.channel_key, ' / ', 1) = p_device)
             and (p_source is null or split_part(o.channel_key, ' / ', 2) = p_source)
           group by 1
        ) t
    ),
    -- how often each set's pieces were bought together, for the interpretation text
    'sets', (
      select coalesce(jsonb_agg(t order by t.set_name), '[]'::jsonb)
        from (
          select d.set_name,
                 count(distinct i.order_id) filter (where i.bundle_id is not null)::int as set_orders,
                 count(distinct i.order_id)::int                                      as orders
            from analytics.fact_order_items i
            join analytics.dim_product d on d.product_id = i.product_id
           where d.is_set_piece
             and i.revenue_state = 'recognized'
             and i.delivered_date between v_from and v_to
             and (p_origin = 'both' or i.data_origin = p_origin)
             and (p_device is null or split_part(i.channel_key, ' / ', 1) = p_device)
             and (p_source is null or split_part(i.channel_key, ' / ', 2) = p_source)
           group by d.set_name
        ) t
    ),
    'promotions', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'name', p.promotion_name, 'type', p.campaign_type,
               'start_date', p.start_date, 'end_date', p.end_date) order by p.start_date), '[]'::jsonb)
        from analytics.dim_promotion p
       where p.start_date <= v_to and p.end_date >= v_from
    )
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Sales tab
-- ---------------------------------------------------------------------------

create or replace function app.analytics_sales(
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
  v_sales jsonb;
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
  v_sales := app.an_sales(v_from, v_to, v_pfrom, v_pto, p_device, p_source, p_origin);

  return jsonb_build_object(
    'period', v_period,
    'now', v_sales -> 'now',
    'before', v_sales -> 'before',
    'trend', app.an_months(v_from, v_to, p_device, p_source, p_origin),
    'trend_before', case when v_pfrom is not null then app.an_months(v_pfrom, v_pto, p_device, p_source, p_origin) end,
    -- revenue, cost and margin by category, with the comparison period's revenue
    'categories', (
      select coalesce(jsonb_agg(t order by t.revenue desc), '[]'::jsonb)
        from (
          select d.category,
                 coalesce(sum(i.net_sales) filter (where i.delivered_date between v_from and v_to), 0) as revenue,
                 coalesce(sum(i.gross_margin) filter (where i.delivered_date between v_from and v_to), 0) as gross_margin,
                 coalesce(sum(i.quantity - i.refunded_qty) filter (where i.delivered_date between v_from and v_to), 0)::int as units,
                 case when v_pfrom is null then null
                      else coalesce(sum(i.net_sales) filter (where i.delivered_date between v_pfrom and v_pto), 0) end as revenue_before
            from analytics.fact_order_items i
            join analytics.dim_product d on d.product_id = i.product_id
           where i.revenue_state = 'recognized'
             and (i.delivered_date between v_from and v_to
                  or (v_pfrom is not null and i.delivered_date between v_pfrom and v_pto))
             and (p_origin = 'both' or i.data_origin = p_origin)
             and (p_device is null or split_part(i.channel_key, ' / ', 1) = p_device)
             and (p_source is null or split_part(i.channel_key, ' / ', 2) = p_source)
           group by d.category
        ) t
    ),
    -- set pieces: bought as a full set (with the set discount) or one piece at a time
    'sets', (
      select coalesce(jsonb_agg(t order by t.set_name), '[]'::jsonb)
        from (
          select d.set_name,
                 coalesce(sum(i.net_sales) filter (where i.bundle_id is not null), 0) as set_revenue,
                 coalesce(sum(i.net_sales) filter (where i.bundle_id is null), 0)     as single_revenue,
                 coalesce(sum(i.quantity - i.refunded_qty) filter (where i.bundle_id is not null), 0)::int as set_units,
                 coalesce(sum(i.quantity - i.refunded_qty) filter (where i.bundle_id is null), 0)::int     as single_units,
                 count(distinct i.order_id) filter (where i.bundle_id is not null)::int as set_orders,
                 count(distinct i.order_id)::int                                      as orders
            from analytics.fact_order_items i
            join analytics.dim_product d on d.product_id = i.product_id
           where d.is_set_piece
             and i.revenue_state = 'recognized'
             and i.delivered_date between v_from and v_to
             and (p_origin = 'both' or i.data_origin = p_origin)
             and (p_device is null or split_part(i.channel_key, ' / ', 1) = p_device)
             and (p_source is null or split_part(i.channel_key, ' / ', 2) = p_source)
           group by d.set_name
        ) t
    )
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Access: staff call the two tab functions; the building blocks stay closed
-- ---------------------------------------------------------------------------

revoke execute on function app.check_analytics_staff() from public, anon;
revoke execute on function app.an_period(integer, text, text) from public, anon, authenticated;
revoke execute on function app.an_sales(date, date, date, date, text, text, text) from public, anon, authenticated;
revoke execute on function app.an_sessions(date, date, date, date, text, text, text) from public, anon, authenticated;
revoke execute on function app.an_carts(date, date, date, date, text, text, text) from public, anon, authenticated;
revoke execute on function app.an_months(date, date, text, text, text) from public, anon, authenticated;
revoke execute on function app.an_check_filters(text, text) from public, anon, authenticated;
revoke execute on function app.analytics_summary(integer, text, text, text, text) from public, anon;
revoke execute on function app.analytics_sales(integer, text, text, text, text) from public, anon;

grant execute on function app.check_analytics_staff() to authenticated;
grant execute on function app.analytics_summary(integer, text, text, text, text) to authenticated;
grant execute on function app.analytics_sales(integer, text, text, text, text) to authenticated;
