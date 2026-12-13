-- Every screen in sync after a change (MASTER_ENGINEERING_PROMPT Part A4; audit docs/fixes/PHASE0_AUDIT_2026-12-13.md §4.2).
-- Additive and safe to run more than once.
--
-- A published month keeps a snapshot in class_sessions / class_session_students / monthly_quotas that the re-sync queue
-- re-publishes about a minute after a schedule change (CLAUDE.md: never inside the request). Nothing told the screens
-- when that finished, so Today, Coach Today, My schedule and the quota views showed the old classes until the next
-- change. One more counter in the ONE shared refresh check: it moves when any of those rows change, and the screens
-- that read them follow it. The engine's own data version is NOT moved (that would make the engine drop every cache
-- and recompute after each publish). Version numbers only, like the other counters (20261202000000_shared_refresh).

insert into public.live_counters (name) values ('sessions') on conflict (name) do nothing;

do $$
declare t text;
begin
  foreach t in array array['public.class_sessions', 'public.class_session_students', 'public.monthly_quotas'] loop
    if to_regclass(t) is not null then
      execute format('drop trigger if exists bump_sessions_counter on %s', t);
      execute format('create trigger bump_sessions_counter after insert or update or delete on %s
                      for each statement execute function public.bump_live_counter(%L)', t, 'sessions');
    end if;
  end loop;
end $$;

create or replace function public.live_version()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  -- Browsers call this directly: only a signed-in, active account gets the counters (the server calls it as the
  -- service role, where auth.uid() is null).
  if auth.uid() is not null and not exists (
       select 1 from public.profiles p where p.id = auth.uid() and p.account_status = 'active') then
    raise exception 'Your account is inactive or has no access.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'schedule_version', (select version from scheduler.data_version where id = 1),
    'config_version', (select version from public.academy_settings where id = 1),
    'accounts_version', (select version from public.live_counters where name = 'accounts'),
    'attendance_version', (select version from public.live_counters where name = 'attendance'),
    'class_logs_version', (select version from public.live_counters where name = 'class_logs'),
    'coach_attendance_version', (select version from public.live_counters where name = 'coach_attendance'),
    'fees_version', (select version from public.live_counters where name = 'fees'),
    'records_version', (select version from public.live_counters where name = 'records'),
    'students_version', (select version from public.live_counters where name = 'students'),
    'sessions_version', (select version from public.live_counters where name = 'sessions'),
    'curriculum_version', (select version from public.curriculum_state where id = 1),
    -- both only grow, so their sum moves whenever either gets a line (the engine's own lines included)
    'audit_version', coalesce((select max(id) from public.audit_logs), 0) + coalesce((select max(id) from scheduler.activity_log), 0));
end $$;
revoke execute on function public.live_version() from public, anon;
grant execute on function public.live_version() to authenticated, service_role;
