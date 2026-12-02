-- 0014_live_signups.sql
-- Maison Vill-Wick (villwick-maison), milestone M2.
--
-- Real sign-ups from the storefront are the data that will replace the
-- simulated data over time.
--
--   1. data_origin becomes 'synthetic' (made by the simulator) or 'live'
--      (real people who sign up on the storefront). The 'tester' tag is
--      retired, and any row that has it becomes 'live'.
--   2. New storefront sign-ups are tagged 'live'.
--   3. A private monitor schema holds two read-only views for the Supabase
--      dashboard: monitor.customers (live) and monitor.testers (synthetic).
--      The schema is not exposed to the website.
--
-- Requires 0001 to 0013. Run once in the Supabase SQL editor.
-- Runs as one transaction: if any step fails, nothing changes.

begin;

-- ---------------------------------------------------------------------------
-- 1. Allowed data_origin values
-- ---------------------------------------------------------------------------
-- The old checks only allow 'synthetic' and 'tester', so they are dropped
-- before rows are retagged, then added back with the new values.

alter table app.customers drop constraint if exists customers_data_origin_check;
alter table app.sessions  drop constraint if exists sessions_data_origin_check;
alter table app.orders    drop constraint if exists orders_data_origin_check;
alter table app.events    drop constraint if exists events_data_origin_check;

update app.customers set data_origin = 'live' where data_origin = 'tester';
update app.sessions  set data_origin = 'live' where data_origin = 'tester';
update app.orders    set data_origin = 'live' where data_origin = 'tester';
update app.events    set data_origin = 'live' where data_origin = 'tester';

alter table app.customers add constraint customers_data_origin_check
  check (data_origin in ('synthetic', 'live'));
alter table app.sessions add constraint sessions_data_origin_check
  check (data_origin in ('synthetic', 'live'));
alter table app.orders add constraint orders_data_origin_check
  check (data_origin in ('synthetic', 'live'));
alter table app.events add constraint events_data_origin_check
  check (data_origin in ('synthetic', 'live'));

comment on column app.customers.data_origin is
  'synthetic: made by the simulator. live: a real person who signed up on the storefront.';

-- ---------------------------------------------------------------------------
-- 2. New sign-ups are live
-- ---------------------------------------------------------------------------
-- Same as 0013 except for the data_origin value.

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
    'live'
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

-- create or replace keeps grants, but the revoke from 0013 is repeated to be safe
revoke execute on function app.handle_new_customer() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Monitor views for the Supabase dashboard
-- ---------------------------------------------------------------------------
-- Not listed in the Data API exposed schemas, and no website role may use it.
-- security_invoker makes the views follow the caller's own permissions.

create schema if not exists monitor;
revoke all on schema monitor from public, anon, authenticated;
comment on schema monitor is
  'Read-only views for watching real sign-ups apart from simulated data. Dashboard use only.';

create or replace view monitor.customers
with (security_invoker = true) as
select
  c.created_at                                   as signed_up_at,
  c.first_name,
  c.last_name,
  c.email,
  c.mobile_number,
  c.email_verified_at is not null                as email_confirmed,
  c.email_verified_at,
  c.age_confirmed_at is not null                 as age_confirmed,
  terms.document_version                         as terms_version,
  coalesce(mkt.accepted, false)                  as marketing_opt_in,
  c.theme_preference,
  c.customer_id,
  c.auth_user_id
from app.customers c
left join lateral (
  select l.document_version from app.consent_log l
  where l.customer_id = c.customer_id and l.consent_type = 'terms'
  order by l.recorded_at desc limit 1
) terms on true
left join lateral (
  select l.accepted from app.consent_log l
  where l.customer_id = c.customer_id and l.consent_type = 'marketing'
  order by l.recorded_at desc limit 1
) mkt on true
where c.data_origin = 'live'
order by c.created_at desc;

comment on view monitor.customers is
  'Real people who signed up on the storefront, newest first.';

create or replace view monitor.testers
with (security_invoker = true) as
select
  c.created_at                                   as signed_up_at,
  c.first_name,
  c.last_name,
  c.email,
  c.signup_source,
  c.email_verified_at is not null                as email_confirmed,
  c.customer_id
from app.customers c
where c.data_origin = 'synthetic'
order by c.created_at desc;

comment on view monitor.testers is
  'Customers made by the simulator, newest first.';

revoke all on all tables in schema monitor from public, anon, authenticated;

commit;
