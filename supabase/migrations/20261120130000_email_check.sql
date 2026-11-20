-- =====================================================================
-- ValetFlow: update 6 — "you already have an account"
-- Returns true when this email already has a finished account
-- (confirmed and a password created). Used by "Create account" so a
-- returning customer is sent to "Sign in" instead.
-- Only a yes/no comes back: no name, id or other details.
-- =====================================================================

create or replace function public.email_has_account(p_email text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from auth.users u
    where lower(u.email) = lower(trim(p_email))
      and coalesce(u.raw_user_meta_data->>'password_set', '') = 'true'
  )
$$;

grant execute on function public.email_has_account(text) to anon, authenticated;
