-- =====================================================================
-- ValetFlow: update 11 — sign-in, driver and customer flows
-- 1. Check-in: up to 4 photos, one open ticket per customer, starts as
--    Checked in (DRV-02, DRV-04, DRV-05)
-- 2. What each role may change on a ticket (section 4 matrix)
-- 3. Accepting a job: on shift, free, one job at a time (TCK-03, TCK-04)
-- 4. The database keeps "busy" and "free" in step with the job
-- 5. Removing or moving a driver frees their job (BR-13)
-- 6. The temporary password must really be replaced (AUTH-06)
-- 7. Sign-up recognises staff emails too (AUTH-02, BR-09)
-- 8. Customers: see their car photos, new QR code, edit only their own
--    name, phone and language, delete their account (CUS-03, CUS-07,
--    SEC-03, SEC-08)
-- 9. Sheets of printed ticket cards (VEN-06)
-- Which status can follow which is in tickets_before_update(), in the
-- payment rules (20261225100000_payments_brd.sql). Apply both together.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Check-in
-- ---------------------------------------------------------------------
alter table public.tickets
  add column car_photo_paths text[] not null default '{}'
    constraint tickets_max_4_photos check (cardinality(car_photo_paths) <= 4);

update public.tickets set car_photo_paths = array[car_photo_path]
where car_photo_path is not null;

drop function public.check_in_car(text,text,text,text,text,text,text,text,text);

create function public.check_in_car(
  p_plate text,
  p_make text default null,
  p_model text default null,
  p_color text default null,
  p_key text default null,
  p_spot text default null,
  p_photo_paths text[] default '{}',
  p_card_code text default null,
  p_customer_qr text default null
) returns table (ticket_id uuid, ticket_code text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_role public.user_role := private.my_role();
  v_location uuid := private.my_location();
  v_company uuid := private.my_company();
  v_venue uuid;
  v_card text := nullif(upper(trim(coalesce(p_card_code, ''))), '');
  v_card_venue uuid;
  v_customer uuid;
  v_photos text[] := coalesce(p_photo_paths, '{}');
  v_ticket public.tickets%rowtype;
begin
  if v_role is distinct from 'driver' or v_location is null then
    raise exception 'Only drivers assigned to an entrance can check in cars';
  end if;
  if coalesce(trim(p_plate), '') = '' then
    raise exception 'Plate number is required';
  end if;
  if cardinality(v_photos) > 4 then
    raise exception 'A ticket can have up to 4 photos';
  end if;
  if exists (select 1 from unnest(v_photos) x where x is null or x not like v_company::text || '/%') then
    raise exception 'Photo not recognised';
  end if;

  select venue_id into v_venue from public.locations where id = v_location;

  if v_card is not null then
    -- An unknown card is registered to this venue on first use (DRV-03)
    insert into public.ticket_cards (code, venue_id) values (v_card, v_venue)
    on conflict (code) do nothing;
    select venue_id into v_card_venue from public.ticket_cards where code = v_card for update;
    if v_card_venue <> v_venue then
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
    -- Locked, so two drivers scanning the same customer can't both succeed
    select id into v_customer from public.customers where qr_token = trim(p_customer_qr) for update;
    if v_customer is null then
      raise exception 'Customer code not recognised';
    end if;
    if exists (
      select 1 from public.tickets
      where customer_id = v_customer and status not in ('completed','cancelled')
    ) then
      raise exception 'This customer already has a car with the valet';
    end if;
  end if;

  insert into public.tickets (
    location_id, status, plate_number, car_make, car_model, car_color,
    key_number, parking_spot, car_photo_path, car_photo_paths, card_code, customer_id
  ) values (
    v_location, 'checked_in', upper(trim(p_plate)), nullif(trim(p_make), ''), nullif(trim(p_model), ''),
    nullif(trim(p_color), ''), nullif(trim(p_key), ''), nullif(trim(p_spot), ''),
    v_photos[1], v_photos, v_card, v_customer
  )
  returning * into v_ticket;

  return query select v_ticket.id, v_ticket.ticket_code;
end $$;

grant execute on function public.check_in_car(text,text,text,text,text,text,text[],text,text) to authenticated;
revoke execute on function public.check_in_car(text,text,text,text,text,text,text[],text,text) from anon, public;

-- Cars are checked in only through check_in_car()
drop policy "staff create tickets" on public.tickets;

-- ---------------------------------------------------------------------
-- 2. What each role may change on a ticket
-- ---------------------------------------------------------------------
-- Applies to changes sent directly by an app. The database's own functions
-- (request the car, payments, account deletion) have their own checks.
create or replace function private.guard_ticket_update() returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_role public.user_role;
  v_me uuid := auth.uid();
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  v_role := private.my_role();

  -- Who and what the ticket is for never changes after check-in
  new.customer_id := old.customer_id;
  new.card_code := old.card_code;
  new.checked_in_by := old.checked_in_by;
  new.car_photo_path := old.car_photo_path;
  new.car_photo_paths := old.car_photo_paths;
  new.created_at := old.created_at;
  new.requested_at := old.requested_at;
  new.accepted_at := old.accepted_at;
  new.ready_at := old.ready_at;
  new.completed_at := old.completed_at;
  new.cancelled_at := old.cancelled_at;

  if v_role is distinct from 'driver' then
    -- Managers don't park or deliver cars; they may cancel
    if new.status is distinct from old.status and new.status <> 'cancelled' then
      raise exception 'Only drivers can move a car';
    end if;
    new.assigned_driver_id := old.assigned_driver_id;
    return new;
  end if;

  if new.status = 'cancelled' and old.status <> 'cancelled' then
    raise exception 'Only a venue manager can cancel a ticket';
  end if;

  if old.status = 'requested' and new.status = 'accepted' then
    new.assigned_driver_id := v_me;
  elsif old.status = 'ready' and old.assigned_driver_id is null and new.assigned_driver_id = v_me then
    null; -- taking over a hand-over left by a removed driver
  elsif old.status in ('accepted','retrieving','ready') then
    if new.status is distinct from old.status and old.assigned_driver_id is distinct from v_me then
      raise exception 'This job belongs to another driver';
    end if;
    if new.status is not distinct from old.status then
      new.assigned_driver_id := old.assigned_driver_id;
    end if;
  else
    new.assigned_driver_id := old.assigned_driver_id;
  end if;
  return new;
end $$;

-- Before-triggers run in name order: this one first, then
-- tickets_before_update, then tickets_driver_rules.
create trigger tickets_a_guard
before update on public.tickets
for each row execute function private.guard_ticket_update();

-- ---------------------------------------------------------------------
-- 3. Taking a job: on shift, free, one at a time
-- ---------------------------------------------------------------------
create or replace function private.tickets_driver_rules() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_state public.driver_state;
begin
  if not (
    new.assigned_driver_id is not null
    and new.status in ('accepted','retrieving','ready')
    and (new.assigned_driver_id is distinct from old.assigned_driver_id
         or old.status not in ('accepted','retrieving','ready'))
  ) then
    return new;
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = new.assigned_driver_id and p.role = 'driver' and p.is_active
      and p.location_id = new.location_id
  ) then
    raise exception 'Only a driver at this entrance can take this job';
  end if;

  -- Locked, so one driver tapping Accept on two cars gets only one
  select state into v_state from public.driver_status
  where driver_id = new.assigned_driver_id for update;
  if coalesce(v_state, 'off_shift') = 'off_shift' then
    raise exception 'Turn on your shift to accept requests';
  end if;
  if v_state = 'busy' or exists (
    select 1 from public.tickets t
    where t.assigned_driver_id = new.assigned_driver_id
      and t.id <> new.id and t.status in ('accepted','retrieving','ready')
  ) then
    raise exception 'Finish your current job first';
  end if;
  return new;
end $$;

create trigger tickets_driver_rules
before update on public.tickets
for each row execute function private.tickets_driver_rules();

-- ---------------------------------------------------------------------
-- 4. Busy and free follow the job
-- ---------------------------------------------------------------------
create or replace function private.sync_driver_state() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_had boolean := old.assigned_driver_id is not null and old.status in ('accepted','retrieving','ready');
  v_has boolean := new.assigned_driver_id is not null and new.status in ('accepted','retrieving','ready');
begin
  if v_had and (not v_has or new.assigned_driver_id <> old.assigned_driver_id) then
    update public.driver_status set state = 'available', updated_at = now()
    where driver_id = old.assigned_driver_id and state = 'busy';
  end if;
  if v_has and (not v_had or new.assigned_driver_id <> old.assigned_driver_id) then
    update public.driver_status set state = 'busy', updated_at = now()
    where driver_id = new.assigned_driver_id;
  end if;
  return null;
end $$;

create trigger tickets_sync_driver_state
after update on public.tickets
for each row execute function private.sync_driver_state();

create or replace function private.driver_has_job(p_driver uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.tickets
    where assigned_driver_id = p_driver and status in ('accepted','retrieving','ready')
  )
$$;
revoke execute on function private.driver_has_job(uuid) from public, anon;
grant execute on function private.driver_has_job(uuid) to authenticated, service_role;

create or replace function private.guard_driver_status() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if private.driver_has_job(new.driver_id) then
    if new.state = 'off_shift' then
      raise exception 'Finish or release your current job first';
    end if;
    new.state := 'busy';
  elsif new.state = 'busy' then
    new.state := 'available';
  end if;
  return new;
end $$;

create trigger guard_driver_status
before insert or update on public.driver_status
for each row execute function private.guard_driver_status();

-- ---------------------------------------------------------------------
-- 5. Driver removed, or moved to another entrance
-- ---------------------------------------------------------------------
-- A job they accepted goes back to the queue. A car already waiting at the
-- entrance stays Ready, and another driver there takes over the hand-over.
create or replace function private.free_jobs_of_driver() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.tickets set status = 'requested'
  where assigned_driver_id = new.id and status in ('accepted','retrieving');
  update public.tickets set assigned_driver_id = null
  where assigned_driver_id = new.id and status = 'ready';
  update public.driver_status set state = 'off_shift', updated_at = now()
  where driver_id = new.id;
  return null;
end $$;

create trigger free_jobs_of_driver
after update on public.profiles
for each row
when (old.role = 'driver' and old.is_active
      and (not new.is_active or new.role <> 'driver' or new.location_id is distinct from old.location_id))
execute function private.free_jobs_of_driver();

-- ---------------------------------------------------------------------
-- 6. Temporary passwords
-- ---------------------------------------------------------------------
-- Saving a new password clears the flag. The person can't clear it alone.
create or replace function private.password_changed() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.profiles set must_change_password = false
  where id = new.id and must_change_password;
  return null;
end $$;

create trigger on_auth_password_changed
after update of encrypted_password on auth.users
for each row when (old.encrypted_password is distinct from new.encrypted_password)
execute function private.password_changed();

create or replace function private.guard_profile_update() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user in ('postgres','service_role','supabase_admin') or private.is_super_admin() then
    return new;
  end if;
  if (new.id, new.role, new.company_id, new.venue_id, new.location_id, new.is_active)
     is distinct from (old.id, old.role, old.company_id, old.venue_id, old.location_id, old.is_active) then
    raise exception 'Only the platform admin can change roles or assignments';
  end if;
  if old.must_change_password and not new.must_change_password then
    raise exception 'Choose a new password first';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- 7. "You already have an account"
-- ---------------------------------------------------------------------
create or replace function public.email_has_account(p_email text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from auth.users u
    left join public.profiles p on p.id = u.id
    where lower(u.email) = lower(trim(p_email))
      and (coalesce(u.raw_user_meta_data->>'password_set', '') = 'true'
           or p.role <> 'customer')
  )
$$;

-- ---------------------------------------------------------------------
-- 8. Customers
-- ---------------------------------------------------------------------
-- Customers may edit only these fields. Email changes go through the
-- emailed code, and the QR token only through my_new_qr().
revoke update on public.customers from anon, authenticated;
grant update (full_name, phone, language) on public.customers to authenticated;

create or replace function public.my_new_qr() returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_token text;
begin
  update public.customers
     set qr_token = replace(gen_random_uuid()::text, '-', '')
   where user_id = auth.uid()
  returning qr_token into v_token;
  if v_token is null then
    raise exception 'Not signed in';
  end if;
  return v_token;
end $$;
grant execute on function public.my_new_qr() to authenticated;
revoke execute on function public.my_new_qr() from anon, public;

create policy "customer reads own car photos" on storage.objects
  for select to authenticated using (
    bucket_id = 'car-photos'
    and exists (
      select 1 from public.tickets t
      where t.customer_id = private.my_customer() and name = any (t.car_photo_paths)
    )
  );

-- Deleting an account has two steps, because photos can only be removed
-- through the storage service:
--   a. start_account_deletion() returns the photos and, for 15 minutes,
--      lets the customer delete them
--   b. delete_my_account() erases the person and keeps anonymous tickets
alter table public.customers add column deletion_started_at timestamptz;

create or replace function public.start_account_deletion() returns text[]
language plpgsql security definer set search_path = ''
as $$
declare
  v_customer uuid := private.my_customer();
begin
  if v_customer is null or private.my_role() is distinct from 'customer' then
    raise exception 'Not allowed';
  end if;
  if exists (select 1 from public.tickets
             where customer_id = v_customer and status not in ('completed','cancelled')) then
    raise exception 'Collect your car first';
  end if;
  update public.customers set deletion_started_at = now() where id = v_customer;
  return (select coalesce(array_agg(x), '{}')
          from public.tickets t, unnest(t.car_photo_paths) x
          where t.customer_id = v_customer);
end $$;
grant execute on function public.start_account_deletion() to authenticated;
revoke execute on function public.start_account_deletion() from anon, public;

create policy "customer deletes own photos with the account" on storage.objects
  for delete to authenticated using (
    bucket_id = 'car-photos'
    and exists (
      select 1 from public.tickets t
      join public.customers c on c.id = t.customer_id
      where c.user_id = auth.uid()
        and c.deletion_started_at > now() - interval '15 minutes'
        and name = any (t.car_photo_paths)
    )
  );

create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_customer uuid;
begin
  select id into v_customer from public.customers
  where user_id = v_uid and deletion_started_at > now() - interval '15 minutes'
  for update;
  if v_customer is null or private.my_role() is distinct from 'customer' then
    raise exception 'Not allowed';
  end if;
  if exists (select 1 from public.tickets
             where customer_id = v_customer and status not in ('completed','cancelled')) then
    raise exception 'Collect your car first';
  end if;

  -- Tickets stay for accounting, with nothing that points to the person
  update public.tickets
     set customer_id = null, plate_number = 'DELETED', key_number = null,
         parking_spot = null, car_photo_path = null, car_photo_paths = '{}'
   where customer_id = v_customer;
  delete from public.customers where id = v_customer; -- and their support messages
  delete from auth.users where id = v_uid;            -- and their profile and devices
end $$;
grant execute on function public.delete_my_account() to authenticated;
revoke execute on function public.delete_my_account() from anon, public;

-- ---------------------------------------------------------------------
-- 9. Printed card sheets (VEN-06)
-- ---------------------------------------------------------------------
-- Cards made together on the dashboard share a batch, so the same sheet can
-- be printed again. Cards registered by scanning (DRV-03) have none.
alter table public.ticket_cards add column batch_id uuid;
create index on public.ticket_cards (batch_id);
