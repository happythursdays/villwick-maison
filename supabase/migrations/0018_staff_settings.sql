-- 0018_staff_settings.sql
-- Maison Vill-Wick (villwick-maison), milestone M6 (admin Settings page).
--
-- Lets each staff member change their own settings from the admin Settings page.
--
--   1. Adds staff_profiles.theme_preference (light, dark or system), saved per
--      account so the choice follows the person to every device. system follows
--      the device's own light or dark setting.
--   2. Adds app.update_my_staff_name(): a staff member renames themselves.
--   3. Adds app.set_my_staff_theme(): a staff member picks a colour mode.
--
-- Staff still cannot change their own role or status (migration 0017).
-- Requires 0001 to 0017. Run once in the Supabase SQL editor.

-- ---------------------------------------------------------------------------
-- 1. Colour mode
-- ---------------------------------------------------------------------------

alter table app.staff_profiles
  add column if not exists theme_preference text not null default 'light';

alter table app.staff_profiles drop constraint if exists staff_profiles_theme_check;
alter table app.staff_profiles
  add constraint staff_profiles_theme_check check (theme_preference in ('light', 'dark', 'system'));

comment on column app.staff_profiles.theme_preference is
  'Admin colour mode chosen in Settings: light, dark, or system (follows the device).';

-- The signed-in staff member reads it with the rest of their own row
grant select (theme_preference) on app.staff_profiles to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Own name
-- ---------------------------------------------------------------------------

create or replace function app.update_my_staff_name(new_name text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean text := regexp_replace(trim(coalesce(new_name, '')), '\s+', ' ', 'g');
begin
  if app.my_staff_role() is null then
    raise exception 'Only active staff can change their settings.' using errcode = '42501';
  end if;
  if length(clean) < 2 or length(clean) > 100 then
    raise exception 'Enter a name between 2 and 100 characters.' using errcode = '22023';
  end if;
  update app.staff_profiles
     set display_name = clean
   where staff_id = (select auth.uid());
  return clean;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Own colour mode
-- ---------------------------------------------------------------------------

create or replace function app.set_my_staff_theme(new_theme text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if app.my_staff_role() is null then
    raise exception 'Only active staff can change their settings.' using errcode = '42501';
  end if;
  if new_theme not in ('light', 'dark', 'system') then
    raise exception 'Choose Light, Dark or Match device.' using errcode = '22023';
  end if;
  update app.staff_profiles
     set theme_preference = new_theme
   where staff_id = (select auth.uid());
end;
$$;

revoke execute on function app.update_my_staff_name(text) from public, anon;
revoke execute on function app.set_my_staff_theme(text) from public, anon;
grant execute on function app.update_my_staff_name(text) to authenticated;
grant execute on function app.set_my_staff_theme(text) to authenticated;
