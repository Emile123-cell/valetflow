-- =====================================================================
-- Phase 7 exit check (BRD section 14, UAT-16): one month of test tickets
-- gives the invoice and settlement worked out by hand. Also PAY-01 to 07.
-- Runs last and reuses the helpers of pilot_acceptance.sql.
-- =====================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
set client_min_messages = notice;

-- One company, one venue, two entrances; 12.5% commission, QAR 750 a month
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'admin.e@test'),
  ('00000000-0000-0000-0000-0000000000e2', 'driver.e@test'),
  ('00000000-0000-0000-0000-0000000000e3', 'manager.e@test');
insert into public.companies (id, name, created_at) values
  ('10000000-0000-0000-0000-00000000000e', 'Echo Valet', now() - interval '3 months');
insert into public.company_terms (company_id, commission_pct, subscription_fee_qar) values
  ('10000000-0000-0000-0000-00000000000e', 12.5, 750);
insert into public.venues (id, company_id, name) values
  ('20000000-0000-0000-0000-00000000000e', '10000000-0000-0000-0000-00000000000e', 'Echo Hotel');
insert into public.locations (id, venue_id, name) values
  ('30000000-0000-0000-0000-00000000000e', '20000000-0000-0000-0000-00000000000e', 'Main Lobby'),
  ('30000000-0000-0000-0000-0000000000ee', '20000000-0000-0000-0000-00000000000e', 'Ballroom');
update public.profiles set role = 'company_admin', company_id = '10000000-0000-0000-0000-00000000000e'
  where id = '00000000-0000-0000-0000-0000000000e1';
update public.profiles set role = 'driver', company_id = '10000000-0000-0000-0000-00000000000e',
  venue_id = '20000000-0000-0000-0000-00000000000e', location_id = '30000000-0000-0000-0000-00000000000e'
  where id = '00000000-0000-0000-0000-0000000000e2';
update public.profiles set role = 'venue_manager', company_id = '10000000-0000-0000-0000-00000000000e',
  venue_id = '20000000-0000-0000-0000-00000000000e'
  where id = '00000000-0000-0000-0000-0000000000e3';

create or replace function tests.as_owner() returns void language sql as
  $$ select tests.login('00000000-0000-0000-0000-00000000000a') $$;
create or replace function tests.as_admin_e() returns void language sql as
  $$ select tests.login('00000000-0000-0000-0000-0000000000e1') $$;
create or replace function tests.as_driver_e() returns void language sql as
  $$ select tests.login('00000000-0000-0000-0000-0000000000e2') $$;
create or replace function tests.as_manager_e() returns void language sql as
  $$ select tests.login('00000000-0000-0000-0000-0000000000e3') $$;
grant execute on all functions in schema tests to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- Prices (PAY-01 to 04)
-- ---------------------------------------------------------------------
select tests.as_driver_e();
select tests.throws($$select * from public.check_in_car(p_plate => 'E 0')$$, 'No approved price',
                    'A venue with no approved price can''t open tickets (PAY-02)');
select tests.logout();

select tests.as_manager_e();
select tests.throws($$insert into public.price_plans (venue_id, valet_fee_qar, late_fee_qar)
                      values ('20000000-0000-0000-0000-00000000000e', 20.50, 10.50)$$,
                    'included hours', 'A late fee needs the included hours (PAY-01)');
insert into public.price_plans (venue_id, valet_fee_qar, included_hours, late_fee_qar)
values ('20000000-0000-0000-0000-00000000000e', 20.50, 4, 10.50);
select tests.logout();
select tests.eq((select status || '/' || late_fee_start_hour from public.price_plans where venue_id = '20000000-0000-0000-0000-00000000000e'),
                'pending/4', 'A proposed price is pending; the late fee starts after the included hours');

select tests.as_owner();
update public.price_plans set status = 'approved' where venue_id = '20000000-0000-0000-0000-00000000000e';
select tests.throws($$update public.price_plans set valet_fee_qar = 1 where venue_id = '20000000-0000-0000-0000-00000000000e'$$,
                    'can''t be edited', 'An approved price can''t be edited, only replaced (PAY-03)');
select tests.logout();
select tests.eq((select reviewed_by = '00000000-0000-0000-0000-00000000000a' and reviewed_at is not null
                   from public.price_plans where venue_id = '20000000-0000-0000-0000-00000000000e'),
                true, 'The approval records who and when (PAY-04)');

select tests.as_manager_e();
insert into public.price_plans (venue_id, valet_fee_qar, included_hours, late_fee_qar)
values ('20000000-0000-0000-0000-00000000000e', 99, 1, 99);
insert into public.price_plans (venue_id, location_id, valet_fee_qar, included_hours, late_fee_qar)
values ('20000000-0000-0000-0000-00000000000e', '30000000-0000-0000-0000-0000000000ee', 45, 2, 0);
select tests.logout();
select tests.as_owner();
update public.price_plans set status = 'approved' where location_id = '30000000-0000-0000-0000-0000000000ee';
select tests.throws($$update public.price_plans set status = 'rejected' where valet_fee_qar = 99$$,
                    'reason', 'A rejection needs a reason (PAY-04)');
select tests.logout();

-- ---------------------------------------------------------------------
-- A month of tickets
-- ---------------------------------------------------------------------
-- Parks a car p_hours ago and brings it to "ready"
create or replace function tests.ready_car(p_plate text, p_hours integer, p_location uuid default '30000000-0000-0000-0000-00000000000e')
returns uuid language plpgsql security definer as $$
declare v_id uuid;
begin
  insert into public.tickets (location_id, plate_number) values (p_location, p_plate) returning id into v_id;
  update public.tickets set created_at = now() - make_interval(hours => p_hours) where id = v_id;
  update public.tickets set status = 'requested' where id = v_id;
  update public.tickets set status = 'accepted' where id = v_id;
  update public.tickets set status = 'ready' where id = v_id;
  return v_id;
end $$;
-- Moves a ticket's ledger lines to a date (the ledger itself refuses this)
create or replace function tests.post_on(p_plate text, p_when timestamptz) returns void
language plpgsql security definer as $$
begin
  alter table public.ledger_entries disable trigger ledger_is_append_only;
  update public.ledger_entries set created_at = p_when where ticket_id = tests.last_ticket(p_plate);
  alter table public.ledger_entries enable trigger ledger_is_append_only;
end $$;

-- Last month in Qatar
select (date_trunc('month', now() at time zone 'Asia/Qatar') - interval '1 month')::date as m \gset
select (:'m'::timestamp at time zone 'Asia/Qatar') as m_start, ((:'m'::date + interval '1 month')::timestamp at time zone 'Asia/Qatar') as m_end \gset

select tests.ready_car('E 1', 1), tests.ready_car('E 2', 4), tests.ready_car('E 3', 1),
       tests.ready_car('E 4', 1, '30000000-0000-0000-0000-0000000000ee'), tests.ready_car('E 5', 1),
       tests.ready_car('E 6', 1), tests.ready_car('E 7', 1), tests.ready_car('E 8', 1);

-- E 1 is this driver's own job, so only the missing payment stops it
insert into public.driver_status (driver_id, state) values ('00000000-0000-0000-0000-0000000000e2', 'available');
update public.tickets set assigned_driver_id = '00000000-0000-0000-0000-0000000000e2' where id = tests.last_ticket('E 1');
select tests.as_driver_e();
select tests.throws($$update public.tickets set status = 'completed' where id = tests.last_ticket('E 1')$$,
                    'Record the payment', 'An unpaid ticket can''t be completed (PAY-06)');
select tests.throws($$select public.record_cash_payment(tests.last_ticket('E 1'), 20)$$, 'less than',
                    'Cash below the amount due is refused');
update public.tickets set created_at = now(), complimentary_at = now(), late_fee_qar = 0 where id = tests.last_ticket('E 2');
select tests.eq(public.amount_due(tests.last_ticket('E 2')), 31.00::numeric,
                'After 4 hours the late fee is due; a driver can''t remove it (BR-10, PAY-05)');
select tests.throws($$select public.mark_complimentary(tests.last_ticket('E 3'), 'x')$$, 'Only a venue manager',
                    'A driver can''t make a ticket complimentary');
select tests.throws($$update public.tickets set status = 'cancelled', cancel_reason = 'x' where id = tests.last_ticket('E 3')$$,
                    'Only a venue manager', 'A driver can''t cancel a ticket');
select public.record_cash_payment(tests.last_ticket('E 1'), 50);
select public.record_cash_payment(tests.last_ticket('E 2'));
select tests.logout();
select tests.eq((select amount_total_qar || '/' || amount_received_qar || '/' || (collected_by = '00000000-0000-0000-0000-0000000000e2')
                   from public.payments where ticket_id = tests.last_ticket('E 1')),
                '20.50/50.00/true', 'QAR 50 received for QAR 20.50: only the amount due counts (PAY-07)');

select tests.as_manager_e();
select tests.throws($$update public.tickets set status = 'cancelled', cancel_reason = 'x' where id = tests.last_ticket('E 3')$$,
                    'Invalid status change', 'A requested ticket can''t be cancelled to avoid payment (TCK-02)');
select tests.eq((select count(*)::int from public.cash_desk() where status = 'ready'), 8, 'Cash desk lists the ready cars');
select tests.throws($$select public.mark_complimentary(tests.last_ticket('E 1'), 'VIP')$$, 'already paid',
                    'A paid ticket can''t become complimentary');
select public.mark_complimentary(tests.last_ticket('E 3'), 'Hotel guest');
select tests.eq(public.amount_due(tests.last_ticket('E 3')), 0::numeric, 'Nothing is due on a complimentary ticket');
select tests.throws($$select public.record_cash_payment(tests.last_ticket('E 3'))$$, 'complimentary',
                    'No cash can be recorded on a complimentary ticket');
select public.undo_complimentary(tests.last_ticket('E 3'));
select tests.eq(public.amount_due(tests.last_ticket('E 3')), 20.50::numeric, 'Undoing it makes the fee due again');
select public.mark_complimentary(tests.last_ticket('E 3'), 'Hotel guest');
select public.record_cash_payment(tests.last_ticket(p)) from unnest(array['E 4','E 5','E 6','E 7','E 8']) p;
select tests.logout();
select tests.eq((select amount_total_qar from public.payments where ticket_id = tests.last_ticket('E 4')), 45.00::numeric,
                'The Ballroom price overrides the venue price (PAY-02)');
update public.tickets set status = 'completed' where plate_number like 'E _';

-- E 7 is refunded in the same month; E 5 and E 6 sit just outside the month
select tests.as_owner();
select public.refund_payment((select id from public.payments where ticket_id = tests.last_ticket('E 7')), 'Damage');
select tests.logout();
select tests.post_on('E 1', :'m_start'::timestamptz), tests.post_on('E 2', :'m_start'::timestamptz + interval '9 days'),
       tests.post_on('E 4', :'m_end'::timestamptz - interval '1 second'), tests.post_on('E 7', :'m_start'::timestamptz + interval '12 days'),
       tests.post_on('E 5', :'m_start'::timestamptz - interval '1 second'), tests.post_on('E 6', :'m_end'::timestamptz);
-- E 8 was paid in the month and refunded this month
select tests.post_on('E 8', :'m_start'::timestamptz + interval '20 days');
select tests.as_owner();
select public.refund_payment((select id from public.payments where ticket_id = tests.last_ticket('E 8')), 'Late complaint');
select tests.logout();

-- ---------------------------------------------------------------------
-- By hand, at 12.5%:
--   E 1  20.50            ->  2.5625  ->  2.56
--   E 2  20.50 + 10.50    ->  3.875   ->  3.88  (on the full 31.00)
--   E 3  complimentary    ->  0
--   E 4  45.00            ->  5.625   ->  5.63
--   E 7  20.50 refunded   ->  0
--   E 8  20.50 (refund counts next month) -> 2.56
--   Commission 14.63 + subscription 750.00 = 764.63 owed
--   Cash kept by the company: 20.50 + 31.00 + 45.00 + 20.50 = 117.00
-- ---------------------------------------------------------------------
select tests.as_admin_e();
select tests.throws(format('select public.generate_billing(%L)', :'m'), 'Not allowed', 'Only the super admin starts billing');
select tests.logout();
select tests.as_owner();
select tests.throws($$select public.generate_billing((now() at time zone 'Asia/Qatar')::date)$$, 'not finished',
                    'A month can''t be billed before it ends');
select tests.logout();

select private.run_monthly_billing();
select tests.eq(private.run_monthly_billing(), 0, 'Running the monthly job again creates nothing twice');

select tests.as_owner();
select tests.eq((select paid_tickets || ' tickets, cash ' || cash_collected_qar || ', commission ' || cash_commission_owed_qar
                        || ', subscription ' || subscription_qar || ', owes ' || total_due_qar || ', ' || status
                   from public.settlements where company_id = '10000000-0000-0000-0000-00000000000e'),
                '5 tickets, cash 117.00, commission 14.63, subscription 750.00, owes 764.63, draft',
                'The settlement matches the hand calculation (PAY-11, UAT-16)');
select tests.eq((select amount_qar || '/' || (period_month = :'m'::date) || '/' || (due_date = (:'m'::date + interval '1 month')::date + 14)
                   from public.subscription_invoices where company_id = '10000000-0000-0000-0000-00000000000e'),
                '750.00/true/true', 'The subscription invoice is for that month (PAY-10)');
select tests.logout();

select id as sid from public.settlements where company_id = '10000000-0000-0000-0000-00000000000e' \gset

select tests.as_admin_e();
select tests.eq((select count(*)::int from public.my_settlements()), 0, 'The company doesn''t see a draft');
select tests.logout();

-- A wrong fee can be corrected before issuing, not after
update public.company_terms set subscription_fee_qar = 800 where company_id = '10000000-0000-0000-0000-00000000000e';
select tests.as_owner();
select public.recalculate_settlement(:'sid');
select tests.eq((select total_due_qar from public.settlements where id = :'sid'), 814.63::numeric, 'A draft can be recalculated');
select public.issue_settlement(:'sid');
select tests.throws(format('select public.recalculate_settlement(%L)', :'sid'), 'already issued', 'An issued settlement is locked');
select tests.logout();
select tests.throws($$update public.settlements set subscription_qar = 0 where status = 'issued'$$, 'can''t be changed',
                    'Issued amounts can''t be changed, even by the database owner');

select tests.as_admin_e();
select tests.eq((select platform_fees_qar || ' + ' || subscription_qar || ' = ' || total_due_qar || ' ' || status from public.my_settlements()),
                '14.63 + 800.00 = 814.63 issued', 'The company sees its issued settlement (CMP-06)');
select tests.eq((select count(*)::int from public.settlements), 0, 'The company can''t read the settlement table itself');
select tests.throws(format('select public.mark_settlement_paid(%L, %L)', :'sid', 'x'), 'Not allowed', 'A company can''t mark its bill paid');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000b1');
select tests.eq((select count(*)::int from public.my_settlements() where total_due_qar = 814.63), 0, 'Another company can''t see it');
select tests.logout();
select tests.as_manager_e();
select tests.throws($$select * from public.my_settlements()$$, 'Not allowed', 'A venue manager can''t see settlements');
select tests.logout();

select private.company_balance('10000000-0000-0000-0000-00000000000e') as before \gset
select tests.as_owner();
select public.reopen_settlement(:'sid');
select public.issue_settlement(:'sid');
select public.mark_settlement_paid(:'sid', 'TRF-99');
select tests.throws(format('select public.reopen_settlement(%L)', :'sid'), 'unpaid', 'A paid settlement can''t be reopened');
select tests.eq((select status::text from public.subscription_invoices where company_id = '10000000-0000-0000-0000-00000000000e'),
                'paid', 'Paying the settlement pays its invoice');
select tests.logout();
select tests.eq(private.company_balance('10000000-0000-0000-0000-00000000000e') - :before, 14.63::numeric,
                'The paid commission leaves the running balance');

\warn 'All billing checks passed.'
