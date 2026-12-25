-- =====================================================================
-- ValetFlow: checks for the sign-in, driver and customer flows
-- (AUTH, DRV, CUS and TCK requirements that live in the database).
-- Runs after pilot_acceptance.sql and uses its companies and people.
-- =====================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
set client_min_messages = notice;

-- A second and third driver at Alpha's main entrance, a manager, and a new guest
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a3', 'driver.a3@test'),
  ('00000000-0000-0000-0000-0000000000a4', 'driver.a4@test'),
  ('00000000-0000-0000-0000-0000000000a5', 'manager.a@test'),
  ('00000000-0000-0000-0000-0000000000d2', 'guest2@test');
update public.profiles set role = 'driver', company_id = '10000000-0000-0000-0000-00000000000a',
  venue_id = '20000000-0000-0000-0000-00000000000a', location_id = '30000000-0000-0000-0000-00000000000a'
  where id in ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-0000000000a4');
update public.profiles set role = 'venue_manager', company_id = '10000000-0000-0000-0000-00000000000a',
  venue_id = '20000000-0000-0000-0000-00000000000a' where id = '00000000-0000-0000-0000-0000000000a5';
insert into public.driver_status (driver_id) values
  ('00000000-0000-0000-0000-0000000000a3'), ('00000000-0000-0000-0000-0000000000a4');

create or replace function tests.d2() returns void language sql as $$ select tests.login('00000000-0000-0000-0000-0000000000a2') $$;
create or replace function tests.d3() returns void language sql as $$ select tests.login('00000000-0000-0000-0000-0000000000a3') $$;
create or replace function tests.d4() returns void language sql as $$ select tests.login('00000000-0000-0000-0000-0000000000a4') $$;
create or replace function tests.guest2() returns void language sql as $$ select tests.login('00000000-0000-0000-0000-0000000000d2') $$;
create or replace function tests.state(p uuid) returns text language sql security definer as
  $$ select state::text from public.driver_status where driver_id = p $$;
create or replace function tests.st(p_plate text) returns text language sql security definer as
  $$ select status::text from public.tickets where id = tests.last_ticket(p_plate) $$;
grant execute on all functions in schema tests to anon, authenticated, service_role;
alter function tests.last_ticket(text) security definer;

select tests.guest2();
select qr_token as qr2 from public.ensure_customer() \gset
select tests.logout();

-- Check-in ---------------------------------------------------------------
select tests.d2();
select tests.throws($$select * from public.check_in_car(p_plate => 'F 0', p_photo_paths => array['a','b','c','d','e'])$$,
  'up to 4 photos', 'DRV-02: more than 4 photos is refused');
select tests.throws($$select * from public.check_in_car(p_plate => 'F 0', p_photo_paths => array['10000000-0000-0000-0000-00000000000b/x.jpg'])$$,
  'Photo not recognised', 'A photo from another company is refused');
select ticket_code from public.check_in_car(p_plate => 'F 1', p_customer_qr => :'qr2', p_card_code => 'NEWCARD1',
  p_photo_paths => array['10000000-0000-0000-0000-00000000000a/1.jpg','10000000-0000-0000-0000-00000000000a/2.jpg']);
select tests.eq(tests.st('F 1'), 'checked_in', 'DRV-02: a new ticket starts as Checked in');
select tests.logout();
select tests.eq((select venue_id from public.ticket_cards where code = 'NEWCARD1'), '20000000-0000-0000-0000-00000000000a'::uuid,
  'DRV-03: an unknown card is registered to the driver''s venue');
insert into storage.objects (bucket_id, name) values
  ('car-photos', '10000000-0000-0000-0000-00000000000a/1.jpg'), ('car-photos', '10000000-0000-0000-0000-00000000000a/2.jpg'),
  ('car-photos', '10000000-0000-0000-0000-00000000000a/other.jpg');
alter table storage.objects enable row level security;
grant usage on schema storage to authenticated;
grant select, delete on storage.objects to authenticated;

select tests.d2();
select tests.throws(format('select * from public.check_in_car(p_plate => ''F 9'', p_customer_qr => %L)', :'qr2'),
  'already has a car', 'DRV-04: a customer with an open ticket can''t be checked in again');
select tests.throws($$select * from public.check_in_car(p_plate => 'F 9', p_card_code => 'NEWCARD1')$$,
  'already on a parked car', 'DRV-04: a card with an open ticket can''t be used again');
select tests.throws($$insert into public.tickets (location_id, plate_number, price_plan_id, company_id, venue_id, valet_fee_qar, grace_minutes, late_fee_qar)
  select location_id, 'F 9', price_plan_id, company_id, venue_id, 1, 1, 1 from public.tickets limit 1$$,
  'row-level security', 'Tickets are created only through check-in');

-- Parking and requesting ---------------------------------------------------
select tests.guest2();
select tests.eq(public.request_my_car(tests.last_ticket('F 1'))::text, 'checked_in', 'CUS-04: the car can''t be requested before it is parked');
select tests.eq((select count(*) from storage.objects), 2::bigint, 'CUS-03: the customer sees the photos of their own car only');
select tests.d2();
update public.tickets set status = 'parked', parking_spot = 'B2-17' where id = tests.last_ticket('F 1');
select tests.eq((select parking_spot from public.tickets where id = tests.last_ticket('F 1')), 'B2-17', 'DRV-05: Parked with a bay note');
select ticket_code from public.check_in_car(p_plate => 'F 2');
update public.tickets set status = 'parked' where id = tests.last_ticket('F 2');
select tests.guest2();
select tests.eq(public.request_my_car(tests.last_ticket('F 1'))::text, 'requested', 'CUS-04: the customer requests the parked car');
select tests.logout();
update public.tickets set status = 'requested' where id = tests.last_ticket('F 2');

-- Accepting ------------------------------------------------------------------
select tests.d3();
select tests.throws($$update public.tickets set status = 'accepted' where id = tests.last_ticket('F 1')$$,
  'Turn on your shift', 'TCK-03: an off-shift driver can''t accept');
update public.driver_status set state = 'available' where driver_id = auth.uid();
update public.tickets set status = 'accepted', assigned_driver_id = '00000000-0000-0000-0000-0000000000a4' where id = tests.last_ticket('F 1');
select tests.eq((select assigned_driver_id from public.tickets where id = tests.last_ticket('F 1')), auth.uid(), 'A driver can only accept for themselves');
select tests.eq(tests.state(auth.uid()), 'busy', 'TCK-03: accepting makes the driver busy');
select tests.throws($$update public.tickets set status = 'accepted' where id = tests.last_ticket('F 2')$$,
  'Finish your current job', 'TCK-04: one accepted job at a time');
update public.driver_status set state = 'available' where driver_id = auth.uid();
select tests.eq(tests.state(auth.uid()), 'busy', 'A driver on a job can''t mark themselves free');
select tests.throws($$update public.driver_status set state = 'off_shift' where driver_id = auth.uid()$$,
  'Finish or release', 'A driver on a job can''t go off shift');

select tests.d2();
select tests.throws($$update public.tickets set status = 'ready' where id = tests.last_ticket('F 1')$$,
  'belongs to another driver', 'A driver can''t move another driver''s job');
select tests.throws($$update public.tickets set status = 'cancelled', cancel_reason = 'x' where id = tests.last_ticket('F 2')$$,
  'Only a venue manager', 'TCK-02: a driver can''t cancel');
update public.tickets set customer_id = null, card_code = null where id = tests.last_ticket('F 2');
select tests.login('00000000-0000-0000-0000-0000000000a5');
select tests.throws($$update public.tickets set status = 'accepted' where id = tests.last_ticket('F 2')$$,
  'Only drivers', 'A venue manager can''t move a car');

-- Releasing keeps the place in the queue --------------------------------------
select tests.logout();
update public.tickets set requested_at = now() - interval '9 minutes' where id = tests.last_ticket('F 1');
select tests.d3();
update public.tickets set status = 'requested' where id = tests.last_ticket('F 1');
select tests.eq((select assigned_driver_id is null and requested_at < now() - interval '8 minutes' from public.tickets where id = tests.last_ticket('F 1')),
  true, 'DRV-07: a released job returns to the queue in its old place');
select tests.eq(tests.state(auth.uid()), 'available', 'Releasing makes the driver free');

-- Removing a driver ----------------------------------------------------------
update public.tickets set status = 'accepted' where id = tests.last_ticket('F 1');
select tests.logout();
set role service_role;
update public.profiles set is_active = false where id = '00000000-0000-0000-0000-0000000000a3';
reset role;
select tests.eq(tests.st('F 1'), 'requested', 'BR-13: a removed driver''s accepted job goes back to the queue');
select tests.eq(tests.state('00000000-0000-0000-0000-0000000000a3'), 'off_shift', 'BR-13: a removed driver is off shift');
select tests.d3();
select tests.eq((select count(*) from public.tickets), 0::bigint, 'BR-13: a removed driver sees no tickets');

select tests.d4();
update public.driver_status set state = 'available' where driver_id = auth.uid();
update public.tickets set status = 'accepted' where id = tests.last_ticket('F 1');
update public.tickets set status = 'ready' where id = tests.last_ticket('F 1');
select tests.eq(tests.st('F 1'), 'ready', 'DRV-07: accepted goes straight to Ready at entrance');
select tests.logout();
update public.profiles set is_active = false where id = '00000000-0000-0000-0000-0000000000a4';
select tests.eq(tests.st('F 1'), 'ready', 'A car already at the entrance stays Ready when its driver is removed');
select tests.d2();
select tests.throws($$update public.tickets set status = 'completed' where id = tests.last_ticket('F 1')$$,
  'another driver', 'A waiting hand-over must be taken over first');
update public.tickets set assigned_driver_id = auth.uid() where id = tests.last_ticket('F 1');
select tests.eq(tests.state(auth.uid()), 'busy', 'Another driver takes over the hand-over');
select tests.throws($$update public.tickets set status = 'completed' where id = tests.last_ticket('F 1')$$,
  'payment', 'DRV-08: no hand-over before payment');
select tests.eq(public.record_cash_payment(tests.last_ticket('F 1')), 20.00::numeric, 'DRV-08: cash is recorded with the amount due');
update public.tickets set status = 'completed' where id = tests.last_ticket('F 1');
select tests.eq(tests.state(auth.uid()), 'available', 'Hand-over makes the driver free');
select tests.eq((select count(*) from public.customers), 0::bigint, 'DRV-09: drivers read no customer records');

-- Temporary passwords ----------------------------------------------------------
select tests.logout();
update public.profiles set must_change_password = true where id = '00000000-0000-0000-0000-0000000000a5';
select tests.login('00000000-0000-0000-0000-0000000000a5');
select tests.throws($$update public.profiles set must_change_password = false where id = auth.uid()$$,
  'Choose a new password', 'AUTH-06: the temporary password can''t be skipped');
select tests.logout();
update auth.users set encrypted_password = 'new' where id = '00000000-0000-0000-0000-0000000000a5';
select tests.eq((select must_change_password from public.profiles where id = '00000000-0000-0000-0000-0000000000a5'), false,
  'AUTH-06: saving a new password clears the temporary one');
select tests.eq(public.email_has_account(' Manager.A@test '), true, 'AUTH-02: staff emails already have an account');
select tests.eq(public.email_has_account('nobody@test'), false, 'AUTH-02: a new email has no account');

-- Customer profile and account deletion ------------------------------------------
select tests.guest2();
update public.customers set full_name = 'Guest Two', phone = '+97455550000', language = 'ar' where user_id = auth.uid();
select tests.eq((select phone from public.customers), '+97455550000', 'CUS-07: a customer saves name, phone and language');
select tests.throws($$update public.customers set email = 'other@test'$$, 'permission denied', 'Email changes only through the emailed code');
select tests.eq(public.my_new_qr() <> :'qr2', true, 'SEC-03: a customer can get a new QR code');
select tests.throws($$select public.delete_my_account()$$, 'Not allowed', 'Deletion starts with the photos');
select tests.eq(cardinality(public.start_account_deletion()), 2, 'SEC-08: deletion lists the car photos to remove');
delete from storage.objects;
select public.delete_my_account();
select tests.logout();
select tests.eq((select count(*) from storage.objects), 1::bigint, 'SEC-08: only the customer''s own photos are removed');
select tests.eq((select count(*) from auth.users where email = 'guest2@test') + (select count(*) from public.customers where phone = '+97455550000'),
  0::bigint, 'SEC-08: the account and contact details are erased');
select tests.eq((select count(*) from public.tickets where plate_number = 'DELETED' and customer_id is null and status = 'completed'),
  1::bigint, 'SEC-08: the ticket stays, anonymous, for accounting');

select tests.login('00000000-0000-0000-0000-0000000000a2');
select ticket_code from public.check_in_car(p_plate => 'F 3');
select tests.throws($$select public.start_account_deletion()$$, 'Not allowed', 'Staff accounts can''t delete themselves here');
select tests.logout();

\echo All sign-in, driver and customer checks passed.
