-- =====================================================================
-- ValetFlow: update 11 — monthly invoices and settlements
-- (PAY-10, PAY-11, ADM-07, CMP-06)
--
-- On the 1st, each company gets a subscription invoice and a settlement for
-- the month that just ended (Qatar time). The company keeps the cash it
-- collected and owes: commission on the month's paid tickets + subscription.
--
-- draft  -> only the super admin sees it; can be recalculated
-- issued -> amounts are locked and the company sees it
-- paid   -> the company's transfer has arrived
--
-- Card payments (later) are not part of a settlement: their commission is
-- kept before the payout, see private.company_balance.
-- =====================================================================
alter table public.subscription_invoices
  add column invoice_no text unique,
  add column issued_at timestamptz;

alter table public.settlements
  add column invoice_id uuid references public.subscription_invoices(id),
  add column paid_tickets integer not null default 0,
  add column cash_collected_qar numeric(12,2) not null default 0,
  add column subscription_qar numeric(10,2) not null default 0,
  add column total_due_qar numeric(12,2) not null
    generated always as (cash_commission_owed_qar + subscription_qar) stored,
  add column due_date date,
  add column issued_at timestamptz,
  add column paid_at timestamptz,
  add column paid_reference text,
  add constraint settlements_one_per_month unique (company_id, period_start);

create sequence private.invoice_number_seq;

-- Everything is written by the functions below. Companies read through
-- my_settlements(), which leaves out drafts and the cash/commission detail.
drop policy "super admin manages settlements" on public.settlements;
drop policy "company admin reads own settlements" on public.settlements;
drop policy "super admin manages invoices" on public.subscription_invoices;
drop policy "company admin reads own invoices" on public.subscription_invoices;
create policy "super admin reads settlements" on public.settlements
  for select to authenticated using (private.is_super_admin());
create policy "super admin reads invoices" on public.subscription_invoices
  for select to authenticated using (private.is_super_admin());

-- Issued and paid amounts can't change (send it back to draft first)
-- (total_due_qar is computed from the others and isn't known yet in a trigger)
create or replace function private.billing_is_locked() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'draft' then return old; end if;
    raise exception 'An issued bill can''t be deleted';
  end if;
  if old.status <> 'draft' and new.status <> 'draft'
     and (to_jsonb(new) - '{status,paid_at,paid_reference,total_due_qar}'::text[])
         is distinct from (to_jsonb(old) - '{status,paid_at,paid_reference,total_due_qar}'::text[]) then
    raise exception 'An issued bill can''t be changed';
  end if;
  return new;
end $$;
create trigger settlement_is_locked before update or delete on public.settlements
  for each row execute function private.billing_is_locked();
create trigger invoice_is_locked before update or delete on public.subscription_invoices
  for each row execute function private.billing_is_locked();

create trigger audit_settlements after update of status on public.settlements
  for each row execute function private.audit_row();

-- Creates one company's draft for a month, or recalculates it while draft.
create or replace function private.build_settlement(p_company_id uuid, p_month date)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_start date := date_trunc('month', p_month)::date;
  v_next date := (date_trunc('month', p_month) + interval '1 month')::date;
  v_due date := v_next + 14;
  v_status public.settlement_status;
  v_id uuid;
  v_invoice uuid;
  v_tickets integer;
  v_cash numeric;
  v_commission numeric;
  v_fee numeric;
begin
  perform pg_advisory_xact_lock(hashtext('settlement:' || p_company_id::text));

  select id, status, invoice_id into v_id, v_status, v_invoice
  from public.settlements where company_id = p_company_id and period_start = v_start;
  if v_status <> 'draft' then
    raise exception 'This settlement is already issued';
  end if;

  -- By posting date: a refund next month lowers next month's settlement
  select count(distinct ticket_id) filter (where entry_type = 'valet_fee'),
         coalesce(sum(gross_qar), 0), coalesce(sum(commission_qar), 0)
    into v_tickets, v_cash, v_commission
  from public.ledger_entries
  where company_id = p_company_id and method = 'cash' and entry_type <> 'payout'
    and created_at >= v_start::timestamp at time zone 'Asia/Qatar'
    and created_at < v_next::timestamp at time zone 'Asia/Qatar';

  -- Full monthly fee; none for a suspended company that had no paid tickets
  select case when c.status = 'active' or v_tickets > 0 then coalesce(ct.subscription_fee_qar, 0) else 0 end
    into v_fee
  from public.companies c left join public.company_terms ct on ct.company_id = c.id
  where c.id = p_company_id;

  if v_id is null then
    if v_fee = 0 and v_cash = 0 and v_commission = 0 and v_tickets = 0 then
      return null; -- nothing to bill
    end if;
    insert into public.settlements (company_id, period_start, period_end, due_date)
    values (p_company_id, v_start, v_next - 1, v_due)
    returning id into v_id;
  end if;

  if v_fee > 0 and v_invoice is null then
    insert into public.subscription_invoices (company_id, period_month, amount_qar, due_date, invoice_no)
    values (p_company_id, v_start, v_fee, v_due,
            'VF-' || to_char(v_start, 'YYYYMM') || '-' || lpad(nextval('private.invoice_number_seq')::text, 4, '0'))
    returning id into v_invoice;
  elsif v_invoice is not null then
    update public.subscription_invoices set amount_qar = v_fee where id = v_invoice;
  end if;

  update public.settlements
     set invoice_id = v_invoice, paid_tickets = v_tickets, cash_collected_qar = v_cash,
         cash_commission_owed_qar = v_commission, subscription_qar = v_fee
   where id = v_id;
  return v_id;
end $$;

-- Creates what is missing for a finished month. Safe to run again.
create or replace function private.generate_billing(p_month date) returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_start date := date_trunc('month', p_month)::date;
  v_end timestamptz := (date_trunc('month', p_month) + interval '1 month')::timestamp at time zone 'Asia/Qatar';
  v_count integer := 0;
  c record;
begin
  if v_start is null then
    raise exception 'Choose a month';
  end if;
  if now() < v_end then
    raise exception 'This month is not finished yet';
  end if;
  for c in
    select co.id from public.companies co
    where co.created_at < v_end
      and not exists (select 1 from public.settlements s where s.company_id = co.id and s.period_start = v_start)
    order by co.created_at
  loop
    if private.build_settlement(c.id, v_start) is not null then
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end $$;

create or replace function private.run_monthly_billing() returns integer
language sql security definer set search_path = ''
as $$
  select private.generate_billing(((now() at time zone 'Asia/Qatar')::date - interval '1 month')::date)
$$;

revoke execute on function private.build_settlement(uuid, date), private.generate_billing(date),
  private.run_monthly_billing() from anon, authenticated, public;

-- Super admin actions ---------------------------------------------------
create or replace function private.settlement_for_update(p_id uuid) returns public.settlements
language plpgsql security definer set search_path = ''
as $$
declare
  v_row public.settlements%rowtype;
begin
  if not private.is_super_admin() then
    raise exception 'Not allowed';
  end if;
  select * into v_row from public.settlements where id = p_id for update;
  if v_row.id is null then
    raise exception 'Settlement not found';
  end if;
  return v_row;
end $$;
revoke execute on function private.settlement_for_update(uuid) from anon, authenticated, public;

create or replace function public.generate_billing(p_month date) returns integer
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_super_admin() then
    raise exception 'Not allowed';
  end if;
  return private.generate_billing(p_month);
end $$;

create or replace function public.recalculate_settlement(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  s public.settlements := private.settlement_for_update(p_id);
begin
  perform private.build_settlement(s.company_id, s.period_start);
end $$;

create or replace function public.issue_settlement(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  s public.settlements := private.settlement_for_update(p_id);
begin
  if s.status <> 'draft' then
    raise exception 'This settlement is already issued';
  end if;
  update public.subscription_invoices set status = 'issued', issued_at = now() where id = s.invoice_id;
  update public.settlements set status = 'issued', issued_at = now() where id = p_id;
end $$;

create or replace function public.reopen_settlement(p_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  s public.settlements := private.settlement_for_update(p_id);
begin
  if s.status <> 'issued' then
    raise exception 'Only an issued, unpaid settlement can go back to draft';
  end if;
  update public.subscription_invoices set status = 'draft', issued_at = null where id = s.invoice_id;
  update public.settlements set status = 'draft', issued_at = null where id = p_id;
end $$;

create or replace function public.mark_settlement_paid(p_id uuid, p_reference text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  s public.settlements := private.settlement_for_update(p_id);
begin
  if s.status <> 'issued' then
    raise exception 'Only an issued settlement can be marked paid';
  end if;
  if coalesce(trim(p_reference), '') = '' then
    raise exception 'Add the transfer reference';
  end if;
  update public.subscription_invoices set status = 'paid', paid_at = now() where id = s.invoice_id;
  update public.settlements set status = 'paid', paid_at = now(), paid_reference = trim(p_reference) where id = p_id;
end $$;

-- Company admin: own issued and paid settlements, never the commission % ---
create or replace function public.my_settlements()
returns table (
  id uuid, period_start date, paid_tickets integer,
  platform_fees_qar numeric, invoice_no text, subscription_qar numeric,
  total_due_qar numeric, status public.settlement_status,
  issued_at timestamptz, due_date date, paid_at timestamptz
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_company uuid := private.require_company_admin();
begin
  return query
    select s.id, s.period_start, s.paid_tickets, s.cash_commission_owed_qar,
           i.invoice_no, s.subscription_qar, s.total_due_qar, s.status,
           s.issued_at, s.due_date, s.paid_at
    from public.settlements s
    left join public.subscription_invoices i on i.id = s.invoice_id
    where s.company_id = v_company and s.status <> 'draft'
    order by s.period_start desc;
end $$;

grant execute on function public.generate_billing(date), public.recalculate_settlement(uuid),
  public.issue_settlement(uuid), public.reopen_settlement(uuid),
  public.mark_settlement_paid(uuid, text), public.my_settlements() to authenticated;
revoke execute on function public.generate_billing(date), public.recalculate_settlement(uuid),
  public.issue_settlement(uuid), public.reopen_settlement(uuid),
  public.mark_settlement_paid(uuid, text), public.my_settlements() from anon, public;

-- Balance: commission the company has paid through a settlement is settled
create or replace function private.company_balance(p_company_id uuid) returns numeric
language sql stable security definer set search_path = ''
as $$
  select coalesce((
           select sum(case
             when entry_type = 'payout' then company_share_qar
             when method = 'cash' then -commission_qar
             else company_share_qar
           end)
           from public.ledger_entries where company_id = p_company_id), 0)
       + coalesce((
           select sum(cash_commission_owed_qar) from public.settlements
           where company_id = p_company_id and status = 'paid'), 0)
$$;

-- Every night at 00:05 in Qatar (21:05 UTC). Only the first run after a month
-- ends creates bills; the other nights catch up if that run was missed.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    execute 'create extension if not exists pg_cron with schema pg_catalog';
    execute $c$select cron.schedule('valetflow-monthly-billing', '5 21 * * *', 'select private.run_monthly_billing()')$c$;
  else
    raise notice 'pg_cron is not available: monthly billing must be started by hand';
  end if;
end $$;
