-- 0021_session_activity.sql
-- Maison Vill-Wick (villwick-maison), milestone M6 (in-site dashboards, speed fix).
--
-- The Summary tab timed out on Supabase: counting the funnel meant reading every
-- row of app.events (about 700,000 clicks) on each request, which took about
-- 6 seconds against an 8-second limit for requests from the site.
--
-- This migration keeps a small summary of each visit's clicks, so the
-- dashboards read about 100,000 short rows instead.
--
--   1. analytics.session_activity: one row per visit with its click count, first
--      and last click, the four funnel steps and the bot rule from fact_sessions.
--   2. Triggers on app.events keep it current. New clicks from the simulator or
--      from the live shop update the visit's row in the same transaction;
--      deleted clicks rebuild it; removing a visit removes its row.
--   3. analytics.session_funnel: visits joined to their summary, for dashboards.
--   4. analytics.cart_outcomes: a lean version of fact_carts with only the
--      cart abandonment columns; the full view was planned badly inside functions.
--   5. app.an_period, app.an_sessions and app.an_carts read the new views instead
--      of fact_sessions and fact_carts. The numbers are the same; only the speed
--      changes.
--
-- The summary holds no personal data: visit IDs, times and yes/no flags only.
-- Uses the app.events (session_id) index from 0006. Requires 0001 to 0020. Run once in the Supabase SQL editor; the first run
-- fills the summary from the existing clicks, which can take a minute.

-- ---------------------------------------------------------------------------
-- 1. Summary table
-- ---------------------------------------------------------------------------

create table if not exists analytics.session_activity (
  session_id      uuid primary key references app.sessions (session_id) on delete cascade,
  event_count     integer not null,
  first_event_at  timestamptz not null,
  last_event_at   timestamptz not null,
  viewed_product  boolean not null,
  added_to_cart   boolean not null,
  began_checkout  boolean not null,
  purchased       boolean not null,
  -- same rule as analytics.fact_sessions: at least 15 events, on average
  -- 3 seconds or less apart, and no cart
  is_bot_suspect  boolean generated always as (
    event_count >= 15
    and not added_to_cart
    and coalesce(extract(epoch from (last_event_at - first_event_at)) / nullif(event_count - 1, 0) <= 3, false)
  ) stored
);

comment on table analytics.session_activity is
  'One row per visit that has clicks: click count, first and last click, funnel steps and the bot rule. Kept current by triggers on app.events (migration 0021).';

-- Closed to the browser, like the analytics views; the dashboard functions read it
alter table analytics.session_activity enable row level security;
revoke all on analytics.session_activity from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Keeping it current
-- ---------------------------------------------------------------------------

-- Rebuilds the rows for the given visits from their clicks
create or replace function analytics.rebuild_session_activity(p_sessions uuid[])
returns void
language sql
security definer
set search_path = ''
as $$
  delete from analytics.session_activity a
   where a.session_id = any (p_sessions)
     and not exists (select 1 from app.events e where e.session_id = a.session_id);

  insert into analytics.session_activity as a
    (session_id, event_count, first_event_at, last_event_at, viewed_product, added_to_cart, began_checkout, purchased)
  select e.session_id,
         count(*)::int,
         min(e.event_timestamp),
         max(e.event_timestamp),
         bool_or(e.event_name = 'view_item'),
         bool_or(e.event_name = 'add_to_cart'),
         bool_or(e.event_name = 'begin_checkout'),
         bool_or(e.event_name = 'purchase')
    from app.events e
   where e.session_id = any (p_sessions)
   group by e.session_id
  on conflict (session_id) do update set
    event_count    = excluded.event_count,
    first_event_at = excluded.first_event_at,
    last_event_at  = excluded.last_event_at,
    viewed_product = excluded.viewed_product,
    added_to_cart  = excluded.added_to_cart,
    began_checkout = excluded.began_checkout,
    purchased      = excluded.purchased;
$$;

-- One trigger function for inserts, updates and deletes; it sees every changed row at once
create or replace function analytics.events_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sessions uuid[];
begin
  if tg_op = 'INSERT' then
    select array_agg(distinct session_id) into v_sessions from new_events;
  elsif tg_op = 'DELETE' then
    select array_agg(distinct session_id) into v_sessions from old_events;
  else
    select array_agg(distinct session_id) into v_sessions
      from (select session_id from new_events union select session_id from old_events) changed;
  end if;
  if v_sessions is not null then
    perform analytics.rebuild_session_activity(v_sessions);
  end if;
  return null;
end;
$$;

create or replace function analytics.events_truncated()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  truncate analytics.session_activity;
  return null;
end;
$$;

drop trigger if exists events_activity_insert on app.events;
drop trigger if exists events_activity_update on app.events;
drop trigger if exists events_activity_delete on app.events;
drop trigger if exists events_activity_truncate on app.events;

create trigger events_activity_insert
  after insert on app.events
  referencing new table as new_events
  for each statement execute function analytics.events_changed();

create trigger events_activity_update
  after update on app.events
  referencing new table as new_events old table as old_events
  for each statement execute function analytics.events_changed();

create trigger events_activity_delete
  after delete on app.events
  referencing old table as old_events
  for each statement execute function analytics.events_changed();

create trigger events_activity_truncate
  after truncate on app.events
  for each statement execute function analytics.events_truncated();

revoke execute on function analytics.rebuild_session_activity(uuid[]) from public, anon, authenticated;
revoke execute on function analytics.events_changed() from public, anon, authenticated;
revoke execute on function analytics.events_truncated() from public, anon, authenticated;

-- First fill from the clicks already stored (also repairs the table if run again)
insert into analytics.session_activity
  (session_id, event_count, first_event_at, last_event_at, viewed_product, added_to_cart, began_checkout, purchased)
select e.session_id,
       count(*)::int,
       min(e.event_timestamp),
       max(e.event_timestamp),
       bool_or(e.event_name = 'view_item'),
       bool_or(e.event_name = 'add_to_cart'),
       bool_or(e.event_name = 'begin_checkout'),
       bool_or(e.event_name = 'purchase')
  from app.events e
 group by e.session_id
on conflict (session_id) do update set
  event_count    = excluded.event_count,
  first_event_at = excluded.first_event_at,
  last_event_at  = excluded.last_event_at,
  viewed_product = excluded.viewed_product,
  added_to_cart  = excluded.added_to_cart,
  began_checkout = excluded.began_checkout,
  purchased      = excluded.purchased;

delete from analytics.session_activity a
 where not exists (select 1 from app.events e where e.session_id = a.session_id);

analyze analytics.session_activity;

-- ---------------------------------------------------------------------------
-- 3. View for the dashboards
-- ---------------------------------------------------------------------------

create or replace view analytics.session_funnel as
select
  s.session_id,
  s.data_origin,
  s.device_type,
  s.traffic_source,
  s.started_at,
  analytics.ph_date(s.started_at)              as started_date,
  coalesce(a.is_bot_suspect, false)            as is_bot_suspect,
  coalesce(a.viewed_product, false)            as viewed_product,
  coalesce(a.added_to_cart, false)             as added_to_cart,
  coalesce(a.began_checkout, false)            as began_checkout,
  coalesce(a.purchased, false)                 as purchased
from app.sessions s
left join analytics.session_activity a on a.session_id = s.session_id;

comment on view analytics.session_funnel is
  'One row per visit with the four funnel steps and the bot rule, read from analytics.session_activity. Same values as analytics.fact_sessions, much faster (migration 0021).';

revoke all on analytics.session_funnel from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Lean cart view
-- ---------------------------------------------------------------------------

-- Same rules as analytics.fact_carts: a cart is decided once the 24 hours after
-- its last activity fit inside the data, and abandoned when no checkout began
-- within those 24 hours
create or replace view analytics.cart_outcomes as
select
  c.cart_id,
  s.data_origin,
  s.device_type,
  s.traffic_source,
  analytics.ph_date(c.created_at)                           as created_date,
  (c.updated_at + interval '24 hours' <= w.data_end)        as is_decided,
  (c.updated_at + interval '24 hours' <= w.data_end
   and not exists (
     select 1 from app.checkout_sessions cs
      where cs.cart_id = c.cart_id
        and cs.started_at <= c.updated_at + interval '24 hours'))  as abandoned_24h
from app.carts c
join app.sessions s on s.session_id = c.session_id
cross join analytics.data_window w;

comment on view analytics.cart_outcomes is
  'One row per cart with only the cart abandonment columns of analytics.fact_carts, for the dashboards (migration 0021).';

revoke all on analytics.cart_outcomes from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Dashboard building blocks on the fast views
-- ---------------------------------------------------------------------------

create or replace function app.an_period(p_months integer, p_compare text, p_origin text)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_first date;
  v_last date;
  v_months integer;
  v_to date;
  v_from date;
  v_prev_from date;
  v_prev_to date;
begin
  if p_months is null or p_months not in (0, 3, 6, 12) then
    raise exception 'Choose 3, 6 or 12 months, or all data.' using errcode = '22023';
  end if;
  if p_compare is null or p_compare not in ('previous', 'last_year', 'none') then
    raise exception 'Compare with the previous period, the same period last year, or nothing.' using errcode = '22023';
  end if;
  if p_origin is null or p_origin not in ('synthetic', 'live', 'both') then
    raise exception 'Choose simulated data, real data or both.' using errcode = '22023';
  end if;

  -- first and last visit of the chosen data, from the started_at index
  select analytics.ph_date(min(s.started_at)), analytics.ph_date(max(s.started_at)) into v_first, v_last
    from app.sessions s
   where p_origin = 'both' or s.data_origin = p_origin;

  if v_last is null then
    return jsonb_build_object('has_data', false);
  end if;

  v_to := (date_trunc('month', v_last) + interval '1 month - 1 day')::date;
  v_months := case when p_months = 0
                   then (extract(year from age(date_trunc('month', v_last), date_trunc('month', v_first))) * 12
                         + extract(month from age(date_trunc('month', v_last), date_trunc('month', v_first))))::int + 1
                   else p_months end;
  v_from := (date_trunc('month', v_last) - make_interval(months => v_months - 1))::date;

  if p_compare = 'previous' then
    v_prev_from := (v_from - make_interval(months => v_months))::date;
  elsif p_compare = 'last_year' then
    v_prev_from := (v_from - interval '12 months')::date;
  end if;
  if v_prev_from is not null then
    v_prev_to := (v_prev_from + make_interval(months => v_months) - interval '1 day')::date;
  end if;

  return jsonb_build_object(
    'has_data', true,
    'first_day', v_first,
    'last_day', v_last,
    'months', v_months,
    'from', v_from,
    'to', v_to,
    'prev_from', case when v_prev_to >= v_first then v_prev_from end,
    'prev_to', case when v_prev_to >= v_first then v_prev_to end,
    'prev_complete', coalesce(v_prev_from >= date_trunc('month', v_first)::date, false)
  );
end;
$$;

create or replace function app.an_sessions(p_from date, p_to date, p_pfrom date, p_pto date,
                                           p_device text, p_source text, p_origin text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with s as (
    select case when started_date between p_from and p_to then 'now' else 'before' end as tag, f.*
      from analytics.session_funnel f
     -- the started_at range lets the index narrow the visits before the day check
     where f.started_at >= (least(p_from, coalesce(p_pfrom, p_from)) - 1)::timestamp at time zone 'Asia/Manila'
       and f.started_at <  (greatest(p_to, coalesce(p_pto, p_to)) + 2)::timestamp at time zone 'Asia/Manila'
       and (started_date between p_from and p_to or started_date between p_pfrom and p_pto)
       and not is_bot_suspect
       and viewed_product
       and (p_origin = 'both' or data_origin = p_origin)
       and (p_device is null or device_type = p_device)
       and (p_source is null or traffic_source = p_source)
  ),
  tags as (
    select 'now' as tag union all select 'before' where p_pfrom is not null
  ),
  t as (
    select tags.tag,
           count(s.tag)                             as viewed,
           count(*) filter (where s.added_to_cart)  as added,
           count(*) filter (where s.began_checkout) as checkout,
           count(*) filter (where s.purchased)      as purchased
      from tags
      left join s on s.tag = tags.tag
     group by tags.tag
  )
  select jsonb_object_agg(tag, jsonb_build_object(
    'viewed', viewed,
    'added_to_cart', added,
    'began_checkout', checkout,
    'purchased', purchased,
    'conversion', case when viewed > 0 then round(purchased::numeric / viewed * 100, 2) end
  ))
  from t;
$$;

create or replace function app.an_carts(p_from date, p_to date, p_pfrom date, p_pto date,
                                        p_device text, p_source text, p_origin text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with c as (
    select case when created_date between p_from and p_to then 'now' else 'before' end as tag, abandoned_24h
      from analytics.cart_outcomes
     where (created_date between p_from and p_to or created_date between p_pfrom and p_pto)
       and is_decided
       and (p_origin = 'both' or data_origin = p_origin)
       and (p_device is null or device_type = p_device)
       and (p_source is null or traffic_source = p_source)
  ),
  tags as (
    select 'now' as tag union all select 'before' where p_pfrom is not null
  ),
  t as (
    select tags.tag,
           count(c.tag)                            as decided,
           count(*) filter (where c.abandoned_24h) as abandoned
      from tags
      left join c on c.tag = tags.tag
     group by tags.tag
  )
  select jsonb_object_agg(tag, jsonb_build_object(
    'decided', decided,
    'abandoned', abandoned,
    'abandonment', case when decided > 0 then round(abandoned::numeric / decided * 100, 1) end
  ))
  from t;
$$;

revoke execute on function app.an_period(integer, text, text) from public, anon, authenticated;
revoke execute on function app.an_carts(date, date, date, date, text, text, text) from public, anon, authenticated;
revoke execute on function app.an_sessions(date, date, date, date, text, text, text) from public, anon, authenticated;
