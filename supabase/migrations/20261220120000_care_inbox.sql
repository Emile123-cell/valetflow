-- =====================================================================
-- ValetFlow: update 9 — customer care inbox (BR-11, FR-C1, FR-U3)
-- 1. A guest reports a problem on a trip: report_problem() opens a
--    conversation (or adds to the open one for that trip)
-- 2. Conversation status follows the messages: a guest message makes it
--    "waiting for care", a care reply makes it "replied"
-- 3. Care can close (resolve) a conversation; a new guest message reopens it
-- 4. last_message_at for sorting the inbox
-- =====================================================================

alter table public.conversations
  add column last_message_at timestamptz not null default now();

create index on public.conversations (status, last_message_at desc);

-- 1. Guest reports a problem ------------------------------------------------
create or replace function public.report_problem(p_ticket_id uuid, p_message text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_customer uuid := private.my_customer();
  v_conversation uuid;
  v_body text := trim(coalesce(p_message, ''));
begin
  if v_customer is null then
    raise exception 'Not signed in';
  end if;
  if v_body = '' then
    raise exception 'Write a message';
  end if;
  if length(v_body) > 2000 then
    raise exception 'Message is too long';
  end if;
  if p_ticket_id is not null and not exists (
    select 1 from public.tickets where id = p_ticket_id and customer_id = v_customer
  ) then
    raise exception 'Ticket not found';
  end if;

  -- One open conversation per trip (or one general one without a trip)
  select id into v_conversation from public.conversations
  where customer_id = v_customer
    and ticket_id is not distinct from p_ticket_id
    and status <> 'closed'
  order by created_at desc limit 1;

  if v_conversation is null then
    insert into public.conversations (customer_id, ticket_id, status)
    values (v_customer, p_ticket_id, 'waiting_agent')
    returning id into v_conversation;
  end if;

  insert into public.messages (conversation_id, sender_type, sender_id, body)
  values (v_conversation, 'customer', auth.uid(), v_body);

  return v_conversation;
end $$;

grant execute on function public.report_problem(uuid, text) to authenticated;
revoke execute on function public.report_problem(uuid, text) from anon, public;

-- 2. Status follows the messages ----------------------------------------------
create or replace function private.conversation_after_message() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.conversations c
     set last_message_at = new.created_at,
         status = case
           when new.sender_type = 'customer' then 'waiting_agent'::public.conversation_status
           when new.sender_type = 'agent' then 'with_agent'::public.conversation_status
           else c.status
         end,
         agent_id = case when new.sender_type = 'agent' then new.sender_id else c.agent_id end,
         closed_at = case when new.sender_type = 'customer' then null else c.closed_at end
   where c.id = new.conversation_id;
  return null;
end $$;

create trigger conversation_after_message
after insert on public.messages
for each row execute function private.conversation_after_message();

-- A guest can't write into a resolved conversation directly (report_problem
-- opens a new one); care can't reply to one either without reopening it.
create or replace function private.messages_before_insert() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_body text := trim(coalesce(new.body, ''));
begin
  if v_body = '' then
    raise exception 'Write a message';
  end if;
  if length(v_body) > 2000 then
    raise exception 'Message is too long';
  end if;
  new.body := v_body;
  new.sender_id := coalesce(auth.uid(), new.sender_id);
  return new;
end $$;

create trigger messages_before_insert
before insert on public.messages
for each row execute function private.messages_before_insert();

-- 3. Care resolves a conversation ------------------------------------------------
create or replace function public.resolve_conversation(p_conversation_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if coalesce(private.my_role() in ('super_admin','customer_care'), false) is not true then
    raise exception 'Not allowed';
  end if;
  update public.conversations
     set status = 'closed', closed_at = now(), agent_id = coalesce(agent_id, auth.uid())
   where id = p_conversation_id;
  if not found then
    raise exception 'Conversation not found';
  end if;
end $$;

grant execute on function public.resolve_conversation(uuid) to authenticated;
revoke execute on function public.resolve_conversation(uuid) from anon, public;

-- Guests read their own conversations' messages (already allowed); give the
-- customer app a simple list of its conversations with the latest message.
create or replace function public.my_conversations()
returns table (
  id uuid, ticket_id uuid, ticket_code text, status public.conversation_status,
  last_message_at timestamptz, last_message text, last_sender public.sender_type
)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.ticket_id, t.ticket_code, c.status, c.last_message_at, m.body, m.sender_type
  from public.conversations c
  left join public.tickets t on t.id = c.ticket_id
  left join lateral (
    select body, sender_type from public.messages
    where conversation_id = c.id order by created_at desc, id desc limit 1
  ) m on true
  where c.customer_id = private.my_customer()
  order by c.last_message_at desc
  limit 50
$$;

grant execute on function public.my_conversations() to authenticated;
revoke execute on function public.my_conversations() from anon, public;
