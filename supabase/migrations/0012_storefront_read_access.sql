-- 0012_storefront_read_access.sql
-- Read-only public access to the catalog. Cost columns are not granted.
-- The app schema must also be listed under Exposed schemas in the Supabase API settings.

grant usage on schema app to anon, authenticated;

grant select on app.categories, app.collections, app.bundle_items to anon, authenticated;

grant select (product_id, sku_base, name, description, category_id, collection_id,
              metal, primary_stone, stone_note, price_tier, is_active,
              image_url, image_credit)
  on app.products to anon, authenticated;

grant select (bundle_id, name, discount_pct, is_active, start_date, end_date)
  on app.bundles to anon, authenticated;

grant select (variant_id, product_id, sku, size_label, list_price, is_active)
  on app.product_variants to anon, authenticated;

drop policy if exists categories_public_read on app.categories;
create policy categories_public_read on app.categories
  for select to anon, authenticated using (true);

drop policy if exists collections_public_read on app.collections;
create policy collections_public_read on app.collections
  for select to anon, authenticated using (true);

drop policy if exists products_public_read on app.products;
create policy products_public_read on app.products
  for select to anon, authenticated using (is_active);

drop policy if exists variants_public_read on app.product_variants;
create policy variants_public_read on app.product_variants
  for select to anon, authenticated using (is_active);

drop policy if exists bundles_public_read on app.bundles;
create policy bundles_public_read on app.bundles
  for select to anon, authenticated using (is_active);

drop policy if exists bundle_items_public_read on app.bundle_items;
create policy bundle_items_public_read on app.bundle_items
  for select to anon, authenticated using (true);
