-- 0024_demo_staff_accounts.sql
-- Maison Vill-Wick (villwick-maison), portfolio demo accounts.
--
-- Staff logins shown in the portfolio are "look but don't change" accounts:
-- they open every page of their role, and the database refuses any change.
--
--   1. app.staff_profiles.is_demo marks a demo account; staff can read their own.
--   2. app.my_staff_is_demo() tells the admin site whether the signed-in
--      person is a demo account.
--   3. Triggers refuse changes from a demo account to products, sizes and
--      price changes, to staff accounts (names, colour mode, roles, archiving,
--      and new staff created by a demo Super Admin), and to a demo account's
--      own password. Changes run in the Supabase SQL editor are still allowed,
--      so the owner can reset a demo account at any time.
--   4. app.list_staff() hides the email of every non-demo account from a demo
--      Super Admin, so private emails never show on the Team page.
--
-- Marking accounts as demo, and changing their emails, is done by hand in the
-- SQL editor (see the owner's notes); this file only adds the rules.
-- Requires 0001 to 0023. Run in the Supabase SQL editor; running it again is safe.

-- ---------------------------------------------------------------------------
-- 1. Flag
-- ---------------------------------------------------------------------------

alter table app.staff_profiles
  add column if not exists is_demo boolean not null default false;

comment on column app.staff_profiles.is_demo is
  'Demo account for portfolio visitors: every page of the role opens, and the database refuses changes (migration 0024).';

-- Staff read their own row column by column (0017 and 0018); the admin site reads this flag at sign-in
grant select (is_demo) on app.staff_profiles to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Who is signed in
-- ---------------------------------------------------------------------------

create or replace function app.my_staff_is_demo()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select s.is_demo from app.staff_profiles s where s.staff_id = auth.uid()), false);
$$;

revoke execute on function app.my_staff_is_demo() from public, anon;
grant execute on function app.my_staff_is_demo() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Refuse changes from demo accounts
-- ---------------------------------------------------------------------------

-- Products, sizes and price changes: refused when the signed-in person is a demo account
create or replace function app.refuse_demo_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if app.my_staff_is_demo() then
    raise exception 'This is a demo account, so changes are not saved.' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

drop trigger if exists products_refuse_demo on app.products;
drop trigger if exists product_variants_refuse_demo on app.product_variants;
drop trigger if exists price_changes_refuse_demo on app.price_changes;
drop trigger if exists staff_profiles_refuse_demo on app.staff_profiles;

create trigger products_refuse_demo
  before insert or update or delete on app.products
  for each row execute function app.refuse_demo_changes();

create trigger product_variants_refuse_demo
  before insert or update or delete on app.product_variants
  for each row execute function app.refuse_demo_changes();

create trigger price_changes_refuse_demo
  before insert or update or delete on app.price_changes
  for each row execute function app.refuse_demo_changes();

-- Staff accounts: a demo account changes nothing, and nobody it "creates" is kept.
-- The create-staff Edge Function inserts with the secret key and records the
-- caller in created_by, so the second check covers it.
create or replace function app.refuse_demo_staff_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if app.my_staff_is_demo()
     or (tg_op = 'INSERT' and exists (
           select 1 from app.staff_profiles c where c.staff_id = new.created_by and c.is_demo)) then
    raise exception 'This is a demo account, so changes are not saved.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger staff_profiles_refuse_demo
  before insert or update on app.staff_profiles
  for each row execute function app.refuse_demo_staff_changes();

-- Passwords: the sign-in service cannot change a demo account's password.
-- session_user is the connection's own login, so the SQL editor (postgres) can.
create or replace function app.refuse_demo_password_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.encrypted_password is distinct from old.encrypted_password
     and session_user <> 'postgres'
     and exists (select 1 from app.staff_profiles s where s.staff_id = new.id and s.is_demo) then
    raise exception 'This is a demo account, so the password cannot be changed.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists auth_users_refuse_demo_password on auth.users;
create trigger auth_users_refuse_demo_password
  before update on auth.users
  for each row execute function app.refuse_demo_password_change();

revoke execute on function app.refuse_demo_changes() from public, anon, authenticated;
revoke execute on function app.refuse_demo_staff_changes() from public, anon, authenticated;
revoke execute on function app.refuse_demo_password_change() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Staff list without private emails for demo viewers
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
declare
  v_demo boolean := app.my_staff_is_demo();
begin
  if app.my_staff_role() is distinct from 'super_admin' then
    raise exception 'Only a Super Admin can see the staff list.' using errcode = '42501';
  end if;

  return query
    select s.staff_id, s.display_name,
           case when v_demo and not s.is_demo then 'Hidden in the demo' else u.email::text end,
           s.role, s.is_active,
           s.must_change_password, c.display_name, s.created_at, u.last_sign_in_at
      from app.staff_profiles s
      join auth.users u on u.id = s.staff_id
      left join app.staff_profiles c on c.staff_id = s.created_by
     order by s.is_active desc, s.role_level, s.display_name;
end;
$$;
