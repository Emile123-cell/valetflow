-- =====================================================================
-- Checks for the customer care inbox (update 9).
-- Runs after pilot_screens.sql and reuses its data and helpers.
-- =====================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
set client_min_messages = notice;

-- Guest reports a problem on their own trip
select tests.login('00000000-0000-0000-0000-0000000000d1');
select public.report_problem(tests.last_ticket('QA 111'), '  There is a scratch on my door  ') as conv \gset
select tests.eq((select status::text from public.conversations where id = :'conv'), 'waiting_agent',
                'A problem report waits for care');
select tests.eq((select body from public.messages where conversation_id = :'conv'), 'There is a scratch on my door',
                'The message is saved without extra spaces');
select tests.eq(public.report_problem(tests.last_ticket('QA 111'), 'Photo coming'), :'conv'::uuid,
                'A second report on the same trip goes into the same conversation');
select tests.throws($$select public.report_problem(tests.last_ticket('QA 111'), '   ')$$, 'Write a message',
                    'An empty message is refused');
select tests.eq((select last_sender::text from public.my_conversations() where id = :'conv'), 'customer',
                'The guest sees their conversation with the latest message');
select tests.logout();

-- A guest can't report on someone else's trip (QA 222 has no customer)
select tests.last_ticket('QA 222') as other_ticket \gset
select tests.login('00000000-0000-0000-0000-0000000000d1');
select tests.throws($$select public.report_problem('$$ || :'other_ticket' || $$', 'not mine')$$, 'Ticket not found',
                    'A guest can''t report a problem on a trip that isn''t theirs');
select tests.logout();

-- Care replies: status becomes replied
select tests.login('00000000-0000-0000-0000-0000000000c1');
insert into public.messages (conversation_id, sender_type, body) values (:'conv', 'agent', 'Sorry about that, we are checking');
select tests.eq((select status::text from public.conversations where id = :'conv'), 'with_agent',
                'A care reply marks the conversation replied');
select tests.eq((select agent_id from public.conversations where id = :'conv'), '00000000-0000-0000-0000-0000000000c1'::uuid,
                'The replying agent is recorded');
select public.resolve_conversation(:'conv');
select tests.eq((select status::text from public.conversations where id = :'conv'), 'closed', 'Care resolves the conversation');
select tests.logout();

-- A new report on the same trip after resolving opens a new conversation
select tests.login('00000000-0000-0000-0000-0000000000d1');
select tests.eq(public.report_problem(tests.last_ticket('QA 111'), 'Still not fixed') <> :'conv'::uuid, true,
                'After resolving, a new report opens a new conversation');
select tests.throws($$insert into public.messages (conversation_id, sender_type, body) values ('$$ || :'conv' || $$', 'agent', 'fake agent')$$,
                    'row-level security', 'A guest can''t post as care');
select tests.logout();

-- Drivers and company staff can't see guest conversations
select tests.as_driver_a();
select tests.eq((select count(*)::int from public.conversations), 0, 'Drivers can''t read guest conversations');
select tests.eq((select count(*)::int from public.messages), 0, 'Drivers can''t read guest messages');
select tests.throws($$select public.resolve_conversation('$$ || :'conv' || $$')$$, 'Not allowed', 'Drivers can''t resolve conversations');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.eq((select count(*)::int from public.conversations), 0, 'Company admins can''t read guest conversations');
select tests.logout();

\warn 'All support checks passed.'
