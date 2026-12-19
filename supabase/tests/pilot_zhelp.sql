-- =====================================================================
-- Checks for the guest assistant's help search (update 10).
-- Runs after the other test files and reuses their helpers.
-- =====================================================================
\set ON_ERROR_STOP 1
\set QUIET 1
set client_min_messages = notice;

select tests.login('00000000-0000-0000-0000-0000000000d1');
select tests.eq((select title from public.search_help('what is the late fee?') limit 1), 'What is the late fee?',
                'Help search finds the late fee article first');
select tests.eq((select title from public.search_help('how do I pay', 'en') limit 1), 'How do I pay?',
                'Help search finds the payment article');
select tests.eq((select title from public.search_help('رسوم التأخير', 'ar') limit 1), 'ما هي رسوم التأخير؟',
                'Help search works in Arabic and answers in Arabic');
select tests.eq((select count(*)::int from public.search_help('?? !')), 0, 'A question with no words finds nothing');
select tests.logout();

-- A hidden article is never shown
update public.kb_articles set is_active = false where title_en = 'How do I pay?';
select tests.login('00000000-0000-0000-0000-0000000000d1');
select tests.eq((select count(*)::int from public.search_help('how do I pay') where title = 'How do I pay?'), 0,
                'A hidden help article is not shown to guests');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000d1');
update public.kb_articles set body_en = 'hacked';
select tests.logout();
select tests.eq((select count(*)::int from public.kb_articles where body_en = 'hacked'), 0, 'Guests can''t edit help articles');

\warn 'All help checks passed.'
