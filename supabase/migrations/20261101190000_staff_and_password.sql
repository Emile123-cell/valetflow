-- =====================================================================
-- ValetFlow: update 3
-- 1. "Must change password" flag for accounts created with a temporary password
-- 2. Let the server (secret key) use the helper functions, so it can set up
--    staff accounts created by company admins and venue managers
-- =====================================================================

alter table public.profiles
  add column must_change_password boolean not null default false;

grant usage on schema private to service_role;
grant execute on all functions in schema private to service_role;
