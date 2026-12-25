-- =====================================================================
-- ValetFlow: update 12 — venue and company dashboards (BRD phase 4)
-- 1. Venue address and opening hours (CMP-02)
-- 2. Only the company admin (or super admin) creates or edits entrances;
--    venue managers can still see them (BRD permissions matrix)
-- 3. A deactivated venue or entrance takes no new cars; cars already
--    there can still be returned (TEN-03)
-- 4. venue_overview(): today's numbers per venue (VEN-01, CMP-01)
-- =====================================================================

-- 1. Venue details ---------------------------------------------------------
alter table public.venues
  add column address text,
  add column opening_hours text;

-- 2. Entrances: company admin only ------------------------------------------
create or replace function private.can_edit_venue_setup(v uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(private.my_role() in ('super_admin','company_admin') and private.can_manage_venue(v), false)
$$;
grant execute on function private.can_edit_venue_setup(uuid) to authenticated, service_role;

drop policy "managers add locations" on public.locations;
create policy "company admin adds locations" on public.locations
  for insert to authenticated with check (private.can_edit_venue_setup(venue_id));

drop policy "managers edit locations" on public.locations;
create policy "company admin edits locations" on public.locations
  for update to authenticated
  using (private.can_edit_venue_setup(venue_id))
  with check (private.can_edit_venue_setup(venue_id));

-- 3. No new cars at a deactivated venue or entrance ---------------------------
create or replace function private.check_location_active() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (
    select 1 from public.locations l
    join public.venues v on v.id = l.venue_id
    where l.id = new.location_id and (l.status <> 'active' or v.status <> 'active')
  ) then
    raise exception 'This entrance is closed and can''t take new cars';
  end if;
  return new;
end $$;

create trigger check_location_active
before insert on public.tickets
for each row execute function private.check_location_active();

-- 4. Today's numbers per venue ------------------------------------------------
-- One row per venue the signed-in company admin or venue manager looks after.
-- Revenue is what guests paid, net of refunds, the same as my_revenue();
-- the platform's commission is never shown to companies (BR-04).
create or replace function public.venue_overview()
returns table (
  venue_id uuid, venue_name text, status public.entity_status,
  checked_in integer, parked integer, waiting integer, on_the_way integer, ready integer,
  longest_wait_since timestamptz,
  tickets_today integer, completed_today integer, revenue_today_qar numeric,
  drivers_on_shift integer, drivers_total integer
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_role public.user_role := private.my_role();
  v_company uuid := private.my_company();
  v_venue uuid := private.my_venue();
  -- Start of today in Qatar (UTC+3)
  v_today timestamptz := date_trunc('day', now() at time zone 'Asia/Qatar') at time zone 'Asia/Qatar';
begin
  if coalesce(v_role in ('company_admin','venue_manager'), false) is not true then
    raise exception 'Not allowed';
  end if;

  return query
    select v.id, v.name, v.status,
           coalesce(o.checked_in, 0), coalesce(o.parked, 0), coalesce(o.waiting, 0),
           coalesce(o.on_the_way, 0), coalesce(o.ready, 0),
           o.longest_wait_since,
           coalesce(d.arrived, 0), coalesce(c.completed, 0), coalesce(m.revenue, 0),
           coalesce(s.on_shift, 0), coalesce(s.total, 0)
    from public.venues v
    left join lateral (
      -- (compared as text: 'checked_in' is added by a separate update)
      select count(*) filter (where t.status::text = 'checked_in')::int as checked_in,
             count(*) filter (where t.status = 'parked')::int as parked,
             count(*) filter (where t.status = 'requested')::int as waiting,
             count(*) filter (where t.status in ('accepted','retrieving'))::int as on_the_way,
             count(*) filter (where t.status = 'ready')::int as ready,
             min(t.requested_at) filter (where t.status = 'requested') as longest_wait_since
      from public.tickets t
      where t.venue_id = v.id and t.status not in ('completed','cancelled')
    ) o on true
    left join lateral (
      select count(*)::int as arrived
      from public.tickets t
      where t.venue_id = v.id and t.created_at >= v_today and t.status <> 'cancelled'
    ) d on true
    left join lateral (
      select count(*)::int as completed
      from public.tickets t
      where t.venue_id = v.id and t.completed_at >= v_today
    ) c on true
    left join lateral (
      select sum(le.gross_qar) as revenue
      from public.ledger_entries le
      join public.tickets t on t.id = le.ticket_id
      where le.company_id = v.company_id and le.created_at >= v_today
        and le.entry_type <> 'payout' and t.venue_id = v.id
    ) m on true
    left join lateral (
      select count(*)::int as total,
             count(*) filter (where ds.state <> 'off_shift')::int as on_shift
      from public.profiles p
      left join public.driver_status ds on ds.driver_id = p.id
      where p.venue_id = v.id and p.role = 'driver' and p.is_active
    ) s on true
    where (v_role = 'company_admin' and v.company_id = v_company)
       or (v_role = 'venue_manager' and v.id = v_venue)
    order by v.created_at;
end $$;

grant execute on function public.venue_overview() to authenticated;
revoke execute on function public.venue_overview() from anon, public;

create index tickets_open_by_venue on public.tickets (venue_id)
  where status not in ('completed','cancelled');
create index tickets_completed_by_venue on public.tickets (venue_id, completed_at);
