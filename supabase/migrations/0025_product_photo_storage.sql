-- 0025_product_photo_storage.sql
-- Maison Vill-Wick (villwick-maison), photo storage for the hosted site.
--
-- The site photos (product photos, set tiles and page photos, the web-sized
-- `web-*.jpg` copies only) live in a public Supabase Storage bucket, so the
-- hosted shop and admin site can show them without the photos being in GitHub.
--
--   1. Bucket `product-photos`: public to read, JPG, PNG or WebP only, at
--      most 2 MB a file.
--   2. Anyone can view the photos (the bucket is public). Only active Super
--      Admins and Admins can add, replace or remove photos, and demo accounts
--      cannot. Uploads from the Supabase dashboard still work for the owner.
--
-- Requires 0001 to 0024. Run in the Supabase SQL editor; running it again is safe.

-- ---------------------------------------------------------------------------
-- 1. Bucket
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-photos', 'product-photos', true, 2097152,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
   set public = excluded.public,
       file_size_limit = excluded.file_size_limit,
       allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------
-- 2. Who can change photos
-- ---------------------------------------------------------------------------

-- Catalog staff only (Super Admin and Admin), never a demo account
drop policy if exists product_photos_insert on storage.objects;
create policy product_photos_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'product-photos'
    and (select app.my_staff_role()) in ('super_admin', 'admin')
    and not (select app.my_staff_is_demo())
  );

drop policy if exists product_photos_update on storage.objects;
create policy product_photos_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'product-photos'
    and (select app.my_staff_role()) in ('super_admin', 'admin')
    and not (select app.my_staff_is_demo())
  )
  with check (bucket_id = 'product-photos');

drop policy if exists product_photos_delete on storage.objects;
create policy product_photos_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'product-photos'
    and (select app.my_staff_role()) in ('super_admin', 'admin')
    and not (select app.my_staff_is_demo())
  );
