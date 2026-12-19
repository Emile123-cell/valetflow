-- =====================================================================
-- ValetFlow: update 10 — help articles for the guest assistant (BR-12)
-- 1. search_help(): finds the best help articles for a guest's question,
--    in English or Arabic
-- 2. A first set of help articles (the super admin edits them in the
--    dashboard under Chatbot knowledge base)
-- =====================================================================

create or replace function public.search_help(p_query text, p_lang text default 'en')
returns table (id uuid, title text, body text)
language plpgsql stable set search_path = ''
as $$
declare
  v_words text;
  v_query tsquery;
begin
  -- Words of 3 or more letters or digits, joined with OR
  select string_agg(distinct lower(m[1]), ' | ')
    into v_words
  from regexp_matches(coalesce(p_query, ''), '([[:alnum:]]{3,})', 'g') as m;

  if v_words is null then
    return;
  end if;
  v_query := to_tsquery('simple', v_words);

  -- Runs as the caller, so the rule "anyone reads active articles" applies
  return query
    select a.id,
           case when p_lang = 'ar' and a.title_ar is not null then a.title_ar else a.title_en end,
           case when p_lang = 'ar' and a.body_ar is not null then a.body_ar else a.body_en end
    from public.kb_articles a
    where a.is_active
      and to_tsvector('simple', concat_ws(' ', a.title_en, a.body_en, a.title_ar, a.body_ar)) @@ v_query
    order by ts_rank(to_tsvector('simple', concat_ws(' ', a.title_en, a.title_ar)), v_query) * 2
           + ts_rank(to_tsvector('simple', concat_ws(' ', a.title_en, a.body_en, a.title_ar, a.body_ar)), v_query) desc
    limit 3;
end $$;

grant execute on function public.search_help(text, text) to anon, authenticated;

-- First help articles (only added when the table is empty)
insert into public.kb_articles (title_en, title_ar, body_en, body_ar)
select * from (values
  ('How do I get my car back?',
   'كيف أستعيد سيارتي؟',
   'Open the app and press "Bring my car" on your ticket about 10 minutes before you leave. You will see when a driver accepts, when your car is on the way, and when it is ready at the pickup point.',
   'افتح التطبيق واضغط "أحضر سيارتي" في تذكرتك قبل مغادرتك بحوالي 10 دقائق. سترى متى يقبل السائق الطلب، ومتى تكون سيارتك في الطريق، ومتى تصبح جاهزة عند نقطة الاستلام.'),
  ('How much does valet cost?',
   'كم تكلفة خدمة صف السيارات؟',
   'The valet fee is set by each venue and shown on your ticket when your car is parked. You pay when you collect your car.',
   'تحدد كل منشأة رسوم الخدمة، وتظهر في تذكرتك عند ركن سيارتك. تدفع عند استلام سيارتك.'),
  ('What is the late fee?',
   'ما هي رسوم التأخير؟',
   'When your car is ready you have a few minutes of free waiting, shown on your ticket. If you collect it after that, a late fee applies. Your ticket shows the time left and the amount.',
   'عندما تصبح سيارتك جاهزة لديك بضع دقائق انتظار مجاني تظهر في تذكرتك. إذا استلمتها بعد ذلك تُطبق رسوم تأخير. تعرض تذكرتك الوقت المتبقي والمبلغ.'),
  ('How do I pay?',
   'كيف أدفع؟',
   'For now you pay the driver in cash when you collect your car. Card payment in the app is coming soon.',
   'حاليًا تدفع نقدًا للسائق عند استلام سيارتك. الدفع بالبطاقة في التطبيق قريبًا.'),
  ('I lost my ticket card or my phone is off',
   'فقدت بطاقة التذكرة أو هاتفي مغلق',
   'Go to the valet desk with your plate number. The team can find your car by the plate.',
   'توجه إلى مكتب خدمة صف السيارات مع رقم لوحة سيارتك. يمكن للفريق العثور على سيارتك برقم اللوحة.'),
  ('What is my QR code for?',
   'ما فائدة رمز QR الخاص بي؟',
   'Show your personal QR code to the valet when you hand over your car. The driver scans it and the ticket appears in your app. Your name and number are never shown to the valet.',
   'اعرض رمز QR الخاص بك على الموظف عند تسليم سيارتك. يمسحه السائق فتظهر التذكرة في تطبيقك. لا يظهر اسمك أو رقمك للموظف.'),
  ('There is damage to my car or something is missing',
   'يوجد ضرر في سيارتي أو شيء مفقود',
   'Tell us right away using "Report a problem" in the Help tab and choose the visit. Our care team will reply in the app.',
   'أخبرنا فورًا من خلال "الإبلاغ عن مشكلة" في تبويب المساعدة واختر الزيارة. سيرد فريق خدمة العملاء في التطبيق.')
) as v(title_en, title_ar, body_en, body_ar)
where not exists (select 1 from public.kb_articles);
