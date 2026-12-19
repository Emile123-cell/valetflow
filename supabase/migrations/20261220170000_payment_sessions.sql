-- =====================================================================
-- ValetFlow: update 11 — card checkout sessions
-- A checkout session is created by the web server when a guest taps
-- "Pay by card". The gateway (or, for now, the DEMO gateway) completes it,
-- and the server then calls record_card_payment(). Only the server (secret
-- key) reads or writes sessions; guests never see other guests' sessions.
-- =====================================================================

create type public.checkout_status as enum ('open','paid','declined','expired');

create table public.payment_sessions (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  provider text not null,
  amount_qar numeric(10,2) not null check (amount_qar > 0),
  status public.checkout_status not null default 'open',
  gateway_ref text unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 minutes',
  completed_at timestamptz
);
create index on public.payment_sessions (ticket_id);

alter table public.payment_sessions enable row level security;
-- No policies: only the server (secret key) uses this table.
revoke all on public.payment_sessions from anon, authenticated;

-- The guest's own ticket and what is due now, for the server to check
-- before it opens a checkout. Runs as the signed-in guest.
create or replace function public.my_ticket_due(p_ticket_id uuid)
returns table (ticket_id uuid, customer_id uuid, status public.ticket_status, amount_due numeric, paid boolean)
language sql stable security definer set search_path = ''
as $$
  select t.id, t.customer_id, t.status,
         t.valet_fee_qar + private.late_fee_due(t.ready_at, t.grace_minutes, t.late_fee_qar),
         exists (select 1 from public.payments p where p.ticket_id = t.id and p.status = 'paid')
  from public.tickets t
  where t.id = p_ticket_id
    and t.customer_id = private.my_customer()
$$;

grant execute on function public.my_ticket_due(uuid) to authenticated;
revoke execute on function public.my_ticket_due(uuid) from anon, public;
