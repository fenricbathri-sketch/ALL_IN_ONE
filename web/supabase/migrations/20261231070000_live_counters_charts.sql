-- Live charts (UI_REDESIGN_PROMPT.md section 3, owner 2026-12-12: "any changes should instantly change"): three more
-- counters in the ONE shared refresh check, so the fee, achievement and student charts redraw when someone else
-- changes those rows. Same pattern as 20261202000000_shared_refresh.sql: statement triggers bump a counter;
-- live_version() returns version numbers only (no names, no data), so it stays safe for every active account.
-- No new transport, no shorter poll (egress decision H1b). Additive and safe to run more than once.

insert into public.live_counters (name) values ('fees'), ('records'), ('students') on conflict (name) do nothing;

do $$
declare t text;
begin
  foreach t in array array['public.fee_payments', 'public.fee_plans'] loop
    if to_regclass(t) is not null then
      execute format('drop trigger if exists bump_fees_counter on %s', t);
      execute format('create trigger bump_fees_counter after insert or update or delete on %s
                      for each statement execute function public.bump_live_counter(%L)', t, 'fees');
    end if;
  end loop;
  foreach t in array array['public.tournament_records'] loop
    if to_regclass(t) is not null then
      execute format('drop trigger if exists bump_records_counter on %s', t);
      execute format('create trigger bump_records_counter after insert or update or delete on %s
                      for each statement execute function public.bump_live_counter(%L)', t, 'records');
    end if;
  end loop;
  foreach t in array array['public.students', 'public.student_contacts'] loop
    if to_regclass(t) is not null then
      execute format('drop trigger if exists bump_students_counter on %s', t);
      execute format('create trigger bump_students_counter after insert or update or delete on %s
                      for each statement execute function public.bump_live_counter(%L)', t, 'students');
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
    'curriculum_version', (select version from public.curriculum_state where id = 1),
    -- both only grow, so their sum moves whenever either gets a line (the engine's own lines included)
    'audit_version', coalesce((select max(id) from public.audit_logs), 0) + coalesce((select max(id) from scheduler.activity_log), 0));
end $$;
revoke execute on function public.live_version() from public, anon;
grant execute on function public.live_version() to authenticated, service_role;
