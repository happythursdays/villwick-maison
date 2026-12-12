-- 0029_chat_assign.sql
-- Maison Vill-Wick (villwick-maison), help chat version 2: one admin per chat.
--
-- Each live chat belongs to one admin, like the live chat of big online shops
-- (blueprint, Help chat).
--
--   1. New columns: who has each chat, an away switch for staff, and short
--      staff-only notes in a chat ("This chat moved to Ana").
--   2. New chats go to Admins in turn, skipping anyone who is away. With no
--      Admin available, the chat waits for the Super Admins.
--   3. Admins see only their own chats. Super Admins see all of them. Demo
--      accounts still see only the sample chats: two belong to the demo Admin
--      and one is unassigned, so the demo Super Admin sees one more chat.
--   4. A chat closes by itself 15 minutes after the team's last reply if the
--      customer says nothing more. A closed chat stays closed: writing again
--      starts a new chat.
--   5. Switching to away moves that person's open chats to the next Admin
--      straight away.
--
-- Requires 0027. Run in the Supabase SQL editor; running it again is safe.

-- ---------------------------------------------------------------------------
-- 1. Columns
-- ---------------------------------------------------------------------------

alter table app.chat_conversations
  add column if not exists assigned_to uuid references app.staff_profiles (staff_id),
  add column if not exists assigned_at timestamptz,
  add column if not exists moved_from uuid references app.staff_profiles (staff_id),
  add column if not exists closed_reason text;

alter table app.chat_conversations drop constraint if exists chat_conversations_closed_reason_check;
alter table app.chat_conversations
  add constraint chat_conversations_closed_reason_check
  check (closed_reason is null or closed_reason in ('staff', 'quiet'));

create index if not exists chat_conversations_assigned_idx
  on app.chat_conversations (assigned_to, status);

comment on column app.chat_conversations.assigned_to is
  'The staff member who has this chat. Empty means no Admin was available, so Super Admins answer it.';
comment on column app.chat_conversations.moved_from is
  'The staff member who had this chat before it moved, if it moved.';
comment on column app.chat_conversations.closed_reason is
  'Why a chat closed: staff (closed by the team) or quiet (no customer reply for 15 minutes).';

-- Staff-only notes in a chat use sender 'note'
alter table app.chat_messages drop constraint if exists chat_messages_sender_check;
alter table app.chat_messages
  add constraint chat_messages_sender_check check (sender in ('customer', 'staff', 'note'));

alter table app.staff_profiles
  add column if not exists chat_away boolean not null default false,
  add column if not exists chat_last_assigned_at timestamptz;

comment on column app.staff_profiles.chat_away is
  'When true, new help chats skip this person (migration 0029).';
comment on column app.staff_profiles.chat_last_assigned_at is
  'When this person last got a help chat, used to take turns.';

-- ---------------------------------------------------------------------------
-- 2. Helpers
-- ---------------------------------------------------------------------------

-- The first name shown to customers, such as "Ana"
create or replace function app.staff_first_name(p_staff uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select nullif(split_part(btrim(s.display_name), ' ', 1), '')
    from app.staff_profiles s where s.staff_id = p_staff;
$$;

-- The next Admin in turn, or null when none is available
create or replace function app.chat_next_admin(p_skip uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff uuid;
begin
  select s.staff_id into v_staff
    from app.staff_profiles s
   where s.role = 'admin'
     and s.is_active
     and not s.is_demo
     and not s.chat_away
     and s.staff_id is distinct from p_skip
   order by s.chat_last_assigned_at nulls first, s.created_at
   limit 1
   for update skip locked;

  if v_staff is not null then
    update app.staff_profiles set chat_last_assigned_at = now() where staff_id = v_staff;
  end if;
  return v_staff;
end;
$$;

-- Closes chats where the team replied last and the customer has been quiet
-- for 15 minutes. Samples stay as they are, so the demo always has chats.
create or replace function app.chat_close_quiet()
returns void
language sql
security definer
set search_path = ''
as $$
  update app.chat_conversations c
     set status = 'resolved', resolved_at = now(), resolved_by = null, closed_reason = 'quiet'
   where c.status = 'open'
     and not c.is_sample
     and (select m.sender from app.chat_messages m
           where m.conversation_id = c.conversation_id and m.sender <> 'note'
           order by m.created_at desc, m.message_id desc limit 1) = 'staff'
     and c.last_message_at < now() - interval '15 minutes';
$$;

-- Who can see a chat: demo accounts see samples (Admins only their own),
-- Super Admins see all, Admins see their own
create or replace function app.chat_can_see(p_is_sample boolean, p_assigned_to uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
           when app.my_staff_is_demo() and not p_is_sample then false
           when app.my_staff_role() = 'super_admin' then true
           else p_assigned_to = (select auth.uid())
         end;
$$;

-- A staff member who can reply must be able to see the chat
create or replace function app.chat_check_mine(p_conversation_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from app.chat_conversations c
                  where c.conversation_id = p_conversation_id
                    and app.chat_can_see(c.is_sample, c.assigned_to)) then
    raise exception 'Conversation not found.' using errcode = 'P0002';
  end if;
end;
$$;

-- Moves one chat to the next Admin and leaves a note for staff
create or replace function app.chat_move(p_conversation_id uuid, p_from uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_to uuid := app.chat_next_admin(p_from);
  v_from_name text := coalesce(app.staff_first_name(p_from), 'A team member');
begin
  update app.chat_conversations
     set assigned_to = v_to, assigned_at = now(), moved_from = p_from, staff_read_at = null
   where conversation_id = p_conversation_id;

  insert into app.chat_messages (conversation_id, sender, body)
  values (p_conversation_id, 'note',
          v_from_name || ' switched to away. This chat moved to '
          || coalesce(app.staff_first_name(v_to), 'the Super Admins') || '.');
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Customer side
-- ---------------------------------------------------------------------------

create or replace function app.chat_start(p_topic text, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer uuid := app.chat_customer();
  v_id uuid;
begin
  perform app.chat_check_rate(v_customer);

  insert into app.chat_conversations (customer_id, topic, assigned_to, assigned_at)
  values (v_customer, coalesce(p_topic, 'other'), app.chat_next_admin(), now())
  returning conversation_id into v_id;

  insert into app.chat_messages (conversation_id, sender, body)
  values (v_id, 'customer', btrim(p_body));

  return v_id;
end;
$$;

-- A closed chat stays closed; the shop then offers a new chat
create or replace function app.chat_send(p_conversation_id uuid, p_body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer uuid := app.chat_customer();
  v_status text;
begin
  perform app.chat_close_quiet();
  select status into v_status from app.chat_conversations
   where conversation_id = p_conversation_id and customer_id = v_customer;
  if v_status is null then
    raise exception 'Conversation not found.' using errcode = 'P0002';
  end if;
  if v_status <> 'open' then
    raise exception 'This chat was closed. Start a new chat to message us again.' using errcode = '55000';
  end if;
  perform app.chat_check_rate(v_customer);

  insert into app.chat_messages (conversation_id, sender, body)
  values (p_conversation_id, 'customer', btrim(p_body));

  update app.chat_conversations
     set last_message_at = now(), customer_read_at = now()
   where conversation_id = p_conversation_id;
end;
$$;

drop function if exists app.my_chats();
create function app.my_chats()
returns table (
  conversation_id uuid,
  topic text,
  status text,
  last_message_at timestamptz,
  unread boolean,
  closed_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer uuid := app.chat_customer();
begin
  perform app.chat_close_quiet();
  return query
    select c.conversation_id, c.topic, c.status, c.last_message_at,
           exists (select 1 from app.chat_messages m
                    where m.conversation_id = c.conversation_id
                      and m.sender = 'staff' and m.created_at > c.customer_read_at),
           c.resolved_at
      from app.chat_conversations c
     where c.customer_id = v_customer
     order by c.last_message_at desc;
end;
$$;

-- Customers see the team as "Ana · Vill-Wick team" and never the staff notes
create or replace function app.my_chat_messages(p_conversation_id uuid)
returns table (
  message_id bigint,
  sender text,
  author text,
  body text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer uuid := app.chat_customer();
begin
  update app.chat_conversations
     set customer_read_at = now()
   where conversation_id = p_conversation_id and customer_id = v_customer;
  if not found then
    raise exception 'Conversation not found.' using errcode = 'P0002';
  end if;

  return query
    select m.message_id, m.sender,
           case when m.sender = 'staff'
                then coalesce(app.staff_first_name(m.staff_id) || ' · Vill-Wick team', 'Vill-Wick team')
                else 'You' end,
           m.body, m.created_at
      from app.chat_messages m
     where m.conversation_id = p_conversation_id
       and m.sender <> 'note'
     order by m.created_at, m.message_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Staff side
-- ---------------------------------------------------------------------------

drop function if exists app.staff_chats(text);
create function app.staff_chats(p_status text default 'open')
returns table (
  conversation_id uuid,
  customer_name text,
  topic text,
  status text,
  last_message_at timestamptz,
  last_message text,
  last_sender text,
  unread boolean,
  order_count bigint,
  customer_since timestamptz,
  assigned_name text,
  is_mine boolean,
  moved_from_name text,
  closes_at timestamptz,
  closed_at timestamptz,
  closed_reason text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.check_chat_staff();
  perform app.chat_close_quiet();
  return query
    select c.conversation_id,
           btrim(coalesce(cu.first_name, '') || ' ' || coalesce(cu.last_name, '')),
           c.topic, c.status, c.last_message_at,
           last.body, last.sender,
           exists (select 1 from app.chat_messages m
                    where m.conversation_id = c.conversation_id and m.sender = 'customer'
                      and m.created_at > coalesce(c.staff_read_at, '-infinity'::timestamptz)),
           (select count(*) from app.orders o where o.customer_id = c.customer_id),
           cu.created_at,
           a.display_name,
           c.assigned_to = (select auth.uid()),
           app.staff_first_name(c.moved_from),
           case when c.status = 'open' and last.sender = 'staff' and not c.is_sample
                then c.last_message_at + interval '15 minutes' end,
           c.resolved_at,
           c.closed_reason
      from app.chat_conversations c
      join app.customers cu on cu.customer_id = c.customer_id
      left join app.staff_profiles a on a.staff_id = c.assigned_to
      left join lateral (select m.body, m.sender from app.chat_messages m
                          where m.conversation_id = c.conversation_id and m.sender <> 'note'
                          order by m.created_at desc, m.message_id desc limit 1) last on true
     where c.status = coalesce(p_status, 'open')
       and app.chat_can_see(c.is_sample, c.assigned_to)
     order by (c.assigned_to is null) desc, c.last_message_at desc
     limit 200;
end;
$$;

create or replace function app.staff_chat_messages(p_conversation_id uuid)
returns table (
  message_id bigint,
  sender text,
  author text,
  body text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.check_chat_staff();
  perform app.chat_check_mine(p_conversation_id);
  if not app.my_staff_is_demo() then
    update app.chat_conversations set staff_read_at = now() where conversation_id = p_conversation_id;
  end if;

  return query
    select m.message_id, m.sender,
           case when m.sender = 'staff' then coalesce(app.staff_first_name(m.staff_id), 'Vill-Wick team')
                when m.sender = 'note' then ''
                else coalesce(cu.first_name, 'Customer') end,
           m.body, m.created_at
      from app.chat_messages m
      join app.chat_conversations c on c.conversation_id = m.conversation_id
      join app.customers cu on cu.customer_id = c.customer_id
     where m.conversation_id = p_conversation_id
     order by m.created_at, m.message_id;
end;
$$;

-- A Super Admin who answers a waiting chat takes it over
create or replace function app.staff_chat_reply(p_conversation_id uuid, p_body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.check_chat_can_write();
  perform app.chat_close_quiet();
  perform app.chat_check_mine(p_conversation_id);
  if (select status from app.chat_conversations where conversation_id = p_conversation_id) <> 'open' then
    raise exception 'This chat is closed.' using errcode = '55000';
  end if;

  insert into app.chat_messages (conversation_id, sender, staff_id, body)
  values (p_conversation_id, 'staff', (select auth.uid()), btrim(p_body));

  update app.chat_conversations
     set last_message_at = now(), staff_read_at = now(),
         assigned_to = coalesce(assigned_to, (select auth.uid())),
         assigned_at = case when assigned_to is null then now() else assigned_at end
   where conversation_id = p_conversation_id;
end;
$$;

-- Staff close a chat; a closed chat is not opened again
create or replace function app.staff_chat_set_status(p_conversation_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.check_chat_can_write();
  perform app.chat_check_mine(p_conversation_id);
  if p_status <> 'resolved' then
    raise exception 'A closed chat cannot be opened again. The customer can start a new chat.' using errcode = '22023';
  end if;

  update app.chat_conversations
     set status = 'resolved', resolved_at = now(), resolved_by = (select auth.uid()), closed_reason = 'staff'
   where conversation_id = p_conversation_id and status = 'open';
end;
$$;

create or replace function app.staff_chat_unread_count()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.check_chat_staff();
  perform app.chat_close_quiet();
  return (
    select count(*)
      from app.chat_conversations c
     where c.status = 'open'
       and app.chat_can_see(c.is_sample, c.assigned_to)
       and exists (select 1 from app.chat_messages m
                    where m.conversation_id = c.conversation_id and m.sender = 'customer'
                      and m.created_at > coalesce(c.staff_read_at, '-infinity'::timestamptz))
  );
end;
$$;

-- The away switch on the Settings page
create or replace function app.my_chat_away()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.check_chat_staff();
  return coalesce((select chat_away from app.staff_profiles where staff_id = (select auth.uid())), false);
end;
$$;

-- Returns how many open chats moved to someone else
create or replace function app.set_my_chat_away(p_away boolean)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_chat uuid;
  v_moved integer := 0;
begin
  if app.my_staff_is_demo() then
    raise exception 'This is a demo account, so changes are not saved.' using errcode = '42501';
  end if;
  perform app.check_chat_staff();

  update app.staff_profiles set chat_away = coalesce(p_away, false) where staff_id = v_me;

  if p_away then
    perform app.chat_close_quiet();
    for v_chat in
      select conversation_id from app.chat_conversations
       where assigned_to = v_me and status = 'open' and not is_sample
    loop
      perform app.chat_move(v_chat, v_me);
      v_moved := v_moved + 1;
    end loop;
  end if;
  return v_moved;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Who may call what
-- ---------------------------------------------------------------------------

revoke execute on function app.staff_first_name(uuid) from public, anon, authenticated;
revoke execute on function app.chat_next_admin(uuid) from public, anon, authenticated;
revoke execute on function app.chat_close_quiet() from public, anon, authenticated;
revoke execute on function app.chat_can_see(boolean, uuid) from public, anon, authenticated;
revoke execute on function app.chat_check_mine(uuid) from public, anon, authenticated;
revoke execute on function app.chat_move(uuid, uuid) from public, anon, authenticated;

revoke execute on function app.chat_start(text, text) from public, anon;
revoke execute on function app.chat_send(uuid, text) from public, anon;
revoke execute on function app.my_chats() from public, anon;
revoke execute on function app.my_chat_messages(uuid) from public, anon;
revoke execute on function app.staff_chats(text) from public, anon;
revoke execute on function app.staff_chat_messages(uuid) from public, anon;
revoke execute on function app.staff_chat_reply(uuid, text) from public, anon;
revoke execute on function app.staff_chat_set_status(uuid, text) from public, anon;
revoke execute on function app.staff_chat_unread_count() from public, anon;
revoke execute on function app.my_chat_away() from public, anon;
revoke execute on function app.set_my_chat_away(boolean) from public, anon;

grant execute on function app.chat_start(text, text) to authenticated;
grant execute on function app.chat_send(uuid, text) to authenticated;
grant execute on function app.my_chats() to authenticated;
grant execute on function app.my_chat_messages(uuid) to authenticated;
grant execute on function app.staff_chats(text) to authenticated;
grant execute on function app.staff_chat_messages(uuid) to authenticated;
grant execute on function app.staff_chat_reply(uuid, text) to authenticated;
grant execute on function app.staff_chat_set_status(uuid, text) to authenticated;
grant execute on function app.staff_chat_unread_count() to authenticated;
grant execute on function app.my_chat_away() to authenticated;
grant execute on function app.set_my_chat_away(boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Existing chats
-- ---------------------------------------------------------------------------

-- Two samples belong to the demo Admin. The "Something else" sample stays
-- unassigned, as if no Admin was free, so only Super Admins see it.
-- Real open chats go to Admins in turn.
do $$
declare
  v_demo_admin uuid;
  v_chat uuid;
begin
  select staff_id into v_demo_admin
    from app.staff_profiles where is_demo and role = 'admin'
   order by created_at limit 1;

  update app.chat_conversations
     set assigned_to = v_demo_admin, assigned_at = coalesce(assigned_at, now())
   where is_sample and topic <> 'other' and assigned_to is null and v_demo_admin is not null;

  update app.chat_conversations
     set assigned_to = null, assigned_at = null
   where is_sample and topic = 'other';

  for v_chat in
    select conversation_id from app.chat_conversations
     where not is_sample and assigned_to is null and status = 'open'
     order by created_at
  loop
    update app.chat_conversations
       set assigned_to = app.chat_next_admin(), assigned_at = now()
     where conversation_id = v_chat;
  end loop;

  update app.chat_conversations
     set closed_reason = 'staff'
   where status = 'resolved' and closed_reason is null;
end;
$$;
