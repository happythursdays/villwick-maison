-- 0017_staff_access.sql
-- Maison Vill-Wick (villwick-maison), milestone M6 (admin shell).
--
-- Sets up staff accounts for the admin site.
--
--   1. Adds the data_scientist role at level 1, the version 1 role the
--      blueprint names. analyst stays for Phase 2.
--   2. Adds staff_profiles.must_change_password. New staff get a temporary
--      password and must choose their own on first sign-in.
--   3. Clears that flag (and fills accepted_at) when the staff member
--      changes their password.
--   4. Lets staff read their own record, and lets a Super Admin list staff,
--      change roles and archive accounts below their own level.
--
-- New staff logins are created by the create-staff Edge Function
-- (supabase/functions/create-staff), which only an active Super Admin can call.
-- The first Super Admin is set up by hand; see admin/README.md.
--
-- Requires 0001 to 0016. Run once in the Supabase SQL editor.

-- ---------------------------------------------------------------------------
-- 1. Roles
-- ---------------------------------------------------------------------------

alter table app.staff_profiles drop constraint if exists staff_profiles_role_check;
alter table app.staff_profiles drop constraint if exists staff_profiles_check;
alter table app.staff_profiles drop constraint if exists staff_profiles_role_level_match;

alter table app.staff_profiles
  add constraint staff_profiles_role_check
    check (role in ('super_admin', 'admin', 'data_scientist', 'merchandiser', 'support', 'analyst'));

-- Each role has one fixed level: 0 super_admin, 1 admin and data_scientist, 2 the others
alter table app.staff_profiles
  add constraint staff_profiles_role_level_match check (
    (role = 'super_admin' and role_level = 0)
    or (role in ('admin', 'data_scientist') and role_level = 1)
    or (role in ('merchandiser', 'support', 'analyst') and role_level = 2)
  );

comment on table app.staff_profiles is
  'Staff accounts and their roles. Version 1 roles: super_admin, admin, data_scientist. Created only by a Super Admin.';

-- ---------------------------------------------------------------------------
-- 2. Temporary passwords
-- ---------------------------------------------------------------------------

alter table app.staff_profiles
  add column if not exists must_change_password boolean not null default false;

comment on column app.staff_profiles.must_change_password is
  'True while the account still uses the temporary password it was created with.';

-- ---------------------------------------------------------------------------
-- 3. Password changed
-- ---------------------------------------------------------------------------

create or replace function app.handle_staff_password_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update app.staff_profiles
     set must_change_password = false,
         accepted_at = coalesce(accepted_at, now())
   where staff_id = new.id
     and must_change_password;
  return new;
end;
$$;

drop trigger if exists on_auth_user_password_changed on auth.users;
create trigger on_auth_user_password_changed
  after update of encrypted_password on auth.users
  for each row
  when (old.encrypted_password is distinct from new.encrypted_password)
  execute function app.handle_staff_password_changed();

revoke execute on function app.handle_staff_password_changed() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Who is signed in
-- ---------------------------------------------------------------------------

-- The signed-in user's staff role, or null for customers and archived staff
create or replace function app.my_staff_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select role
    from app.staff_profiles
   where staff_id = (select auth.uid())
     and is_active;
$$;

revoke execute on function app.my_staff_role() from public, anon;
grant execute on function app.my_staff_role() to authenticated;

-- Staff read their own record only. Other staff are listed through list_staff().
grant select (staff_id, display_name, role, role_level, is_active, must_change_password,
              invited_at, accepted_at, created_at)
  on app.staff_profiles to authenticated;

drop policy if exists staff_read_own on app.staff_profiles;
create policy staff_read_own on app.staff_profiles
  for select to authenticated
  using (staff_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- 5. Super Admin tools
-- ---------------------------------------------------------------------------

create or replace function app.list_staff()
returns table (
  staff_id uuid,
  display_name text,
  email text,
  role text,
  is_active boolean,
  must_change_password boolean,
  created_by_name text,
  created_at timestamptz,
  last_sign_in_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if app.my_staff_role() is distinct from 'super_admin' then
    raise exception 'Only a Super Admin can see the staff list.' using errcode = '42501';
  end if;

  return query
    select s.staff_id, s.display_name, u.email::text, s.role, s.is_active,
           s.must_change_password, c.display_name, s.created_at, u.last_sign_in_at
      from app.staff_profiles s
      join auth.users u on u.id = s.staff_id
      left join app.staff_profiles c on c.staff_id = s.created_by
     order by s.is_active desc, s.role_level, s.display_name;
end;
$$;

-- A Super Admin manages roles below their own level only, never themselves
create or replace function app.check_can_manage(target uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  target_level smallint;
begin
  if app.my_staff_role() is distinct from 'super_admin' then
    raise exception 'Only a Super Admin can change staff accounts.' using errcode = '42501';
  end if;
  if target = (select auth.uid()) then
    raise exception 'Staff cannot change their own role or status.' using errcode = '22023';
  end if;
  select role_level into target_level from app.staff_profiles where staff_id = target;
  if target_level is null then
    raise exception 'That staff account was not found.' using errcode = '22023';
  end if;
  if target_level = 0 then
    raise exception 'Super Admin accounts are changed by hand in Supabase.' using errcode = '22023';
  end if;
end;
$$;

create or replace function app.set_staff_role(target uuid, new_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.check_can_manage(target);
  if new_role not in ('admin', 'data_scientist') then
    raise exception 'Choose Admin or Data Scientist.' using errcode = '22023';
  end if;
  update app.staff_profiles
     set role = new_role, role_level = 1
   where staff_id = target;
end;
$$;

-- Nothing is deleted: archiving turns the account off, and it can be turned back on
create or replace function app.set_staff_active(target uuid, active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.check_can_manage(target);
  update app.staff_profiles
     set is_active = active
   where staff_id = target;
end;
$$;

revoke execute on function app.list_staff() from public, anon;
revoke execute on function app.check_can_manage(uuid) from public, anon, authenticated;
revoke execute on function app.set_staff_role(uuid, text) from public, anon;
revoke execute on function app.set_staff_active(uuid, boolean) from public, anon;
grant execute on function app.list_staff() to authenticated;
grant execute on function app.set_staff_role(uuid, text) to authenticated;
grant execute on function app.set_staff_active(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. The create-staff Edge Function
-- ---------------------------------------------------------------------------
-- It runs with the secret key on Supabase's servers and checks the caller first.

grant usage on schema app to service_role;
grant select, insert on app.staff_profiles to service_role;
