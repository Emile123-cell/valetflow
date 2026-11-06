-- =====================================================================
-- ValetFlow: update 4 — driver operations
-- 1. check_in_car(): one safe call that creates a ticket for the driver's
--    entrance, registers a new ticket card on first use, and links an app
--    customer from their private QR code (no personal data returned)
-- 2. Late fee is calculated by the database when the car is handed over
-- 3. record_cash_payment(): the amount is calculated by the database,
--    never typed by the driver
-- 4. Private storage for car photos
-- =====================================================================

-- 1. Check in a car ------------------------------------------------------
create or replace function public.check_in_car(
  p_plate text,
  p_make text default null,
  p_model text default null,
  p_color text default null,
  p_key text default null,
  p_spot text default null,
  p_photo_path text default null,
  p_card_code text default null,
  p_customer_qr text default null
) returns table (ticket_id uuid, ticket_code text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_role public.user_role := private.my_role();
  v_location uuid := private.my_location();
  v_venue uuid;
  v_card text := nullif(upper(trim(coalesce(p_card_code, ''))), '');
  v_card_venue uuid;
  v_customer uuid;
  v_ticket public.tickets%rowtype;
begin
  if v_role is distinct from 'driver' or v_location is null then
    raise exception 'Only drivers assigned to an entrance can check in cars';
  end if;
  if coalesce(trim(p_plate), '') = '' then
    raise exception 'Plate number is required';
  end if;

  select venue_id into v_venue from public.locations where id = v_location;

  if v_card is not null then
    select venue_id into v_card_venue from public.ticket_cards where code = v_card;
    if v_card_venue is null then
      insert into public.ticket_cards (code, venue_id) values (v_card, v_venue);
    elsif v_card_venue <> v_venue then
      raise exception 'This ticket card belongs to another venue';
    end if;
    if exists (
      select 1 from public.tickets
      where card_code = v_card and status not in ('completed','cancelled')
    ) then
      raise exception 'This ticket card is already on a parked car';
    end if;
  end if;

  if nullif(trim(coalesce(p_customer_qr, '')), '') is not null then
    select id into v_customer from public.customers where qr_token = trim(p_customer_qr);
    if v_customer is null then
      raise exception 'Customer code not recognised';
    end if;
  end if;

  insert into public.tickets (
    location_id, plate_number, car_make, car_model, car_color,
    key_number, parking_spot, car_photo_path, card_code, customer_id
  ) values (
    v_location, upper(trim(p_plate)), nullif(trim(p_make), ''), nullif(trim(p_model), ''),
    nullif(trim(p_color), ''), nullif(trim(p_key), ''), nullif(trim(p_spot), ''),
    p_photo_path, v_card, v_customer
  )
  returning * into v_ticket;

  return query select v_ticket.id, v_ticket.ticket_code;
end $$;

grant execute on function public.check_in_car(text,text,text,text,text,text,text,text,text) to authenticated;
revoke execute on function public.check_in_car(text,text,text,text,text,text,text,text,text) from anon, public;

-- 2. Late fee on hand-over ------------------------------------------------
create or replace function private.tickets_before_update() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.company_id := old.company_id;
  new.venue_id := old.venue_id;
  new.location_id := old.location_id;
  new.price_plan_id := old.price_plan_id;
  new.valet_fee_qar := old.valet_fee_qar;
  new.grace_minutes := old.grace_minutes;
  new.late_fee_qar := old.late_fee_qar;
  new.ticket_code := old.ticket_code;
  new.public_token := old.public_token;
  new.late_fee_applied_qar := old.late_fee_applied_qar;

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
          (select greatest(p.amount_total_qar - old.valet_fee_qar, 0)
             from public.payments p
            where p.ticket_id = old.id and p.status = 'paid'
            order by p.paid_at desc limit 1),
          private.late_fee_due(old.ready_at, old.grace_minutes, old.late_fee_qar));
      when 'cancelled' then new.cancelled_at := now();
      else null;
    end case;
  end if;
  return new;
end $$;

create or replace function private.late_fee_due(p_ready_at timestamptz, p_grace integer, p_late_fee numeric)
returns numeric
language sql stable set search_path = ''
as $$
  select case
    when p_ready_at is not null and now() > p_ready_at + make_interval(mins => p_grace)
      then p_late_fee
    else 0
  end
$$;

grant execute on function private.late_fee_due(timestamptz, integer, numeric) to authenticated, service_role;

-- 3. Cash payment ----------------------------------------------------------
create or replace function public.record_cash_payment(p_ticket_id uuid)
returns numeric
language plpgsql security definer set search_path = ''
as $$
declare
  v_ticket public.tickets%rowtype;
  v_amount numeric(10,2);
begin
  if coalesce(private.my_role() in ('driver','venue_manager','company_admin'), false) is not true then
    raise exception 'Not allowed';
  end if;

  select * into v_ticket from public.tickets where id = p_ticket_id;
  if v_ticket.id is null
     or not private.can_see_scope(v_ticket.company_id, v_ticket.venue_id, v_ticket.location_id) then
    raise exception 'Ticket not found';
  end if;
  if v_ticket.status not in ('ready','retrieving','accepted') then
    raise exception 'Payment can be recorded only while the car is being returned';
  end if;
  if exists (select 1 from public.payments where ticket_id = p_ticket_id and status = 'paid') then
    raise exception 'This ticket is already paid';
  end if;

  v_amount := v_ticket.valet_fee_qar
    + private.late_fee_due(v_ticket.ready_at, v_ticket.grace_minutes, v_ticket.late_fee_qar);

  insert into public.payments (ticket_id, company_id, method, status, amount_total_qar, collected_by)
  values (p_ticket_id, v_ticket.company_id, 'cash', 'paid', v_amount, auth.uid());

  return v_amount;
end $$;

grant execute on function public.record_cash_payment(uuid) to authenticated;
revoke execute on function public.record_cash_payment(uuid) from anon, public;

-- Amount due right now (fee + late fee if the free wait has passed)
create or replace function public.amount_due(p_ticket_id uuid)
returns numeric
language sql stable security definer set search_path = ''
as $$
  select t.valet_fee_qar + private.late_fee_due(t.ready_at, t.grace_minutes, t.late_fee_qar)
  from public.tickets t
  where t.id = p_ticket_id
    and (private.can_see_scope(t.company_id, t.venue_id, t.location_id)
         or t.customer_id = private.my_customer())
$$;

grant execute on function public.amount_due(uuid) to authenticated;
revoke execute on function public.amount_due(uuid) from anon, public;

-- 4. Car photos (private bucket, folder = company id) ----------------------
insert into storage.buckets (id, name, public)
values ('car-photos', 'car-photos', false)
on conflict (id) do nothing;

create policy "staff upload car photos" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'car-photos'
    and (storage.foldername(name))[1] = private.my_company()::text
    and private.my_role() in ('driver','venue_manager','company_admin')
  );

create policy "staff read car photos" on storage.objects
  for select to authenticated using (
    bucket_id = 'car-photos'
    and (
      (storage.foldername(name))[1] = private.my_company()::text
      or private.my_role() in ('super_admin','customer_care')
    )
  );

-- 5. How many drivers are free at my entrance (count only, no names) -------
create or replace function public.drivers_free_here()
returns integer
language sql stable security definer set search_path = ''
as $$
  select count(*)::int
  from public.driver_status ds
  join public.profiles p on p.id = ds.driver_id
  where ds.state = 'available'
    and p.is_active
    and p.location_id = private.my_location()
$$;

grant execute on function public.drivers_free_here() to authenticated;
revoke execute on function public.drivers_free_here() from anon, public;
