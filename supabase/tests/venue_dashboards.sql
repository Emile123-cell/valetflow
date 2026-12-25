-- =====================================================================
-- Checks for the venue and company dashboards (update 12).
-- Runs after the pilot files and uses their helpers, with its own data.
-- =====================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
set client_min_messages = notice;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000009a1', 'admin.dash@test'),
  ('00000000-0000-0000-0000-0000000009a2', 'manager.dash@test'),
  ('00000000-0000-0000-0000-0000000009a3', 'driver.dash@test');
insert into public.companies (id, name) values
  ('19000000-0000-0000-0000-000000000001', 'Dash Valet');
insert into public.company_terms (company_id, commission_pct, min_commission_qar) values
  ('19000000-0000-0000-0000-000000000001', 10, 0);
insert into public.venues (id, company_id, name, created_at) values
  ('29000000-0000-0000-0000-000000000001', '19000000-0000-0000-0000-000000000001', 'Dash Hotel', now() - interval '2 days'),
  ('29000000-0000-0000-0000-000000000002', '19000000-0000-0000-0000-000000000001', 'Dash Mall', now() - interval '1 day');
insert into public.locations (id, venue_id, name) values
  ('39000000-0000-0000-0000-000000000001', '29000000-0000-0000-0000-000000000001', 'Lobby'),
  ('39000000-0000-0000-0000-000000000002', '29000000-0000-0000-0000-000000000002', 'Gate 1');
insert into public.price_plans (venue_id, valet_fee_qar, grace_minutes, late_fee_qar, status, reviewed_at) values
  ('29000000-0000-0000-0000-000000000001', 20, 3, 0, 'approved', now()),
  ('29000000-0000-0000-0000-000000000002', 20, 3, 0, 'approved', now());
update public.profiles set role = 'company_admin', company_id = '19000000-0000-0000-0000-000000000001'
  where id = '00000000-0000-0000-0000-0000000009a1';
update public.profiles set role = 'venue_manager', company_id = '19000000-0000-0000-0000-000000000001',
  venue_id = '29000000-0000-0000-0000-000000000001'
  where id = '00000000-0000-0000-0000-0000000009a2';
update public.profiles set role = 'driver', company_id = '19000000-0000-0000-0000-000000000001',
  venue_id = '29000000-0000-0000-0000-000000000001', location_id = '39000000-0000-0000-0000-000000000001'
  where id = '00000000-0000-0000-0000-0000000009a3';
insert into public.driver_status (driver_id, state) values ('00000000-0000-0000-0000-0000000009a3', 'available');

-- One car handed over for cash, one waiting, one parked
select tests.login('00000000-0000-0000-0000-0000000009a3');
select ticket_id as done_id from public.check_in_car(p_plate => 'DASH 1') \gset
select ticket_id as waiting_id from public.check_in_car(p_plate => 'DASH 2') \gset
select ticket_id as parked_id from public.check_in_car(p_plate => 'DASH 3') \gset
-- (check-in may stop at checked_in first, once that status exists)
update public.tickets set status = 'parked' where status::text = 'checked_in';
update public.tickets set status = 'requested' where id in (:'done_id', :'waiting_id');
update public.tickets set status = 'accepted' where id = :'done_id';
update public.tickets set status = 'retrieving' where id = :'done_id';
update public.tickets set status = 'ready' where id = :'done_id';
select public.record_cash_payment(:'done_id');
update public.tickets set status = 'completed' where id = :'done_id';
select tests.throws($$select * from public.venue_overview()$$, 'Not allowed', 'Drivers can''t open the overview');
select tests.logout();

-- Overview numbers
select tests.login('00000000-0000-0000-0000-0000000009a1');
select tests.eq((select count(*)::int from public.venue_overview()), 2, 'Overview: company admin sees both own venues and no others');
select tests.eq((select array[parked, waiting, on_the_way, ready, tickets_today, completed_today, drivers_on_shift, drivers_total]
                 from public.venue_overview() where venue_name = 'Dash Hotel'),
                array[1, 1, 0, 0, 3, 1, 1, 1], 'Overview: counts match the cars and drivers at the venue');
select tests.eq((select revenue_today_qar from public.venue_overview() where venue_name = 'Dash Hotel'), 20.00::numeric,
                'Overview: revenue is what guests paid');
select tests.eq((select revenue_today_qar from public.venue_overview() where venue_name = 'Dash Mall'), 0::numeric,
                'Overview: a venue with no cars shows zero');
select tests.eq((select sum(revenue_today_qar) from public.venue_overview()), (select today_qar from public.my_revenue()),
                'Overview: revenue adds up to the company total');
select tests.eq((select longest_wait_since is not null from public.venue_overview() where venue_name = 'Dash Hotel'), true,
                'Overview: shows since when the longest-waiting car is waiting');

-- Company admin manages venues and entrances
insert into public.locations (venue_id, name) values ('29000000-0000-0000-0000-000000000001', 'Ballroom');
select tests.eq((select count(*)::int from public.locations where name = 'Ballroom'), 1, 'Company admin adds an entrance');
update public.venues set address = 'West Bay', opening_hours = 'Daily 10:00 to 02:00' where id = '29000000-0000-0000-0000-000000000001';
select tests.eq((select address from public.venues where id = '29000000-0000-0000-0000-000000000001'), 'West Bay',
                'Company admin saves the venue address and hours');
select tests.throws($$insert into public.locations (venue_id, name) values ('20000000-0000-0000-0000-00000000000b', 'Hack')$$,
                    'row-level security', 'Company admin can''t add an entrance to another company''s venue');
select tests.logout();

-- Venue manager: own venue only, no setup changes
select tests.login('00000000-0000-0000-0000-0000000009a2');
select tests.eq((select string_agg(venue_name, ',') from public.venue_overview()), 'Dash Hotel',
                'Overview: a venue manager sees only their venue');
select tests.throws($$insert into public.locations (venue_id, name) values ('29000000-0000-0000-0000-000000000001', 'Side')$$,
                    'row-level security', 'Venue manager can''t add an entrance');
update public.locations set name = 'Renamed' where id = '39000000-0000-0000-0000-000000000001';
select tests.logout();
select tests.eq((select name from public.locations where id = '39000000-0000-0000-0000-000000000001'), 'Lobby',
                'Venue manager can''t rename an entrance');

-- A closed entrance or venue takes no new cars, but open cars still go back
update public.locations set status = 'suspended' where id = '39000000-0000-0000-0000-000000000001';
select tests.login('00000000-0000-0000-0000-0000000009a3');
select tests.throws($$select * from public.check_in_car(p_plate => 'DASH 4')$$, 'entrance is closed', 'A closed entrance takes no new cars');
update public.tickets set status = 'requested' where id = :'parked_id';
select tests.eq((select status::text from public.tickets where id = :'parked_id'), 'requested', 'A car already there can still be requested');
select tests.logout();
update public.locations set status = 'active' where id = '39000000-0000-0000-0000-000000000001';
update public.venues set status = 'suspended' where id = '29000000-0000-0000-0000-000000000001';
select tests.login('00000000-0000-0000-0000-0000000009a3');
select tests.throws($$select * from public.check_in_car(p_plate => 'DASH 5')$$, 'entrance is closed', 'A closed venue takes no new cars');
select tests.logout();

\warn 'All dashboard checks passed.'
