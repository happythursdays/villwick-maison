-- 0016_checkout_promotions.sql
-- Maison Vill-Wick (villwick-maison), milestone M2.
--
-- Seasonal promotions at checkout.
--
--   1. app.place_order() now applies the best promotion running today
--      (Asia/Manila date) to every piece not bought as a set: the same rule
--      the simulator uses. order_items records promotion_id and unit_discount.
--   2. The storefront may read promotions and their targets, so the cart and
--      checkout can show the discount before the order is placed.
--   3. Adds the Midyear Sale 2027 (15% off earrings and bracelets, June 1 to 30),
--      which the top bar already announces every June. Earlier campaigns
--      stay as they are.
--
-- Requires 0001 to 0015. Run once in the Supabase SQL editor.
-- Runs as one transaction: if any step fails, nothing changes.

begin;

-- ---------------------------------------------------------------------------
-- 1. place_order with promotions (replaces the 0015 version)
-- ---------------------------------------------------------------------------

create or replace function app.place_order(
  p_items jsonb,
  p_address jsonb,
  p_payment_method text,
  p_payment_outcome text,
  p_device text default 'desktop',
  p_checkout_id bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  cust record;
  chk record;
  line record;
  v_session_id uuid;
  v_anonymous_id uuid;
  v_cart_id bigint;
  v_checkout_id bigint;
  v_address_id bigint;
  v_order_id bigint;
  v_subtotal numeric(12,2) := 0;
  v_discount numeric(12,2) := 0;
  v_net numeric(12,2);
  v_shipping numeric(12,2);
  v_tax numeric(12,2);
  v_total numeric(12,2);
  v_region text;
  v_now timestamptz := now();
  v_today date := (now() at time zone 'Asia/Manila')::date;
  v_device text := case when p_device in ('desktop', 'tablet', 'mobile') then p_device else 'desktop' end;
  -- Same order rules as the simulator (simulator/config/assumptions.yaml)
  c_fee constant numeric(12,2) := 250.00;
  c_free_from constant numeric(12,2) := 10000.00;
  c_vat constant numeric := 0.12;
begin
  -- Who is ordering ---------------------------------------------------------
  if uid is null then
    raise exception 'Sign in to check out.' using errcode = '28000';
  end if;

  select customer_id, email_verified_at into cust
  from app.customers where auth_user_id = uid;
  if cust.customer_id is null then
    raise exception 'No customer record for this account.' using errcode = 'P0001';
  end if;
  if cust.email_verified_at is null then
    raise exception 'Confirm your email before checking out.' using errcode = 'P0001';
  end if;

  -- A simple brake against scripted abuse of the demo
  if (select count(*) from app.orders
      where customer_id = cust.customer_id and placed_at > v_now - interval '1 day') >= 20 then
    raise exception 'Order limit reached for today. Try again tomorrow.' using errcode = 'P0001';
  end if;

  -- Payment choice ----------------------------------------------------------
  if p_payment_method not in ('card', 'ewallet', 'cash_on_delivery') then
    raise exception 'Choose a payment method.' using errcode = '22023';
  end if;
  if p_payment_outcome not in ('succeeded', 'failed')
     or (p_payment_outcome = 'failed' and p_payment_method <> 'card') then
    raise exception 'Unknown payment result.' using errcode = '22023';
  end if;

  -- Cart lines --------------------------------------------------------------
  if coalesce(jsonb_typeof(p_items), '') <> 'array' then
    raise exception 'The cart could not be read.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) not between 1 and 20 then
    raise exception 'The cart is empty or too large.' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_items) e
             where jsonb_typeof(e) <> 'object'
                or coalesce(e ->> 'variant_id', '') !~ '^[0-9]{1,10}$'
                or coalesce(e ->> 'qty', '') !~ '^[1-5]$') then
    raise exception 'Some cart lines could not be read.' using errcode = '22023';
  end if;

  -- Working copy of the cart for this call only
  if to_regclass('pg_temp.pending_lines') is not null then
    drop table pg_temp.pending_lines;
  end if;
  create temporary table pending_lines (
    variant_id bigint primary key,
    product_id bigint,
    quantity int,
    unit_list_price numeric(12,2),
    unit_cost numeric(12,2),
    bundle_id bigint,
    bundle_discount numeric(12,2) not null default 0,
    category_id bigint,
    promotion_id bigint,
    unit_discount numeric(12,2) not null default 0
  ) on commit drop;

  -- Same size twice is merged; quantities stay between 1 and 5
  insert into pg_temp.pending_lines (variant_id, quantity)
  select (e ->> 'variant_id')::bigint, least(sum((e ->> 'qty')::int), 5)
  from jsonb_array_elements(p_items) e
  group by 1;

  update pg_temp.pending_lines pl
     set product_id = v.product_id,
         category_id = p.category_id,
         unit_list_price = v.list_price,
         unit_cost = v.current_unit_cost
    from app.product_variants v
    join app.products p on p.product_id = v.product_id
   where v.variant_id = pl.variant_id and v.is_active and p.is_active;

  if exists (select 1 from pg_temp.pending_lines where product_id is null) then
    raise exception 'A piece in the cart is no longer available.' using errcode = 'P0001';
  end if;

  -- Set discount: when every piece of an active set is in the cart, each piece
  -- gets the set's discount for as many complete sets as the cart holds
  for line in
    select b.bundle_id, b.discount_pct,
           min(pl.quantity) as sets,
           count(pl.variant_id) as present,
           (select count(*) from app.bundle_items bi2 where bi2.bundle_id = b.bundle_id) as needed
    from app.bundles b
    join app.bundle_items bi on bi.bundle_id = b.bundle_id
    left join lateral (
      select variant_id, quantity from pg_temp.pending_lines x
      where x.product_id = bi.product_id and x.bundle_id is null
      order by x.unit_list_price limit 1
    ) pl on true
    where b.is_active
      and (b.start_date is null or b.start_date <= v_today)
      and (b.end_date is null or b.end_date >= v_today)
    group by b.bundle_id, b.discount_pct
  loop
    if line.present = line.needed and line.sets > 0 then
      update pg_temp.pending_lines x
         set bundle_id = line.bundle_id,
             bundle_discount = round(x.unit_list_price * line.sets * line.discount_pct, 2)
       where x.bundle_id is null
         and x.variant_id in (
           select distinct on (y.product_id) y.variant_id
           from pg_temp.pending_lines y
           join app.bundle_items bi on bi.product_id = y.product_id and bi.bundle_id = line.bundle_id
           where y.bundle_id is null
           order by y.product_id, y.unit_list_price
         );
    end if;
  end loop;

  -- Seasonal promotion: pieces not bought as a set get the best promotion
  -- running today that targets the piece or its category (no targets means
  -- every piece). Same rule as the simulator's _best_promotion.
  update pg_temp.pending_lines x
     set promotion_id = best.promotion_id,
         unit_discount = best.unit_discount
    from (
      select distinct on (l.variant_id)
             l.variant_id, pr.promotion_id,
             least(l.unit_list_price,
                   case when pr.discount_type = 'percent' then round(l.unit_list_price * pr.discount_value, 2)
                        else round(pr.discount_value, 2) end) as unit_discount
      from pg_temp.pending_lines l
      join app.promotions pr
        on pr.start_date <= v_today and pr.end_date >= v_today and pr.discount_value > 0
      where l.bundle_id is null
        and (
          not exists (select 1 from app.promotion_targets t where t.promotion_id = pr.promotion_id)
          or exists (select 1 from app.promotion_targets t
                     where t.promotion_id = pr.promotion_id
                       and (t.product_id = l.product_id or t.category_id = l.category_id))
        )
        and (pr.min_order_value is null
             or pr.min_order_value <= (select sum(quantity * unit_list_price) from pg_temp.pending_lines))
      order by l.variant_id, 3 desc, pr.promotion_id
    ) best
   where x.variant_id = best.variant_id and best.unit_discount > 0;

  select coalesce(sum(quantity * unit_list_price), 0),
         coalesce(sum(bundle_discount + quantity * unit_discount), 0)
    into v_subtotal, v_discount
  from pg_temp.pending_lines;

  v_net := v_subtotal - v_discount;
  v_shipping := case when v_net >= c_free_from then 0 else c_fee end;
  v_tax := round(v_net * c_vat, 2);
  v_total := v_net + v_shipping + v_tax;

  -- Shipping address ----------------------------------------------------------
  v_region := trim(coalesce(p_address ->> 'region', ''));
  if v_region not in (
    'NCR', 'CAR (Cordillera Administrative Region)', 'Region I (Ilocos Region)',
    'Region II (Cagayan Valley)', 'Region III (Central Luzon)', 'Region IV-A (CALABARZON)',
    'MIMAROPA Region (Region IV-B)', 'Region V (Bicol Region)', 'Region VI (Western Visayas)',
    'NIR (Negros Island Region)', 'Region VII (Central Visayas)', 'Region VIII (Eastern Visayas)',
    'Region IX (Zamboanga Peninsula)', 'Region X (Northern Mindanao)', 'Region XI (Davao Region)',
    'Region XII (SOCCSKSARGEN)', 'Region XIII (Caraga)', 'BARMM (Bangsamoro)'
  ) then
    raise exception 'Choose a region.' using errcode = '22023';
  end if;

  if length(trim(coalesce(p_address ->> 'recipient_name', ''))) = 0
     or length(trim(coalesce(p_address ->> 'line1', ''))) = 0
     or length(trim(coalesce(p_address ->> 'city', ''))) = 0
     or length(trim(coalesce(p_address ->> 'province', ''))) = 0 then
    raise exception 'Fill in the shipping address.' using errcode = '22023';
  end if;
  if coalesce(p_address ->> 'postal_code', '') !~ '^[0-9]{4}$' then
    raise exception 'Postal codes in the Philippines have 4 digits.' using errcode = '22023';
  end if;

  -- Checkout: a new one, or the one from a declined payment ------------------
  if p_checkout_id is not null then
    select c.checkout_id, c.cart_id, c.session_id, s.anonymous_id into chk
    from app.checkout_sessions c
    join app.sessions s on s.session_id = c.session_id
    where c.checkout_id = p_checkout_id
      and c.customer_id = cust.customer_id
      and c.status = 'in_progress';
    if chk.checkout_id is null then
      raise exception 'This checkout has ended. Start again from the cart.' using errcode = 'P0001';
    end if;
    v_checkout_id := chk.checkout_id;
    v_cart_id := chk.cart_id;
    v_session_id := chk.session_id;
    v_anonymous_id := chk.anonymous_id;

    -- The cart may have changed between tries
    update app.cart_items set removed_at = v_now where cart_id = v_cart_id and removed_at is null;
  else
    v_session_id := gen_random_uuid();
    v_anonymous_id := gen_random_uuid();

    insert into app.sessions (session_id, anonymous_id, customer_id, started_at, ended_at,
                              device_type, traffic_source, landing_page, is_new_visitor, data_origin)
    values (v_session_id, v_anonymous_id, cust.customer_id, v_now, v_now,
            v_device, '(not set)', '/checkout', false, 'live');

    insert into app.carts (customer_id, session_id, status)
    values (cust.customer_id, v_session_id, 'active')
    returning cart_id into v_cart_id;

    insert into app.checkout_sessions (cart_id, session_id, customer_id, current_step, status, started_at)
    values (v_cart_id, v_session_id, cust.customer_id, 'shipping', 'in_progress', v_now)
    returning checkout_id into v_checkout_id;

    insert into app.events (session_id, anonymous_id, customer_id, event_name, event_timestamp,
                            cart_id, checkout_id, properties, data_origin)
    values
      (v_session_id, v_anonymous_id, cust.customer_id, 'begin_checkout', v_now, v_cart_id, v_checkout_id,
       jsonb_build_object('currency', 'PHP', 'value', v_net), 'live'),
      (v_session_id, v_anonymous_id, cust.customer_id, 'add_shipping_info', v_now, v_cart_id, v_checkout_id,
       jsonb_build_object('currency', 'PHP', 'value', v_net, 'shipping_tier', 'standard'), 'live');
  end if;

  insert into app.cart_items (cart_id, variant_id, quantity, unit_price_at_add, bundle_id, added_at)
  select v_cart_id, variant_id, quantity, unit_list_price, bundle_id, v_now from pg_temp.pending_lines;

  update app.checkout_sessions set current_step = 'payment', updated_at = v_now
  where checkout_id = v_checkout_id;

  insert into app.events (session_id, anonymous_id, customer_id, event_name, event_timestamp,
                          cart_id, checkout_id, properties, data_origin)
  values (v_session_id, v_anonymous_id, cust.customer_id, 'add_payment_info', v_now, v_cart_id, v_checkout_id,
          jsonb_build_object('currency', 'PHP', 'value', v_net, 'payment_type', p_payment_method), 'live');

  -- Declined test card: record it and stop here --------------------------------
  if p_payment_outcome = 'failed' then
    insert into app.payments (order_id, checkout_id, method, status, amount, paid_at)
    values (null, v_checkout_id, p_payment_method, 'failed', v_total, null);
    return jsonb_build_object('ok', false, 'checkout_id', v_checkout_id, 'order_total', v_total);
  end if;

  -- Address: reuse a saved one that matches, or save it ---------------------
  select address_id into v_address_id
  from app.customer_addresses
  where customer_id = cust.customer_id and address_type = 'shipping'
    and recipient_name = left(trim(p_address ->> 'recipient_name'), 120)
    and line1 = left(trim(p_address ->> 'line1'), 200)
    and coalesce(line2, '') = left(trim(coalesce(p_address ->> 'line2', '')), 200)
    and coalesce(barangay, '') = left(trim(coalesce(p_address ->> 'barangay', '')), 100)
    and city = left(trim(p_address ->> 'city'), 100)
    and province = left(trim(p_address ->> 'province'), 100)
    and region = v_region
    and postal_code = p_address ->> 'postal_code'
  order by address_id desc
  limit 1;

  if v_address_id is null then
    insert into app.customer_addresses (customer_id, address_type, recipient_name, line1, line2,
                                        barangay, city, province, region, postal_code, country, is_default)
    values (
      cust.customer_id, 'shipping',
      left(trim(p_address ->> 'recipient_name'), 120),
      left(trim(p_address ->> 'line1'), 200),
      nullif(left(trim(coalesce(p_address ->> 'line2', '')), 200), ''),
      nullif(left(trim(coalesce(p_address ->> 'barangay', '')), 100), ''),
      left(trim(p_address ->> 'city'), 100),
      left(trim(p_address ->> 'province'), 100),
      v_region,
      p_address ->> 'postal_code',
      'Philippines',
      not exists (select 1 from app.customer_addresses
                  where customer_id = cust.customer_id and address_type = 'shipping')
    )
    returning address_id into v_address_id;
  end if;

  -- Order -----------------------------------------------------------------------
  insert into app.orders (customer_id, cart_id, checkout_id, session_id, order_status, placed_at,
                          subtotal_list, discount_total, shipping_fee, tax, order_total, currency,
                          payment_method, shipping_address_id, billing_address_id, shipping_region,
                          fraud_review_status, data_origin)
  values (cust.customer_id, v_cart_id, v_checkout_id, v_session_id,
          case when p_payment_method = 'cash_on_delivery' then 'placed' else 'paid' end,
          v_now, v_subtotal, v_discount, v_shipping, v_tax, v_total, 'PHP',
          p_payment_method, v_address_id, v_address_id, v_region, 'none', 'live')
  returning order_id into v_order_id;

  insert into app.order_items (order_id, variant_id, product_id, quantity, unit_list_price,
                               unit_discount, unit_net_price, unit_cost, promotion_id, bundle_id,
                               bundle_discount, line_net_total)
  select v_order_id, variant_id, product_id, quantity, unit_list_price,
         unit_discount, unit_list_price - unit_discount, unit_cost, promotion_id, bundle_id,
         bundle_discount, quantity * (unit_list_price - unit_discount) - bundle_discount
  from pg_temp.pending_lines;

  insert into app.order_status_history (order_id, status, changed_at)
  values (v_order_id, 'placed', v_now);
  if p_payment_method <> 'cash_on_delivery' then
    insert into app.order_status_history (order_id, status, changed_at)
    values (v_order_id, 'paid', v_now);
  end if;

  insert into app.payments (order_id, checkout_id, method, status, amount, paid_at)
  values (v_order_id, v_checkout_id, p_payment_method,
          case when p_payment_method = 'cash_on_delivery' then 'pending' else 'succeeded' end,
          v_total,
          case when p_payment_method = 'cash_on_delivery' then null else v_now end);

  update app.checkout_sessions
     set current_step = 'review', status = 'completed', updated_at = v_now, completed_at = v_now
   where checkout_id = v_checkout_id;
  update app.carts set status = 'converted', updated_at = v_now where cart_id = v_cart_id;

  insert into app.events (session_id, anonymous_id, customer_id, event_name, event_timestamp,
                          cart_id, checkout_id, order_id, properties, data_origin)
  values (v_session_id, v_anonymous_id, cust.customer_id, 'purchase', v_now, v_cart_id, v_checkout_id, v_order_id,
          jsonb_build_object('currency', 'PHP', 'transaction_id', v_order_id, 'value', v_net,
                             'shipping', v_shipping, 'tax', v_tax), 'live');

  return jsonb_build_object('ok', true, 'order_id', v_order_id, 'checkout_id', v_checkout_id,
                            'order_total', v_total);
end;
$$;

comment on function app.place_order(jsonb, jsonb, text, text, text, bigint) is
  'Simulated checkout. Checks prices, applies set discounts, seasonal promotions, shipping and VAT, and writes a live order. Never receives card data.';

revoke execute on function app.place_order(jsonb, jsonb, text, text, text, bigint) from public, anon;
grant execute on function app.place_order(jsonb, jsonb, text, text, text, bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Promotions are public, like the catalog
-- ---------------------------------------------------------------------------

grant select (promotion_id, name, campaign_type, discount_type, discount_value,
              start_date, end_date, min_order_value)
  on app.promotions to anon, authenticated;
grant select (target_id, promotion_id, category_id, product_id)
  on app.promotion_targets to anon, authenticated;

drop policy if exists promotions_public_read on app.promotions;
create policy promotions_public_read on app.promotions
  for select to anon, authenticated using (true);

drop policy if exists promotion_targets_public_read on app.promotion_targets;
create policy promotion_targets_public_read on app.promotion_targets
  for select to anon, authenticated using (true);

-- ---------------------------------------------------------------------------
-- 3. Midyear Sale 2027
-- ---------------------------------------------------------------------------
-- Ids continue after the seed in 0007 (promotions 1 to 7, targets 1 to 22).

insert into app.promotions (promotion_id, name, campaign_type, discount_type, discount_value, start_date, end_date)
values (8, 'Midyear Sale 2027', 'category', 'percent', 0.1500, '2027-06-01', '2027-06-30')
on conflict (promotion_id) do nothing;

insert into app.promotion_targets (target_id, promotion_id, category_id, product_id) values
  (23, 8, 3, null),
  (24, 8, 4, null)
on conflict (target_id) do nothing;

select setval(pg_get_serial_sequence('app.promotions', 'promotion_id'),
              greatest((select max(promotion_id) from app.promotions), 1));
select setval(pg_get_serial_sequence('app.promotion_targets', 'target_id'),
              greatest((select max(target_id) from app.promotion_targets), 1));

commit;
