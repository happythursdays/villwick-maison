-- 0013_customer_accounts.sql
-- Maison Vill-Wick (villwick-maison), milestone M2.
--
-- Lets real testers create a customer account from the storefront.
--
--   1. Adds customers.theme_preference (light or dark), saved per account.
--   2. Creates the customer record and consent records when someone signs up
--      on the storefront. Only sign-ups marked account_type = customer count,
--      so staff invitations never create a customer record.
--   3. Fills customers.email_verified_at when the email is confirmed.
--   4. Lets a signed-in customer read their own record and change only their
--      name, mobile number and theme. Every other column stays read-only.
--
-- Requires 0001 to 0012. Run once in the Supabase SQL editor.
-- New customers are tagged data_origin = 'tester'.

-- ---------------------------------------------------------------------------
-- 1. Theme preference
-- ---------------------------------------------------------------------------

alter table app.customers
  add column if not exists theme_preference text not null default 'light'
    check (theme_preference in ('light', 'dark'));

comment on column app.customers.theme_preference is
  'Storefront colour mode chosen in account settings. Light for every new account.';

-- ---------------------------------------------------------------------------
-- 2. Customer record on sign-up
-- ---------------------------------------------------------------------------
-- The sign-up form sends these values as user metadata. They are treated as
-- untrusted text: trimmed, shortened, and never used for roles or origin.

create or replace function app.handle_new_customer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  new_customer_id uuid;
  version text := left(coalesce(nullif(trim(meta ->> 'terms_version'), ''), 'unknown'), 40);
  accepted boolean := coalesce(meta ->> 'accepted_terms', '') = 'true';
begin
  if coalesce(meta ->> 'account_type', '') <> 'customer' then
    return new;
  end if;

  insert into app.customers (
    auth_user_id, email, first_name, last_name, mobile_number,
    age_confirmed_at, data_origin
  )
  values (
    new.id,
    lower(new.email),
    left(trim(coalesce(meta ->> 'first_name', '')), 100),
    left(trim(coalesce(meta ->> 'last_name', '')), 100),
    nullif(left(trim(coalesce(meta ->> 'mobile_number', '')), 20), ''),
    case when coalesce(meta ->> 'age_confirmed', '') = 'true' then now() end,
    'tester'
  )
  returning customer_id into new_customer_id;

  insert into app.consent_log (customer_id, consent_type, document_version, accepted)
  values
    (new_customer_id, 'terms', version, accepted),
    (new_customer_id, 'privacy', version, accepted),
    (new_customer_id, 'marketing', version, coalesce(meta ->> 'marketing_opt_in', '') = 'true');

  return new;
end;
$$;

drop trigger if exists on_auth_user_created_customer on auth.users;
create trigger on_auth_user_created_customer
  after insert on auth.users
  for each row execute function app.handle_new_customer();

-- ---------------------------------------------------------------------------
-- 3. Email confirmed
-- ---------------------------------------------------------------------------

create or replace function app.handle_customer_email_confirmed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update app.customers
     set email_verified_at = new.email_confirmed_at
   where auth_user_id = new.id
     and email_verified_at is null;
  return new;
end;
$$;

drop trigger if exists on_auth_user_email_confirmed on auth.users;
create trigger on_auth_user_email_confirmed
  after update of email_confirmed_at on auth.users
  for each row
  when (old.email_confirmed_at is null and new.email_confirmed_at is not null)
  execute function app.handle_customer_email_confirmed();

-- The app schema is open to the website, so nobody may call these directly.
revoke execute on function app.handle_new_customer() from public, anon, authenticated;
revoke execute on function app.handle_customer_email_confirmed() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Signed-in customers: own record only
-- ---------------------------------------------------------------------------

grant select (customer_id, email, first_name, last_name, mobile_number,
              email_verified_at, theme_preference, created_at)
  on app.customers to authenticated;

grant update (first_name, last_name, mobile_number, theme_preference)
  on app.customers to authenticated;

drop policy if exists customers_read_own on app.customers;
create policy customers_read_own on app.customers
  for select to authenticated
  using (auth_user_id = (select auth.uid()));

drop policy if exists customers_update_own on app.customers;
create policy customers_update_own on app.customers
  for update to authenticated
  using (auth_user_id = (select auth.uid()))
  with check (auth_user_id = (select auth.uid()));
