-- 0027_help_chat.sql
-- Maison Vill-Wick (villwick-maison), help chat.
--
-- The shop's help chat answers common topics by itself. A signed-in customer
-- can also message the team, and Super Admins and Admins reply from the staff
-- site's Messages page (blueprint, Help chat).
--
--   1. app.chat_conversations and app.chat_messages hold the messages. They are
--      personal data: no one reads the tables directly, only through the
--      functions below, and the analytics views never touch them.
--   2. Customer functions: start a conversation, send, list and read their own.
--   3. Staff functions: list, read, reply, resolve and count unread.
--      Demo staff accounts see only the sample conversations of simulated
--      customers, and cannot reply or resolve.
--   4. Three sample conversations from simulated customers, so the demo
--      Messages page is not empty.
--
-- Requires 0001 to 0026. Run in the Supabase SQL editor; running it again is safe.

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------

create table if not exists app.chat_conversations (
  conversation_id uuid primary key default gen_random_uuid(),
  customer_id     uuid not null references app.customers (customer_id),
  topic           text not null check (topic in ('shipping', 'returns', 'sizing', 'my_order', 'other')),
  status          text not null default 'open' check (status in ('open', 'resolved')),
  created_at      timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  customer_read_at timestamptz not null default now(),
  staff_read_at   timestamptz,
  resolved_at     timestamptz,
  resolved_by     uuid references app.staff_profiles (staff_id),
  is_sample       boolean not null default false
);

create table if not exists app.chat_messages (
  message_id      bigint generated always as identity primary key,
  conversation_id uuid not null references app.chat_conversations (conversation_id),
  sender          text not null check (sender in ('customer', 'staff')),
  staff_id        uuid references app.staff_profiles (staff_id),
  body            text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at      timestamptz not null default now(),
  constraint chat_messages_staff_matches_sender check ((sender = 'staff') = (staff_id is not null))
);

create index if not exists chat_conversations_customer_idx on app.chat_conversations (customer_id);
create index if not exists chat_conversations_status_idx on app.chat_conversations (status, last_message_at desc);
create index if not exists chat_messages_conversation_idx on app.chat_messages (conversation_id, created_at);

comment on table app.chat_conversations is
  'Help chat conversations between a signed-in customer and the team. Personal data: read only through the chat functions (migration 0027).';
comment on table app.chat_messages is
  'Messages in a help chat conversation. Personal data: read only through the chat functions (migration 0027).';

alter table app.chat_conversations enable row level security;
alter table app.chat_messages enable row level security;
revoke all on app.chat_conversations from public, anon, authenticated;
revoke all on app.chat_messages from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Customer side
-- ---------------------------------------------------------------------------

-- The signed-in customer, or a clear refusal for guests and staff
create or replace function app.chat_customer()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_customer uuid := app.my_customer_id();
begin
  if v_customer is null then
    raise exception 'Sign in to message our team.' using errcode = '42501';
  end if;
  return v_customer;
end;
$$;

-- A simple guard against floods: at most 20 messages an hour per customer
create or replace function app.chat_check_rate(p_customer uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select count(*)
        from app.chat_messages m
        join app.chat_conversations c using (conversation_id)
       where c.customer_id = p_customer
         and m.sender = 'customer'
         and m.created_at > now() - interval '1 hour') >= 20 then
    raise exception 'Too many messages in a short time. Please try again later.' using errcode = '54000';
  end if;
end;
$$;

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

  insert into app.chat_conversations (customer_id, topic)
  values (v_customer, coalesce(p_topic, 'other'))
  returning conversation_id into v_id;

  insert into app.chat_messages (conversation_id, sender, body)
  values (v_id, 'customer', btrim(p_body));

  return v_id;
end;
$$;

create or replace function app.chat_send(p_conversation_id uuid, p_body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer uuid := app.chat_customer();
begin
  if not exists (select 1 from app.chat_conversations
                  where conversation_id = p_conversation_id and customer_id = v_customer) then
    raise exception 'Conversation not found.' using errcode = 'P0002';
  end if;
  perform app.chat_check_rate(v_customer);

  insert into app.chat_messages (conversation_id, sender, body)
  values (p_conversation_id, 'customer', btrim(p_body));

  -- A new message opens a resolved conversation again
  update app.chat_conversations
     set last_message_at = now(), customer_read_at = now(),
         status = 'open', resolved_at = null, resolved_by = null
   where conversation_id = p_conversation_id;
end;
$$;

create or replace function app.my_chats()
returns table (
  conversation_id uuid,
  topic text,
  status text,
  last_message_at timestamptz,
  unread boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.conversation_id, c.topic, c.status, c.last_message_at,
         exists (select 1 from app.chat_messages m
                  where m.conversation_id = c.conversation_id
                    and m.sender = 'staff' and m.created_at > c.customer_read_at)
    from app.chat_conversations c
   where c.customer_id = app.chat_customer()
   order by c.last_message_at desc;
$$;

-- Reading a conversation also marks the team's replies as read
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
           case when m.sender = 'staff' then coalesce(s.display_name, 'Vill-Wick team') else 'You' end,
           m.body, m.created_at
      from app.chat_messages m
      left join app.staff_profiles s on s.staff_id = m.staff_id
     where m.conversation_id = p_conversation_id
     order by m.created_at, m.message_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Staff side
-- ---------------------------------------------------------------------------

create or replace function app.check_chat_staff()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if app.my_staff_role() is null or app.my_staff_role() not in ('super_admin', 'admin') then
    raise exception 'Only a Super Admin or Admin can answer messages.' using errcode = '42501';
  end if;
end;
$$;

create or replace function app.check_chat_can_write()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.check_chat_staff();
  if app.my_staff_is_demo() then
    raise exception 'This is a demo account, so it cannot reply to or resolve messages.' using errcode = '42501';
  end if;
end;
$$;

-- Demo accounts see the sample conversations only, never a real customer's
create or replace function app.chat_visible_to_me(p_is_sample boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_is_sample or not app.my_staff_is_demo();
$$;

create or replace function app.staff_chats(p_status text default 'open')
returns table (
  conversation_id uuid,
  customer_name text,
  topic text,
  status text,
  last_message_at timestamptz,
  last_message text,
  unread boolean,
  order_count bigint,
  customer_since timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.check_chat_staff();
  return query
    select c.conversation_id,
           btrim(coalesce(cu.first_name, '') || ' ' || coalesce(cu.last_name, '')),
           c.topic, c.status, c.last_message_at,
           (select m.body from app.chat_messages m
             where m.conversation_id = c.conversation_id
             order by m.created_at desc, m.message_id desc limit 1),
           exists (select 1 from app.chat_messages m
                    where m.conversation_id = c.conversation_id and m.sender = 'customer'
                      and m.created_at > coalesce(c.staff_read_at, '-infinity'::timestamptz)),
           (select count(*) from app.orders o where o.customer_id = c.customer_id),
           cu.created_at
      from app.chat_conversations c
      join app.customers cu on cu.customer_id = c.customer_id
     where c.status = coalesce(p_status, 'open')
       and app.chat_visible_to_me(c.is_sample)
     order by c.last_message_at desc
     limit 200;
end;
$$;

-- Reading marks the customer's messages as read, except for demo accounts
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
  if not exists (select 1 from app.chat_conversations c
                  where c.conversation_id = p_conversation_id and app.chat_visible_to_me(c.is_sample)) then
    raise exception 'Conversation not found.' using errcode = 'P0002';
  end if;
  if not app.my_staff_is_demo() then
    update app.chat_conversations set staff_read_at = now() where conversation_id = p_conversation_id;
  end if;

  return query
    select m.message_id, m.sender,
           case when m.sender = 'staff' then coalesce(s.display_name, 'Vill-Wick team')
                else coalesce(cu.first_name, 'Customer') end,
           m.body, m.created_at
      from app.chat_messages m
      join app.chat_conversations c on c.conversation_id = m.conversation_id
      join app.customers cu on cu.customer_id = c.customer_id
      left join app.staff_profiles s on s.staff_id = m.staff_id
     where m.conversation_id = p_conversation_id
     order by m.created_at, m.message_id;
end;
$$;

create or replace function app.staff_chat_reply(p_conversation_id uuid, p_body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.check_chat_can_write();
  if not exists (select 1 from app.chat_conversations where conversation_id = p_conversation_id) then
    raise exception 'Conversation not found.' using errcode = 'P0002';
  end if;

  insert into app.chat_messages (conversation_id, sender, staff_id, body)
  values (p_conversation_id, 'staff', (select auth.uid()), btrim(p_body));

  update app.chat_conversations
     set last_message_at = now(), staff_read_at = now()
   where conversation_id = p_conversation_id;
end;
$$;

create or replace function app.staff_chat_set_status(p_conversation_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.check_chat_can_write();
  if p_status not in ('open', 'resolved') then
    raise exception 'Status must be open or resolved.' using errcode = '22023';
  end if;

  update app.chat_conversations
     set status = p_status,
         resolved_at = case when p_status = 'resolved' then now() end,
         resolved_by = case when p_status = 'resolved' then (select auth.uid()) end
   where conversation_id = p_conversation_id;
  if not found then
    raise exception 'Conversation not found.' using errcode = 'P0002';
  end if;
end;
$$;

create or replace function app.staff_chat_unread_count()
returns bigint
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.check_chat_staff();
  return (
    select count(*)
      from app.chat_conversations c
     where c.status = 'open'
       and app.chat_visible_to_me(c.is_sample)
       and exists (select 1 from app.chat_messages m
                    where m.conversation_id = c.conversation_id and m.sender = 'customer'
                      and m.created_at > coalesce(c.staff_read_at, '-infinity'::timestamptz))
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Who may call what
-- ---------------------------------------------------------------------------

revoke execute on function app.chat_customer() from public, anon, authenticated;
revoke execute on function app.chat_check_rate(uuid) from public, anon, authenticated;
revoke execute on function app.check_chat_staff() from public, anon, authenticated;
revoke execute on function app.check_chat_can_write() from public, anon, authenticated;
revoke execute on function app.chat_visible_to_me(boolean) from public, anon, authenticated;

revoke execute on function app.chat_start(text, text) from public, anon;
revoke execute on function app.chat_send(uuid, text) from public, anon;
revoke execute on function app.my_chats() from public, anon;
revoke execute on function app.my_chat_messages(uuid) from public, anon;
revoke execute on function app.staff_chats(text) from public, anon;
revoke execute on function app.staff_chat_messages(uuid) from public, anon;
revoke execute on function app.staff_chat_reply(uuid, text) from public, anon;
revoke execute on function app.staff_chat_set_status(uuid, text) from public, anon;
revoke execute on function app.staff_chat_unread_count() from public, anon;

grant execute on function app.chat_start(text, text) to authenticated;
grant execute on function app.chat_send(uuid, text) to authenticated;
grant execute on function app.my_chats() to authenticated;
grant execute on function app.my_chat_messages(uuid) to authenticated;
grant execute on function app.staff_chats(text) to authenticated;
grant execute on function app.staff_chat_messages(uuid) to authenticated;
grant execute on function app.staff_chat_reply(uuid, text) to authenticated;
grant execute on function app.staff_chat_set_status(uuid, text) to authenticated;
grant execute on function app.staff_chat_unread_count() to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Sample conversations for the demo
-- ---------------------------------------------------------------------------

-- Three simulated customers, picked the same way every time
do $$
declare
  v_customers uuid[];
  v_id uuid;
begin
  if exists (select 1 from app.chat_conversations where is_sample) then
    return;
  end if;

  select array_agg(customer_id order by created_at, customer_id) into v_customers
    from (select customer_id, created_at from app.customers
           where data_origin = 'synthetic'
           order by created_at, customer_id limit 3) picked;
  if coalesce(array_length(v_customers, 1), 0) < 3 then
    return;
  end if;

  insert into app.chat_conversations (customer_id, topic, created_at, last_message_at, staff_read_at, is_sample)
  values (v_customers[1], 'sizing', now() - interval '3 hours', now() - interval '2 hours', now() - interval '2 hours', true)
  returning conversation_id into v_id;
  insert into app.chat_messages (conversation_id, sender, body, created_at) values
    (v_id, 'customer', 'Hi, does the Perle Pearl Ring come in size 5? It''s a gift, so I''d like it before the 20th.', now() - interval '3 hours'),
    (v_id, 'customer', 'Thank you, I''ll order it today.', now() - interval '2 hours');

  insert into app.chat_conversations (customer_id, topic, created_at, last_message_at, is_sample)
  values (v_customers[2], 'my_order', now() - interval '5 hours', now() - interval '5 hours', true)
  returning conversation_id into v_id;
  insert into app.chat_messages (conversation_id, sender, body, created_at) values
    (v_id, 'customer', 'My order says paid but not shipped yet. Is that normal?', now() - interval '5 hours');

  insert into app.chat_conversations (customer_id, topic, created_at, last_message_at, is_sample)
  values (v_customers[3], 'other', now() - interval '1 day', now() - interval '1 day', true)
  returning conversation_id into v_id;
  insert into app.chat_messages (conversation_id, sender, body, created_at) values
    (v_id, 'customer', 'Can the Rosalie Heart Pendant be engraved?', now() - interval '1 day');
end;
$$;
