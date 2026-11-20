-- =====================================================================
-- ValetFlow: update 5 — customer app
-- 1. ensure_customer(): links a signed-in user to their customer record
--    (creates it on first sign-in, keeps email/phone in sync)
-- 2. my_tickets(): the customer's own tickets with venue names
-- 3. request_my_car(): the customer asks for their car from the app
-- =====================================================================

-- 1. Customer record for the signed-in user --------------------------------
create or replace function public.ensure_customer()
returns table (id uuid, qr_token text, email text, phone text, full_name text, language public.app_language)
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_phone text;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;

  select lower(u.email), u.phone into v_email, v_phone from auth.users u where u.id = v_uid;

  select c.id into v_id from public.customers c where c.user_id = v_uid;

  -- A customer record may already exist from a visit before they had the app
  if v_id is null then
    select c.id into v_id from public.customers c
    where c.user_id is null
      and ((v_email is not null and lower(c.email) = v_email) or (v_phone is not null and c.phone = v_phone))
    limit 1;
    if v_id is not null then
      update public.customers c set user_id = v_uid where c.id = v_id;
    end if;
  end if;

  if v_id is null then
    insert into public.customers (user_id, email, phone)
    values (v_uid, v_email, v_phone)
    returning customers.id into v_id;
  else
    update public.customers c
       set email = coalesce(v_email, c.email),
           phone = coalesce(v_phone, c.phone)
     where c.id = v_id;
  end if;

  return query
    select c.id, c.qr_token, c.email, c.phone, c.full_name, c.language
    from public.customers c where c.id = v_id;
end $$;

grant execute on function public.ensure_customer() to authenticated;
revoke execute on function public.ensure_customer() from anon, public;

-- 2. My tickets (active first, then history) -------------------------------
create or replace function public.my_tickets()
returns table (
  id uuid, ticket_code text, plate_number text,
  car_make text, car_model text, car_color text,
  status public.ticket_status,
  venue_name text, venue_name_ar text, location_name text, location_name_ar text,
  valet_fee_qar numeric, grace_minutes integer, late_fee_qar numeric,
  late_fee_applied_qar numeric, amount_due numeric, paid boolean,
  created_at timestamptz, requested_at timestamptz, ready_at timestamptz, completed_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select t.id, t.ticket_code, t.plate_number, t.car_make, t.car_model, t.car_color, t.status,
         v.name, v.name_ar, l.name, l.name_ar,
         t.valet_fee_qar, t.grace_minutes, t.late_fee_qar, t.late_fee_applied_qar,
         t.valet_fee_qar + private.late_fee_due(t.ready_at, t.grace_minutes, t.late_fee_qar),
         exists (select 1 from public.payments p where p.ticket_id = t.id and p.status = 'paid'),
         t.created_at, t.requested_at, t.ready_at, t.completed_at
  from public.tickets t
  join public.venues v on v.id = t.venue_id
  join public.locations l on l.id = t.location_id
  where t.customer_id = private.my_customer()
  order by (t.status in ('completed','cancelled')), t.created_at desc
  limit 50
$$;

grant execute on function public.my_tickets() to authenticated;
revoke execute on function public.my_tickets() from anon, public;

-- 3. Request my car ---------------------------------------------------------
create or replace function public.request_my_car(p_ticket_id uuid)
returns public.ticket_status
language plpgsql security definer set search_path = ''
as $$
declare
  v_status public.ticket_status;
begin
  select t.status into v_status from public.tickets t
  where t.id = p_ticket_id and t.customer_id = private.my_customer();
  if v_status is null then
    raise exception 'Ticket not found';
  end if;
  if v_status = 'parked' then
    update public.tickets set status = 'requested' where id = p_ticket_id;
    return 'requested';
  end if;
  return v_status;
end $$;

grant execute on function public.request_my_car(uuid) to authenticated;
revoke execute on function public.request_my_car(uuid) from anon, public;
