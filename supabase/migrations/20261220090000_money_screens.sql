-- =====================================================================
-- ValetFlow: update 8 — data for the money screens
-- 1. company_balances(): what each company is owed (super admin, FR-A5)
-- 2. care_find_tickets(): guest and trip lookup for customer care (FR-C3)
-- 3. my_earnings() and my_recent_trips(): company admin earnings (FR-T4),
--    net share only — never gross or commission (BR-07)
-- =====================================================================

-- 1. Balances per company ------------------------------------------------
create or replace function public.company_balances()
returns table (
  company_id uuid, company_name text, status public.entity_status,
  owed_qar numeric, card_share_qar numeric, cash_commission_qar numeric,
  payouts_qar numeric, last_payout_at timestamptz
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_super_admin() then
    raise exception 'Not allowed';
  end if;
  return query
    select c.id, c.name, c.status,
           private.company_balance(c.id),
           coalesce(sum(le.company_share_qar) filter (where le.entry_type <> 'payout' and le.method = 'card'), 0),
           coalesce(sum(le.commission_qar) filter (where le.entry_type <> 'payout' and le.method = 'cash'), 0),
           coalesce(-sum(le.company_share_qar) filter (where le.entry_type = 'payout'), 0),
           max(le.created_at) filter (where le.entry_type = 'payout')
    from public.companies c
    left join public.ledger_entries le on le.company_id = c.id
    group by c.id, c.name, c.status
    order by c.name;
end $$;

grant execute on function public.company_balances() to authenticated;
revoke execute on function public.company_balances() from anon, public;

-- 2. Customer care lookup --------------------------------------------------
-- Finds trips by ticket code, plate, printed card, or the guest's email or
-- phone. Shows what the guest paid (care sees guest-paid amounts), never
-- the commission.
create or replace function public.care_find_tickets(p_query text)
returns table (
  ticket_id uuid, ticket_code text, plate_number text, car text,
  status public.ticket_status, company_name text, venue_name text,
  customer_email text, customer_phone text,
  created_at timestamptz, ready_at timestamptz, completed_at timestamptz,
  valet_fee_qar numeric, late_fee_qar numeric, late_fee_waived_qar numeric,
  late_fee_waived_at timestamptz,
  payment_id uuid, payment_method public.payment_method,
  payment_status public.payment_status, amount_paid_qar numeric
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  q text := lower(trim(coalesce(p_query, '')));
begin
  if coalesce(private.my_role() in ('super_admin','customer_care'), false) is not true then
    raise exception 'Not allowed';
  end if;
  if length(q) < 3 then
    raise exception 'Type at least 3 characters';
  end if;

  return query
    select t.id, t.ticket_code, t.plate_number,
           nullif(trim(concat_ws(' ', t.car_color, t.car_make, t.car_model)), ''),
           t.status, c.name, v.name,
           cu.email, cu.phone,
           t.created_at, t.ready_at, t.completed_at,
           t.valet_fee_qar, t.late_fee_qar, t.late_fee_waived_qar, t.late_fee_waived_at,
           p.id, p.method, p.status, p.amount_total_qar
    from public.tickets t
    join public.companies c on c.id = t.company_id
    join public.venues v on v.id = t.venue_id
    left join public.customers cu on cu.id = t.customer_id
    left join lateral (
      select * from public.payments p2
      where p2.ticket_id = t.id and p2.status in ('paid','refunded')
      order by p2.created_at desc limit 1
    ) p on true
    where lower(t.ticket_code) = q
       or lower(replace(t.plate_number, ' ', '')) like '%' || replace(q, ' ', '') || '%'
       or lower(coalesce(t.card_code, '')) = q
       or lower(coalesce(cu.email, '')) = q
       or replace(coalesce(cu.phone, ''), ' ', '') like '%' || replace(q, ' ', '') || '%'
    order by t.created_at desc
    limit 25;
end $$;

grant execute on function public.care_find_tickets(text) to authenticated;
revoke execute on function public.care_find_tickets(text) from anon, public;

-- 3. Company earnings (net share only) -------------------------------------
create or replace function private.require_company_admin() returns uuid
language plpgsql stable security definer set search_path = ''
as $$
begin
  if private.my_role() is distinct from 'company_admin' or private.my_company() is null then
    raise exception 'Not allowed';
  end if;
  return private.my_company();
end $$;

create or replace function public.my_earnings()
returns table (owed_qar numeric, today_qar numeric, last_7_days_qar numeric, payouts_received_qar numeric)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_company uuid := private.require_company_admin();
  -- Start of today in Qatar (UTC+3)
  v_today timestamptz := date_trunc('day', now() at time zone 'Asia/Qatar') at time zone 'Asia/Qatar';
begin
  return query
    select private.company_balance(v_company),
           coalesce(sum(le.company_share_qar) filter (where le.entry_type <> 'payout' and le.created_at >= v_today), 0),
           coalesce(sum(le.company_share_qar) filter (where le.entry_type <> 'payout' and le.created_at >= v_today - interval '6 days'), 0),
           coalesce(-sum(le.company_share_qar) filter (where le.entry_type = 'payout'), 0)
    from public.ledger_entries le
    where le.company_id = v_company;
end $$;

grant execute on function public.my_earnings() to authenticated;
revoke execute on function public.my_earnings() from anon, public;

create or replace function public.my_recent_trips(p_limit integer default 50)
returns table (
  ticket_id uuid, ticket_code text, plate_number text, venue_name text,
  method public.payment_method, completed_at timestamptz,
  net_share_qar numeric, refunded boolean
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_company uuid := private.require_company_admin();
begin
  return query
    select t.id, t.ticket_code, t.plate_number, v.name,
           min(le.method::text)::public.payment_method,
           t.completed_at,
           sum(le.company_share_qar),
           bool_or(le.entry_type = 'refund')
    from public.ledger_entries le
    join public.tickets t on t.id = le.ticket_id
    join public.venues v on v.id = t.venue_id
    where le.company_id = v_company and le.entry_type <> 'payout'
    group by t.id, t.ticket_code, t.plate_number, v.name, t.completed_at
    order by t.completed_at desc nulls last
    limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;

grant execute on function public.my_recent_trips(integer) to authenticated;
revoke execute on function public.my_recent_trips(integer) from anon, public;
