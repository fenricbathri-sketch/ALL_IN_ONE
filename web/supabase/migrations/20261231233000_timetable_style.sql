-- ─────────────────────────────────────────────────────────────────────────────
-- Dynamic academy, build step 5: the timetable style (docs/features/14_dynamic_academy_config.md §2.7).
--   • "Follow my timetable" needs the monthly count "usual weekdays": the timetable decides how many classes there are
--   • the preview says what a change of the timetable style, the coach rules and the engine rules does
-- Functions only: no table, row or value changes. Safe to run more than once.
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function app_private.cfg_check_timetable(p jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case when p #>> '{timetable,style}' = 'follow' and p #>> '{scheduling,quota_mode}' = 'fixed'
    then jsonb_build_object('timetable.style', 'Follow my timetable needs the monthly count "Usual weekdays" (Monthly classes): the timetable decides how many classes there are. To add classes up to a fixed number, choose Mixed.')
    else '{}'::jsonb end
$$;

-- (the body is the one of 20261231230000; only cfg_check_timetable is new)
create or replace function public.academy_config_errors(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_err jsonb := '{}'::jsonb;
begin
  if jsonb_typeof(p) is distinct from 'object' then
    return jsonb_build_object('config', 'The configuration must be an object.');
  end if;
  v_err := v_err || app_private.cfg_check_basics(p);
  v_err := v_err || app_private.cfg_check_batch_types(p);
  v_err := v_err || app_private.cfg_check_levels(p);
  v_err := v_err || app_private.cfg_check_hours(p);
  v_err := v_err || app_private.cfg_check_coach_rules(p);
  v_err := v_err || app_private.cfg_check_tournaments(p);
  v_err := v_err || app_private.cfg_check_scheduling(p);
  v_err := v_err || app_private.cfg_check_engine_rules(p -> 'engine_rules');
  v_err := app_private.cfg_check_not_built(p) || app_private.cfg_check_timetable(p) || v_err;
  return v_err;
exception when invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow
          or invalid_datetime_format then
  return v_err || jsonb_build_object('config', 'Some values have the wrong format.');
end $$;

-- (the body is the one of 20261231210000; only part 5 is new)
create or replace function public.academy_config_impact(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_out   jsonb := '[]'::jsonb;
  v_old   jsonb := public.academy_config_json();
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_items jsonb;
  v_n     int;
  v_bt    jsonb;
  v_lv    jsonb;
  v_name  text;
begin
  -- 1. A level switched off while current students are on it → blocked.
  for v_lv in select * from jsonb_array_elements(p -> 'levels') loop
    if not coalesce((v_lv ->> 'active')::boolean, true) then
      select count(*) into v_n from public.students s where s.status = 'current' and s.level = (v_lv ->> 'number')::int;
      select coalesce(jsonb_agg(x.t), '[]'::jsonb) into v_items
      from (select s.full_name || coalesce(' (' || s.student_code || ')', '') t from public.students s
            where s.status = 'current' and s.level = (v_lv ->> 'number')::int order by s.full_name limit 50) x;
      if v_n > 0 then
        v_out := v_out || jsonb_build_array(jsonb_build_object('key', 'level_in_use_' || (v_lv ->> 'number'), 'severity', 'block',
          'title', format('Level %s has %s current student(s). Move them to another level first.', v_lv ->> 'number', v_n),
          'count', v_n, 'items', v_items));
      end if;
    end if;
  end loop;

  -- ... the same for a batch type; and a level that becomes active without a coach who teaches it (a reminder, not a block).
  for v_bt in select * from jsonb_array_elements(p -> 'batch_types') loop
    if not coalesce((v_bt ->> 'active')::boolean, true) then
      select count(*) into v_n from public.students s where s.status = 'current' and s.batch_type = v_bt ->> 'code';
      select coalesce(jsonb_agg(x.t), '[]'::jsonb) into v_items
      from (select s.full_name || coalesce(' (' || s.student_code || ')', '') t from public.students s
            where s.status = 'current' and s.batch_type = v_bt ->> 'code' order by s.full_name limit 50) x;
      if v_n > 0 then
        v_out := v_out || jsonb_build_array(jsonb_build_object('key', 'type_in_use_' || (v_bt ->> 'code'), 'severity', 'block',
          'title', format('%s has %s current student(s). Move them to another batch type first.', v_bt ->> 'name', v_n),
          'count', v_n, 'items', v_items));
      end if;
    end if;
  end loop;
  for v_lv in select * from jsonb_array_elements(p -> 'levels') loop
    if coalesce((v_lv ->> 'active')::boolean, true)
       and not exists (select 1 from jsonb_array_elements(v_old -> 'levels') o where o ->> 'number' = v_lv ->> 'number' and (o ->> 'active')::boolean)
       and not exists (select 1 from public.coach_level_priority lp where lp.level = (v_lv ->> 'number')::int) then
      v_out := v_out || jsonb_build_array(jsonb_build_object('key', 'level_without_coach_' || (v_lv ->> 'number'), 'severity', 'info',
        'title', format('Level %s has no coach who teaches it yet. The engine can''t place its students until a coach is listed for it.', v_lv ->> 'number'),
        'count', 0, 'items', '[]'::jsonb));
    end if;
  end loop;

  -- 2. Batch sizes: published future classes / master batches now over the maximum → confirm (flagged, not moved).
  for v_bt in select * from jsonb_array_elements(p -> 'batch_types') loop
    with sizes as (
      select cs.id, cs.class_date, cs.start_time, cs.coach_name, cs.batch_label, count(css.student_id)::int n
      from public.class_sessions cs
      left join public.class_session_students css on css.session_id = cs.id
      where cs.status = 'scheduled' and cs.class_date >= v_today
        and cs.batch_type in (v_bt ->> 'code', v_bt ->> 'engine_code')
      group by cs.id
    )
    select count(*), coalesce((select jsonb_agg(x.t) from (select to_char(class_date, 'Dy DD Mon') || ' ' || to_char(start_time, 'HH12:MI AM')
                                       || ' · ' || coalesce(coach_name, '?') || ' · ' || n || ' students' t
                                     from sizes where n > (v_bt ->> 'max_size')::int order by class_date, start_time limit 50) x), '[]'::jsonb)
    into v_n, v_items from sizes where n > (v_bt ->> 'max_size')::int;
    if v_n > 0 then
      v_out := v_out || jsonb_build_array(jsonb_build_object('key', 'over_max_' || (v_bt ->> 'code'), 'severity', 'confirm',
        'title', format('%s upcoming %s class(es) have more than %s students. They stay as they are and appear in the Action Center as over capacity.',
                        v_n, v_bt ->> 'name', v_bt ->> 'max_size'),
        'count', v_n, 'items', v_items));
    end if;
    select count(*) into v_n from scheduler.batches b
    where b.batch_type in (v_bt ->> 'code', v_bt ->> 'engine_code')
      and jsonb_typeof(scheduler.try_jsonb(b.student_ids_json)) = 'array'
      and jsonb_array_length(scheduler.try_jsonb(b.student_ids_json)) > (v_bt ->> 'max_size')::int;
    if v_n > 0 then
      v_out := v_out || jsonb_build_array(jsonb_build_object('key', 'batch_over_max_' || (v_bt ->> 'code'), 'severity', 'confirm',
        'title', format('%s %s batch(es) have more than %s students enrolled.', v_n, v_bt ->> 'name', v_bt ->> 'max_size'),
        'count', v_n, 'items', '[]'::jsonb));
    end if;
    if coalesce(v_bt ->> 'under_size_policy', 'flag') <> 'allow' and (v_bt ->> 'min_size')::int > coalesce((select (b ->> 'min_size')::int from jsonb_array_elements(v_old -> 'batch_types') b where b ->> 'code' = v_bt ->> 'code'), 0) then
      v_out := v_out || jsonb_build_array(jsonb_build_object('key', 'min_raised_' || (v_bt ->> 'code'), 'severity', 'info',
        'title', format('%s classes with fewer than %s students will be flagged in the Action Center ("%s short by N").',
                        v_bt ->> 'name', v_bt ->> 'min_size', v_bt ->> 'name'), 'count', 0, 'items', '[]'::jsonb));
    end if;
  end loop;

  -- 3. Opening windows / class length: upcoming published classes that fit the windows of now but not the new ones.
  with o as (
    select d wd, app_private.cfg_open(p -> 'windows', d) new_open, app_private.cfg_open(v_old -> 'windows', d) old_open from generate_series(0, 6) d
  ), s as (
    select cs.class_date, cs.start_time, coalesce(cs.end_time, cs.start_time + interval '60 minutes') end_time, cs.coach_name,
           extract(isodow from cs.class_date)::int - 1 wd
    from public.class_sessions cs where cs.status = 'scheduled' and cs.class_date >= v_today
  ), judged as (
    select s.*, o.new_open @> app_private.minutes_range(s.start_time, s.end_time) fits_new,
                o.old_open @> app_private.minutes_range(s.start_time, s.end_time) fits_old
    from s join o on o.wd = s.wd
  )
  select count(*), coalesce((select jsonb_agg(x.t) from (
           select to_char(class_date, 'Dy DD Mon') || ' ' || to_char(start_time, 'HH12:MI AM') || ' · ' || coalesce(coach_name, '?') t
           from judged where coalesce(fits_old, false) and not coalesce(fits_new, false) order by class_date, start_time limit 50) x), '[]'::jsonb)
  into v_n, v_items from judged where coalesce(fits_old, false) and not coalesce(fits_new, false);
  if v_n > 0 then
    v_out := v_out || jsonb_build_array(jsonb_build_object('key', 'outside_hours', 'severity', 'confirm',
      'title', format('%s upcoming class(es) would fall outside the new hours. They are not moved: they appear in the Action Center so you can reschedule them.', v_n),
      'count', v_n, 'items', v_items));
  end if;
  if (p ->> 'class_minutes')::int is distinct from (v_old ->> 'class_minutes')::int then
    select count(*) into v_n from public.class_sessions cs where cs.status = 'scheduled' and cs.class_date >= v_today;
    v_out := v_out || jsonb_build_array(jsonb_build_object('key', 'class_minutes', 'severity', case when v_n > 0 then 'confirm' else 'info' end,
      'title', format('Classes become %s minutes long from the next schedule build. %s upcoming published class(es) keep their current times until then.',
                      p ->> 'class_minutes', v_n), 'count', v_n, 'items', '[]'::jsonb));
  end if;
  if coalesce((v_old -> 'morning' ->> 'enabled')::boolean, false) and not coalesce((p -> 'morning' ->> 'enabled')::boolean, false) then
    select count(*) into v_n from public.students s where s.status = 'current' and s.time_preference = 'morning';
    if v_n > 0 then
      v_out := v_out || jsonb_build_array(jsonb_build_object('key', 'morning_students', 'severity', 'info',
        'title', format('%s student(s) prefer Morning. With morning slots off the engine places them in the normal hours if their availability allows.', v_n),
        'count', v_n, 'items', '[]'::jsonb));
    end if;
  end if;

  -- 4. Rules that only change future builds (information).
  if (select jsonb_agg(w - array['name', 'opens', 'closes', 'active'] order by w ->> 'weekday', w ->> 'name') from jsonb_array_elements(p -> 'windows') w)
     is distinct from
     (select jsonb_agg(w - array['name', 'opens', 'closes', 'active'] order by w ->> 'weekday', w ->> 'name') from jsonb_array_elements(v_old -> 'windows') w) then
    v_out := v_out || jsonb_build_array(jsonb_build_object('key', 'windows', 'severity', 'info',
      'title', 'Who may use an opening window, and its start times, apply from the next schedule build; classes already published are not changed.',
      'count', 0, 'items', '[]'::jsonb));
  end if;
  if (p -> 'scheduling') is distinct from (v_old -> 'scheduling') then
    v_out := v_out || jsonb_build_array(jsonb_build_object('key', 'scheduling', 'severity', 'info',
      'title', 'Quota and engine settings apply to months built after this change. Published months keep their classes and quotas.',
      'count', 0, 'items', '[]'::jsonb));
  end if;
  if (select jsonb_agg(x - array['name', 'min_size', 'max_size', 'aliases', 'student_id_prefix'] order by x ->> 'code') from jsonb_array_elements(p -> 'batch_types') x)
     is distinct from
     (select jsonb_agg(x - array['name', 'min_size', 'max_size', 'aliases', 'student_id_prefix'] order by x ->> 'code') from jsonb_array_elements(v_old -> 'batch_types') x) then
    v_out := v_out || jsonb_build_array(jsonb_build_object('key', 'batch_type_rules', 'severity', 'info',
      'title', 'New batch types and changed batch type rules apply from the next schedule build; classes already published are not changed.',
      'count', 0, 'items', '[]'::jsonb));
  end if;
  if (p -> 'tournaments') is distinct from (v_old -> 'tournaments')
     or (select jsonb_agg(jsonb_build_object('n', x -> 'number', 'i', x -> 'isolated', 'd', x -> 'tournament_day', 'g', x -> 'tournament_group', 'o', x -> 'sort_order')) from jsonb_array_elements(p -> 'levels') x)
        is distinct from
        (select jsonb_agg(jsonb_build_object('n', x -> 'number', 'i', x -> 'isolated', 'd', x -> 'tournament_day', 'g', x -> 'tournament_group', 'o', x -> 'sort_order')) from jsonb_array_elements(v_old -> 'levels') x) then
    v_out := v_out || jsonb_build_array(jsonb_build_object('key', 'rules', 'severity', 'info',
      'title', 'Level and tournament rules apply from the next schedule build; classes already published are not changed.',
      'count', 0, 'items', '[]'::jsonb));
  end if;
  -- 5. Topics without a line of their own until now (build step 5).
  if (p -> 'timetable') is distinct from (v_old -> 'timetable') then
    select count(*) into v_n from public.schedule_months m where m.state = 'locked';
    v_out := v_out || jsonb_build_array(jsonb_build_object('key', 'timetable', 'severity', 'info',
      'title', case p #>> '{timetable,style}'
        when 'build' then 'The engine builds the timetable from the next build on. Published months are not changed.'
        else 'Every class of the last published month repeats as it is; the engine no longer splits, shortens or swaps one. '
          || case when v_n = 0 then 'No month is published yet: upload your timetable in Schedule, Month plans, and publish it first.'
                  else 'Published months are not changed.' end end,
      'count', 0, 'items', '[]'::jsonb));
  end if;
  if (p -> 'coach_rules') is distinct from (v_old -> 'coach_rules') then
    v_out := v_out || jsonb_build_array(jsonb_build_object('key', 'coach_rules', 'severity', 'info',
      'title', 'The rules for classes at the same time apply to new classes and changes from now on. Classes that are there stay; the checks of a month show the ones that no longer fit.',
      'count', 0, 'items', '[]'::jsonb));
  end if;
  if (p -> 'engine_rules') is distinct from (v_old -> 'engine_rules') then
    select count(*) into v_n from jsonb_each(p -> 'engine_rules') r where r.value is distinct from v_old -> 'engine_rules' -> r.key;
    v_out := v_out || jsonb_build_array(jsonb_build_object('key', 'engine_rules', 'severity', 'info',
      'title', format('%s engine rule(s) change. They apply from the next build and the next suggestions; built months are not changed.', v_n),
      'count', v_n, 'items', '[]'::jsonb));
  end if;
  return v_out;
end $$;

revoke all on function app_private.cfg_check_timetable(jsonb) from public, anon, authenticated;
revoke all on function public.academy_config_errors(jsonb) from public, anon, authenticated;
grant execute on function public.academy_config_errors(jsonb) to service_role;
