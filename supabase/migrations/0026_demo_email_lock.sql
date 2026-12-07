-- 0026_demo_email_lock.sql
-- Maison Vill-Wick (villwick-maison), demo staff logins stay shared.
--
-- The demo staff passwords are public (README), so a visitor could try to move
-- a demo account to their own email or phone and then reset its password,
-- locking everyone else out. 0024 already refuses password changes; this
-- migration also refuses changes to the account's email or phone, including
-- a pending change waiting for confirmation.
--
-- The project owner can still make these changes from the SQL editor, where
-- the session user is postgres.
--
-- Requires 0024. Run in the Supabase SQL editor; running it again is safe.

create or replace function app.refuse_demo_identity_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.email is distinct from old.email
      or new.email_change is distinct from old.email_change
      or new.phone is distinct from old.phone
      or new.phone_change is distinct from old.phone_change)
     and session_user <> 'postgres'
     and exists (select 1 from app.staff_profiles s where s.staff_id = new.id and s.is_demo) then
    raise exception 'This is a demo account, so its email and phone cannot be changed.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists auth_users_refuse_demo_identity on auth.users;
create trigger auth_users_refuse_demo_identity
  before update on auth.users
  for each row execute function app.refuse_demo_identity_change();

revoke execute on function app.refuse_demo_identity_change() from public, anon, authenticated;
