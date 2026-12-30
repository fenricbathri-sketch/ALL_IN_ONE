-- ─────────────────────────────────────────────────────────────────────────────
-- Absolute Weekly Schedule, step L2f (docs/features/17_absolute_weekly_schedule.md, section 10): what the two routes need.
--   1. weekly_plan_input_hash: a fingerprint of everything the search reads. Another one = the proposal is out of date.
--   2. weekly_plan_names: the names of coaches and batches for the page. No contact data.
-- Only the server's key may call them. No table, row or value changes. Safe to run more than once.
-- ─────────────────────────────────────────────────────────────────────────────

/* Made here and not in the web server, so the data of all students does not travel for every look at the page. It reads the same views
   as the engine. A student's fields are those of the engine's StudentModel that can change a weekly time (server/lib/
   weeklyPlanRoutes.test.ts compares the two lists). Never in it: names, notes, version counters, holidays, leave, temporary changes and
   today's date; a break and a start date count only as "in the week or not", as weekly_students() in weekly_search.py decides it.
   p_program: the number of the search program, so a better search makes old proposals out of date. */
create or replace function public.weekly_plan_input_hash(p_program integer)
returns text language sql stable security definer set search_path = '' as $$
  with d as (
    select t.today, (date_trunc('month', t.today::timestamp) + interval '2 months' - interval '1 day')::date as last_day,
           to_char(date_trunc('month', t.today::timestamp) + interval '1 month', 'YYYY-MM') as next_month
    from (select public.ist_today() as today) t
  ),
  -- Each view is read once. Joined directly, the planner worked the rows of all students out again for every student: 4 seconds for 200
  engine_rows as materialized (select v.student_id, v.data_json::jsonb as data from scheduler.students v),
  counted as materialized (
    select s.student_code from public.students s cross join d
    where s.status = 'current' and not public.student_on_break(s.id, d.today) and (s.start_date is null or s.start_date <= d.last_day)
  ), pupils as (
    select v.student_id as code, (
        select jsonb_object_agg(f.key, case when f.key = 'schedule_prefs' and jsonb_typeof(f.value) = 'object'
                                            then f.value - array['temporary_overrides', 'source', 'source_note'] else f.value end)
        from jsonb_each(v.data) f
        where f.key = any (array['student_id', 'student_level', 'batch_type', 'batch', 'rating', 'assigned_batch_id', 'region_timezone',
          'schedule_prefs', 'required_classes', 'own_monthly_classes', 'mon_pref', 'tue_pref', 'wed_pref', 'thu_pref', 'fri_pref', 'sat_pref',
          'sun_pref', 'tournament_pref', 'preferred_days', 'preferred_time', 'requirement_mode', 'requirement_exception', 'availability',
          'is_morning_available', 'preferred_times', 'preferred_coach', 'standing_exceptions', 'linked_student_id', 'is_active',
          'level_unresolved', 'batch_type_unresolved', 'status'])) as fields
    from engine_rows v join counted c on c.student_code = v.student_id
  )
  select encode(sha256(convert_to(jsonb_build_object(
      'program', p_program,
      'students', (select coalesce(jsonb_agg(p.fields order by p.code), '[]'::jsonb) from pupils p),
      'coaches', (select coalesce(jsonb_agg(c.data_json::jsonb - array['special_comments', 'preferred_timings', 'is_demo'] order by c.coach_name), '[]'::jsonb)
                  from scheduler.coaches c),
      'config', public.engine_config_json() - array['version', 'updated_at', 'closures', 'coach_breaks'],
      -- the engine makes the Sunday tournaments from this month on, and the search asks for the next month
      'tournaments_next_month', (select d.next_month >= left(a.tournaments_auto_from::text, 7) from public.academy_settings a, d where a.id = 1)
    )::text, 'UTF8')), 'hex')
$$;

create or replace function public.weekly_plan_names(p_actor uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_staff_actor(p_actor);
  return jsonb_build_object(
    'coaches', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name,
                         'active', c.coach_status = 'active' and p.account_status = 'active') order by p.full_name, p.id), '[]'::jsonb)
                from public.coach_scheduling cs join public.profiles p on p.id = cs.profile_id join public.coach_profiles c on c.user_id = cs.profile_id),
    'batches', (select coalesce(jsonb_agg(jsonb_build_object('id', b.batch_id, 'name', b.batch_name) order by b.batch_name, b.batch_id), '[]'::jsonb)
                from scheduler.batches b));
end $$;

revoke execute on function public.weekly_plan_input_hash(integer) from public, anon, authenticated;
revoke execute on function public.weekly_plan_names(uuid) from public, anon, authenticated;
grant execute on function public.weekly_plan_input_hash(integer) to service_role;
grant execute on function public.weekly_plan_names(uuid) to service_role;
