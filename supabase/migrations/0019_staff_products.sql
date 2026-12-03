-- 0019_staff_products.sql
-- Maison Vill-Wick (villwick-maison), milestone M6 (admin Products page).
--
-- Lets a Super Admin or Admin manage the catalog from the admin site.
--
--   1. Moves the ID counters of products, product_variants and price_changes
--      past the rows loaded with fixed IDs, so new rows get free IDs.
--   2. app.staff_list_products(): every product, archived ones included.
--      app.staff_unit_cost(): the unit cost a price would be compared with.
--   3. app.staff_get_product(): one product with its sizes and costs.
--   4. app.staff_save_product(): adds or edits a product. One price and one
--      set of cost inputs apply to every size. A price change on an existing
--      size is logged in price_changes with the reason given.
--   5. app.staff_set_product_active(): archives or restores a product.
--      Nothing is deleted; archived products are hidden from the store.
--
-- Costs never reach the shop: shoppers still read only the public columns
-- granted in 0012. Staff reach costs through these functions only.
-- Unit cost = metal weight x latest metal price per gram x purity
-- (18k gold 0.75, silver 0.925, platinum 0.95) + stone cost + labor cost,
-- the same formula as the catalog seed (0007).
--
-- Requires 0001 to 0018. Run once in the Supabase SQL editor.

-- ---------------------------------------------------------------------------
-- 1. ID counters
-- ---------------------------------------------------------------------------

select setval(pg_get_serial_sequence('app.products', 'product_id'),
              greatest((select max(product_id) from app.products), 1));
select setval(pg_get_serial_sequence('app.product_variants', 'variant_id'),
              greatest((select max(variant_id) from app.product_variants), 1));
select setval(pg_get_serial_sequence('app.price_changes', 'price_change_id'),
              greatest((select max(price_change_id) from app.price_changes), 1));

-- ---------------------------------------------------------------------------
-- 2. Shared checks
-- ---------------------------------------------------------------------------

create or replace function app.check_catalog_staff()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if app.my_staff_role() is null or app.my_staff_role() not in ('super_admin', 'admin') then
    raise exception 'Only a Super Admin or Admin can manage products.' using errcode = '42501';
  end if;
end;
$$;

-- The pieces of jewelry each category is sold in
create or replace function app.catalog_sizes(p_category_id bigint)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case p_category_id
    when 1 then array['US 5', 'US 6', 'US 7', 'US 8', 'US 9', 'US 10']
    when 2 then array['16 in', '18 in', '20 in']
    when 3 then array['One size']
    when 4 then array['6.5 in', '7 in', '7.5 in', 'S', 'M', 'L']
    else array[]::text[]
  end;
$$;

-- Unit cost for a metal, weight and costs, using the latest metal price.
-- The edit page shows it live; staff_save_product uses the same sum.
create or replace function app.staff_unit_cost(p_metal text, p_weight numeric, p_stone_cost numeric, p_labor_cost numeric)
returns numeric
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_key text := case when p_metal like '18k%' then 'gold' when p_metal like 'Sterling%' then 'silver' else 'platinum' end;
  v_purity numeric := case when p_metal like '18k%' then 0.75 when p_metal like 'Sterling%' then 0.925 else 0.95 end;
  v_per_gram numeric;
begin
  perform app.check_catalog_staff();
  select mp.price_php_per_gram into v_per_gram
    from app.metal_prices mp where mp.metal = v_key order by mp.price_date desc limit 1;
  if v_per_gram is null or p_weight is null or p_weight <= 0 then
    return null;
  end if;
  return round(p_weight * v_per_gram * v_purity + coalesce(p_stone_cost, 0) + coalesce(p_labor_cost, 0), 2);
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. List and read
-- ---------------------------------------------------------------------------

create or replace function app.staff_list_products()
returns table (
  product_id bigint,
  sku_base text,
  name text,
  category_id bigint,
  category text,
  collection text,
  set_name text,
  price numeric,
  sizes integer,
  active_sizes integer,
  is_active boolean,
  image_url text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.check_catalog_staff();
  return query
    select p.product_id, p.sku_base, p.name, p.category_id, c.name, co.name,
           (select b.name from app.bundle_items bi join app.bundles b on b.bundle_id = bi.bundle_id
             where bi.product_id = p.product_id order by b.bundle_id limit 1),
           (select max(v.list_price) from app.product_variants v where v.product_id = p.product_id),
           (select count(*)::integer from app.product_variants v where v.product_id = p.product_id),
           (select count(*)::integer from app.product_variants v where v.product_id = p.product_id and v.is_active),
           p.is_active, p.image_url
      from app.products p
      join app.categories c on c.category_id = p.category_id
      join app.collections co on co.collection_id = p.collection_id
     order by p.name;
end;
$$;

create or replace function app.staff_get_product(p_product_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  perform app.check_catalog_staff();
  select jsonb_build_object(
           'product_id', p.product_id,
           'sku_base', p.sku_base,
           'name', p.name,
           'description', p.description,
           'category_id', p.category_id,
           'collection_id', p.collection_id,
           'metal', p.metal,
           'primary_stone', p.primary_stone,
           'stone_note', p.stone_note,
           'price_tier', p.price_tier,
           'is_active', p.is_active,
           'image_url', p.image_url,
           'set_name', (select b.name from app.bundle_items bi join app.bundles b on b.bundle_id = bi.bundle_id
                         where bi.product_id = p.product_id order by b.bundle_id limit 1),
           'price', (select max(v.list_price) from app.product_variants v where v.product_id = p.product_id),
           'metal_weight_g', (select v.metal_weight_g from app.product_variants v where v.product_id = p.product_id order by v.variant_id limit 1),
           'stone_cost', (select v.stone_cost from app.product_variants v where v.product_id = p.product_id order by v.variant_id limit 1),
           'labor_cost', (select v.labor_cost from app.product_variants v where v.product_id = p.product_id order by v.variant_id limit 1),
           'unit_cost', (select v.current_unit_cost from app.product_variants v where v.product_id = p.product_id order by v.variant_id limit 1),
           'sizes', coalesce((select jsonb_agg(jsonb_build_object('variant_id', v.variant_id, 'size_label', v.size_label,
                                                                   'sku', v.sku, 'is_active', v.is_active, 'list_price', v.list_price)
                                               order by v.variant_id)
                                from app.product_variants v where v.product_id = p.product_id), '[]'::jsonb)
         )
    into result
    from app.products p
   where p.product_id = p_product_id;

  if result is null then
    raise exception 'That product was not found.' using errcode = '22023';
  end if;
  return result;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Add or edit
-- ---------------------------------------------------------------------------

create or replace function app.staff_save_product(p jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint := nullif(p ->> 'product_id', '')::bigint;
  v_name text := regexp_replace(trim(coalesce(p ->> 'name', '')), '\s+', ' ', 'g');
  v_description text := nullif(trim(coalesce(p ->> 'description', '')), '');
  v_category bigint := nullif(p ->> 'category_id', '')::bigint;
  v_collection bigint := nullif(p ->> 'collection_id', '')::bigint;
  v_metal text := p ->> 'metal';
  v_stone text := p ->> 'primary_stone';
  v_stone_note text := nullif(trim(coalesce(p ->> 'stone_note', '')), '');
  v_price numeric(12,2);
  v_weight numeric(6,2);
  v_stone_cost numeric(12,2);
  v_labor numeric(12,2);
  v_reason text := nullif(p ->> 'price_reason', '');
  v_tier text;
  v_unit_cost numeric(12,2);
  v_per_gram numeric;
  v_allowed text[];
  v_code text;
  v_sku_base text;
  v_today date := (now() at time zone 'Asia/Manila')::date;
  size_row jsonb;
  v_label text;
  v_on boolean;
  v_variant record;
  v_active_count integer := 0;
begin
  perform app.check_catalog_staff();

  -- Numbers arrive as text from the form; anything unreadable is refused
  begin
    v_price := (p ->> 'price')::numeric;
    v_weight := (p ->> 'metal_weight_g')::numeric;
    v_stone_cost := coalesce(nullif(p ->> 'stone_cost', ''), '0')::numeric;
    v_labor := coalesce(nullif(p ->> 'labor_cost', ''), '0')::numeric;
  exception when others then
    raise exception 'Prices, costs and weights must be numbers.' using errcode = '22023';
  end;

  if length(v_name) < 2 or length(v_name) > 120 then
    raise exception 'Enter a product name between 2 and 120 characters.' using errcode = '22023';
  end if;
  if v_price is null or v_price <= 0 or v_price > 9999999 then
    raise exception 'Enter a price above zero.' using errcode = '22023';
  end if;
  if v_weight is null or v_weight <= 0 or v_weight > 999 then
    raise exception 'Enter a metal weight above zero.' using errcode = '22023';
  end if;
  if v_stone_cost < 0 or v_labor < 0 then
    raise exception 'Costs cannot be below zero.' using errcode = '22023';
  end if;
  if v_metal not in ('18k yellow gold', '18k rose gold', '18k white gold', 'Sterling silver 925', 'Platinum 950') then
    raise exception 'Choose a metal from the list.' using errcode = '22023';
  end if;
  if v_stone not in ('Diamond', 'Sapphire', 'Emerald', 'Freshwater pearl', 'None') then
    raise exception 'Choose a stone from the list.' using errcode = '22023';
  end if;
  if not exists (select 1 from app.collections where collection_id = v_collection) then
    raise exception 'Choose a collection.' using errcode = '22023';
  end if;
  if v_description is not null and length(v_description) > 2000 then
    raise exception 'Keep the description under 2,000 characters.' using errcode = '22023';
  end if;

  -- Price tier follows the price bands in the blueprint
  v_tier := case when v_price < 20000 then 'Entry' when v_price < 80000 then 'Core' else 'Signature' end;

  -- Unit cost from the latest metal price, as in the catalog seed
  v_unit_cost := app.staff_unit_cost(v_metal, v_weight, v_stone_cost, v_labor);
  if v_unit_cost is null then
    raise exception 'No metal price is loaded, so the unit cost cannot be worked out.' using errcode = '22023';
  end if;

  if v_id is null then
    -- New product: the category decides its code and sizes
    if not exists (select 1 from app.categories where category_id = v_category) then
      raise exception 'Choose a category.' using errcode = '22023';
    end if;
    v_code := case v_category when 1 then 'RNG' when 2 then 'NCK' when 3 then 'EAR' when 4 then 'BRC' else 'PRD' end;
    insert into app.products (sku_base, name, description, category_id, collection_id, metal, primary_stone,
                              stone_note, price_tier, is_active)
    values ('pending-' || gen_random_uuid(), v_name, v_description, v_category, v_collection, v_metal, v_stone,
            v_stone_note, v_tier, true)
    returning product_id into v_id;
    v_sku_base := 'VW-' || v_code || '-' || lpad(v_id::text, 3, '0');
    update app.products set sku_base = v_sku_base where product_id = v_id;
  else
    select category_id, sku_base into v_category, v_sku_base from app.products where product_id = v_id;
    if v_category is null then
      raise exception 'That product was not found.' using errcode = '22023';
    end if;
    -- The category stays fixed after a product is made, because its code and sizes depend on it
    update app.products
       set name = v_name, description = v_description, collection_id = v_collection, metal = v_metal,
           primary_stone = v_stone, stone_note = v_stone_note, price_tier = v_tier
     where product_id = v_id;
  end if;

  v_allowed := app.catalog_sizes(v_category);

  -- A new price on an existing size needs a reason, for the pricing analysis
  if exists (select 1 from app.product_variants where product_id = v_id and list_price <> v_price)
     and (v_reason is null or v_reason not in ('metal_cost', 'seasonal', 'correction')) then
    raise exception 'Choose why the price is changing.' using errcode = '22023';
  end if;

  for size_row in select * from jsonb_array_elements(coalesce(p -> 'sizes', '[]'::jsonb)) loop
    v_label := size_row ->> 'size_label';
    v_on := coalesce((size_row ->> 'is_active')::boolean, false);
    if not (v_label = any (v_allowed)) then
      raise exception 'The size % does not belong to this category.', v_label using errcode = '22023';
    end if;

    select variant_id, list_price into v_variant
      from app.product_variants where product_id = v_id and size_label = v_label;

    if v_variant.variant_id is not null then
      if v_variant.list_price <> v_price then
        insert into app.price_changes (variant_id, old_list_price, new_list_price, effective_date, reason)
        values (v_variant.variant_id, v_variant.list_price, v_price, v_today, v_reason);
      end if;
      update app.product_variants
         set is_active = v_on, list_price = v_price, metal_weight_g = v_weight, stone_cost = v_stone_cost,
             labor_cost = v_labor, current_unit_cost = v_unit_cost
       where variant_id = v_variant.variant_id;
    elsif v_on then
      insert into app.product_variants (product_id, sku, size_label, metal_weight_g, stone_cost, labor_cost,
                                        list_price, current_unit_cost, is_active)
      values (v_id, v_sku_base || '-' || upper(regexp_replace(replace(v_label, '.', 'P'), '\s', '', 'g')),
              v_label, v_weight, v_stone_cost, v_labor, v_price, v_unit_cost, true);
    end if;
  end loop;

  select count(*) into v_active_count from app.product_variants where product_id = v_id and is_active;
  if v_active_count = 0 then
    raise exception 'Turn on at least one size.' using errcode = '22023';
  end if;

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Archive and restore
-- ---------------------------------------------------------------------------

create or replace function app.staff_set_product_active(p_product_id bigint, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.check_catalog_staff();
  update app.products set is_active = p_active where product_id = p_product_id;
  if not found then
    raise exception 'That product was not found.' using errcode = '22023';
  end if;
end;
$$;

revoke execute on function app.check_catalog_staff() from public, anon, authenticated;
revoke execute on function app.staff_unit_cost(text, numeric, numeric, numeric) from public, anon;
revoke execute on function app.staff_list_products() from public, anon;
revoke execute on function app.staff_get_product(bigint) from public, anon;
revoke execute on function app.staff_save_product(jsonb) from public, anon;
revoke execute on function app.staff_set_product_active(bigint, boolean) from public, anon;
grant execute on function app.catalog_sizes(bigint) to anon, authenticated;
grant execute on function app.staff_unit_cost(text, numeric, numeric, numeric) to authenticated;
grant execute on function app.staff_list_products() to authenticated;
grant execute on function app.staff_get_product(bigint) to authenticated;
grant execute on function app.staff_save_product(jsonb) to authenticated;
grant execute on function app.staff_set_product_active(bigint, boolean) to authenticated;
