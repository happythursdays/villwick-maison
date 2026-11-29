-- 0009_traffic_source_not_set.sql
-- Maison Vill-Wick (villwick-maison), milestone M1.
--
-- Allows the value '(not set)' in app.sessions.traffic_source. Some visits
-- arrive with no usable referrer or campaign tag, and GA4 reports these as
-- "(not set)" instead of guessing a channel. The column stays NOT NULL, so
-- every session has an explicit value, and unattributed traffic can be
-- counted and reported on its own.
--
-- Requires 0004. Safe to run more than once.

alter table app.sessions
  drop constraint if exists sessions_traffic_source_check;

alter table app.sessions
  add constraint sessions_traffic_source_check
  check (traffic_source in ('direct', 'organic', 'social', 'referral', 'paid', '(not set)'));

comment on column app.sessions.traffic_source is 'Channel group of the visit: direct, organic, social, referral, paid, or (not set) when no source could be determined.';
