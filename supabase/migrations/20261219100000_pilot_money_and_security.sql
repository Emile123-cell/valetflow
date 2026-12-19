-- =====================================================================
-- ValetFlow: update 7 — pilot readiness (BRD section 8 and section 14)
-- 1. Minimum commission per company, and the BRD commission rules
--    (valet fee: larger of % and minimum, never above the fee;
--     late fee: % only). Terms are locked on each ticket when it is parked.
-- 2. Append-only ledger: money is posted when the car is handed over
-- 3. Payments can only be written by the database functions (not by apps)
-- 4. Refunds and late-fee waivers (customer care), each only once
-- 5. Payouts to companies, never above what the company is owed
-- 6. A suspended company's staff lose access at once
-- 7. Gross and commission are hidden from company staff and drivers
-- 8. Audit log of admin actions
-- 9. Card payments from the gateway (server only, amount checked)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Commission rules
-- ---------------------------------------------------------------------
alter table public.company_terms
  add column min_commission_qar numeric(10,2) not null default 0
    check (min_commission_qar >= 0);

-- Commission on a valet fee: the larger of the percentage and the
-- minimum, never more than the fee itself (BRU-4).
create or replace function private.valet_commission(p_fee numeric, p_pct numeric, p_min numeric)
returns numeric
language sql immutable set search_path = ''
as $$
  select least(coalesce(p_fee, 0),
               greatest(round(coalesce(p_fee, 0) * coalesce(p_pct, 0) / 100, 2), coalesce(p_min, 0)))
$$;

-- Commission on a late fee: the percentage only, no minimum (BRU-6).
create or replace function private.late_commission(p_late numeric, p_pct numeric)
returns numeric
language sql immutable set search_path = ''
as $$
  select round(coalesce(p_late, 0) * coalesce(p_pct, 0) / 100, 2)
$$;

-- The commission terms in force when the car was parked (super admin only).
-- A later change to the company's terms does not alter open tickets (FR-A3).
create table public.ticket_terms (
  ticket_id uuid primary key references public.tickets(id) on delete cascade,
  commission_pct numeric(5,2) not null,
  min_commission_qar numeric(10,2) not null,
  created_at timestamptz not null default now()
);

alter table public.ticket_terms enable row level security;
create policy "super admin only" on public.ticket_terms
  for select to authenticated using (private.is_super_admin());

create or replace function private.lock_ticket_terms() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.ticket_terms (ticket_id, commission_pct, min_commission_qar)
  select new.id, coalesce(ct.commission_pct, 0), coalesce(ct.min_commission_qar, 0)
  from (select 1) one
  left join public.company_terms ct on ct.company_id = new.company_id
  on conflict (ticket_id) do nothing;
  return null;
end $$;

create trigger lock_ticket_terms
after insert on public.tickets
for each row execute function private.lock_ticket_terms();

-- Tickets parked before this update keep today's terms
insert into public.ticket_terms (ticket_id, commission_pct, min_commission_qar)
select t.id, coalesce(ct.commission_pct, 0), coalesce(ct.min_commission_qar, 0)
from public.tickets t
left join public.company_terms ct on ct.company_id = t.company_id
on conflict (ticket_id) do nothing;

-- Splits a paid amount on a ticket into commission and the company's share.
-- The part up to the valet fee is the fee; anything above is the late fee.
create or replace function private.split_amount(p_ticket_id uuid, p_amount numeric,
  out fee_part numeric, out late_part numeric,
  out fee_commission numeric, out late_commission numeric)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_fee numeric;
  v_pct numeric;
  v_min numeric;
begin
  select t.valet_fee_qar,
         coalesce(tt.commission_pct, ct.commission_pct, 0),
         coalesce(tt.min_commission_qar, ct.min_commission_qar, 0)
    into v_fee, v_pct, v_min
  from public.tickets t
  left join public.ticket_terms tt on tt.ticket_id = t.id
  left join public.company_terms ct on ct.company_id = t.company_id
  where t.id = p_ticket_id;

  fee_part := least(coalesce(p_amount, 0), coalesce(v_fee, 0));
  late_part := greatest(coalesce(p_amount, 0) - coalesce(v_fee, 0), 0);
  fee_commission := private.valet_commission(fee_part, v_pct, v_min);
  late_commission := private.late_commission(late_part, v_pct);
end $$;

-- ---------------------------------------------------------------------
-- 2. Ledger (append-only)
-- ---------------------------------------------------------------------
create type public.ledger_entry_type as enum ('valet_fee','late_fee','refund','late_fee_waiver','payout');

create table public.ledger_entries (
  id bigint generated always as identity primary key,
  company_id uuid not null references public.companies(id),
  ticket_id uuid references public.tickets(id),
  payment_id uuid references public.payments(id),
  payout_id uuid,
  entry_type public.ledger_entry_type not null,
  method public.payment_method,
  -- Signed amounts: positive when money comes in, negative when reversed.
  gross_qar numeric(12,2) not null,
  commission_qar numeric(12,2) not null,
  company_share_qar numeric(12,2) not null,
  reverses_entry_id bigint references public.ledger_entries(id),
  actor_id uuid default auth.uid(),
  note text,
  created_at timestamptz not null default now(),
  constraint ledger_split_adds_up check (
    entry_type = 'payout' or gross_qar = commission_qar + company_share_qar
  ),
  constraint ledger_payout_shape check (
    entry_type <> 'payout' or (gross_qar = 0 and commission_qar = 0 and company_share_qar < 0)
  )
);

create index on public.ledger_entries (company_id, created_at);
create index on public.ledger_entries (ticket_id);
create index on public.ledger_entries (payment_id);
-- A payment is posted once, and any entry can be reversed only once (BRU-9)
create unique index ledger_one_valet_fee_per_payment on public.ledger_entries (payment_id)
  where entry_type = 'valet_fee';
create unique index ledger_one_late_fee_per_payment on public.ledger_entries (payment_id)
  where entry_type = 'late_fee';
create unique index ledger_reversed_once on public.ledger_entries (reverses_entry_id)
  where reverses_entry_id is not null;

create or replace function private.ledger_is_append_only() returns trigger
language plpgsql set search_path = ''
as $$
begin
  raise exception 'Ledger entries can''t be changed or deleted; add a reversing entry instead';
end $$;

create trigger ledger_is_append_only
before update or delete on public.ledger_entries
for each row execute function private.ledger_is_append_only();

alter table public.ledger_entries enable row level security;
create policy "super admin reads ledger" on public.ledger_entries
  for select to authenticated using (private.is_super_admin());
-- No insert, update or delete policies: only the database functions write it.

-- Posts a ticket's paid amount to the ledger. Runs when the car is handed
-- over (BRU-7), or when payment arrives after hand-over. Safe to call twice.
create or replace function private.post_ticket_ledger(p_ticket_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_ticket public.tickets%rowtype;
  v_pay public.payments%rowtype;
  v_split record;
  v_late_entry bigint;
begin
  select * into v_ticket from public.tickets where id = p_ticket_id;
  if v_ticket.id is null or v_ticket.status <> 'completed' then
    return;
  end if;

  select * into v_pay from public.payments
  where ticket_id = p_ticket_id and status = 'paid'
  order by paid_at desc limit 1;
  if v_pay.id is null then
    return;
  end if;
  if exists (select 1 from public.ledger_entries where payment_id = v_pay.id and entry_type = 'valet_fee') then
    return;
  end if;

  select * into v_split from private.split_amount(p_ticket_id, v_pay.amount_total_qar);

  insert into public.ledger_entries
    (company_id, ticket_id, payment_id, entry_type, method, gross_qar, commission_qar, company_share_qar)
  values
    (v_ticket.company_id, v_ticket.id, v_pay.id, 'valet_fee', v_pay.method,
     v_split.fee_part, v_split.fee_commission, v_split.fee_part - v_split.fee_commission);

  if v_split.late_part > 0 then
    insert into public.ledger_entries
      (company_id, ticket_id, payment_id, entry_type, method, gross_qar, commission_qar, company_share_qar)
    values
      (v_ticket.company_id, v_ticket.id, v_pay.id, 'late_fee', v_pay.method,
       v_split.late_part, v_split.late_commission, v_split.late_part - v_split.late_commission)
    returning id into v_late_entry;

    -- The late fee was waived after the guest paid but before hand-over
    if v_ticket.late_fee_waived_at is not null then
      insert into public.ledger_entries
        (company_id, ticket_id, payment_id, entry_type, method,
         gross_qar, commission_qar, company_share_qar, reverses_entry_id, actor_id, note)
      values
        (v_ticket.company_id, v_ticket.id, v_pay.id, 'late_fee_waiver', v_pay.method,
         -v_split.late_part, -v_split.late_commission, -(v_split.late_part - v_split.late_commission),
         v_late_entry, v_ticket.late_fee_waived_by, v_ticket.late_fee_waiver_note);
    end if;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 3. Payments: only database functions (and the server) write them
-- ---------------------------------------------------------------------
drop policy "staff record payments" on public.payments;
drop policy "staff update payments" on public.payments;

create or replace function private.payments_before_write() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_split record;
begin
  if tg_op = 'UPDATE' then
    if old.status = 'refunded' then
      raise exception 'A refunded payment can''t be changed';
    end if;
    if old.status = 'paid' then
      if new.status not in ('paid','refunded') then
        raise exception 'A paid payment can only be refunded';
      end if;
      if (new.amount_total_qar, new.method, new.ticket_id)
         is distinct from (old.amount_total_qar, old.method, old.ticket_id) then
        raise exception 'A paid payment can''t be edited';
      end if;
    end if;
  end if;

  select t.company_id into new.company_id from public.tickets t where t.id = new.ticket_id;

  if new.status = 'paid' then
    select * into v_split from private.split_amount(new.ticket_id, new.amount_total_qar);
    new.company_share_qar := new.amount_total_qar - v_split.fee_commission - v_split.late_commission;
    new.paid_at := coalesce(new.paid_at, now());
  elsif new.status = 'pending' or new.status = 'failed' then
    new.company_share_qar := null;
  end if;
  -- (refunded keeps the share it had, so the history stays readable)
  return new;
end $$;

create or replace function private.payments_after_write() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_pct numeric;
begin
  if new.status = 'paid' then
    select coalesce(tt.commission_pct, 0) into v_pct
    from public.ticket_terms tt where tt.ticket_id = new.ticket_id;
    insert into public.platform_earnings (payment_id, company_id, commission_pct, commission_qar)
    values (new.id, new.company_id, coalesce(v_pct, 0), new.amount_total_qar - new.company_share_qar)
    on conflict (payment_id) do update
      set commission_pct = excluded.commission_pct, commission_qar = excluded.commission_qar;
    perform private.post_ticket_ledger(new.ticket_id);
  else
    delete from public.platform_earnings where payment_id = new.id;
  end if;
  return null;
end $$;

-- Company staff and drivers may see the company's share, never the gross
-- the guest paid (BR-07). The super admin reads gross from the ledger.
revoke select on public.payments from anon, authenticated;
grant select (id, ticket_id, company_id, method, status, company_share_qar, collected_by, paid_at, created_at)
  on public.payments to authenticated;
revoke insert, update, delete on public.payments from anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Hand-over posts the ledger; late-fee waiver fields are locked
-- ---------------------------------------------------------------------
alter table public.tickets
  add column late_fee_waived_at timestamptz,
  add column late_fee_waived_by uuid references public.profiles(id),
  add column late_fee_waived_qar numeric(10,2),
  add column late_fee_waiver_note text;

-- Late fee the guest actually paid on top of the valet fee (null if unpaid).
-- Runs as the owner because drivers may not read payment amounts.
create or replace function private.paid_late_fee(p_ticket_id uuid) returns numeric
language sql stable security definer set search_path = ''
as $$
  select greatest(p.amount_total_qar - t.valet_fee_qar, 0)
  from public.payments p
  join public.tickets t on t.id = p.ticket_id
  where p.ticket_id = p_ticket_id and p.status = 'paid'
  order by p.paid_at desc limit 1
$$;

create or replace function private.tickets_before_update() returns trigger
language plpgsql set search_path = ''
as $$
declare
  -- Only the database's own functions (running as their owner) may
  -- change money fields; apps run as "authenticated" and can't.
  v_internal boolean := current_user not in ('authenticated', 'anon');
begin
  new.company_id := old.company_id;
  new.venue_id := old.venue_id;
  new.location_id := old.location_id;
  new.price_plan_id := old.price_plan_id;
  new.valet_fee_qar := old.valet_fee_qar;
  new.grace_minutes := old.grace_minutes;
  new.ticket_code := old.ticket_code;
  new.public_token := old.public_token;
  new.late_fee_applied_qar := old.late_fee_applied_qar;
  if not v_internal then
    new.late_fee_qar := old.late_fee_qar;
    new.late_fee_waived_at := old.late_fee_waived_at;
    new.late_fee_waived_by := old.late_fee_waived_by;
    new.late_fee_waived_qar := old.late_fee_waived_qar;
    new.late_fee_waiver_note := old.late_fee_waiver_note;
  end if;

  if new.status is distinct from old.status then
    if (old.status::text || '>' || new.status::text) not in (
      'parked>requested','requested>accepted','accepted>retrieving','accepted>requested',
      'retrieving>ready','ready>completed',
      'parked>cancelled','requested>cancelled','accepted>cancelled','retrieving>cancelled','ready>cancelled'
    ) then
      raise exception 'Invalid status change from % to %', old.status, new.status;
    end if;

    case new.status
      when 'requested' then new.requested_at := now(); new.assigned_driver_id := null;
      when 'accepted' then new.accepted_at := now(); new.assigned_driver_id := coalesce(new.assigned_driver_id, auth.uid());
      when 'ready' then new.ready_at := now();
      when 'completed' then
        new.completed_at := now();
        -- If already paid, the late fee is what the customer actually paid on top
        -- of the valet fee; otherwise it is worked out now.
        new.late_fee_applied_qar := coalesce(
          private.paid_late_fee(old.id),
          private.late_fee_due(old.ready_at, old.grace_minutes, new.late_fee_qar));
      when 'cancelled' then new.cancelled_at := now();
      else null;
    end case;
  end if;
  return new;
end $$;

create or replace function private.tickets_after_update_post() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.post_ticket_ledger(new.id);
  return null;
end $$;

create trigger tickets_after_update_post
after update of status on public.tickets
for each row when (new.status = 'completed' and old.status is distinct from 'completed')
execute function private.tickets_after_update_post();

-- ---------------------------------------------------------------------
-- 5. Audit log of admin actions
-- ---------------------------------------------------------------------
create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid default auth.uid(),
  actor_role public.user_role default private.my_role(),
  action text not null,
  table_name text,
  row_id text,
  old_data jsonb,
  new_data jsonb,
  note text,
  created_at timestamptz not null default now()
);
create index on public.audit_log (created_at);
create index on public.audit_log (table_name, row_id);

create trigger audit_log_is_append_only
before update or delete on public.audit_log
for each row execute function private.ledger_is_append_only();

alter table public.audit_log enable row level security;
create policy "super admin reads audit log" on public.audit_log
  for select to authenticated using (private.is_super_admin());

create or replace function private.audit_row() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end;
begin
  insert into public.audit_log (action, table_name, row_id, old_data, new_data)
  values (lower(tg_op), tg_table_name,
          coalesce(v_new->>'id', v_old->>'id', v_new->>'company_id', v_old->>'company_id'),
          v_old, v_new);
  return null;
end $$;

create trigger audit_companies after insert or update or delete on public.companies
  for each row execute function private.audit_row();
create trigger audit_company_terms after insert or update or delete on public.company_terms
  for each row execute function private.audit_row();
create trigger audit_price_review after update of status on public.price_plans
  for each row execute function private.audit_row();
create trigger audit_profile_access after update on public.profiles
  for each row
  when ((old.role, old.company_id, old.venue_id, old.location_id, old.is_active)
        is distinct from (new.role, new.company_id, new.venue_id, new.location_id, new.is_active))
  execute function private.audit_row();

-- ---------------------------------------------------------------------
-- 6. Refund and late-fee waiver (customer care), each only once
-- ---------------------------------------------------------------------
create or replace function public.refund_payment(p_payment_id uuid, p_reason text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_pay public.payments%rowtype;
  e record;
begin
  if coalesce(private.my_role() in ('super_admin','customer_care'), false) is not true then
    raise exception 'Not allowed';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'Give a reason for the refund';
  end if;

  select * into v_pay from public.payments where id = p_payment_id for update;
  if v_pay.id is null then
    raise exception 'Payment not found';
  end if;
  if v_pay.status = 'refunded' then
    raise exception 'This payment is already refunded';
  end if;
  if v_pay.status <> 'paid' then
    raise exception 'Only a paid payment can be refunded';
  end if;

  -- Reverse every posted entry of this payment that isn't reversed yet
  for e in
    select le.* from public.ledger_entries le
    where le.payment_id = p_payment_id
      and le.entry_type in ('valet_fee','late_fee')
      and not exists (select 1 from public.ledger_entries r where r.reverses_entry_id = le.id)
    order by le.id
  loop
    insert into public.ledger_entries
      (company_id, ticket_id, payment_id, entry_type, method,
       gross_qar, commission_qar, company_share_qar, reverses_entry_id, note)
    values
      (e.company_id, e.ticket_id, e.payment_id, 'refund', e.method,
       -e.gross_qar, -e.commission_qar, -e.company_share_qar, e.id, trim(p_reason));
  end loop;

  update public.payments set status = 'refunded' where id = p_payment_id;

  insert into public.audit_log (action, table_name, row_id, note)
  values ('refund', 'payments', p_payment_id::text, trim(p_reason));
  -- A card refund must also be sent to the payment gateway by the server.
end $$;

grant execute on function public.refund_payment(uuid, text) to authenticated;
revoke execute on function public.refund_payment(uuid, text) from anon, public;

create or replace function public.waive_late_fee(p_ticket_id uuid, p_reason text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_ticket public.tickets%rowtype;
  e record;
begin
  if coalesce(private.my_role() in ('super_admin','customer_care'), false) is not true then
    raise exception 'Not allowed';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'Give a reason for the waiver';
  end if;

  select * into v_ticket from public.tickets where id = p_ticket_id for update;
  if v_ticket.id is null then
    raise exception 'Ticket not found';
  end if;
  if v_ticket.late_fee_waived_at is not null then
    raise exception 'The late fee on this ticket is already waived';
  end if;

  -- No late fee is charged from now on (late_fee_due reads late_fee_qar)
  update public.tickets
     set late_fee_waived_qar = late_fee_qar,
         late_fee_qar = 0,
         late_fee_waived_at = now(),
         late_fee_waived_by = auth.uid(),
         late_fee_waiver_note = trim(p_reason)
   where id = p_ticket_id;

  -- A late fee already posted is reversed now. (If the guest paid but the
  -- car isn't handed over yet, the reversal is posted at hand-over.)
  for e in
    select le.* from public.ledger_entries le
    join public.payments p on p.id = le.payment_id
    where le.ticket_id = p_ticket_id
      and le.entry_type = 'late_fee'
      and p.status = 'paid'
      and not exists (select 1 from public.ledger_entries r where r.reverses_entry_id = le.id)
  loop
    insert into public.ledger_entries
      (company_id, ticket_id, payment_id, entry_type, method,
       gross_qar, commission_qar, company_share_qar, reverses_entry_id, note)
    values
      (e.company_id, e.ticket_id, e.payment_id, 'late_fee_waiver', e.method,
       -e.gross_qar, -e.commission_qar, -e.company_share_qar, e.id, trim(p_reason));
  end loop;

  insert into public.audit_log (action, table_name, row_id, note)
  values ('waive_late_fee', 'tickets', p_ticket_id::text, trim(p_reason));
end $$;

grant execute on function public.waive_late_fee(uuid, text) to authenticated;
revoke execute on function public.waive_late_fee(uuid, text) from anon, public;

-- ---------------------------------------------------------------------
-- 7. Balances and payouts (BRU-10)
-- ---------------------------------------------------------------------
-- What the platform owes a company: its share of card payments, minus the
-- commission on cash the company collected itself, minus payouts.
-- A negative number means the company owes the platform.
create or replace function private.company_balance(p_company_id uuid) returns numeric
language sql stable security definer set search_path = ''
as $$
  select coalesce(sum(case
           when entry_type = 'payout' then company_share_qar
           when method = 'cash' then -commission_qar
           else company_share_qar
         end), 0)
  from public.ledger_entries
  where company_id = p_company_id
$$;

create table public.payouts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id),
  amount_qar numeric(12,2) not null check (amount_qar > 0),
  reference text,
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index on public.payouts (company_id, created_at);

create trigger payouts_are_append_only
before update or delete on public.payouts
for each row execute function private.ledger_is_append_only();

alter table public.payouts enable row level security;
create policy "super admin reads payouts" on public.payouts
  for select to authenticated using (private.is_super_admin());
create policy "company admin reads own payouts" on public.payouts
  for select to authenticated using (private.my_role() = 'company_admin' and company_id = private.my_company());

create or replace function public.record_payout(p_company_id uuid, p_amount numeric, p_reference text default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_owed numeric;
  v_id uuid;
begin
  if not private.is_super_admin() then
    raise exception 'Not allowed';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Payout must be more than zero';
  end if;

  -- One payout at a time per company, so two clicks can't both pass the check
  perform pg_advisory_xact_lock(hashtext('payout:' || p_company_id::text));

  v_owed := private.company_balance(p_company_id);
  if p_amount > v_owed then
    raise exception 'Payout of QAR % is more than the QAR % owed', p_amount, greatest(v_owed, 0);
  end if;

  insert into public.payouts (company_id, amount_qar, reference)
  values (p_company_id, round(p_amount, 2), nullif(trim(coalesce(p_reference, '')), ''))
  returning id into v_id;

  insert into public.ledger_entries
    (company_id, payout_id, entry_type, gross_qar, commission_qar, company_share_qar, note)
  values
    (p_company_id, v_id, 'payout', 0, 0, -round(p_amount, 2), nullif(trim(coalesce(p_reference, '')), ''));

  insert into public.audit_log (action, table_name, row_id, new_data)
  values ('payout', 'payouts', v_id::text,
          jsonb_build_object('company_id', p_company_id, 'amount_qar', round(p_amount, 2)));
  return v_id;
end $$;

grant execute on function public.record_payout(uuid, numeric, text) to authenticated;
revoke execute on function public.record_payout(uuid, numeric, text) from anon, public;

-- Balance for the super admin (any company) or a company admin (own company).
create or replace function public.company_balance(p_company_id uuid default null)
returns numeric
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_company uuid := coalesce(p_company_id, private.my_company());
begin
  if private.is_super_admin()
     or (private.my_role() = 'company_admin' and v_company = private.my_company()) then
    return private.company_balance(v_company);
  end if;
  raise exception 'Not allowed';
end $$;

grant execute on function public.company_balance(uuid) to authenticated;
revoke execute on function public.company_balance(uuid) from anon, public;

-- ---------------------------------------------------------------------
-- 8. Suspended company: its staff lose access immediately (BRU-12)
-- ---------------------------------------------------------------------
-- Every security rule goes through these helpers, so returning nothing for
-- a suspended company's staff ends their access even with a live session.
create or replace function private.my_role() returns public.user_role
language sql stable security definer set search_path = ''
as $$
  select p.role from public.profiles p
  left join public.companies c on c.id = p.company_id
  where p.id = auth.uid() and p.is_active
    and (p.company_id is null or c.status = 'active')
$$;

create or replace function private.my_company() returns uuid
language sql stable security definer set search_path = ''
as $$
  select p.company_id from public.profiles p
  join public.companies c on c.id = p.company_id
  where p.id = auth.uid() and p.is_active and c.status = 'active'
$$;

create or replace function private.my_venue() returns uuid
language sql stable security definer set search_path = ''
as $$
  select p.venue_id from public.profiles p
  left join public.companies c on c.id = p.company_id
  where p.id = auth.uid() and p.is_active
    and (p.company_id is null or c.status = 'active')
$$;

create or replace function private.my_location() returns uuid
language sql stable security definer set search_path = ''
as $$
  select p.location_id from public.profiles p
  left join public.companies c on c.id = p.company_id
  where p.id = auth.uid() and p.is_active
    and (p.company_id is null or c.status = 'active')
$$;

-- Yes/no for the apps: may the signed-in person keep using the app?
create or replace function public.my_access_ok() returns boolean
language sql stable security definer set search_path = ''
as $$ select private.my_role() is not null $$;

grant execute on function public.my_access_ok() to authenticated;
revoke execute on function public.my_access_ok() from anon, public;

-- ---------------------------------------------------------------------
-- 9. Card payment reported by the payment gateway (server only)
-- ---------------------------------------------------------------------
-- Called by the web server after it has verified the gateway's message.
-- The amount must match what is due right now, so a wrong amount from the
-- gateway or a tampered request can't post a payment.
create or replace function public.record_card_payment(p_ticket_id uuid, p_amount numeric, p_gateway_ref text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_ticket public.tickets%rowtype;
  v_due numeric;
  v_id uuid;
begin
  if coalesce(trim(p_gateway_ref), '') = '' then
    raise exception 'Gateway reference is required';
  end if;

  -- The same gateway message delivered twice records one payment
  select id into v_id from public.payments where gateway_ref = trim(p_gateway_ref);
  if v_id is not null then
    return v_id;
  end if;

  select * into v_ticket from public.tickets where id = p_ticket_id for update;
  if v_ticket.id is null or v_ticket.status = 'cancelled' then
    raise exception 'Ticket not found';
  end if;
  if exists (select 1 from public.payments where ticket_id = p_ticket_id and status = 'paid') then
    raise exception 'This ticket is already paid';
  end if;

  v_due := v_ticket.valet_fee_qar
    + private.late_fee_due(v_ticket.ready_at, v_ticket.grace_minutes, v_ticket.late_fee_qar);
  if round(p_amount, 2) <> round(v_due, 2) then
    raise exception 'Amount QAR % does not match QAR % due', p_amount, v_due;
  end if;

  insert into public.payments (ticket_id, company_id, method, status, amount_total_qar, gateway_ref, collected_by)
  values (p_ticket_id, v_ticket.company_id, 'card', 'paid', v_due, trim(p_gateway_ref), null)
  returning id into v_id;
  return v_id;
end $$;

create unique index payments_gateway_ref_unique on public.payments (gateway_ref) where gateway_ref is not null;

revoke execute on function public.record_card_payment(uuid, numeric, text) from anon, authenticated, public;
grant execute on function public.record_card_payment(uuid, numeric, text) to service_role;

-- The money helpers run only inside the functions above (as their owner),
-- never directly by a signed-in user.
revoke execute on function private.split_amount(uuid, numeric) from anon, authenticated, public;
revoke execute on function private.post_ticket_ledger(uuid) from anon, authenticated, public;
revoke execute on function private.company_balance(uuid) from anon, authenticated, public;
grant execute on function private.split_amount(uuid, numeric) to service_role;
grant execute on function private.post_ticket_ledger(uuid) to service_role;
grant execute on function private.company_balance(uuid) to service_role;
