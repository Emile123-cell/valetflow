-- =====================================================================
-- Checks for card checkout sessions (update 11).
-- Runs after the other test files and reuses their data and helpers.
-- =====================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
set client_min_messages = notice;

-- The guest sees what is due on their own ticket only
select tests.last_ticket('QA 111') as own_ticket \gset
select tests.last_ticket('QA 222') as other_ticket \gset
select tests.login('00000000-0000-0000-0000-0000000000d1');
select tests.eq((select count(*)::int from public.my_ticket_due(:'own_ticket')), 1, 'A guest sees what is due on their own ticket');
select tests.eq((select count(*)::int from public.my_ticket_due(:'other_ticket')), 0, 'A guest sees nothing for someone else''s ticket');
select tests.throws($$select count(*) from public.payment_sessions$$, 'permission denied', 'Guests can''t read checkout sessions');
select tests.logout();

select tests.as_driver_a();
select tests.throws($$select count(*) from public.payment_sessions$$, 'permission denied', 'Drivers can''t read checkout sessions');
select tests.logout();

-- The server (secret key) can open a session
set role service_role;
insert into public.payment_sessions (ticket_id, customer_id, provider, amount_qar)
values (:'own_ticket', (select customer_id from public.tickets where id = :'own_ticket'), 'demo', 20);
select tests.eq((select count(*)::int from public.payment_sessions), 1, 'The server can open a checkout session');
reset role;

\warn 'All checkout checks passed.'
