-- Security sweep 2026-12-06: which account is the owner is staff-only. Safe to run more than once; changes no data.
--
-- The browser reads app_settings straight from the table with the signed-in account, so a Coach could also read
-- recovery_owner_id (the owner's account id), which no screen of theirs needs. Table-wide SELECT is replaced by a grant
-- on every column except recovery_owner_id; Admins and Super Admins get the owner's id from public.app_owner_id()
-- (the Accounts list marks and protects the owner's account with it). The web server reads it with the server key as before.
--
-- A column added to public.app_settings later is NOT readable by the browser until it is granted here or in its own
-- migration (scripts/db/appSettingsPrivate.test.ts fails and says so).
--
-- Deploy order: the web app first (it asks for named columns and falls back when app_owner_id() is missing), then this.

revoke select on public.app_settings from anon, authenticated;
revoke select (recovery_owner_id) on public.app_settings from anon, authenticated;

do $$
declare v_cols text;
begin
  select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into v_cols
  from pg_catalog.pg_attribute a
  where a.attrelid = 'public.app_settings'::regclass and a.attnum > 0 and not a.attisdropped and a.attname <> 'recovery_owner_id';
  execute format('grant select (%s) on public.app_settings to authenticated', v_cols);
end $$;

/* The owner's account id for Admins and Super Admins; null for everyone else. */
create or replace function public.app_owner_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select s.recovery_owner_id from public.app_settings s where s.id = 1 and public.is_staff();
$$;
revoke execute on function public.app_owner_id() from public, anon;
grant execute on function public.app_owner_id() to authenticated, service_role;
