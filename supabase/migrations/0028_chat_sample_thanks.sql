-- 0028_chat_sample_thanks.sql
-- Maison Vill-Wick (villwick-maison), help chat sample fix.
--
-- In the sample Ring sizing conversation from 0027, the customer says thank
-- you without ever getting an answer. This removes that thank-you message, so
-- the sample is a single open question waiting for the team.
--
-- Requires 0027. Run in the Supabase SQL editor; running it again is safe.

do $$
declare
  v_conversation uuid;
  v_last_at timestamptz;
begin
  -- The sample Ring sizing conversation with no staff reply
  select c.conversation_id into v_conversation
    from app.chat_conversations c
   where c.is_sample and c.topic = 'sizing'
     and not exists (select 1 from app.chat_messages m
                      where m.conversation_id = c.conversation_id and m.sender = 'staff')
   order by c.created_at
   limit 1;
  if v_conversation is null then
    return;
  end if;

  delete from app.chat_messages
   where conversation_id = v_conversation
     and sender = 'customer'
     and body = 'Thank you, I''ll order it today.';

  -- Keep the list order right: last message time is now the question
  select max(created_at) into v_last_at
    from app.chat_messages where conversation_id = v_conversation;
  if v_last_at is not null then
    update app.chat_conversations
       set last_message_at = v_last_at
     where conversation_id = v_conversation;
  end if;
end;
$$;
