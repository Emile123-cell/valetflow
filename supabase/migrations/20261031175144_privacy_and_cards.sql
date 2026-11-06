-- =====================================================================
-- ValetFlow: update 2
-- 1. Car make / model / colour on tickets
-- 2. Customers can sign in with email (phone optional)
-- 3. Privacy: venue staff and drivers can no longer read customer
--    contact details (only the customer, customer care, super admin)
-- 4. Private QR code per customer (driver scans it, sees no personal data)
-- 5. Printed ticket cards with a QR for customers without the app
-- =====================================================================

-- 1. Car details --------------------------------------------------------
alter table public.tickets
  add column car_make text,
  add column car_model text,
  add column car_color text,
  add column card_code text;

-- 2. Email sign-in ------------------------------------------------------
alter table public.customers
  alter column phone drop not null,
  add column email text unique,
  add constraint customers_phone_or_email check (phone is not null or email is not null);

-- 4. Private QR token per customer -------------------------------------
alter table public.customers
  add column qr_token text not null unique default replace(gen_random_uuid()::text,'-','');

-- 5. Printed ticket cards ----------------------------------------------
-- Cards are printed in advance for a venue and reused. A card can be on
-- only one open ticket at a time.
create table public.ticket_cards (
  code text primary key default upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),
  venue_id uuid not null references public.venues(id) on delete cascade,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.tickets
  add constraint tickets_card_fk foreign key (card_code) references public.ticket_cards(code);
create unique index tickets_one_open_ticket_per_card on public.tickets (card_code)
  where card_code is not null and status not in ('completed','cancelled');

alter table public.ticket_cards enable row level security;
create policy "read cards in scope" on public.ticket_cards
  for select to authenticated using (
    private.is_super_admin() or private.can_manage_venue(venue_id) or venue_id = private.my_venue()
  );
create policy "managers create cards" on public.ticket_cards
  for insert to authenticated with check (private.can_manage_venue(venue_id));
create policy "managers update cards" on public.ticket_cards
  for update to authenticated using (private.can_manage_venue(venue_id)) with check (private.can_manage_venue(venue_id));

-- A card used on a ticket must belong to the ticket's venue
create or replace function private.check_ticket_card() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.card_code is not null and not exists (
    select 1 from public.ticket_cards c
    where c.code = new.card_code and c.venue_id = new.venue_id and c.is_active
  ) then
    raise exception 'This ticket card does not belong to this venue';
  end if;
  return new;
end $$;

create trigger check_ticket_card
before insert or update of card_code on public.tickets
for each row execute function private.check_ticket_card();
-- (runs after tickets_before_insert has filled venue_id: triggers fire in name order)
alter trigger check_ticket_card on public.tickets rename to zz_check_ticket_card;

-- 3. Privacy: tighten who can read and create customers ----------------
drop policy "read customers in scope" on public.customers;
create policy "read customers (owner, care, admin)" on public.customers
  for select to authenticated using (
    user_id = auth.uid() or private.my_role() in ('super_admin','customer_care')
  );

drop policy "add customers" on public.customers;
create policy "customer creates own record" on public.customers
  for insert to authenticated with check (user_id = auth.uid() or private.is_super_admin());

-- Staff link a ticket to a customer by scanning the customer's QR.
-- Returns only the internal id, never name, phone or email.
create or replace function public.find_customer_by_qr(p_token text) returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  if coalesce(private.my_role() in ('super_admin','company_admin','venue_manager','driver'), false) is not true then
    raise exception 'Not allowed';
  end if;
  select id into v_id from public.customers where qr_token = p_token;
  return v_id;
end $$;

-- Public web ticket (no app, no login): look up the open ticket on a card.
-- Returns car and venue details only, nothing about the customer.
create or replace function public.ticket_by_card(p_code text)
returns table (
  ticket_code text, plate_number text, car_make text, car_model text, car_color text,
  status public.ticket_status, venue_name text, venue_name_ar text,
  location_name text, location_name_ar text,
  valet_fee_qar numeric, grace_minutes integer, late_fee_qar numeric,
  late_fee_applied_qar numeric, ready_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select t.ticket_code, t.plate_number, t.car_make, t.car_model, t.car_color,
         t.status, v.name, v.name_ar, l.name, l.name_ar,
         t.valet_fee_qar, t.grace_minutes, t.late_fee_qar,
         t.late_fee_applied_qar, t.ready_at
  from public.tickets t
  join public.venues v on v.id = t.venue_id
  join public.locations l on l.id = t.location_id
  where t.card_code = upper(p_code)
    and t.status not in ('completed','cancelled')
  limit 1
$$;

-- Public web ticket: request the car (only from Parked)
create or replace function public.request_car_by_card(p_code text)
returns public.ticket_status
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_status public.ticket_status;
begin
  select id, status into v_id, v_status from public.tickets
  where card_code = upper(p_code) and status not in ('completed','cancelled')
  limit 1;
  if v_id is null then
    raise exception 'No open ticket on this card';
  end if;
  if v_status = 'parked' then
    update public.tickets set status = 'requested' where id = v_id;
    return 'requested';
  end if;
  return v_status;
end $$;

grant execute on function public.ticket_by_card(text) to anon, authenticated;
grant execute on function public.request_car_by_card(text) to anon, authenticated;
grant execute on function public.find_customer_by_qr(text) to authenticated;
revoke execute on function public.find_customer_by_qr(text) from anon, public;
