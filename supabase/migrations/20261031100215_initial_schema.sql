-- =====================================================================
-- ValetFlow: initial database schema
-- Structure: Company (tenant) -> Venues -> Locations
-- Security: every table uses Row Level Security (RLS) so each user
-- only sees what their role allows. Commission data is super-admin only.
-- =====================================================================

create schema if not exists private;

-- ---------------------------------------------------------------------
-- 1. Value lists
-- ---------------------------------------------------------------------
create type public.user_role as enum ('super_admin','company_admin','venue_manager','driver','customer_care','customer');
create type public.entity_status as enum ('active','suspended');
create type public.app_language as enum ('en','ar');
create type public.driver_state as enum ('off_shift','available','busy');
create type public.price_status as enum ('pending','approved','rejected');
create type public.ticket_status as enum ('parked','requested','accepted','retrieving','ready','completed','cancelled');
create type public.payment_method as enum ('card','cash');
create type public.payment_status as enum ('pending','paid','failed','refunded');
create type public.settlement_status as enum ('draft','issued','paid');
create type public.invoice_status as enum ('draft','issued','paid','void');
create type public.conversation_status as enum ('bot','waiting_agent','with_agent','closed');
create type public.sender_type as enum ('bot','customer','agent');

-- ---------------------------------------------------------------------
-- 2. Tenants: companies, venues, locations
-- ---------------------------------------------------------------------
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_ar text,
  status public.entity_status not null default 'active',
  contact_email text,
  contact_phone text,
  created_at timestamptz not null default now()
);

-- Super admin only: commission and subscription
create table public.company_terms (
  company_id uuid primary key references public.companies(id) on delete cascade,
  commission_pct numeric(5,2) not null check (commission_pct between 0 and 100),
  subscription_fee_qar numeric(10,2) not null default 0 check (subscription_fee_qar >= 0),
  updated_at timestamptz not null default now()
);

create table public.venues (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  name_ar text,
  status public.entity_status not null default 'active',
  created_at timestamptz not null default now()
);

create table public.locations (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.venues(id) on delete cascade,
  name text not null,
  name_ar text,
  status public.entity_status not null default 'active',
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 3. People
-- ---------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role public.user_role not null default 'customer',
  full_name text,
  phone text,
  language public.app_language not null default 'en',
  company_id uuid references public.companies(id),
  venue_id uuid references public.venues(id),
  location_id uuid references public.locations(id),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Car owners, by mobile number (with or without the app)
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique,
  full_name text,
  user_id uuid unique references auth.users(id) on delete set null,
  language public.app_language not null default 'en',
  created_at timestamptz not null default now()
);

-- Each driver's availability (their location is on their profile)
create table public.driver_status (
  driver_id uuid primary key references public.profiles(id) on delete cascade,
  state public.driver_state not null default 'off_shift',
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 4. Pricing (per venue, optional override per location)
-- ---------------------------------------------------------------------
create table public.price_plans (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.venues(id) on delete cascade,
  location_id uuid references public.locations(id) on delete cascade,
  valet_fee_qar numeric(10,2) not null check (valet_fee_qar >= 0),
  grace_minutes integer not null check (grace_minutes >= 0),
  late_fee_qar numeric(10,2) not null default 0 check (late_fee_qar >= 0),
  status public.price_status not null default 'pending',
  proposed_by uuid references public.profiles(id) default auth.uid(),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 5. Tickets
-- ---------------------------------------------------------------------
create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_code text not null unique default upper(substr(replace(gen_random_uuid()::text,'-',''),1,8)),
  public_token text not null unique default replace(gen_random_uuid()::text,'-',''),
  company_id uuid not null references public.companies(id),
  venue_id uuid not null references public.venues(id),
  location_id uuid not null references public.locations(id),
  customer_id uuid references public.customers(id),
  plate_number text not null,
  car_photo_path text,
  key_number text,
  parking_spot text,
  status public.ticket_status not null default 'parked',
  price_plan_id uuid not null references public.price_plans(id),
  valet_fee_qar numeric(10,2) not null,
  grace_minutes integer not null,
  late_fee_qar numeric(10,2) not null,
  late_fee_applied_qar numeric(10,2) not null default 0,
  checked_in_by uuid references public.profiles(id),
  assigned_driver_id uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  requested_at timestamptz,
  accepted_at timestamptz,
  ready_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text
);

create table public.ticket_events (
  id bigint generated always as identity primary key,
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  from_status public.ticket_status,
  to_status public.ticket_status not null,
  actor_id uuid,
  note text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 6. Money
-- ---------------------------------------------------------------------
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  company_id uuid not null references public.companies(id),
  method public.payment_method not null,
  status public.payment_status not null default 'pending',
  amount_total_qar numeric(10,2) not null check (amount_total_qar >= 0),
  company_share_qar numeric(10,2),
  gateway_ref text,
  collected_by uuid references public.profiles(id) default auth.uid(),
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

-- Super admin only: platform commission per payment
create table public.platform_earnings (
  payment_id uuid primary key references public.payments(id) on delete cascade,
  company_id uuid not null references public.companies(id),
  commission_pct numeric(5,2) not null,
  commission_qar numeric(10,2) not null,
  created_at timestamptz not null default now()
);

create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  period_start date not null,
  period_end date not null,
  cash_commission_owed_qar numeric(12,2) not null default 0,
  card_payout_due_qar numeric(12,2) not null default 0,
  status public.settlement_status not null default 'draft',
  created_at timestamptz not null default now()
);

create table public.subscription_invoices (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  period_month date not null,
  amount_qar numeric(10,2) not null check (amount_qar >= 0),
  status public.invoice_status not null default 'draft',
  due_date date,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  unique (company_id, period_month)
);

-- ---------------------------------------------------------------------
-- 7. Support: chatbot knowledge base and chats
-- ---------------------------------------------------------------------
create table public.kb_articles (
  id uuid primary key default gen_random_uuid(),
  title_en text not null,
  title_ar text,
  body_en text not null,
  body_ar text,
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  ticket_id uuid references public.tickets(id) on delete set null,
  status public.conversation_status not null default 'bot',
  agent_id uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  closed_at timestamptz
);

create table public.messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_type public.sender_type not null,
  sender_id uuid default auth.uid(),
  body text not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 8. Push notification tokens
-- ---------------------------------------------------------------------
create table public.device_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  token text not null unique,
  platform text not null check (platform in ('ios','android','web')),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 9. Indexes (speed)
-- ---------------------------------------------------------------------
create index on public.venues (company_id);
create index on public.locations (venue_id);
create index on public.profiles (company_id);
create index on public.profiles (venue_id);
create index on public.profiles (location_id);
create index on public.price_plans (venue_id, status);
create index on public.tickets (location_id, status, requested_at);
create index on public.tickets (venue_id, created_at);
create index on public.tickets (company_id, created_at);
create index on public.tickets (customer_id);
create index on public.ticket_events (ticket_id);
create index on public.payments (ticket_id);
create index on public.payments (company_id, paid_at);
create index on public.conversations (customer_id);
create index on public.messages (conversation_id, created_at);

-- ---------------------------------------------------------------------
-- 10. Helper functions (who is the current user?)
-- ---------------------------------------------------------------------
create or replace function private.my_role() returns public.user_role
language sql stable security definer set search_path = ''
as $$ select role from public.profiles where id = auth.uid() and is_active $$;

create or replace function private.my_company() returns uuid
language sql stable security definer set search_path = ''
as $$ select company_id from public.profiles where id = auth.uid() and is_active $$;

create or replace function private.my_venue() returns uuid
language sql stable security definer set search_path = ''
as $$ select venue_id from public.profiles where id = auth.uid() and is_active $$;

create or replace function private.my_location() returns uuid
language sql stable security definer set search_path = ''
as $$ select location_id from public.profiles where id = auth.uid() and is_active $$;

create or replace function private.my_customer() returns uuid
language sql stable security definer set search_path = ''
as $$ select id from public.customers where user_id = auth.uid() $$;

create or replace function private.is_super_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce(private.my_role() = 'super_admin', false) $$;

-- Can the current user manage (edit) this venue?
create or replace function private.can_manage_venue(v uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(case private.my_role()
    when 'super_admin' then true
    when 'company_admin' then exists (select 1 from public.venues where id = v and company_id = private.my_company())
    when 'venue_manager' then v = private.my_venue()
    else false end, false)
$$;

-- Can the current user see operational data at this company/venue/location?
create or replace function private.can_see_scope(c uuid, v uuid, l uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(case private.my_role()
    when 'super_admin' then true
    when 'customer_care' then true
    when 'company_admin' then c = private.my_company()
    when 'venue_manager' then v = private.my_venue()
    when 'driver' then l = private.my_location()
    else false end, false)
$$;

-- ---------------------------------------------------------------------
-- 11. Automatic behaviour (triggers)
-- ---------------------------------------------------------------------

-- New sign-up -> profile row (role: customer)
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, phone)
  values (new.id, new.raw_user_meta_data->>'full_name', coalesce(new.phone, new.raw_user_meta_data->>'phone'));
  return new;
end $$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function private.handle_new_user();

-- Only the super admin (or the server) can change roles and assignments
create or replace function private.guard_profile_update() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if (new.id, new.role, new.company_id, new.venue_id, new.location_id, new.is_active)
     is distinct from (old.id, old.role, old.company_id, old.venue_id, old.location_id, old.is_active)
     and not (current_user in ('postgres','service_role','supabase_admin') or private.is_super_admin()) then
    raise exception 'Only the platform admin can change roles or assignments';
  end if;
  return new;
end $$;

create trigger guard_profile_update
before update on public.profiles
for each row execute function private.guard_profile_update();

-- Price review stamps who approved/rejected and when
create or replace function private.price_plan_review() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    new.reviewed_by := auth.uid();
    new.reviewed_at := now();
  end if;
  return new;
end $$;

create trigger price_plan_review
before update on public.price_plans
for each row execute function private.price_plan_review();

-- New ticket: fill venue/company from location and lock the approved price
create or replace function private.tickets_before_insert() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_venue uuid;
  v_company uuid;
  plan public.price_plans%rowtype;
begin
  select l.venue_id, v.company_id into v_venue, v_company
  from public.locations l join public.venues v on v.id = l.venue_id
  where l.id = new.location_id;
  if v_venue is null then
    raise exception 'Unknown location';
  end if;
  new.venue_id := v_venue;
  new.company_id := v_company;

  select * into plan from public.price_plans p
  where p.status = 'approved'
    and p.venue_id = v_venue
    and (p.location_id = new.location_id or p.location_id is null)
  order by (p.location_id is not null) desc, p.reviewed_at desc
  limit 1;
  if plan.id is null then
    raise exception 'No approved price for this location yet';
  end if;

  new.price_plan_id := plan.id;
  new.valet_fee_qar := plan.valet_fee_qar;
  new.grace_minutes := plan.grace_minutes;
  new.late_fee_qar := plan.late_fee_qar;
  new.status := 'parked';
  new.checked_in_by := coalesce(new.checked_in_by, auth.uid());
  return new;
end $$;

create trigger tickets_before_insert
before insert on public.tickets
for each row execute function private.tickets_before_insert();

-- Ticket update: lock fixed fields, allow only valid status changes, stamp times
create or replace function private.tickets_before_update() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.company_id := old.company_id;
  new.venue_id := old.venue_id;
  new.location_id := old.location_id;
  new.price_plan_id := old.price_plan_id;
  new.valet_fee_qar := old.valet_fee_qar;
  new.grace_minutes := old.grace_minutes;
  new.late_fee_qar := old.late_fee_qar;
  new.ticket_code := old.ticket_code;
  new.public_token := old.public_token;

  if new.status is distinct from old.status then
    if (old.status::text || '>' || new.status::text) not in (
      'parked>requested','requested>accepted','accepted>retrieving','accepted>requested',
      'retrieving>ready','ready>completed',
      'parked>cancelled','requested>cancelled','accepted>cancelled','retrieving>cancelled','ready>cancelled'
    ) then
      raise exception 'Invalid status change from % to %', old.status, new.status;
    end if;

    case new.status
      when 'requested' then new.requested_at := now(); new.assigned_driver_id := null;
      when 'accepted' then new.accepted_at := now(); new.assigned_driver_id := coalesce(new.assigned_driver_id, auth.uid());
      when 'ready' then new.ready_at := now();
      when 'completed' then new.completed_at := now();
      when 'cancelled' then new.cancelled_at := now();
      else null;
    end case;
  end if;
  return new;
end $$;

create trigger tickets_before_update
before update on public.tickets
for each row execute function private.tickets_before_update();

-- Every status change is recorded in ticket_events
create or replace function private.log_ticket_event() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.ticket_events (ticket_id, from_status, to_status, actor_id)
    values (new.id, null, new.status, auth.uid());
  elsif new.status is distinct from old.status then
    insert into public.ticket_events (ticket_id, from_status, to_status, actor_id, note)
    values (new.id, old.status, new.status, auth.uid(),
            case when new.status = 'cancelled' then new.cancel_reason end);
  end if;
  return null;
end $$;

create trigger log_ticket_event
after insert or update on public.tickets
for each row execute function private.log_ticket_event();

-- Payments: company share is calculated by the database (commission stays hidden)
create or replace function private.payments_before_write() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  pct numeric(5,2);
begin
  select t.company_id into new.company_id from public.tickets t where t.id = new.ticket_id;
  if new.status = 'paid' then
    select ct.commission_pct into pct from public.company_terms ct where ct.company_id = new.company_id;
    pct := coalesce(pct, 0);
    new.company_share_qar := new.amount_total_qar - round(new.amount_total_qar * pct / 100, 2);
    new.paid_at := coalesce(new.paid_at, now());
  else
    new.company_share_qar := null;
  end if;
  return new;
end $$;

create trigger payments_before_write
before insert or update on public.payments
for each row execute function private.payments_before_write();

create or replace function private.payments_after_write() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  pct numeric(5,2);
begin
  if new.status = 'paid' then
    select ct.commission_pct into pct from public.company_terms ct where ct.company_id = new.company_id;
    pct := coalesce(pct, 0);
    insert into public.platform_earnings (payment_id, company_id, commission_pct, commission_qar)
    values (new.id, new.company_id, pct, new.amount_total_qar - new.company_share_qar)
    on conflict (payment_id) do update
      set commission_pct = excluded.commission_pct, commission_qar = excluded.commission_qar;
  else
    delete from public.platform_earnings where payment_id = new.id;
  end if;
  return null;
end $$;

create trigger payments_after_write
after insert or update on public.payments
for each row execute function private.payments_after_write();

-- ---------------------------------------------------------------------
-- 12. Permissions for helper functions
-- ---------------------------------------------------------------------
grant usage on schema private to authenticated, anon;
grant execute on all functions in schema private to authenticated, anon;

-- ---------------------------------------------------------------------
-- 13. Row Level Security: who can see and change what
-- ---------------------------------------------------------------------
alter table public.companies enable row level security;
alter table public.company_terms enable row level security;
alter table public.venues enable row level security;
alter table public.locations enable row level security;
alter table public.profiles enable row level security;
alter table public.customers enable row level security;
alter table public.driver_status enable row level security;
alter table public.price_plans enable row level security;
alter table public.tickets enable row level security;
alter table public.ticket_events enable row level security;
alter table public.payments enable row level security;
alter table public.platform_earnings enable row level security;
alter table public.settlements enable row level security;
alter table public.subscription_invoices enable row level security;
alter table public.kb_articles enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.device_tokens enable row level security;

-- Companies
create policy "super admin manages companies" on public.companies
  for all to authenticated using (private.is_super_admin()) with check (private.is_super_admin());
create policy "staff read own company" on public.companies
  for select to authenticated using (id = private.my_company());

-- Company terms (commission): super admin only
create policy "super admin only" on public.company_terms
  for all to authenticated using (private.is_super_admin()) with check (private.is_super_admin());

-- Venues
create policy "super admin manages venues" on public.venues
  for all to authenticated using (private.is_super_admin()) with check (private.is_super_admin());
create policy "staff read venues in scope" on public.venues
  for select to authenticated using (
    (private.my_role() = 'company_admin' and company_id = private.my_company())
    or id = private.my_venue()
  );
create policy "company admin adds venues" on public.venues
  for insert to authenticated with check (private.my_role() = 'company_admin' and company_id = private.my_company());
create policy "company admin edits venues" on public.venues
  for update to authenticated
  using (private.my_role() = 'company_admin' and company_id = private.my_company())
  with check (private.my_role() = 'company_admin' and company_id = private.my_company());

-- Locations
create policy "read locations in scope" on public.locations
  for select to authenticated using (
    exists (select 1 from public.venues v where v.id = venue_id) or id = private.my_location()
  );
create policy "managers add locations" on public.locations
  for insert to authenticated with check (private.can_manage_venue(venue_id));
create policy "managers edit locations" on public.locations
  for update to authenticated using (private.can_manage_venue(venue_id)) with check (private.can_manage_venue(venue_id));

-- Profiles
create policy "read profiles in scope" on public.profiles
  for select to authenticated using (
    id = auth.uid()
    or private.is_super_admin()
    or (private.my_role() = 'company_admin' and company_id = private.my_company())
    or (private.my_role() = 'venue_manager' and venue_id = private.my_venue())
  );
create policy "edit own profile" on public.profiles
  for update to authenticated
  using (id = auth.uid() or private.is_super_admin())
  with check (id = auth.uid() or private.is_super_admin());

-- Customers
create policy "read customers in scope" on public.customers
  for select to authenticated using (
    user_id = auth.uid()
    or private.my_role() in ('super_admin','customer_care')
    or exists (select 1 from public.tickets t where t.customer_id = customers.id)
  );
create policy "add customers" on public.customers
  for insert to authenticated with check (
    user_id = auth.uid()
    or (user_id is null and private.my_role() in ('super_admin','company_admin','venue_manager','driver'))
  );
create policy "edit own customer record" on public.customers
  for update to authenticated
  using (user_id = auth.uid() or private.is_super_admin())
  with check (user_id = auth.uid() or private.is_super_admin());

-- Driver status
create policy "read driver status in scope" on public.driver_status
  for select to authenticated using (
    driver_id = auth.uid() or exists (select 1 from public.profiles p where p.id = driver_id)
  );
create policy "set driver status" on public.driver_status
  for insert to authenticated with check (
    (driver_id = auth.uid() and private.my_role() = 'driver')
    or exists (select 1 from public.profiles p where p.id = driver_id and p.role = 'driver' and private.can_manage_venue(p.venue_id))
  );
create policy "update driver status" on public.driver_status
  for update to authenticated
  using (
    (driver_id = auth.uid() and private.my_role() = 'driver')
    or exists (select 1 from public.profiles p where p.id = driver_id and p.role = 'driver' and private.can_manage_venue(p.venue_id))
  )
  with check (
    (driver_id = auth.uid() and private.my_role() = 'driver')
    or exists (select 1 from public.profiles p where p.id = driver_id and p.role = 'driver' and private.can_manage_venue(p.venue_id))
  );

-- Price plans: venues propose (pending), super admin approves
create policy "read prices in scope" on public.price_plans
  for select to authenticated using (exists (select 1 from public.venues v where v.id = venue_id));
create policy "propose prices" on public.price_plans
  for insert to authenticated with check (
    (private.is_super_admin() or (private.can_manage_venue(venue_id) and status = 'pending'))
    and (location_id is null or exists (
      select 1 from public.locations l where l.id = location_id and l.venue_id = price_plans.venue_id))
  );
create policy "super admin reviews prices" on public.price_plans
  for update to authenticated using (private.is_super_admin()) with check (private.is_super_admin());

-- Tickets
create policy "read tickets in scope" on public.tickets
  for select to authenticated using (
    private.can_see_scope(company_id, venue_id, location_id)
    or (customer_id is not null and customer_id = private.my_customer())
  );
create policy "staff create tickets" on public.tickets
  for insert to authenticated with check (
    private.my_role() in ('super_admin','company_admin','venue_manager','driver')
    and private.can_see_scope(company_id, venue_id, location_id)
  );
create policy "staff update tickets" on public.tickets
  for update to authenticated
  using (
    private.my_role() in ('super_admin','company_admin','venue_manager','driver')
    and private.can_see_scope(company_id, venue_id, location_id)
  )
  with check (
    private.my_role() in ('super_admin','company_admin','venue_manager','driver')
    and private.can_see_scope(company_id, venue_id, location_id)
  );

-- Ticket history (written only by the database)
create policy "read ticket history in scope" on public.ticket_events
  for select to authenticated using (exists (select 1 from public.tickets t where t.id = ticket_id));

-- Payments
create policy "read payments in scope" on public.payments
  for select to authenticated using (exists (select 1 from public.tickets t where t.id = ticket_id));
create policy "staff record payments" on public.payments
  for insert to authenticated with check (
    private.my_role() in ('super_admin','company_admin','venue_manager','driver')
    and exists (select 1 from public.tickets t where t.id = ticket_id)
  );
create policy "staff update payments" on public.payments
  for update to authenticated
  using (
    private.my_role() in ('super_admin','company_admin','venue_manager','driver')
    and exists (select 1 from public.tickets t where t.id = ticket_id)
  )
  with check (
    private.my_role() in ('super_admin','company_admin','venue_manager','driver')
    and exists (select 1 from public.tickets t where t.id = ticket_id)
  );

-- Platform earnings: super admin only
create policy "super admin only" on public.platform_earnings
  for all to authenticated using (private.is_super_admin()) with check (private.is_super_admin());

-- Settlements and subscription invoices
create policy "super admin manages settlements" on public.settlements
  for all to authenticated using (private.is_super_admin()) with check (private.is_super_admin());
create policy "company admin reads own settlements" on public.settlements
  for select to authenticated using (private.my_role() = 'company_admin' and company_id = private.my_company());

create policy "super admin manages invoices" on public.subscription_invoices
  for all to authenticated using (private.is_super_admin()) with check (private.is_super_admin());
create policy "company admin reads own invoices" on public.subscription_invoices
  for select to authenticated using (private.my_role() = 'company_admin' and company_id = private.my_company());

-- Knowledge base
create policy "anyone reads active articles" on public.kb_articles
  for select to anon, authenticated using (is_active or private.is_super_admin());
create policy "super admin manages articles" on public.kb_articles
  for all to authenticated using (private.is_super_admin()) with check (private.is_super_admin());

-- Support chats
create policy "read conversations" on public.conversations
  for select to authenticated using (
    private.my_role() in ('super_admin','customer_care') or customer_id = private.my_customer()
  );
create policy "customer starts conversation" on public.conversations
  for insert to authenticated with check (customer_id = private.my_customer());
create policy "agents update conversations" on public.conversations
  for update to authenticated
  using (private.my_role() in ('super_admin','customer_care'))
  with check (private.my_role() in ('super_admin','customer_care'));

create policy "read messages" on public.messages
  for select to authenticated using (exists (select 1 from public.conversations c where c.id = conversation_id));
create policy "send messages" on public.messages
  for insert to authenticated with check (
    (sender_type = 'customer' and exists (
      select 1 from public.conversations c where c.id = conversation_id and c.customer_id = private.my_customer()))
    or (sender_type = 'agent' and private.my_role() in ('super_admin','customer_care'))
  );

-- Device tokens
create policy "own device tokens" on public.device_tokens
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- 14. Live updates (real-time) for the apps
-- ---------------------------------------------------------------------
alter publication supabase_realtime add table public.tickets, public.driver_status, public.messages;
