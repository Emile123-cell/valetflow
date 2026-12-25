-- =====================================================================
-- ValetFlow: update 10 — payments as in BRD v1.0 (sections 6, 7 and 9)
-- 1. Price plan: included hours and the hour the late fee starts (PAY-01);
--    a plan's amounts never change after it is proposed (PAY-03, PAY-04)
-- 2. Late fee counts hours since check-in, not minutes after "ready" (BR-10)
-- 3. A ticket can't be completed until it is paid or complimentary
--    (PAY-06, TCK-05); only a venue manager cancels, and only while the
--    car is still parked (TCK-02)
-- 4. Cash: amount received, currency, one paid payment per ticket (PAY-06, 07)
-- 5. Commission is exactly % x paid amount (PAY-09); companies see what
--    guests paid, not the per-ticket split
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Price plans
-- ---------------------------------------------------------------------
-- Plans and tickets from before this update have no included hours, so they
-- charge no late fee until the venue proposes a new price.
alter table public.price_plans
  add column included_hours integer check (included_hours between 0 and 72),
  add column late_fee_start_hour integer check (late_fee_start_hour between 0 and 72),
  add constraint late_fee_after_included_hours check (late_fee_start_hour >= included_hours),
  alter column grace_minutes set default 0;

alter table public.tickets
  add column included_hours integer,
  add column late_fee_start_hour integer,
  add column complimentary_at timestamptz,
  add column complimentary_by uuid references public.profiles(id),
  add column complimentary_reason text;

comment on column public.price_plans.grace_minutes is 'Not used since update 10 (late fee counts included hours)';
comment on column public.tickets.grace_minutes is 'Not used since update 10 (late fee counts included hours)';

create or replace function private.price_plan_before_insert() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.late_fee_qar > 0 and new.included_hours is null then
    raise exception 'Enter the included hours';
  end if;
  new.late_fee_start_hour := coalesce(new.late_fee_start_hour, new.included_hours);
  -- From the apps, every price starts as a request (BR-02)
  if current_user in ('authenticated', 'anon') then
    new.status := 'pending';
    new.proposed_by := auth.uid();
    new.reviewed_by := null;
    new.reviewed_at := null;
    new.review_note := null;
  end if;
  return new;
end $$;

create trigger price_plan_before_insert
before insert on public.price_plans
for each row execute function private.price_plan_before_insert();

create or replace function private.price_plan_review() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if (new.venue_id, new.location_id, new.valet_fee_qar, new.included_hours, new.late_fee_start_hour, new.late_fee_qar)
     is distinct from
     (old.venue_id, old.location_id, old.valet_fee_qar, old.included_hours, old.late_fee_start_hour, old.late_fee_qar) then
    raise exception 'A price can''t be edited; propose a new one';
  end if;
  if new.status is distinct from old.status then
    if old.status <> 'pending' then
      raise exception 'This price is already reviewed';
    end if;
    if new.status = 'rejected' and coalesce(trim(new.review_note), '') = '' then
      raise exception 'Give a reason for the rejection';
    end if;
    new.reviewed_by := auth.uid();
    new.reviewed_at := now();
  else
    new.reviewed_by := old.reviewed_by;
    new.reviewed_at := old.reviewed_at;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- 2. Late fee and amount due
-- ---------------------------------------------------------------------
drop function private.late_fee_due(timestamptz, integer, numeric);

create function private.late_fee_due(p_checked_in_at timestamptz, p_start_hour integer, p_late_fee numeric)
returns numeric
language sql stable set search_path = ''
as $$
  select case
    when now() >= p_checked_in_at + make_interval(hours => p_start_hour) then p_late_fee
    else 0
  end
$$;
grant execute on function private.late_fee_due(timestamptz, integer, numeric) to authenticated, service_role;

-- When the late fee starts (null: no late fee on this ticket)
create or replace function private.late_fee_at(t public.tickets) returns timestamptz
language sql stable set search_path = ''
as $$
  select case when t.late_fee_qar > 0 then t.created_at + make_interval(hours => t.late_fee_start_hour) end
$$;

create or replace function private.ticket_is_paid(p_ticket_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.payments where ticket_id = p_ticket_id and status = 'paid')
$$;

-- What the guest pays (or paid) in total for a ticket, right now.
create or replace function private.ticket_total(t public.tickets) returns numeric
language sql stable security definer set search_path = ''
as $$
  select case
    when t.complimentary_at is not null or t.status = 'cancelled' then 0
    when t.status = 'completed' then t.valet_fee_qar + t.late_fee_applied_qar
    else t.valet_fee_qar + coalesce(
      private.paid_late_fee(t.id),
      private.late_fee_due(t.created_at, t.late_fee_start_hour, t.late_fee_qar))
  end
$$;
grant execute on function private.ticket_is_paid(uuid) to authenticated, service_role;
revoke execute on function private.ticket_total(public.tickets) from anon, authenticated, public;

create or replace function public.amount_due(p_ticket_id uuid)
returns numeric
language sql stable security definer set search_path = ''
as $$
  select private.ticket_total(t)
  from public.tickets t
  where t.id = p_ticket_id
    and (private.can_see_scope(t.company_id, t.venue_id, t.location_id)
         or t.customer_id = private.my_customer())
$$;

-- New ticket: fill venue/company from the location and lock the approved price
create or replace function private.tickets_before_insert() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_venue uuid;
  v_company uuid;
  plan public.price_plans%rowtype;
begin
  select l.venue_id, v.company_id into v_venue, v_company
  from public.locations l join public.venues v on v.id = l.venue_id
  where l.id = new.location_id;
  if v_venue is null then
    raise exception 'Unknown location';
  end if;
  new.venue_id := v_venue;
  new.company_id := v_company;

  select * into plan from public.price_plans p
  where p.status = 'approved'
    and p.venue_id = v_venue
    and (p.location_id = new.location_id or p.location_id is null)
  order by (p.location_id is not null) desc, p.reviewed_at desc nulls last
  limit 1;
  if plan.id is null then
    raise exception 'No approved price for this location yet';
  end if;

  new.price_plan_id := plan.id;
  new.valet_fee_qar := plan.valet_fee_qar;
  new.included_hours := plan.included_hours;
  new.late_fee_start_hour := plan.late_fee_start_hour;
  new.grace_minutes := plan.grace_minutes;
  new.late_fee_qar := plan.late_fee_qar;
  new.late_fee_applied_qar := 0;
  new.late_fee_waived_at := null;
  new.late_fee_waived_by := null;
  new.late_fee_waived_qar := null;
  new.late_fee_waiver_note := null;
  new.complimentary_at := null;
  new.complimentary_by := null;
  new.complimentary_reason := null;
  -- (the "checked in" status comes from another update; text keeps this order-free)
  if new.status::text <> 'checked_in' then
    new.status := 'parked';
  end if;
  new.checked_in_by := coalesce(new.checked_in_by, auth.uid());
  if auth.uid() is not null then
    new.created_at := now(); -- the late fee counts from here
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- 3. Ticket changes: money fields, times, completion and cancellation
-- ---------------------------------------------------------------------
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
  new.included_hours := old.included_hours;
  new.late_fee_start_hour := old.late_fee_start_hour;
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
    new.complimentary_at := old.complimentary_at;
    new.complimentary_by := old.complimentary_by;
    new.complimentary_reason := old.complimentary_reason;
    new.created_at := old.created_at;
    new.requested_at := old.requested_at;
    new.accepted_at := old.accepted_at;
    new.ready_at := old.ready_at;
    new.completed_at := old.completed_at;
    new.cancelled_at := old.cancelled_at;
  end if;

  if new.status is distinct from old.status then
    if (old.status::text || '>' || new.status::text) not in (
      'checked_in>parked','parked>requested','requested>accepted','accepted>requested',
      'accepted>ready','ready>completed',
      'accepted>retrieving','retrieving>ready','retrieving>requested',
      'checked_in>cancelled','parked>cancelled'
    ) then
      raise exception 'Invalid status change from % to %', old.status, new.status;
    end if;

    case new.status
      when 'requested' then
        -- A released job keeps its place in the queue
        new.requested_at := coalesce(old.requested_at, now());
        new.assigned_driver_id := null;
      when 'accepted' then new.accepted_at := now(); new.assigned_driver_id := coalesce(new.assigned_driver_id, auth.uid());
      when 'ready' then new.ready_at := now();
      when 'completed' then
        if new.complimentary_at is null and not private.ticket_is_paid(old.id) then
          raise exception 'Record the payment before handing over the car';
        end if;
        new.completed_at := now();
        -- The late fee is what the guest actually paid on top of the valet fee
        new.late_fee_applied_qar := case when new.complimentary_at is not null then 0
                                         else private.paid_late_fee(old.id) end;
      when 'cancelled' then
        if not v_internal and private.my_role() is distinct from 'venue_manager' then
          raise exception 'Only a venue manager can cancel a ticket';
        end if;
        if coalesce(trim(new.cancel_reason), '') = '' then
          raise exception 'Give a reason for the cancellation';
        end if;
        new.cancelled_at := now();
      else null;
    end case;
  end if;
  return new;
end $$;

-- Complimentary: no charge, no commission. Venue manager only.
create or replace function private.lock_venue_ticket(p_ticket_id uuid) returns public.tickets
language plpgsql security definer set search_path = ''
as $$
declare
  v_ticket public.tickets%rowtype;
begin
  if private.my_role() is distinct from 'venue_manager' then
    raise exception 'Only a venue manager can do this';
  end if;
  select * into v_ticket from public.tickets
  where id = p_ticket_id and venue_id = private.my_venue() for update;
  if v_ticket.id is null then
    raise exception 'Ticket not found';
  end if;
  if v_ticket.status in ('completed','cancelled') then
    raise exception 'This ticket is already closed';
  end if;
  return v_ticket;
end $$;
revoke execute on function private.lock_venue_ticket(uuid) from anon, authenticated, public;

create or replace function public.mark_complimentary(p_ticket_id uuid, p_reason text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_ticket public.tickets := private.lock_venue_ticket(p_ticket_id);
begin
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'Give a reason';
  end if;
  if v_ticket.complimentary_at is not null then
    raise exception 'This ticket is already complimentary';
  end if;
  if private.ticket_is_paid(p_ticket_id) then
    raise exception 'This ticket is already paid';
  end if;
  update public.tickets
     set complimentary_at = now(), complimentary_by = auth.uid(), complimentary_reason = trim(p_reason)
   where id = p_ticket_id;
  insert into public.audit_log (action, table_name, row_id, note)
  values ('complimentary', 'tickets', p_ticket_id::text, trim(p_reason));
end $$;

create or replace function public.undo_complimentary(p_ticket_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_ticket public.tickets := private.lock_venue_ticket(p_ticket_id);
begin
  if v_ticket.complimentary_at is null then
    raise exception 'This ticket is not complimentary';
  end if;
  update public.tickets
     set complimentary_at = null, complimentary_by = null, complimentary_reason = null
   where id = p_ticket_id;
  insert into public.audit_log (action, table_name, row_id)
  values ('undo_complimentary', 'tickets', p_ticket_id::text);
end $$;

grant execute on function public.mark_complimentary(uuid, text), public.undo_complimentary(uuid) to authenticated;
revoke execute on function public.mark_complimentary(uuid, text), public.undo_complimentary(uuid) from anon, public;

-- ---------------------------------------------------------------------
-- 4. Payments
-- ---------------------------------------------------------------------
alter table public.payments
  add column currency text not null default 'QAR' check (currency = 'QAR'),
  add column amount_received_qar numeric(10,2);

create unique index payments_one_paid_per_ticket on public.payments (ticket_id) where status = 'paid';

drop function public.record_cash_payment(uuid);

-- Records cash at hand-over and returns the amount charged. The amount due
-- always comes from the database; p_amount_received is the cash handed over
-- (left out: exactly the amount due). Anything above the due is change.
create function public.record_cash_payment(p_ticket_id uuid, p_amount_received numeric default null)
returns numeric
language plpgsql security definer set search_path = ''
as $$
declare
  v_ticket public.tickets%rowtype;
  v_due numeric(10,2);
begin
  if coalesce(private.my_role() in ('driver','venue_manager'), false) is not true then
    raise exception 'Not allowed';
  end if;

  select * into v_ticket from public.tickets where id = p_ticket_id for update;
  if v_ticket.id is null
     or not private.can_see_scope(v_ticket.company_id, v_ticket.venue_id, v_ticket.location_id) then
    raise exception 'Ticket not found';
  end if;
  if v_ticket.status <> 'ready' then
    raise exception 'Payment can be recorded only when the car is ready';
  end if;
  if v_ticket.complimentary_at is not null then
    raise exception 'This ticket is complimentary';
  end if;
  if private.ticket_is_paid(p_ticket_id) then
    raise exception 'This ticket is already paid';
  end if;

  v_due := private.ticket_total(v_ticket);
  if p_amount_received < v_due then
    raise exception 'The amount received is less than the QAR % due', v_due;
  end if;

  insert into public.payments (ticket_id, company_id, method, status, amount_total_qar, amount_received_qar, collected_by)
  values (p_ticket_id, v_ticket.company_id, 'cash', 'paid', v_due, coalesce(round(p_amount_received, 2), v_due), auth.uid());
  return v_due;
end $$;

grant execute on function public.record_cash_payment(uuid, numeric) to authenticated;
revoke execute on function public.record_cash_payment(uuid, numeric) from anon, public;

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
  if private.ticket_is_paid(p_ticket_id) then
    raise exception 'This ticket is already paid';
  end if;

  v_due := private.ticket_total(v_ticket);
  if round(p_amount, 2) <> round(v_due, 2) then
    raise exception 'Amount QAR % does not match QAR % due', p_amount, v_due;
  end if;

  insert into public.payments (ticket_id, company_id, method, status, amount_total_qar, amount_received_qar, gateway_ref, collected_by)
  values (p_ticket_id, v_ticket.company_id, 'card', 'paid', v_due, v_due, trim(p_gateway_ref), null)
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- 5. Commission
-- ---------------------------------------------------------------------
-- The late-fee line takes the rest of % x total, so the two lines always add
-- up to the percentage of the full amount paid, to the dirham.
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
  late_commission := round((fee_part + late_part) * v_pct / 100, 2) - round(fee_part * v_pct / 100, 2);
end $$;

drop function private.late_commission(numeric, numeric);

-- The company knows what its guests paid. Its share per ticket would give
-- away the commission, so that column is no longer readable (BR-04, PAY-09).
revoke select (company_share_qar) on public.payments from authenticated;
grant select (amount_total_qar, amount_received_qar, currency) on public.payments to authenticated;

-- The running balance moves by the commission on every ticket: owner only.
create or replace function public.company_balance(p_company_id uuid default null)
returns numeric
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_super_admin() then
    raise exception 'Not allowed';
  end if;
  return private.company_balance(p_company_id);
end $$;

drop function public.my_earnings();
drop function public.my_recent_trips(integer);

create function public.my_revenue()
returns table (today_qar numeric, last_7_days_qar numeric, this_month_qar numeric)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_company uuid := private.require_company_admin();
  v_today timestamptz := date_trunc('day', now() at time zone 'Asia/Qatar') at time zone 'Asia/Qatar';
  v_month timestamptz := date_trunc('month', now() at time zone 'Asia/Qatar') at time zone 'Asia/Qatar';
begin
  return query
    select coalesce(sum(le.gross_qar) filter (where le.created_at >= v_today), 0),
           coalesce(sum(le.gross_qar) filter (where le.created_at >= v_today - interval '6 days'), 0),
           coalesce(sum(le.gross_qar) filter (where le.created_at >= v_month), 0)
    from public.ledger_entries le
    where le.company_id = v_company and le.entry_type <> 'payout';
end $$;

create function public.my_recent_trips(p_limit integer default 50)
returns table (
  ticket_id uuid, ticket_code text, plate_number text, venue_name text,
  method public.payment_method, completed_at timestamptz,
  paid_qar numeric, refunded boolean, complimentary boolean
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_company uuid := private.require_company_admin();
begin
  return query
    select t.id, t.ticket_code, t.plate_number, v.name,
           min(le.method::text)::public.payment_method,
           t.completed_at,
           coalesce(sum(le.gross_qar), 0),
           coalesce(bool_or(le.entry_type = 'refund'), false),
           t.complimentary_at is not null
    from public.tickets t
    join public.venues v on v.id = t.venue_id
    left join public.ledger_entries le on le.ticket_id = t.id
    where t.company_id = v_company and t.status = 'completed'
    group by t.id, v.name
    order by t.completed_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;

grant execute on function public.my_revenue(), public.my_recent_trips(integer) to authenticated;
revoke execute on function public.my_revenue(), public.my_recent_trips(integer) from anon, public;

-- ---------------------------------------------------------------------
-- 6. What each screen reads
-- ---------------------------------------------------------------------
-- Cash desk: cars being returned at the manager's venue (or the company)
create or replace function public.cash_desk()
returns table (
  ticket_id uuid, ticket_code text, plate_number text, car text,
  venue_name text, location_name text, driver_name text,
  status public.ticket_status, checked_in_at timestamptz,
  valet_fee_qar numeric, amount_due_qar numeric, paid boolean,
  complimentary_reason text
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if coalesce(private.my_role() in ('venue_manager','company_admin'), false) is not true then
    raise exception 'Not allowed';
  end if;
  return query
    select t.id, t.ticket_code, t.plate_number,
           nullif(trim(concat_ws(' ', t.car_color, t.car_make, t.car_model)), ''),
           v.name, l.name, d.full_name,
           t.status, t.created_at, t.valet_fee_qar,
           private.ticket_total(t), private.ticket_is_paid(t.id), t.complimentary_reason
    from public.tickets t
    join public.venues v on v.id = t.venue_id
    join public.locations l on l.id = t.location_id
    left join public.profiles d on d.id = t.assigned_driver_id
    where private.can_see_scope(t.company_id, t.venue_id, t.location_id)
      and t.status not in ('completed','cancelled')
    order by (t.status = 'ready') desc, t.created_at;
end $$;
grant execute on function public.cash_desk() to authenticated;
revoke execute on function public.cash_desk() from anon, public;

drop function public.my_tickets();
create function public.my_tickets()
returns table (
  id uuid, ticket_code text, plate_number text,
  car_make text, car_model text, car_color text,
  status public.ticket_status,
  venue_name text, venue_name_ar text, location_name text, location_name_ar text,
  valet_fee_qar numeric, grace_minutes integer, late_fee_qar numeric,
  late_fee_applied_qar numeric, amount_due numeric, paid boolean,
  created_at timestamptz, requested_at timestamptz, ready_at timestamptz, completed_at timestamptz,
  included_hours integer, late_fee_at timestamptz, complimentary boolean,
  amount_paid numeric, payment_method public.payment_method
)
language sql stable security definer set search_path = ''
as $$
  select t.id, t.ticket_code, t.plate_number, t.car_make, t.car_model, t.car_color, t.status,
         v.name, v.name_ar, l.name, l.name_ar,
         t.valet_fee_qar, t.grace_minutes, t.late_fee_qar, t.late_fee_applied_qar,
         private.ticket_total(t), private.ticket_is_paid(t.id),
         t.created_at, t.requested_at, t.ready_at, t.completed_at,
         t.included_hours, private.late_fee_at(t), t.complimentary_at is not null,
         case when p.status = 'paid' then p.amount_total_qar end, p.method
  from public.tickets t
  join public.venues v on v.id = t.venue_id
  join public.locations l on l.id = t.location_id
  left join lateral (
    select * from public.payments p2
    where p2.ticket_id = t.id and p2.status in ('paid','refunded')
    order by p2.created_at desc limit 1
  ) p on true
  where t.customer_id = private.my_customer()
  order by (t.status in ('completed','cancelled')), t.created_at desc
  limit 50
$$;
grant execute on function public.my_tickets() to authenticated;
revoke execute on function public.my_tickets() from anon, public;

drop function public.ticket_by_card(text);
create function public.ticket_by_card(p_code text)
returns table (
  ticket_code text, plate_number text, car_make text, car_model text, car_color text,
  status public.ticket_status, venue_name text, venue_name_ar text,
  location_name text, location_name_ar text,
  valet_fee_qar numeric, grace_minutes integer, late_fee_qar numeric,
  late_fee_applied_qar numeric, ready_at timestamptz,
  created_at timestamptz, included_hours integer, late_fee_at timestamptz,
  amount_due numeric, paid boolean, complimentary boolean
)
language sql stable security definer set search_path = ''
as $$
  select t.ticket_code, t.plate_number, t.car_make, t.car_model, t.car_color,
         t.status, v.name, v.name_ar, l.name, l.name_ar,
         t.valet_fee_qar, t.grace_minutes, t.late_fee_qar,
         t.late_fee_applied_qar, t.ready_at,
         t.created_at, t.included_hours, private.late_fee_at(t),
         private.ticket_total(t), private.ticket_is_paid(t.id), t.complimentary_at is not null
  from public.tickets t
  join public.venues v on v.id = t.venue_id
  join public.locations l on l.id = t.location_id
  where t.card_code = upper(p_code)
    and t.status not in ('completed','cancelled')
  limit 1
$$;
grant execute on function public.ticket_by_card(text) to anon, authenticated;
