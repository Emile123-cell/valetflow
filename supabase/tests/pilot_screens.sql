-- =====================================================================
-- Checks for the money screens' data functions (update 8).
-- Runs after pilot_acceptance.sql and reuses its data and helpers.
-- =====================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
set client_min_messages = notice;

-- Balances per company (super admin)
select tests.login('00000000-0000-0000-0000-00000000000a');
select tests.eq((select owed_qar from public.company_balances() where company_name = 'Alpha Valet'), 4.00::numeric,
                'Payouts screen: Alpha is owed QAR 4.00');
select tests.eq((select payouts_qar from public.company_balances() where company_name = 'Alpha Valet'), 10.00::numeric,
                'Payouts screen: Alpha has received QAR 10.00');
select tests.eq((select card_share_qar from public.company_balances() where company_name = 'Alpha Valet'), 17.00::numeric,
                'Payouts screen: card share QAR 17.00');
select tests.eq((select owed_qar from public.company_balances() where company_name = 'Bravo Valet'), 0::numeric,
                'Payouts screen: a company with no trips is owed nothing');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.throws($$select * from public.company_balances()$$, 'Not allowed',
                    'A company admin can''t see every company''s balance');
select tests.logout();

-- Customer care lookup
select tests.login('00000000-0000-0000-0000-0000000000c1');
select tests.eq((select count(*)::int from public.care_find_tickets('qa 44')), 1,
                'Care finds a trip by part of the plate');
select tests.eq((select amount_paid_qar from public.care_find_tickets('QA444')), 20.00::numeric,
                'Care sees what the guest paid');
select tests.eq((select count(*)::int from public.care_find_tickets('guest@test')), 1,
                'Care finds a guest''s trips by email');
select tests.eq((select payment_status::text from public.care_find_tickets('QA111')), 'refunded',
                'Care sees a refunded payment as refunded');
select tests.throws($$select * from public.care_find_tickets('qa')$$, 'at least 3',
                    'Care search needs at least 3 characters');
select tests.logout();

select tests.as_driver_a();
select tests.throws($$select * from public.care_find_tickets('QA444')$$, 'Not allowed',
                    'Drivers can''t use the care lookup');
select tests.logout();

-- Company admin earnings: net share only
select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.eq((select owed_qar from public.my_earnings()), 4.00::numeric, 'Earnings: owed QAR 4.00');
select tests.eq((select last_7_days_qar from public.my_earnings()), 34.00::numeric,
                'Earnings: last 7 days share is QA444 card 17 + QA333 cash 17 (refunds net to zero)');
select tests.eq((select payouts_received_qar from public.my_earnings()), 10.00::numeric, 'Earnings: payouts received QAR 10.00');
select tests.eq((select count(*)::int from public.my_recent_trips()), 4, 'Earnings: four trips listed');
select tests.eq((select net_share_qar from public.my_recent_trips() where plate_number = 'QA 111'), 0.00::numeric,
                'Earnings: a refunded trip shows zero');
select tests.eq((select refunded from public.my_recent_trips() where plate_number = 'QA 111'), true,
                'Earnings: a refunded trip is marked refunded');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000b1');
select tests.eq((select count(*)::int from public.my_recent_trips()), 0, 'Company B sees none of company A''s trips');
select tests.logout();

select tests.as_driver_a();
select tests.throws($$select * from public.my_earnings()$$, 'Not allowed', 'Drivers can''t see earnings');
select tests.logout();

\warn 'All screen checks passed.'
