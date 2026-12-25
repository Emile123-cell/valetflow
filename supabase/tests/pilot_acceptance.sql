-- =====================================================================
-- ValetFlow: automated checks for the money rules (BRD section 8) and the
-- Phase 1 acceptance criteria (BRD section 14) that live in the database.
-- Run with supabase/tests/run.sh. Any failed check stops the run.
-- =====================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
set client_min_messages = warning;

-- Assertion helpers ------------------------------------------------------
create or replace function tests.eq(p_actual anyelement, p_expected anyelement, p_label text)
returns void language plpgsql as $$
begin
  if p_actual is distinct from p_expected then
    raise exception 'FAIL: % (got %, expected %)', p_label, p_actual, p_expected;
  end if;
  raise notice 'ok - %', p_label;
end $$;

create or replace function tests.throws(p_sql text, p_pattern text, p_label text)
returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm ilike '%' || p_pattern || '%' then
      raise notice 'ok - %', p_label;
      return;
    end if;
    raise exception 'FAIL: % (error was: %)', p_label, sqlerrm;
  end;
  raise exception 'FAIL: % (no error raised)', p_label;
end $$;
grant execute on all functions in schema tests to anon, authenticated, service_role;

set client_min_messages = notice;

-- ---------------------------------------------------------------------
-- Commission rules (BRU-4, BRU-6, BRU-8)
-- ---------------------------------------------------------------------
select tests.eq(private.valet_commission(20, 15, 2), 3.00::numeric, 'QAR 20 at 15% with QAR 2 minimum: commission QAR 3.00');
select tests.eq(private.valet_commission(10, 15, 2), 2.00::numeric, 'QAR 10 at 15%: the QAR 2 minimum applies');
select tests.eq(private.valet_commission(1, 15, 2), 1.00::numeric, 'Commission is never more than the fee');
select tests.eq(private.valet_commission(0, 15, 2), 0.00::numeric, 'No fee, no commission');

-- ---------------------------------------------------------------------
-- Test data: two companies, staff, a customer
-- ---------------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'owner@test'),
  ('00000000-0000-0000-0000-0000000000a1', 'admin.a@test'),
  ('00000000-0000-0000-0000-0000000000a2', 'driver.a@test'),
  ('00000000-0000-0000-0000-0000000000b1', 'admin.b@test'),
  ('00000000-0000-0000-0000-0000000000b2', 'driver.b@test'),
  ('00000000-0000-0000-0000-0000000000c1', 'care@test'),
  ('00000000-0000-0000-0000-0000000000d1', 'guest@test');

insert into public.companies (id, name) values
  ('10000000-0000-0000-0000-00000000000a', 'Alpha Valet'),
  ('10000000-0000-0000-0000-00000000000b', 'Bravo Valet');
insert into public.company_terms (company_id, commission_pct, min_commission_qar) values
  ('10000000-0000-0000-0000-00000000000a', 15, 2),
  ('10000000-0000-0000-0000-00000000000b', 15, 2);
insert into public.venues (id, company_id, name) values
  ('20000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'Pearl Hotel'),
  ('20000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000b', 'Corniche Cafe');
insert into public.locations (id, venue_id, name) values
  ('30000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-00000000000a', 'Main entrance'),
  ('30000000-0000-0000-0000-00000000000b', '20000000-0000-0000-0000-00000000000b', 'Main entrance');
insert into public.price_plans (venue_id, valet_fee_qar, included_hours, late_fee_qar, status, reviewed_at) values
  ('20000000-0000-0000-0000-00000000000a', 20, 3, 10, 'approved', now()),
  ('20000000-0000-0000-0000-00000000000b', 20, 3, 10, 'approved', now());

update public.profiles set role = 'super_admin' where id = '00000000-0000-0000-0000-00000000000a';
update public.profiles set role = 'company_admin', company_id = '10000000-0000-0000-0000-00000000000a'
  where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set role = 'driver', company_id = '10000000-0000-0000-0000-00000000000a',
  venue_id = '20000000-0000-0000-0000-00000000000a', location_id = '30000000-0000-0000-0000-00000000000a'
  where id = '00000000-0000-0000-0000-0000000000a2';
update public.profiles set role = 'company_admin', company_id = '10000000-0000-0000-0000-00000000000b'
  where id = '00000000-0000-0000-0000-0000000000b1';
update public.profiles set role = 'driver', company_id = '10000000-0000-0000-0000-00000000000b',
  venue_id = '20000000-0000-0000-0000-00000000000b', location_id = '30000000-0000-0000-0000-00000000000b'
  where id = '00000000-0000-0000-0000-0000000000b2';
update public.profiles set role = 'customer_care' where id = '00000000-0000-0000-0000-0000000000c1';

insert into public.driver_status (driver_id, state) values
  ('00000000-0000-0000-0000-0000000000a2', 'available'),
  ('00000000-0000-0000-0000-0000000000b2', 'available');

-- Handy shortcuts for the tests below
create or replace function tests.as_driver_a() returns void language sql as
  $$ select tests.login('00000000-0000-0000-0000-0000000000a2') $$;
create or replace function tests.last_ticket(p_plate text) returns uuid language sql as
  $$ select id from public.tickets where plate_number = p_plate order by created_at desc limit 1 $$;
grant execute on all functions in schema tests to anon, authenticated, service_role;

-- The guest's personal QR links the ticket to them
select tests.login('00000000-0000-0000-0000-0000000000d1');
select qr_token as guest_qr from public.ensure_customer() \gset
select tests.logout();

-- ---------------------------------------------------------------------
-- Flow 1: park, request, accept, retrieve, ready, cash, hand over
-- ---------------------------------------------------------------------
select tests.as_driver_a();
select ticket_code from public.check_in_car(
  p_plate => 'QA 111',
  p_customer_qr => :'guest_qr');
update public.tickets set status = 'parked' where id = tests.last_ticket('QA 111');
select tests.logout();

select tests.eq((select commission_pct from public.ticket_terms where ticket_id = tests.last_ticket('QA 111')),
                15.00::numeric, 'Commission terms are locked on the ticket when it is parked');

-- The guest sees their parked car
select tests.login('00000000-0000-0000-0000-0000000000d1');
select tests.eq((select status::text from public.my_tickets() where plate_number = 'QA 111'),
                'parked', 'Guest sees the parked car on their own ticket list');
select tests.eq(public.request_my_car(tests.last_ticket('QA 111'))::text, 'requested', 'Guest requests the car');
select tests.logout();

select tests.as_driver_a();
update public.tickets set status = 'accepted' where id = tests.last_ticket('QA 111');
update public.tickets set status = 'retrieving' where id = tests.last_ticket('QA 111');
select tests.throws($$update public.tickets set status = 'completed' where id = tests.last_ticket('QA 111')$$,
                    'Invalid status change', 'A car can''t be handed over before it is ready (BRU-14)');
update public.tickets set status = 'ready' where id = tests.last_ticket('QA 111');
select tests.eq(public.amount_due(tests.last_ticket('QA 111')), 20.00::numeric,
                'Within the included hours there is no late fee');
select tests.eq(public.record_cash_payment(tests.last_ticket('QA 111')), 20.00::numeric, 'Cash QAR 20 recorded');
select tests.eq((select count(*)::int from public.ledger_entries), 0,
                'Driver can''t read the ledger');
select tests.logout();

select tests.eq((select count(*)::int from public.ledger_entries where ticket_id = tests.last_ticket('QA 111')), 0,
                'Nothing is posted before hand-over (BRU-7)');

select tests.as_driver_a();
update public.tickets set status = 'completed' where id = tests.last_ticket('QA 111');
select tests.logout();

select tests.eq((select gross_qar from public.ledger_entries where ticket_id = tests.last_ticket('QA 111') and entry_type = 'valet_fee'),
                20.00::numeric, 'Hand-over posts the valet fee to the ledger');
select tests.eq((select commission_qar from public.ledger_entries where ticket_id = tests.last_ticket('QA 111') and entry_type = 'valet_fee'),
                3.00::numeric, 'Ledger commission is QAR 3.00');
select tests.eq((select company_share_qar from public.ledger_entries where ticket_id = tests.last_ticket('QA 111') and entry_type = 'valet_fee'),
                17.00::numeric, 'Company share is QAR 17.00');
select tests.eq((select company_share_qar || ' ' || currency || ' ' || amount_received_qar from public.payments where ticket_id = tests.last_ticket('QA 111')),
                '17.00 QAR 20.00', 'Payment keeps the share, the currency and the cash received (PAY-07)');
select tests.eq((select bool_and(gross_qar = commission_qar + company_share_qar) from public.ledger_entries),
                true, 'Commission plus company share equals the amount paid, on every entry');

-- ---------------------------------------------------------------------
-- Flow 2: late fee after the window, then waived after posting
-- ---------------------------------------------------------------------
select tests.as_driver_a();
select ticket_code from public.check_in_car(p_plate => 'QA 222');
update public.tickets set status = 'parked' where id = tests.last_ticket('QA 222');
select tests.logout();
update public.tickets set status = 'requested' where id = tests.last_ticket('QA 222');
update public.tickets set status = 'accepted' where id = tests.last_ticket('QA 222');
update public.tickets set status = 'retrieving' where id = tests.last_ticket('QA 222');
update public.tickets set status = 'ready' where id = tests.last_ticket('QA 222');
update public.tickets set created_at = now() - interval '3 hours 1 minute' where id = tests.last_ticket('QA 222');

select tests.as_driver_a();
select tests.eq(public.amount_due(tests.last_ticket('QA 222')), 30.00::numeric,
                'After the 3 included hours the QAR 10 late fee applies');
update public.tickets set late_fee_qar = 0 where id = tests.last_ticket('QA 222');
select tests.eq((select late_fee_qar from public.tickets where id = tests.last_ticket('QA 222')), 10.00::numeric,
                'Drivers can''t change the late fee (the change is ignored)');
select tests.eq(public.record_cash_payment(tests.last_ticket('QA 222')), 30.00::numeric, 'Cash QAR 30 recorded');
update public.tickets set assigned_driver_id = auth.uid() where id = tests.last_ticket('QA 222');
update public.tickets set status = 'completed' where id = tests.last_ticket('QA 222');
select tests.logout();

select tests.eq((select gross_qar::text || '/' || commission_qar || '/' || company_share_qar from public.ledger_entries
                  where ticket_id = tests.last_ticket('QA 222') and entry_type = 'late_fee'),
                '10.00/1.50/8.50', 'Late fee posted separately with percentage-only commission');

select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.throws($$select public.waive_late_fee(tests.last_ticket('QA 222'), 'test')$$,
                    'Not allowed', 'A company admin can''t waive a late fee');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000c1');
select public.waive_late_fee(tests.last_ticket('QA 222'), 'Guest was in the lift');
select tests.throws($$select public.waive_late_fee(tests.last_ticket('QA 222'), 'again')$$,
                    'already waived', 'A late fee can be waived only once');
select tests.logout();

select tests.eq((select gross_qar::text || '/' || commission_qar || '/' || company_share_qar from public.ledger_entries
                  where ticket_id = tests.last_ticket('QA 222') and entry_type = 'late_fee_waiver'),
                '-10.00/-1.50/-8.50', 'Waiver adds a reversing entry for the late fee');
select tests.eq((select count(*)::int from public.ledger_entries where ticket_id = tests.last_ticket('QA 222') and entry_type = 'late_fee'),
                1, 'The original late fee entry is kept (append-only)');
select tests.throws($$delete from public.ledger_entries$$, 'can''t be changed or deleted',
                    'Ledger entries can''t be deleted, even by the database owner');
select tests.throws($$update public.ledger_entries set gross_qar = 0$$, 'can''t be changed or deleted',
                    'Ledger entries can''t be edited');
select tests.eq((select count(*)::int from public.audit_log where action = 'waive_late_fee'), 1,
                'The waiver is in the audit log');

-- ---------------------------------------------------------------------
-- Flow 3: waiver before payment means the guest isn't charged
-- ---------------------------------------------------------------------
select tests.as_driver_a();
select ticket_code from public.check_in_car(p_plate => 'QA 333');
update public.tickets set status = 'parked' where id = tests.last_ticket('QA 333');
select tests.logout();
update public.tickets set status = 'requested' where id = tests.last_ticket('QA 333');
update public.tickets set status = 'accepted' where id = tests.last_ticket('QA 333');
update public.tickets set status = 'retrieving' where id = tests.last_ticket('QA 333');
update public.tickets set status = 'ready' where id = tests.last_ticket('QA 333');
update public.tickets set created_at = now() - interval '5 hours' where id = tests.last_ticket('QA 333');
select tests.login('00000000-0000-0000-0000-0000000000c1');
select public.waive_late_fee(tests.last_ticket('QA 333'), 'Venue asked');
select tests.logout();
select tests.as_driver_a();
select tests.eq(public.amount_due(tests.last_ticket('QA 333')), 20.00::numeric,
                'After a waiver only the valet fee is due');
select tests.logout();

-- ---------------------------------------------------------------------
-- Flow 4: refund reverses the company share, only once
-- ---------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-0000000000c1');
select public.refund_payment((select id from public.payments where ticket_id = tests.last_ticket('QA 111')), 'Scratch on bumper');
select tests.throws($$select public.refund_payment((select id from public.payments where ticket_id = tests.last_ticket('QA 111')), 'again')$$,
                    'already refunded', 'A refund can''t be repeated');
select tests.logout();

select tests.eq((select sum(company_share_qar) from public.ledger_entries where ticket_id = tests.last_ticket('QA 111')),
                0.00::numeric, 'After a refund the company share for the trip nets to zero');
select tests.eq((select sum(commission_qar) from public.ledger_entries where ticket_id = tests.last_ticket('QA 111')),
                0.00::numeric, 'After a refund the commission for the trip nets to zero');
select tests.eq((select status::text from public.payments where ticket_id = tests.last_ticket('QA 111')),
                'refunded', 'Payment is marked refunded');

-- Refund of QA 222 reverses only what the waiver didn't already reverse
select tests.login('00000000-0000-0000-0000-0000000000c1');
select public.refund_payment((select id from public.payments where ticket_id = tests.last_ticket('QA 222')), 'Goodwill');
select tests.logout();
select tests.eq((select sum(gross_qar) from public.ledger_entries where ticket_id = tests.last_ticket('QA 222')),
                0.00::numeric, 'Waiver then refund: the trip nets to zero, nothing reversed twice');

-- ---------------------------------------------------------------------
-- Flow 5: card payment from the gateway, then payouts (BRU-10)
-- ---------------------------------------------------------------------
select tests.as_driver_a();
select ticket_code from public.check_in_car(p_plate => 'QA 444');
update public.tickets set status = 'parked' where id = tests.last_ticket('QA 444');
select tests.logout();
update public.tickets set status = 'requested' where id = tests.last_ticket('QA 444');
update public.tickets set status = 'accepted' where id = tests.last_ticket('QA 444');
update public.tickets set status = 'retrieving' where id = tests.last_ticket('QA 444');
update public.tickets set status = 'ready' where id = tests.last_ticket('QA 444');

select tests.login('00000000-0000-0000-0000-0000000000d1');
select tests.throws($$select public.record_card_payment(tests.last_ticket('QA 444'), 20, 'ref-1')$$,
                    'permission denied', 'Apps can''t report a card payment themselves');
select tests.logout();

set role service_role;
select tests.throws($$select public.record_card_payment(tests.last_ticket('QA 444'), 5, 'ref-1')$$,
                    'does not match', 'A card payment with the wrong amount is rejected');
select public.record_card_payment(tests.last_ticket('QA 444'), 20, 'ref-1');
select tests.eq((select count(*)::int from (select public.record_card_payment(tests.last_ticket('QA 444'), 20, 'ref-1')) x), 1,
                'The same gateway message twice is recorded once');
reset role;
select tests.eq((select count(*)::int from public.payments where ticket_id = tests.last_ticket('QA 444')), 1,
                'Only one payment exists for the ticket');

select tests.as_driver_a();
update public.tickets set assigned_driver_id = auth.uid() where id = tests.last_ticket('QA 444');
update public.tickets set status = 'completed' where id = tests.last_ticket('QA 444');
select tests.logout();

-- Alpha: card share 17.00, cash commissions netted out (QA 333 cash 20 -> owes 3.00)
select tests.as_driver_a();
select public.record_cash_payment(tests.last_ticket('QA 333'));
update public.tickets set assigned_driver_id = auth.uid() where id = tests.last_ticket('QA 333');
update public.tickets set status = 'completed' where id = tests.last_ticket('QA 333');
select tests.logout();

select tests.login('00000000-0000-0000-0000-00000000000a');
select tests.eq(public.company_balance('10000000-0000-0000-0000-00000000000a'), 14.00::numeric,
                'Owed to company: card share 17.00 minus cash commission 3.00');
select tests.throws($$select public.record_payout('10000000-0000-0000-0000-00000000000a', 14.01, 'TRF-1')$$,
                    'more than', 'A payout larger than the amount owed is rejected');
select public.record_payout('10000000-0000-0000-0000-00000000000a', 10, 'TRF-1');
select tests.eq(public.company_balance('10000000-0000-0000-0000-00000000000a'), 4.00::numeric,
                'Payout reduces what is owed');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.throws($$select public.company_balance('10000000-0000-0000-0000-00000000000a')$$,
                    'Not allowed', 'A company admin can''t read the running balance (it gives away the commission)');
select tests.eq((select count(*)::int from public.payouts), 1, 'Company admin sees their payouts');
select tests.throws($$select public.record_payout('10000000-0000-0000-0000-00000000000a', 1, 'x')$$,
                    'Not allowed', 'Only the super admin records payouts');
select tests.logout();

-- ---------------------------------------------------------------------
-- Company staff never see the commission (BR-04, PAY-09)
-- ---------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.throws($$select company_share_qar from public.payments$$, 'permission denied',
                    'Company admin can''t read the per-ticket split');
select tests.eq((select sum(amount_total_qar) from public.payments where status = 'paid'), 40.00::numeric,
                'Company admin sees what guests paid');
select tests.eq((select count(*)::int from public.ledger_entries), 0, 'Company admin can''t read the ledger');
select tests.eq((select count(*)::int from public.platform_earnings), 0, 'Company admin can''t read commission');
select tests.eq((select count(*)::int from public.company_terms), 0, 'Company admin can''t read commission terms');
select tests.eq((select count(*)::int from public.ticket_terms), 0, 'Company admin can''t read ticket commission terms');
select tests.eq((select count(*)::int from public.audit_log), 0, 'Company admin can''t read the audit log');
select tests.throws($$insert into public.payments (ticket_id, method, status, amount_total_qar)
                      values (tests.last_ticket('QA 444'), 'cash', 'paid', 1)$$,
                    'permission denied', 'Company admin can''t write a payment directly');
select tests.logout();

select tests.as_driver_a();
select tests.throws($$update public.payments set status = 'paid'$$, 'permission denied',
                    'Driver can''t change a payment directly');
select tests.logout();

-- ---------------------------------------------------------------------
-- Tenant isolation (BRU-13)
-- ---------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-0000000000b1');
select tests.eq((select count(*)::int from public.tickets where company_id = '10000000-0000-0000-0000-00000000000a'), 0,
                'Company B can''t see company A''s tickets');
update public.tickets set parking_spot = 'hacked' where company_id = '10000000-0000-0000-0000-00000000000a';
select tests.logout();
select tests.eq((select count(*)::int from public.tickets where parking_spot = 'hacked'), 0,
                'Company B can''t change company A''s tickets');
select tests.login('00000000-0000-0000-0000-0000000000b2');
select tests.eq((select count(*)::int from public.tickets), 0, 'Driver B sees no tickets from company A');
select tests.logout();

-- ---------------------------------------------------------------------
-- Suspended company loses access at once (BRU-12)
-- ---------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-00000000000a');
update public.companies set status = 'suspended' where id = '10000000-0000-0000-0000-00000000000a';
select tests.logout();
select tests.eq((select count(*)::int from public.audit_log where table_name = 'companies' and action = 'update'), 1,
                'Suspending a company is in the audit log');

select tests.as_driver_a();
select tests.eq(public.my_access_ok(), false, 'A suspended company''s driver is told access has ended');
select tests.eq((select count(*)::int from public.tickets), 0, 'A suspended company''s driver sees no tickets');
select tests.throws($$select * from public.check_in_car(p_plate => 'QA 555')$$, 'Only drivers',
                    'A suspended company''s driver can''t check in cars');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.eq(public.my_access_ok(), false, 'A suspended company''s admin is told access has ended');
select tests.throws($$select * from public.my_revenue()$$, 'Not allowed', 'A suspended company''s admin can''t read data');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000b1');
select tests.eq(public.my_access_ok(), true, 'Other companies keep working');
select tests.logout();

-- Reactivated: access comes back
update public.companies set status = 'active' where id = '10000000-0000-0000-0000-00000000000a';
select tests.as_driver_a();
select tests.eq(public.my_access_ok(), true, 'Reactivating the company restores access');
select tests.logout();

-- Commission change applies only to new tickets (FR-A3)
update public.company_terms set commission_pct = 50 where company_id = '10000000-0000-0000-0000-00000000000a';
select tests.eq((select commission_pct from public.ticket_terms where ticket_id = tests.last_ticket('QA 444')),
                15.00::numeric, 'Changing the commission doesn''t change existing tickets');

\warn 'All checks passed.'
