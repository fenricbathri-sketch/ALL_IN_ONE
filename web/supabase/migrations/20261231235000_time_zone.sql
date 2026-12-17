-- ─────────────────────────────────────────────────────────────────────────────
-- Dynamic academy, build step 7a: the academy's time zone (docs/features/14_dynamic_academy_config.md §2.1).
--   • public.academy_tz(): the time zone of the configuration (basics.timezone). "Today", the moment a class is over and every date taken
--     from a time follow it. The Clevermate standard is Asia/Kolkata, so nothing changes there
--   • the functions and views below are the newest ones of before, word for word; only the fixed 'Asia/Kolkata' became academy_tz()
--     (made by a script from a database with every migration applied). "(select …)" = worked out once for each query, not for each row
--   • a new student's own time zone starts as the academy's
-- Safe to run more than once: no row is changed.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.academy_tz()
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select s.timezone from public.academy_settings s where s.academy_id = public.default_academy()), 'Asia/Kolkata')
$$;
revoke execute on function public.academy_tz() from public, anon;
grant execute on function public.academy_tz() to authenticated, service_role;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'scheduler_engine') then
    grant execute on function public.academy_tz() to scheduler_engine;       -- the engine reads views that use it
  end if;
end $$;

alter table public.students alter column region_timezone set default public.academy_tz();

-- public.absence_case_list(uuid,text[],text,text)
CREATE OR REPLACE FUNCTION public.absence_case_list(p_actor uuid, p_statuses text[], p_kind text DEFAULT NULL::text, p_month text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, kind text, status text, student_id uuid, student_name text, student_code text, level smallint, batch_type text, session_key text, class_date date, start_time time without time zone, coach_id uuid, coach_name text, batch_label text, holiday_id uuid, holiday_name text, hold_note text, remind_on date, decision_reason text, suggestion jsonb, compensation jsonb, compensation_session_key text, change_set_id uuid, previous_case_id uuid, decided_by_name text, decided_at timestamp with time zone, created_at timestamp with time zone, quota integer, completed integer, days_on_hold integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_staff boolean := public.actor_is_staff(p_actor);
begin
  if public.actor_role(p_actor) is null then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  return query
  select ac.id, ac.kind, ac.status, st.id, st.full_name, st.student_code, st.level, st.batch_type, ac.session_key,
         ac.class_date, ac.start_time, ac.coach_id, coalesce(pc.full_name, ac.coach_name), ac.batch_label, ac.holiday_id, h.name,
         ac.hold_note, ac.remind_on, ac.decision_reason, ac.suggestion, ac.compensation, ac.compensation_session_key,
         ac.change_set_id, ac.previous_case_id, pd.full_name, ac.decided_at, ac.created_at,
         mq.quota,
         (select count(*)::int from public.attendance_records ar where ar.student_id = ac.student_id and ar.month = ac.month and ar.status = 'active'),
         case when ac.status = 'on_hold' and ac.decided_at is not null
              then (public.att_today() - (ac.decided_at at time zone (select public.academy_tz()))::date)::int end
  from public.absence_cases ac
  join public.students st on st.id = ac.student_id
  left join public.profiles pc on pc.id = ac.coach_id
  left join public.profiles pd on pd.id = ac.decided_by
  left join public.holidays h on h.id = ac.holiday_id
  left join public.monthly_quotas mq on mq.student_id = ac.student_id and mq.month = ac.month
  where (p_statuses is null or ac.status = any(p_statuses))
    and (p_kind is null or ac.kind = p_kind)
    and (p_month is null or ac.month = p_month)
    and (v_staff or ac.coach_id = p_actor or st.assigned_coach_id = p_actor)
  order by ac.class_date, ac.start_time, st.full_name
  limit 2000;
end $function$;

-- public.academy_config_impact(jsonb)
CREATE OR REPLACE FUNCTION public.academy_config_impact(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_out   jsonb := '[]'::jsonb;
  v_old   jsonb := public.academy_config_json();
  v_today date := (now() at time zone (select public.academy_tz()))::date;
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
end $function$;

-- public.att_today()
CREATE OR REPLACE FUNCTION public.att_today()
 RETURNS date
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  -- The academy's local date (India). Coaches can't submit attendance for classes in the future.
  select (now() at time zone (select public.academy_tz()))::date
$function$;

-- public.attendance_review(uuid,uuid,uuid[],jsonb,text)
CREATE OR REPLACE FUNCTION public.attendance_review(p_actor uuid, p_request_id uuid, p_approve uuid[], p_reject jsonb, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_req       public.attendance_requests%rowtype;
  v_role      public.app_role := public.actor_role(p_actor);
  v_all       uuid[];
  v_rej       uuid[];
  v_appr      uuid[] := coalesce(p_approve, '{}');
  v_sid       uuid;
  v_reason    text;
  v_rec       uuid;
  v_counted   uuid[] := '{}';
  v_status    text;
  v_reviewer  text;
begin
  perform public.require_approver(p_actor);
  select * into v_req from public.attendance_requests where id = p_request_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', 'Request not found.');
  end if;
  if v_req.status <> 'pending' then
    select full_name into v_reviewer from public.profiles where id = v_req.reviewed_by;
    return jsonb_build_object('ok', false, 'error', 'already_reviewed', 'status', 409,
      'message', format('Already %s by %s at %s.', replace(v_req.status, '_', ' '), coalesce(v_reviewer, 'another admin'),
                        to_char(v_req.reviewed_at at time zone (select public.academy_tz()), 'DD Mon HH24:MI')));
  end if;

  select array_agg(student_id) into v_all from public.attendance_request_students where request_id = p_request_id;
  select coalesce(array_agg((x ->> 'student_id')::uuid), '{}') into v_rej from jsonb_array_elements(coalesce(p_reject, '[]'::jsonb)) x;
  if exists (select 1 from unnest(v_appr) a where a = any(v_rej)) then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', 'A student cannot be both approved and rejected.');
  end if;
  if exists (select 1 from unnest(v_all) a where not (a = any(v_appr) or a = any(v_rej)))
     or exists (select 1 from unnest(v_appr || v_rej) a where not (a = any(v_all))) then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', 'Decide every student of the request (approve or reject).');
  end if;

  foreach v_sid in array v_appr loop
    insert into public.attendance_records (student_id, class_date, session_key, session_id, coach_id, source, request_id, created_by)
    values (v_sid, v_req.class_date, v_req.session_key, v_req.session_id, v_req.coach_id, 'request', v_req.id, p_actor)
    on conflict (student_id, session_key) where status = 'active' do nothing
    returning id into v_rec;
    update public.attendance_request_students set decision = 'approved', decided_at = now() where request_id = p_request_id and student_id = v_sid;
    if v_rec is null then
      v_counted := v_counted || v_sid;
    end if;
    perform public.att_audit(p_actor, 'approved', p_request_id, v_rec, v_sid, v_req.session_key, v_req.class_date, 'pending', 'approved', null,
      case when v_rec is null then jsonb_build_object('already_counted', true) else '{}'::jsonb end);
    v_rec := null;
  end loop;

  for v_sid, v_reason in select (x ->> 'student_id')::uuid, left(btrim(coalesce(x ->> 'reason', '')), 500) from jsonb_array_elements(coalesce(p_reject, '[]'::jsonb)) x loop
    if v_reason = '' then
      raise exception 'A rejection needs a reason.' using errcode = '22023';
    end if;
    update public.attendance_request_students set decision = 'rejected', reject_reason = v_reason, decided_at = now()
    where request_id = p_request_id and student_id = v_sid;
    perform public.att_audit(p_actor, 'rejected', p_request_id, null, v_sid, v_req.session_key, v_req.class_date, 'pending', 'rejected', v_reason);
  end loop;

  v_status := case when cardinality(v_rej) = 0 then 'approved' when cardinality(v_appr) = 0 then 'rejected' else 'partially_approved' end;
  update public.attendance_requests set status = v_status, reviewed_by = p_actor, reviewed_at = now(),
         review_note = left(nullif(btrim(coalesce(p_note, '')), ''), 1000)
  where id = p_request_id;
  return jsonb_build_object('ok', true, 'status', v_status, 'approved', cardinality(v_appr), 'rejected', cardinality(v_rej),
                            'already_counted', to_jsonb(v_counted));
end $function$;

-- public.coach_scheduling_save(uuid,uuid,jsonb)
CREATE OR REPLACE FUNCTION public.coach_scheduling_save(p_actor uuid, p_profile_id uuid, p_fields jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_old public.coach_scheduling%rowtype;
  v_new public.coach_scheduling%rowtype;
  v_f   jsonb := coalesce(p_fields, '{}'::jsonb) - 'fide_id';
  v_err jsonb := '{}'::jsonb;
  v_g   jsonb;
  v_p   jsonb;
  v_m   jsonb;
  v_changes jsonb := '{}'::jsonb;
  v_k   text;
  v_pold public.profiles%rowtype;
  v_pnew public.profiles%rowtype;
  v_pkeys text[] := array['fide_classical_id', 'fide_classical', 'fide_rapid_id', 'fide_rapid', 'fide_blitz_id', 'fide_blitz', 'name_keep_exact'];
begin
  perform public.require_staff_actor(p_actor);
  select * into v_old from public.coach_scheduling where profile_id = p_profile_id for update;
  if not found then
    if not exists (select 1 from public.coach_profiles c where c.user_id = p_profile_id) then
      return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', 'This account is not a coach.');
    end if;
    insert into public.coach_scheduling (profile_id, engine_key) values (p_profile_id, public.coach_engine_key_for(p_profile_id))
    returning * into v_old;
  end if;
  select * into v_pold from public.profiles where id = p_profile_id for update;
  v_g := public.availability_clean(coalesce(v_f -> 'general_availability', v_old.general_availability));
  v_p := public.availability_clean(coalesce(v_f -> 'preferred_availability', v_old.preferred_availability));
  v_m := public.availability_clean(coalesce(v_f -> 'morning_availability', v_old.morning_availability));
  if v_f ? 'general_availability' then v_err := v_err || public.availability_errors(v_g, false); end if;
  if v_f ? 'preferred_availability' then
    v_err := v_err || (select coalesce(jsonb_object_agg('preferred.' || k, v), '{}'::jsonb) from jsonb_each(public.availability_errors(v_p, false)) e(k, v));
    if exists (
      select 1 from jsonb_each(v_p) d, jsonb_array_elements(d.value) w
      where not exists (select 1 from jsonb_array_elements(coalesce(v_g -> d.key, '[]'::jsonb)) g
                        where (g ->> 0)::time <= (w ->> 0)::time and (w ->> 1)::time <= (g ->> 1)::time)) then
      v_err := v_err || jsonb_build_object('preferred_availability', 'Preferred timing must be inside the general availability.');
    end if;
  end if;
  if v_f ? 'morning_availability' then
    v_err := v_err || (select coalesce(jsonb_object_agg('morning.' || k, v), '{}'::jsonb) from jsonb_each(public.availability_errors(v_m, true)) e(k, v));
  end if;
  if v_f ? 'engine_key' and coalesce(upper(btrim(v_f ->> 'engine_key')), '') !~ '^[A-Z0-9][A-Z0-9 ._-]{0,39}$' then
    v_err := v_err || jsonb_build_object('engine_key', 'Scheduling name: letters, numbers, space . _ - (up to 40).');
  end if;
  if v_f ? 'daily_caps' and (jsonb_typeof(v_f -> 'daily_caps') <> 'array' or jsonb_array_length(v_f -> 'daily_caps') <> 7
     or exists (select 1 from jsonb_array_elements_text(v_f -> 'daily_caps') x where x !~ '^\d{1,2}$' or x::int > 20)) then
    v_err := v_err || jsonb_build_object('daily_caps', 'Give a class limit 0–20 for each day.');
  end if;
  v_err := v_err || public.fide_errors(v_f);
  if v_err <> '{}'::jsonb then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'status', 422, 'message', 'Some scheduling details are invalid.', 'details', v_err);
  end if;
  begin
    update public.coach_scheduling set
      engine_key = coalesce(upper(btrim(v_f ->> 'engine_key')), engine_key),
      monthly_min = case when v_f ? 'monthly_min' then nullif(v_f ->> 'monthly_min', '')::smallint else monthly_min end,
      monthly_max = case when v_f ? 'monthly_max' then nullif(v_f ->> 'monthly_max', '')::smallint else monthly_max end,
      daily_caps = case when v_f ? 'daily_caps' then (select array_agg(x::smallint order by o) from jsonb_array_elements_text(v_f -> 'daily_caps') with ordinality t(x, o)) else daily_caps end,
      general_availability = v_g, preferred_availability = v_p, morning_availability = v_m,
      tournament_role = coalesce(v_f ->> 'tournament_role', tournament_role),
      is_flex = coalesce((v_f ->> 'is_flex')::boolean, is_flex),
      aliases = case when v_f ? 'aliases' then coalesce((select array_agg(distinct upper(btrim(x))) from jsonb_array_elements_text(v_f -> 'aliases') x where nullif(btrim(x), '') is not null), '{}') else aliases end,
      special_comments = coalesce(v_f ->> 'special_comments', special_comments),
      updated_by = p_actor, updated_at = now()
    where profile_id = p_profile_id returning * into v_new;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'conflict', 'status', 409, 'message', 'Another coach already uses this scheduling name.');
  when check_violation then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'status', 422, 'message', 'Some scheduling details are out of range.');
  end;
  -- Profile fields that belong to the person: FIDE (its own ID + rating per format, owner Q47) and keep-exact spelling.
  if v_f ?| v_pkeys then
    update public.profiles set
      fide_classical_id = case when v_f ? 'fide_classical_id' then nullif(btrim(v_f ->> 'fide_classical_id'), '') else fide_classical_id end,
      fide_classical = case when v_f ? 'fide_classical' then nullif(v_f ->> 'fide_classical', '')::smallint else fide_classical end,
      fide_rapid_id = case when v_f ? 'fide_rapid_id' then nullif(btrim(v_f ->> 'fide_rapid_id'), '') else fide_rapid_id end,
      fide_rapid = case when v_f ? 'fide_rapid' then nullif(v_f ->> 'fide_rapid', '')::smallint else fide_rapid end,
      fide_blitz_id = case when v_f ? 'fide_blitz_id' then nullif(btrim(v_f ->> 'fide_blitz_id'), '') else fide_blitz_id end,
      fide_blitz = case when v_f ? 'fide_blitz' then nullif(v_f ->> 'fide_blitz', '')::smallint else fide_blitz end,
      name_keep_exact = case when v_f ? 'name_keep_exact' then coalesce((v_f ->> 'name_keep_exact')::boolean, false) else name_keep_exact end
    where id = p_profile_id returning * into v_pnew;
    foreach v_k in array v_pkeys loop
      if (to_jsonb(v_pold) -> v_k) is distinct from (to_jsonb(v_pnew) -> v_k) then
        v_changes := v_changes || jsonb_build_object(v_k, jsonb_build_object('from', to_jsonb(v_pold) -> v_k, 'to', to_jsonb(v_pnew) -> v_k));
      end if;
    end loop;
    perform public.fide_form_history(p_actor, 'coach', p_profile_id, to_jsonb(v_pold), to_jsonb(v_pnew), (v_pold.created_at at time zone (select public.academy_tz()))::date);
  end if;
  foreach v_k in array array['engine_key', 'monthly_min', 'monthly_max', 'daily_caps', 'general_availability', 'preferred_availability',
                             'morning_availability', 'tournament_role', 'is_flex', 'aliases', 'special_comments'] loop
    if (to_jsonb(v_old) -> v_k) is distinct from (to_jsonb(v_new) -> v_k) then
      v_changes := v_changes || jsonb_build_object(v_k, jsonb_build_object('from', to_jsonb(v_old) -> v_k, 'to', to_jsonb(v_new) -> v_k));
    end if;
  end loop;
  if v_changes <> '{}'::jsonb then
    perform public.write_audit(p_actor, 'coach.scheduling_updated', 'profile', p_profile_id::text,
      jsonb_build_object('module', 'people', 'page', 'Coaches', 'changes', v_changes));
  end if;
  return jsonb_build_object('ok', true, 'engine_key', v_new.engine_key);
end $function$;

-- public.contact_errors(text,jsonb,boolean)
CREATE OR REPLACE FUNCTION public.contact_errors(p_kind text, p_f jsonb, p_required boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  v_err jsonb := '{}'::jsonb;
  v_dob date;
  v_ec jsonb;
  v_i int := 0;
  v_req text[];
  v_k text;
begin
  -- formats
  if nullif(btrim(coalesce(p_f ->> 'full_name', '')), '') is not null and char_length(btrim(p_f ->> 'full_name')) > 120 then
    v_err := v_err || jsonb_build_object('full_name', 'Name is too long (max 120 characters).');
  end if;
  if nullif(p_f ->> 'date_of_birth', '') is not null then
    begin
      v_dob := (p_f ->> 'date_of_birth')::date;
      if v_dob > (now() at time zone (select public.academy_tz()))::date then
        v_err := v_err || jsonb_build_object('date_of_birth', 'Date of birth cannot be in the future.');
      elsif v_dob < date '1900-01-01' then
        v_err := v_err || jsonb_build_object('date_of_birth', 'Check the year of birth.');
      end if;
    exception when others then
      v_err := v_err || jsonb_build_object('date_of_birth', 'Enter a valid date.');
    end;
  end if;
  if nullif(btrim(coalesce(p_f ->> 'email', '')), '') is not null
     and (char_length(p_f ->> 'email') > 254 or btrim(p_f ->> 'email') !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$') then
    v_err := v_err || jsonb_build_object('email', 'Enter a valid e-mail address.');
  end if;
  foreach v_k in array array['parent_phone', 'student_phone', 'personal_phone'] loop
    if nullif(btrim(coalesce(p_f ->> v_k, '')), '') is not null and not public.contact_phone_ok(btrim(p_f ->> v_k)) then
      v_err := v_err || jsonb_build_object(v_k, 'Enter a 10-digit phone number, or + and the country code for a number abroad.');
    end if;
  end loop;
  if nullif(btrim(coalesce(p_f ->> 'designation', '')), '') is not null and char_length(btrim(p_f ->> 'designation')) > 80 then
    v_err := v_err || jsonb_build_object('designation', 'Designation is too long (max 80 characters).');
  end if;
  if p_kind = 'staff' and p_f ? 'emergency_contacts' then
    if jsonb_typeof(p_f -> 'emergency_contacts') <> 'array' or jsonb_array_length(p_f -> 'emergency_contacts') > 5 then
      v_err := v_err || jsonb_build_object('emergency_contacts', 'Up to 5 emergency contacts.');
    else
      for v_ec in select * from jsonb_array_elements(p_f -> 'emergency_contacts') loop
        v_i := v_i + 1;
        if nullif(btrim(coalesce(v_ec ->> 'phone', '')), '') is null or not public.contact_phone_ok(btrim(v_ec ->> 'phone')) then
          v_err := v_err || jsonb_build_object('emergency_contacts', format('Emergency contact %s needs a valid phone number.', v_i));
        elsif nullif(btrim(coalesce(v_ec ->> 'name', '')), '') is null then
          v_err := v_err || jsonb_build_object('emergency_contacts', format('Emergency contact %s needs a name.', v_i));
        end if;
      end loop;
    end if;
  end if;
  -- mandatory (toggle ON)
  if p_required then
    v_req := case when p_kind = 'student' then array['full_name', 'date_of_birth', 'email', 'parent_phone']
                  else array['full_name', 'designation', 'date_of_birth', 'email', 'personal_phone'] end;
    foreach v_k in array v_req loop
      if nullif(btrim(coalesce(p_f ->> v_k, '')), '') is null and not v_err ? v_k then
        v_err := v_err || jsonb_build_object(v_k, 'Required.');
      end if;
    end loop;
  end if;
  return v_err;
end $function$;

-- public.demo_seed(uuid,jsonb)
CREATE OR REPLACE FUNCTION public.demo_seed(p_actor uuid, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_c        jsonb;
  v_s        jsonb;
  v_b        jsonb;
  v_coach    jsonb := '{}'::jsonb;      -- level → profile id
  v_keys     jsonb := '{}'::jsonb;      -- level → engine key
  v_id       uuid;
  v_created  int := 0;
  v_updated  int := 0;
  v_batches  int := 0;
  v_prio     uuid[];
  v_cfg      jsonb;
  v_manifest jsonb;
  v_codes    jsonb;
  v_r        jsonb;
  v_now      text := to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
begin
  perform public.require_staff_actor(p_actor);
  perform set_config('request.jwt.claim.sub', p_actor::text, true);
  perform set_config('clevermate.source', 'seed:demo', true);

  -- Coaches: scheduling rules, exactly one level each (first choice for it).
  for v_c in select * from jsonb_array_elements(p -> 'coaches') loop
    v_id := (v_c ->> 'profile_id')::uuid;
    if not exists (select 1 from public.profiles pr where pr.id = v_id and pr.is_demo) then
      raise exception 'Coach % is not a demo account.', v_c ->> 'engine_key' using errcode = '42501';
    end if;
    insert into public.coach_scheduling (profile_id, engine_key, is_demo) values (v_id, v_c ->> 'engine_key', true)
    on conflict (profile_id) do nothing;
    update public.coach_scheduling set
      engine_key = v_c ->> 'engine_key', is_demo = true,
      general_availability = public.availability_clean(v_c -> 'general'),
      preferred_availability = public.availability_clean(v_c -> 'preferred'),
      morning_availability = public.availability_clean(v_c -> 'morning'),
      updated_by = p_actor, updated_at = now()
    where profile_id = v_id and (engine_key, is_demo, general_availability, preferred_availability, morning_availability)
          is distinct from (v_c ->> 'engine_key', true, public.availability_clean(v_c -> 'general'),
                            public.availability_clean(v_c -> 'preferred'), public.availability_clean(v_c -> 'morning'));
    -- one level only: drop any other level, then put the coach first at theirs (other coaches keep their order).
    -- An assistant ("assist": true, listed after the main coaches) goes second, right after the level's main coach,
    -- so the engine uses them when the main coach is full; students and batches stay with the main coach.
    delete from public.coach_level_priority where profile_id = v_id and level <> (v_c ->> 'level')::smallint;
    select coalesce(array_agg(lp.profile_id order by lp.rank) filter (where lp.profile_id <> v_id), '{}')
    into v_prio from public.coach_level_priority lp where lp.level = (v_c ->> 'level')::smallint;
    if coalesce((v_c ->> 'assist')::boolean, false) then
      v_prio := v_prio[1:1] || array[v_id] || coalesce(v_prio[2:], '{}');
    else
      v_prio := array[v_id] || v_prio;
    end if;
    perform public.coach_priority_set(p_actor, (v_c ->> 'level')::smallint, v_prio);
    if not coalesce((v_c ->> 'assist')::boolean, false) then
      v_coach := v_coach || jsonb_build_object(v_c ->> 'level', v_id);
      v_keys := v_keys || jsonb_build_object(v_c ->> 'level', v_c ->> 'engine_key');
    end if;
  end loop;

  -- The academy setting the demo needs (morning slots for the Morning students); the previous value is kept once.
  select value::jsonb into v_manifest from scheduler.active_metadata where key = 'demo_seed';
  v_cfg := public.academy_config_json();
  if v_manifest is null then
    v_manifest := jsonb_build_object('first_seeded_at', v_now, 'previous_morning', v_cfg -> 'morning');
  end if;
  if p ? 'morning' and ((v_cfg -> 'morning' ->> 'enabled')::boolean is distinct from (p -> 'morning' ->> 'enabled')::boolean
                        or not (v_cfg -> 'morning' -> 'days') @> (p -> 'morning' -> 'days')) then
    v_cfg := jsonb_set(v_cfg, '{morning,enabled}', p -> 'morning' -> 'enabled');
    v_cfg := jsonb_set(v_cfg, '{morning,days}', (select jsonb_agg(d order by d) from (
      select distinct x::int d from jsonb_array_elements_text((v_cfg -> 'morning' -> 'days') || (p -> 'morning' -> 'days')) x) z));
    v_r := public.academy_config_save(p_actor, v_cfg, (v_cfg ->> 'version')::bigint,
                                      md5(public.academy_config_impact(v_cfg)::text), 'Demo data: morning slots for the Morning students');
    if not coalesce((v_r ->> 'ok')::boolean, false) then
      raise exception 'Could not switch morning slots on: %', v_r ->> 'message';
    end if;
  end if;

  -- Students (matched by name among demo students; never touches a real student).
  for v_s in select * from jsonb_array_elements(p -> 'students') loop
    select s.id into v_id from public.students s where s.is_demo and s.full_name = v_s ->> 'name';
    if v_id is null then
      -- They "joined" on the day of the first seed: the current month gets classes from that day on (never invented
      -- past classes); later seeds keep that date.
      insert into public.students (full_name, level, batch_type, availability, time_preference, assigned_coach_id, batch_id,
                                   joining_date, start_date, is_demo)
      values (v_s ->> 'name', (v_s ->> 'level')::smallint, v_s ->> 'batch_type', v_s -> 'availability', v_s ->> 'time_preference',
              (v_coach ->> (v_s ->> 'level'))::uuid, v_s ->> 'batch_id',
              coalesce(nullif(p ->> 'start_date', '')::date, (now() at time zone (select public.academy_tz()))::date),
              nullif(p ->> 'start_date', '')::date, true);
      v_created := v_created + 1;
    else
      update public.students s set
        level = (v_s ->> 'level')::smallint, batch_type = v_s ->> 'batch_type', availability = v_s -> 'availability',
        time_preference = v_s ->> 'time_preference', assigned_coach_id = (v_coach ->> (v_s ->> 'level'))::uuid,
        batch_id = v_s ->> 'batch_id', status = 'current', level_unresolved = false
      where s.id = v_id
        and (s.level, s.batch_type, s.availability, s.time_preference, s.assigned_coach_id, s.batch_id, s.status::text, s.level_unresolved)
            is distinct from ((v_s ->> 'level')::smallint, v_s ->> 'batch_type', public.availability_clean(v_s -> 'availability'),
                              v_s ->> 'time_preference', (v_coach ->> (v_s ->> 'level'))::uuid, v_s ->> 'batch_id', 'current', false);
      if found then v_updated := v_updated + 1; end if;
    end if;
  end loop;

  -- Master batches in the engine's batch list (batch editor data), by Clevermate ID.
  for v_b in select * from jsonb_array_elements(p -> 'batches') loop
    select coalesce(jsonb_agg(s.student_code order by s.student_code), '[]'::jsonb) into v_codes
    from public.students s where s.is_demo and s.full_name in (select jsonb_array_elements_text(v_b -> 'student_names'));
    insert into scheduler.batches as b (batch_id, batch_name, level, batch_type, fixed_trainer, schedule_timings, student_ids_json, data_json)
    values (v_b ->> 'batch_id', v_b ->> 'batch_name', 'Level ' || (v_b ->> 'level'),
            case when v_b ->> 'batch_type' = 'S' then 'L' else v_b ->> 'batch_type' end, v_keys ->> (v_b ->> 'level'), '', v_codes::text,
            jsonb_build_object('batch_id', v_b ->> 'batch_id', 'batch_name', v_b ->> 'batch_name', 'level', 'Level ' || (v_b ->> 'level'),
                               'batch_type', case when v_b ->> 'batch_type' = 'S' then 'L' else v_b ->> 'batch_type' end,
                               'fixed_trainer', v_keys ->> (v_b ->> 'level'), 'student_ids', v_codes, 'is_demo', true)::text)
    on conflict (batch_id) do update set batch_name = excluded.batch_name, level = excluded.level, batch_type = excluded.batch_type,
      fixed_trainer = excluded.fixed_trainer, student_ids_json = excluded.student_ids_json, data_json = excluded.data_json
    where (b.batch_name, b.level, b.batch_type, b.fixed_trainer, b.student_ids_json, b.data_json)
          is distinct from (excluded.batch_name, excluded.level, excluded.batch_type, excluded.fixed_trainer, excluded.student_ids_json, excluded.data_json);
    if found then v_batches := v_batches + 1; end if;
  end loop;

  v_manifest := v_manifest || jsonb_build_object('coach_ids', (select coalesce(jsonb_agg(x), '[]'::jsonb) from jsonb_each_text(v_coach) e(k, x)));
  insert into scheduler.active_metadata (key, value) values ('demo_seed', v_manifest::text)
  on conflict (key) do update set value = excluded.value where scheduler.active_metadata.value is distinct from excluded.value;

  if v_created + v_updated + v_batches > 0 then
    perform public.write_audit(p_actor, 'demo.seeded', 'demo', null,
      jsonb_build_object('module', 'people', 'page', 'seed:demo', 'students_created', v_created, 'students_updated', v_updated,
                         'batches_changed', v_batches, 'demo', true));
  end if;
  return jsonb_build_object('ok', true, 'students_created', v_created, 'students_updated', v_updated, 'batches_changed', v_batches,
    'students', (select count(*) from public.students where is_demo), 'coaches', (select count(*) from public.profiles where is_demo));
end $function$;

-- public.fees_record_payment(uuid,uuid,integer,integer,numeric,date,text,boolean)
CREATE OR REPLACE FUNCTION public.fees_record_payment(p_actor uuid, p_student uuid, p_year integer, p_month integer, p_amount numeric, p_paid_on date, p_remarks text, p_new_instalment boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_fee numeric; v_amount numeric := p_amount; v_n int; v_id uuid; v_exists int;
begin
  perform public.fees_require(p_actor);
  if p_year not between 2000 and 2200 or p_month not between 1 and 12 then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', 'Invalid month.');
  end if;
  if not exists (select 1 from public.students where id = p_student) then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', 'Student not found.');
  end if;
  if p_paid_on is not null and p_paid_on > (now() at time zone (select public.academy_tz()))::date + 1 then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', 'The payment date cannot be in the future.');
  end if;
  -- Serialise payments of one student (two admins clicking the same cell).
  perform 1 from public.students where id = p_student for update;
  select count(*) into v_exists from public.fee_payments where student_id = p_student and year = p_year and month = p_month and status = 'active';
  if v_exists > 0 and not coalesce(p_new_instalment, false) then
    return jsonb_build_object('ok', false, 'error', 'conflict', 'status', 409,
      'message', 'This month already has a payment. Record it as a further instalment, or edit the existing payment.');
  end if;
  v_fee := public.fee_for_month(p_student, p_year, p_month);
  if v_amount is null then
    if v_fee is null then
      return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', 'Enter the amount (no monthly fee is set for this student).');
    end if;
    v_amount := case when v_exists > 0 then greatest(v_fee - coalesce((select sum(amount) from public.fee_payments where student_id = p_student and year = p_year and month = p_month and status = 'active'), 0), 0) else v_fee end;
  end if;
  if v_amount < 0 or v_amount > 10000000 then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', 'Enter an amount of 0 or more.');
  end if;
  select coalesce(max(instalment_no), 0) + 1 into v_n from public.fee_payments where student_id = p_student and year = p_year and month = p_month and status = 'active';
  insert into public.fee_payments (student_id, year, month, instalment_no, amount, paid_on, remarks, created_by, updated_by)
  values (p_student, p_year, p_month, v_n, round(v_amount, 2), coalesce(p_paid_on, (now() at time zone (select public.academy_tz()))::date),
          left(nullif(btrim(coalesce(p_remarks, '')), ''), 500), p_actor, p_actor)
  returning id into v_id;
  perform public.fee_log(p_actor, 'payment_recorded', p_student, p_year, p_month, v_id, null,
    jsonb_build_object('amount', round(v_amount, 2), 'paid_on', coalesce(p_paid_on, (now() at time zone (select public.academy_tz()))::date), 'instalment_no', v_n), null);
  return jsonb_build_object('ok', true, 'id', v_id, 'instalment_no', v_n, 'amount', round(v_amount, 2));
end $function$;

-- public.ist_today()
CREATE OR REPLACE FUNCTION public.ist_today()
 RETURNS date
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select (now() at time zone (select public.academy_tz()))::date
$function$;

-- public.level_history_backfill()
CREATE OR REPLACE FUNCTION public.level_history_backfill()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_n int;
begin
  with ch as (
    select a.target_id::uuid as student_id, a.action_timestamp, a.actor_user_id,
           case when (a.metadata -> 'changes' -> 'level' ->> 'from') ~ '^\d+$' then (a.metadata -> 'changes' -> 'level' ->> 'from')::smallint end as lv_from,
           (a.metadata -> 'changes' -> 'level' ->> 'to')::smallint as lv_to
    from public.audit_logs a
    where a.target_type = 'student' and jsonb_typeof(a.metadata -> 'changes' -> 'level') = 'object'
      and a.target_id ~ '^[0-9a-f-]{36}$'
      and (a.metadata -> 'changes' -> 'level' ->> 'to') ~ '^\d+$'
  ), todo as (
    select s.id, s.level, s.joining_date, s.created_at from public.students s
    where s.level between 1 and 50
      and not exists (select 1 from public.student_level_history h where h.student_id = s.id)
  ), first_change as (
    select distinct on (student_id) student_id, lv_from from ch order by student_id, action_timestamp
  )
  insert into public.student_level_history (student_id, level, from_date, source, changed_by)
  select t.id, coalesce(case when fc.lv_from between 1 and 50 then fc.lv_from end, t.level),
         coalesce(t.joining_date, (t.created_at at time zone (select public.academy_tz()))::date), 'joining', null
  from todo t left join first_change fc on fc.student_id = t.id
  union all
  select ch.student_id, ch.lv_to, (ch.action_timestamp at time zone (select public.academy_tz()))::date, 'audit', ch.actor_user_id
  from ch join todo t on t.id = ch.student_id
  where ch.lv_to between 1 and 50;
  get diagnostics v_n = row_count;
  return v_n;
end $function$;

-- public.student_class_statuses(uuid,date,date,uuid,uuid)
CREATE OR REPLACE FUNCTION public.student_class_statuses(p_actor uuid, p_from date, p_to date, p_student uuid DEFAULT NULL::uuid, p_coach uuid DEFAULT NULL::uuid)
 RETURNS TABLE(session_id uuid, session_key text, class_date date, start_time time without time zone, coach_id uuid, coach_name text, batch_label text, kind text, student_id uuid, student_name text, student_code text, status text, label text, is_compensation boolean, compensation jsonb, case_id uuid, case_status text, case_kind text, case_compensation jsonb, holiday_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_staff boolean := public.actor_is_staff(p_actor);
begin
  if public.actor_role(p_actor) is null then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 93 then
    raise exception 'Give a date range of at most three months.' using errcode = '22023';
  end if;
  return query
  select cs.id, cs.session_key, cs.class_date, cs.start_time, cs.coach_id, cs.coach_name, cs.batch_label, cs.kind,
         st.id, st.full_name, st.student_code,
         x.status,
         case x.status
           when 'attended' then 'Attended'
           when 'absent' then 'Absent'
           when 'absent_compensated' then
             format('Absent — %s, %s → C on %s', coalesce(cs.batch_label, 'class'),
                    to_char(cs.class_date, 'Dy DD Mon') || ' ' || ltrim(to_char(cs.start_time, 'HH12:MI AM'), '0'),
                    coalesce(to_char((ac.compensation ->> 'date')::date, 'Dy DD Mon'), '?') ||
                    coalesce(' ' || ltrim(to_char(public.clock_to_time(ac.compensation ->> 'start_time'), 'HH12:MI AM'), '0'), ''))
           when 'absent_pending' then 'Absent (waiting for approval)'
           when 'pending' then 'Waiting for approval'
           when 'not_submitted' then 'Not submitted'
           when 'holiday' then 'Holiday' || coalesce(' — ' || h.name, '')
           when 'cancelled' then 'Cancelled'
           else 'Scheduled' end,
         css.compensation is not null, css.compensation, ac.id, ac.status, ac.kind, ac.compensation, h.name
  from public.class_sessions cs
  join public.class_session_students css on css.session_id = cs.id
  join public.students st on st.id = css.student_id
  left join public.absence_cases ac on ac.student_id = css.student_id and ac.session_key = cs.session_key
  left join public.holidays h on h.id = cs.holiday_id
  cross join lateral (
    select case
      when cs.status = 'cancelled' then case when cs.cancel_reason = 'holiday' then 'holiday' else 'cancelled' end
      when exists (select 1 from public.attendance_records ar where ar.student_id = css.student_id and ar.session_key = cs.session_key and ar.status = 'active') then 'attended'
      when ac.id is not null and ac.status = 'rescheduled' then 'absent_compensated'
      when ac.id is not null and ac.status in ('open', 'on_hold', 'cancelled') then 'absent'
      when exists (select 1 from public.attendance_requests rq where rq.session_key = cs.session_key and rq.status = 'pending'
                   and exists (select 1 from public.attendance_request_students rs where rs.request_id = rq.id and rs.student_id = css.student_id)) then 'pending'
      when exists (select 1 from public.attendance_requests rq where rq.session_key = cs.session_key and rq.status = 'pending') then 'absent_pending'
      when (cs.class_date + cs.start_time) < (now() at time zone (select public.academy_tz())) then 'not_submitted'
      else 'scheduled' end as status
  ) x
  where cs.class_date between p_from and p_to
    and (p_student is null or css.student_id = p_student)
    and (p_coach is null or cs.coach_id = p_coach)
    and (v_staff or cs.coach_id = p_actor or st.assigned_coach_id = p_actor)
  order by cs.class_date, cs.start_time, st.full_name;
end $function$;

-- public.student_save(uuid,uuid,jsonb)
CREATE OR REPLACE FUNCTION public.student_save(p_actor uuid, p_id uuid, p_fields jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_s    public.students%rowtype;
  v_old  jsonb;
  v_err  jsonb := '{}'::jsonb;
  v_f    jsonb := coalesce(p_fields, '{}'::jsonb) - array['student_code', 'previous_codes', 'status', 'left_on', 'fide_id'];
  v_get  jsonb;
  v_pref text;
  v_lvl  int;
  v_bt   text;
  v_av   jsonb;
  v_k    text;
  v_tz   text;
  v_cr   text;
  v_ocr  numeric;
begin
  perform public.require_staff_actor(p_actor);
  if p_id is not null then
    select * into v_s from public.students where id = p_id for update;
    if not found then
      return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', 'Student not found.');
    end if;
    v_old := to_jsonb(v_s);
  end if;
  v_get := coalesce(v_old, '{}'::jsonb) || v_f;
  v_pref := coalesce(nullif(v_get ->> 'time_preference', ''), 'none');
  v_bt := public.batch_type_code(v_get ->> 'batch_type');
  v_av := case when jsonb_typeof(v_get -> 'availability') = 'object' then v_get -> 'availability' end;
  v_tz := nullif(btrim(coalesce(v_get ->> 'region_timezone', '')), '');
  if upper(coalesce(v_tz, 'IST')) = 'IST' then v_tz := (select public.academy_tz()); end if;
  v_cr := nullif(btrim(coalesce(v_f ->> 'clevermate_credit', '')), '');

  if nullif(btrim(coalesce(v_get ->> 'full_name', '')), '') is null then
    v_err := v_err || jsonb_build_object('full_name', 'Enter the student''s name.');
  elsif char_length(btrim(v_get ->> 'full_name')) > 120 then
    v_err := v_err || jsonb_build_object('full_name', 'Name is too long (max 120 characters).');
  end if;
  begin
    v_lvl := (v_get ->> 'level')::int;
  exception when others then v_lvl := null; end;
  if v_lvl is null or not exists (select 1 from public.curriculum_levels l where l.level_number = v_lvl and l.active) then
    v_err := v_err || jsonb_build_object('level', 'Choose an active level.');
  end if;
  -- a hidden type can only stay where it is (a past student's)
  if not exists (select 1 from public.academy_batch_types b where b.code = v_bt
                 and (b.active or (v_bt = v_old ->> 'batch_type' and v_old ->> 'status' = 'past'))) then
    v_err := v_err || jsonb_build_object('batch_type', app_private.batch_type_choice());
  end if;
  if v_pref not in ('evening', 'morning', 'sunday', 'none') then
    v_err := v_err || jsonb_build_object('time_preference', 'Choose Evening, Morning, Sunday or No preference.');
  end if;
  if v_av is null then
    v_err := v_err || jsonb_build_object('availability', 'Set the weekly availability (a time window, or unavailable, for each day).');
  elsif not exists (select 1 from jsonb_each(v_av) d where jsonb_typeof(d.value) = 'array' and jsonb_array_length(d.value) > 0) then
    v_err := v_err || jsonb_build_object('availability', 'Give at least one day with a time window.');
  elsif p_id is null or v_f ? 'availability' or v_f ? 'time_preference' then
    -- only the changed availability is checked against today's hours (an untouched old record is not refused)
    v_err := v_err || public.availability_errors(v_av, v_pref = 'morning');
  end if;
  v_err := v_err || public.fide_errors(v_f);
  if (p_id is null or v_f ? 'region_timezone') and not public.is_time_zone(v_tz) then
    v_err := v_err || jsonb_build_object('region_timezone', 'Choose a time zone from the list.');
  end if;
  if v_cr is not null and (v_cr !~ '^\d{1,8}(\.\d{1,2})?$') then
    v_err := v_err || jsonb_build_object('clevermate_credit', 'Credit is a number of 0 or more, with up to 2 decimals.');
  end if;
  foreach v_k in array array['chesscom_username', 'lichess_username'] loop
    if nullif(btrim(coalesce(v_get ->> v_k, '')), '') is not null and btrim(v_get ->> v_k) !~ '^[A-Za-z0-9_-]{2,30}$' then
      v_err := v_err || jsonb_build_object(v_k, 'Letters, numbers, "_" and "-" only (2–30).');
    end if;
  end loop;
  if nullif(v_get ->> 'preferred_coach_id', '') is not null and (p_id is null or v_f ? 'preferred_coach_id')
     and not public.is_active_coach((v_get ->> 'preferred_coach_id')::uuid) then
    v_err := v_err || jsonb_build_object('preferred_coach_id', 'Choose an active coach.');
  end if;
  if nullif(v_get ->> 'assigned_coach_id', '') is not null and (p_id is null or v_f ? 'assigned_coach_id')
     and not public.is_active_coach((v_get ->> 'assigned_coach_id')::uuid) then
    v_err := v_err || jsonb_build_object('assigned_coach_id', 'Choose an active coach.');
  end if;
  if nullif(v_get ->> 'linked_student_id', '') is not null and (v_get ->> 'linked_student_id')::uuid is not distinct from p_id then
    v_err := v_err || jsonb_build_object('linked_student_id', 'A student can''t be linked to themselves.');
  end if;
  if v_err <> '{}'::jsonb then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'status', 422, 'message', 'Some details are missing or invalid.', 'details', v_err);
  end if;

  perform set_config('request.jwt.claim.sub', p_actor::text, true);
  begin
    if p_id is null then
      insert into public.students (full_name, level, batch_type, availability, time_preference, preferred_coach_id, assigned_coach_id,
                                   batch_id, chesscom_username, lichess_username, joining_date,
                                   fide_classical_id, fide_classical, fide_rapid_id, fide_rapid, fide_blitz_id, fide_blitz,
                                   name_keep_exact, start_date, standing_exceptions, linked_student_id, notes, region_timezone)
      values (btrim(v_get ->> 'full_name'), v_lvl, v_bt, v_av, v_pref, nullif(v_get ->> 'preferred_coach_id', '')::uuid,
              nullif(v_get ->> 'assigned_coach_id', '')::uuid, v_get ->> 'batch_id', v_get ->> 'chesscom_username', v_get ->> 'lichess_username',
              coalesce(nullif(v_get ->> 'joining_date', '')::date, public.ist_today()),
              nullif(btrim(coalesce(v_get ->> 'fide_classical_id', '')), ''), nullif(v_get ->> 'fide_classical', '')::smallint,
              nullif(btrim(coalesce(v_get ->> 'fide_rapid_id', '')), ''), nullif(v_get ->> 'fide_rapid', '')::smallint,
              nullif(btrim(coalesce(v_get ->> 'fide_blitz_id', '')), ''), nullif(v_get ->> 'fide_blitz', '')::smallint,
              coalesce((v_get ->> 'name_keep_exact')::boolean, false), nullif(v_get ->> 'start_date', '')::date,
              coalesce((select array_agg(x) from jsonb_array_elements_text(case when jsonb_typeof(v_get -> 'standing_exceptions') = 'array' then v_get -> 'standing_exceptions' else '[]' end) x), '{}'),
              nullif(v_get ->> 'linked_student_id', '')::uuid, v_get ->> 'notes', v_tz)
      returning * into v_s;
    else
      update public.students set
        full_name = btrim(v_get ->> 'full_name'), level = v_lvl, level_unresolved = false, batch_type = v_bt, availability = v_av,
        time_preference = v_pref, preferred_coach_id = nullif(v_get ->> 'preferred_coach_id', '')::uuid,
        assigned_coach_id = nullif(v_get ->> 'assigned_coach_id', '')::uuid, batch_id = v_get ->> 'batch_id',
        chesscom_username = v_get ->> 'chesscom_username', lichess_username = v_get ->> 'lichess_username',
        joining_date = coalesce(nullif(v_get ->> 'joining_date', '')::date, joining_date),
        fide_classical_id = nullif(btrim(coalesce(v_get ->> 'fide_classical_id', '')), ''), fide_classical = nullif(v_get ->> 'fide_classical', '')::smallint,
        fide_rapid_id = nullif(btrim(coalesce(v_get ->> 'fide_rapid_id', '')), ''), fide_rapid = nullif(v_get ->> 'fide_rapid', '')::smallint,
        fide_blitz_id = nullif(btrim(coalesce(v_get ->> 'fide_blitz_id', '')), ''), fide_blitz = nullif(v_get ->> 'fide_blitz', '')::smallint,
        name_keep_exact = coalesce((v_get ->> 'name_keep_exact')::boolean, false), start_date = nullif(v_get ->> 'start_date', '')::date,
        standing_exceptions = coalesce((select array_agg(x) from jsonb_array_elements_text(case when jsonb_typeof(v_get -> 'standing_exceptions') = 'array' then v_get -> 'standing_exceptions' else '[]' end) x), '{}'),
        linked_student_id = nullif(v_get ->> 'linked_student_id', '')::uuid, notes = v_get ->> 'notes', region_timezone = v_tz
      where id = p_id returning * into v_s;
    end if;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'conflict', 'status', 409,
      'message', case when sqlerrm ~ 'chesscom' then 'Another current student already has this chess.com ID.'
                      when sqlerrm ~ 'lichess' then 'Another current student already has this lichess ID.'
                      else 'This student already exists.' end);
  end;

  -- FIDE history: registration values are the baseline; later changes on the form are corrections (features/06 B)
  perform public.fide_form_history(p_actor, 'student', v_s.id, coalesce(v_old, '{}'::jsonb), to_jsonb(v_s), v_s.joining_date);

  -- Clevermate Credit: typed by staff only, never calculated; every change audited before → after
  if v_f ? 'clevermate_credit' then
    select credit into v_ocr from public.student_credits where student_id = v_s.id;
    if v_ocr is distinct from v_cr::numeric then
      insert into public.student_credits as c (student_id, credit, updated_by, updated_at) values (v_s.id, v_cr::numeric, p_actor, now())
      on conflict (student_id) do update set credit = excluded.credit, updated_by = p_actor, updated_at = now();
      perform public.write_audit(p_actor, 'student.credit_changed', 'student', v_s.id::text,
        jsonb_build_object('module', 'people', 'page', 'Students', 'student_code', v_s.student_code, 'name', v_s.full_name,
                           'changes', jsonb_build_object('clevermate_credit', jsonb_build_object('from', v_ocr, 'to', v_cr::numeric))));
    end if;
  end if;
  return jsonb_build_object('ok', true, 'id', v_s.id, 'student_code', v_s.student_code);
end $function$;

-- public.students_before_write()
CREATE OR REPLACE FUNCTION public.students_before_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_type public.academy_batch_types%rowtype;
begin
  if tg_op = 'UPDATE' and pg_trigger_depth() > 1 and auth.uid() is null
     and (new.created_by is distinct from old.created_by or new.updated_by is distinct from old.updated_by
          or new.left_by is distinct from old.left_by or new.assigned_coach_id is distinct from old.assigned_coach_id
          or new.preferred_coach_id is distinct from old.preferred_coach_id or new.linked_student_id is distinct from old.linked_student_id)
     and new.full_name = old.full_name then
    -- Automatic clean-up after an account / student was deleted (foreign key "on delete set null").
    new.updated_at := now();
    return new;
  end if;

  new.full_name         := regexp_replace(btrim(new.full_name), '\s+', ' ', 'g');
  new.chesscom_username := nullif(btrim(coalesce(new.chesscom_username, '')), '');
  new.lichess_username  := nullif(btrim(coalesce(new.lichess_username, '')), '');
  new.student_code      := nullif(upper(btrim(coalesce(new.student_code, ''))), '');
  new.region_timezone   := case when upper(btrim(coalesce(new.region_timezone, ''))) in ('', 'IST') then (select public.academy_tz())
                                else btrim(new.region_timezone) end;
  new.notes             := nullif(btrim(coalesce(new.notes, '')), '');
  new.fide_id           := nullif(btrim(coalesce(new.fide_id, '')), '');
  new.fide_classical_id := nullif(btrim(coalesce(new.fide_classical_id, '')), '');
  new.fide_rapid_id     := nullif(btrim(coalesce(new.fide_rapid_id, '')), '');
  new.fide_blitz_id     := nullif(btrim(coalesce(new.fide_blitz_id, '')), '');
  new.batch_id          := nullif(btrim(coalesce(new.batch_id, '')), '');
  new.batch_type        := nullif(btrim(coalesce(new.batch_type, '')), '');
  if new.batch_type is not null then
    select * into v_type from public.academy_batch_types b where b.code = public.batch_type_code(new.batch_type);
    if not found then
      raise exception 'There is no batch type "%".', new.batch_type using errcode = '22023';
    end if;
    new.batch_type := v_type.code;
    if not v_type.active and new.status is distinct from 'past'
       and (tg_op = 'INSERT' or new.batch_type is distinct from old.batch_type or old.status = 'past') then
      raise exception 'The batch type % is hidden. Choose another one.', v_type.name using errcode = '22023';
    end if;
  end if;
  if (tg_op = 'INSERT' or new.level is distinct from old.level)
     and not exists (select 1 from public.curriculum_levels l where l.level_number = new.level) then
    raise exception 'There is no level %.', new.level using errcode = '22023';
  end if;
  new.standing_exceptions := coalesce((select array_agg(x) from (
      select distinct left(regexp_replace(btrim(e), '\s+', ' ', 'g'), 120) x from unnest(coalesce(new.standing_exceptions, '{}')) e
      where nullif(btrim(e), '') is not null) y), '{}');
  new.previous_codes := coalesce(new.previous_codes, '{}');
  if new.availability is not null then
    new.availability := public.availability_clean(new.availability);
  end if;

  if new.joining_date > current_date + 31 then
    raise exception 'Joining date can''t be more than a month in the future.' using errcode = '22023';
  end if;

  -- Clevermate ID: given once (the batch type's start, CM + code unless it has its own, + level + number), never changed afterwards — not even by a
  -- conversion or a level change (owner Q55). A student saved without a batch type gets it when the type is saved.
  if tg_op = 'INSERT' and new.student_code is null then
    new.student_code := public.next_clevermate_id(new.batch_type, new.level);
  elsif tg_op = 'UPDATE' and old.student_code is not null and new.student_code is distinct from old.student_code then
    raise exception 'A student''s Clevermate ID (%) can''t be changed.', old.student_code using errcode = '42501';
  elsif tg_op = 'UPDATE' and old.student_code is null and new.student_code is null then
    new.student_code := public.next_clevermate_id(new.batch_type, new.level);
  end if;
  if tg_op = 'UPDATE' then
    new.previous_codes := old.previous_codes;   -- old IDs are kept for good (only the ID re-issue migration adds them)
  end if;

  if new.assigned_coach_id is not null
     and (tg_op = 'INSERT' or new.assigned_coach_id is distinct from old.assigned_coach_id)
     and not public.is_active_coach(new.assigned_coach_id) then
    raise exception 'Students can only be assigned to an active coach.' using errcode = '42501';
  end if;
  if new.preferred_coach_id is not null
     and (tg_op = 'INSERT' or new.preferred_coach_id is distinct from old.preferred_coach_id)
     and not public.is_active_coach(new.preferred_coach_id) then
    raise exception 'The preferred coach must be an active coach.' using errcode = '42501';
  end if;
  if new.linked_student_id is not null and new.linked_student_id = new.id then
    raise exception 'A student can''t be linked to themselves.' using errcode = '22023';
  end if;

  if tg_op = 'INSERT' then
    new.status     := coalesce(new.status, 'current');
    if new.status = 'current' then
      new.left_at := null;
      new.left_by := null;
      new.left_on := null;
    else
      new.left_on := coalesce(new.left_on, (coalesce(new.left_at, now()) at time zone (select public.academy_tz()))::date);
      new.left_at := coalesce(new.left_at, now());
    end if;
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.created_at := coalesce(new.created_at, now());
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.is_demo    := old.is_demo;   -- a record is demo data from birth or never
    if new.status = 'past' and old.status = 'current' then
      -- The leaving date (IST) is the day they left; left_at is that moment (fee months follow it, I6)
      new.left_on := coalesce(new.left_on, public.ist_today());
      new.left_at := least(now(), (new.left_on::timestamp at time zone (select public.academy_tz())));
      new.left_by := coalesce(auth.uid(), nullif(current_setting('clevermate.actor', true), '')::uuid);
    elsif new.status = 'current' and old.status = 'past' then
      new.left_at := null;
      new.left_by := null;
      new.left_on := null;
    elsif new.status = 'past' then
      new.left_on := coalesce(new.left_on, old.left_on);
      new.left_at := case when new.left_on is distinct from old.left_on
                          then least(now(), (new.left_on::timestamp at time zone (select public.academy_tz()))) else old.left_at end;
      new.left_by := old.left_by;
    else
      new.left_at := old.left_at;
      new.left_by := old.left_by;
      new.left_on := null;
    end if;
  end if;
  new.updated_by := coalesce(auth.uid(), nullif(current_setting('clevermate.actor', true), '')::uuid, new.updated_by);
  new.updated_at := now();
  return new;
end $function$;

-- public.students_past_list(uuid)
CREATE OR REPLACE FUNCTION public.students_past_list(p_actor uuid)
 RETURNS TABLE(id uuid, full_name text, name_keep_exact boolean, student_code text, previous_codes text[], level smallint, batch_type text, joining_date date, left_on date, left_reason text, last_class date, attended integer, assigned_coach_id uuid, coach_name text, fide_classical smallint, fide_rapid smallint, fide_blitz smallint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform public.require_staff_actor(p_actor);
  return query
  select s.id, s.full_name, s.name_keep_exact, s.student_code, s.previous_codes, s.level, s.batch_type, s.joining_date,
         coalesce(s.left_on, (s.left_at at time zone (select public.academy_tz()))::date),
         coalesce(nullif(scheduler.try_jsonb(sp.data_json) ->> 'left_reason', ''),
                  (select a.metadata ->> 'reason' from public.audit_logs a where a.action = 'student.left' and a.target_id = s.id::text
                   order by a.action_timestamp desc limit 1)),
         (select max(r.class_date) from public.attendance_records r where r.student_id = s.id and r.status = 'active'),
         (select count(*)::int from public.attendance_records r where r.student_id = s.id and r.status = 'active'),
         s.assigned_coach_id, c.full_name, s.fide_classical, s.fide_rapid, s.fide_blitz
  from public.students s
  left join scheduler.student_prefs sp on sp.student_id = s.id
  left join public.profiles c on c.id = s.assigned_coach_id
  where s.status = 'past' and s.deleted_at is null
  order by coalesce(s.left_on, (s.left_at at time zone (select public.academy_tz()))::date) desc nulls last, s.full_name;
end $function$;

-- public.students_restore(uuid,uuid[])
CREATE OR REPLACE FUNCTION public.students_restore(p_actor uuid, p_students uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_s public.students%rowtype; v_done uuid[] := '{}'; v_codes text[] := '{}'; v_from date; v_back text;
begin
  if public.actor_role(p_actor) is distinct from 'super_admin' then
    raise exception 'Only a Super Admin can restore students.' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_students), 0) = 0 or cardinality(p_students) > 500 then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'status', 422, 'message', 'Choose 1 to 500 students.');
  end if;
  perform set_config('clevermate.actor', p_actor::text, true);
  for v_s in select * from public.students where id = any(p_students) and deleted_at is not null order by id for update loop
    v_back := coalesce(v_s.deleted_snapshot ->> 'status', 'current');
    update public.students
       set status = v_back::public.student_status, deleted_at = null, deleted_by = null, deleted_snapshot = null
     where id = v_s.id;
    v_done := v_done || v_s.id;
    v_codes := v_codes || coalesce(v_s.student_code, '');
    v_from := least(coalesce(v_from, (v_s.deleted_at at time zone (select public.academy_tz()))::date), (v_s.deleted_at at time zone (select public.academy_tz()))::date);
    perform public.write_audit(p_actor, 'student.delete_undone', 'student', v_s.id::text,
      jsonb_build_object('module', 'people', 'page', 'Students', 'student_code', v_s.student_code, 'name', v_s.full_name,
                         'deleted_at', v_s.deleted_at, 'deleted_by', v_s.deleted_by,
                         'changes', jsonb_build_object('lifecycle', jsonb_build_object('from', 'Deleted', 'to', case when v_back = 'past' then 'Left' else 'Active' end))));
  end loop;
  return jsonb_build_object('ok', true, 'count', cardinality(v_done), 'ids', to_jsonb(v_done), 'codes', to_jsonb(v_codes), 'from', v_from);
end $function$;

create or replace view scheduler.engine_decision_history as
 SELECT (id)::text AS change_set_id,
    kind,
    status,
    COALESCE(NULLIF((input ->> 'source'::text), ''::text), kind) AS source,
    to_char((created_at AT TIME ZONE (select public.academy_tz())), 'YYYY-MM-DD"T"HH24:MI:SS'::text) AS created_at,
    to_char((applied_at AT TIME ZONE (select public.academy_tz())), 'YYYY-MM-DD"T"HH24:MI:SS'::text) AS applied_at,
    to_char((undone_at AT TIME ZONE (select public.academy_tz())), 'YYYY-MM-DD"T"HH24:MI:SS'::text) AS undone_at,
    COALESCE(( SELECT jsonb_object_agg(x.k, x.n) AS jsonb_object_agg
           FROM ( SELECT (o.value ->> 'op'::text) AS k,
                    count(*) AS n
                   FROM jsonb_array_elements(
                        CASE
                            WHEN (jsonb_typeof((cs.plan -> 'ops'::text)) = 'array'::text) THEN (cs.plan -> 'ops'::text)
                            ELSE '[]'::jsonb
                        END) o(value)
                  WHERE ((o.value ->> 'op'::text) IS NOT NULL)
                  GROUP BY (o.value ->> 'op'::text)) x), '{}'::jsonb) AS ops,
    (( SELECT count(*) AS count
           FROM jsonb_array_elements(
                CASE
                    WHEN (jsonb_typeof((cs.plan -> 'ops'::text)) = 'array'::text) THEN (cs.plan -> 'ops'::text)
                    ELSE '[]'::jsonb
                END) o(value)
          WHERE ((jsonb_typeof((o.value -> 'violated_rules'::text)) = 'array'::text) AND (jsonb_array_length((o.value -> 'violated_rules'::text)) > 0))))::integer AS rule_exceptions,
    (( SELECT count(*) AS count
           FROM jsonb_array_elements(
                CASE
                    WHEN (jsonb_typeof((cs.plan -> 'ops'::text)) = 'array'::text) THEN (cs.plan -> 'ops'::text)
                    ELSE '[]'::jsonb
                END) o(value)
          WHERE ((o.value ->> 'subtype'::text) = 'manual'::text)))::integer AS manual_ops,
    COALESCE(((plan ->> 'needs_ok'::text))::boolean, false) AS needs_ok,
    NULLIF((plan ->> 'mode'::text), ''::text) AS mode,
    COALESCE(( SELECT array_agg(DISTINCT sid.value ORDER BY sid.value) AS array_agg
           FROM jsonb_array_elements(
                CASE
                    WHEN (jsonb_typeof((cs.plan -> 'ops'::text)) = 'array'::text) THEN (cs.plan -> 'ops'::text)
                    ELSE '[]'::jsonb
                END) o(value),
            LATERAL jsonb_array_elements_text(
                CASE
                    WHEN (jsonb_typeof((o.value -> 'student_ids'::text)) = 'array'::text) THEN (o.value -> 'student_ids'::text)
                    ELSE '[]'::jsonb
                END) sid(value)), '{}'::text[]) AS student_ids,
    COALESCE(( SELECT jsonb_object_agg(x.k, x.n) AS jsonb_object_agg
           FROM ( SELECT (s.value ->> 'tier'::text) AS k,
                    count(*) AS n
                   FROM jsonb_array_elements(
                        CASE
                            WHEN (jsonb_typeof((cs.plan -> 'slots_added'::text)) = 'array'::text) THEN (cs.plan -> 'slots_added'::text)
                            ELSE '[]'::jsonb
                        END) s(value)
                  WHERE ((s.value ->> 'tier'::text) IS NOT NULL)
                  GROUP BY (s.value ->> 'tier'::text)) x), '{}'::jsonb) AS tiers,
    COALESCE(( SELECT jsonb_object_agg(x.k, x.n) AS jsonb_object_agg
           FROM ( SELECT (s.value ->> 'origin'::text) AS k,
                    count(*) AS n
                   FROM jsonb_array_elements(
                        CASE
                            WHEN (jsonb_typeof((cs.plan -> 'slots_added'::text)) = 'array'::text) THEN (cs.plan -> 'slots_added'::text)
                            ELSE '[]'::jsonb
                        END) s(value)
                  WHERE ((s.value ->> 'origin'::text) IS NOT NULL)
                  GROUP BY (s.value ->> 'origin'::text)) x), '{}'::jsonb) AS origins
   FROM public.change_sets cs
  WHERE (status = ANY (ARRAY['applied'::text, 'undone'::text, 'discarded'::text]));

create or replace view scheduler.engine_join_history as
 SELECT s.student_code AS student_id,
    ('Level '::text || s.level) AS level,
    COALESCE(bt.engine_code, main.engine_code) AS batch_type,
    s.joining_date AS joined_on,
        CASE
            WHEN (s.status = 'past'::public.student_status) THEN COALESCE(s.left_on, ((s.left_at AT TIME ZONE (select public.academy_tz())))::date)
            ELSE NULL::date
        END AS left_on
   FROM ((public.students s
     LEFT JOIN public.academy_batch_types bt ON ((bt.code = s.batch_type)))
     LEFT JOIN app_private.main_batch_type main ON (true))
  WHERE ((s.student_code IS NOT NULL) AND (NOT COALESCE(s.is_demo, false)));

create or replace view scheduler.engine_offer_history as
 SELECT s.student_code AS student_id,
    (public.weekday_names())[(w.weekday + 1)] AS weekday,
    w.start_time AS start,
    w.status,
    to_char((w.updated_at AT TIME ZONE (select public.academy_tz())), 'YYYY-MM-DD'::text) AS decided_on
   FROM (public.engine_waiting_list w
     JOIN public.students s ON ((s.id = w.student_id)))
  WHERE ((w.status = ANY (ARRAY['placed'::text, 'declined'::text])) AND (s.student_code IS NOT NULL));

create or replace view scheduler.engine_waiting_list as
 SELECT (w.id)::text AS entry_id,
    s.student_code AS student_id,
    (public.weekday_names())[(w.weekday + 1)] AS weekday,
    w.start_time AS start,
    ('Level '::text || s.level) AS level,
    COALESCE(bt.engine_code, main.engine_code) AS batch_type,
    to_char((w.requested_at AT TIME ZONE (select public.academy_tz())), 'YYYY-MM-DD"T"HH24:MI:SS'::text) AS requested_at,
    w.status,
    (w.change_set_id)::text AS change_set_id,
    ''::text AS note
   FROM (((public.engine_waiting_list w
     JOIN public.students s ON ((s.id = w.student_id)))
     LEFT JOIN public.academy_batch_types bt ON ((bt.code = s.batch_type)))
     LEFT JOIN app_private.main_batch_type main ON (true))
  WHERE ((w.status = ANY (ARRAY['waiting'::text, 'offered'::text])) AND (s.status = 'current'::public.student_status) AND (s.student_code IS NOT NULL));

create or replace view scheduler.students as
 SELECT s.student_code AS student_id,
    s.full_name AS student_name,
    ('Level '::text || s.level) AS student_level,
    COALESCE(bt.engine_code, main.engine_code) AS batch_type,
    s.region_timezone,
    (COALESCE(bt.monthly_quota, cfg.monthly_quota))::integer AS required_classes,
    (((((((base.j - 'schedule_prefs'::text) -
        CASE
            WHEN (s.availability IS NOT NULL) THEN ARRAY['availability'::text, 'mon_pref'::text, 'tue_pref'::text, 'wed_pref'::text, 'thu_pref'::text, 'fri_pref'::text, 'sat_pref'::text, 'sun_pref'::text]
            ELSE '{}'::text[]
        END) - ARRAY['status'::text, 'left_date'::text]) || jsonb_build_object('student_id', s.student_code, 'student_name', s.full_name, 'student_level', ('Level '::text || s.level), 'batch_type', COALESCE(bt.engine_code, main.engine_code), 'batch', COALESCE(bt.engine_code, main.engine_code), 'assigned_batch_id', s.batch_id, 'required_classes', COALESCE(bt.monthly_quota, cfg.monthly_quota), 'requirement_mode',
        CASE
            WHEN (cfg.quota_mode = 'usual_weekdays'::text) THEN 'count_by_weekdays'::text
            ELSE 'fixed'::text
        END, 'level_unresolved', s.level_unresolved, 'batch_type_unresolved', (s.batch_type IS NULL), 'preferred_coach', pc.engine_key, 'standing_exceptions', to_jsonb(s.standing_exceptions), 'linked_student_id', ls.student_code, 'start_date', s.start_date, 'is_morning_available', (s.time_preference = 'morning'::text), 'time_preference', s.time_preference, 'region_timezone', s.region_timezone, 'replan_from', s.replan_from, 'clevermate_student_id', s.id, 'is_demo', s.is_demo, 'schedule_prefs',
        CASE
            WHEN (tp.student_id IS NULL) THEN NULL::jsonb
            ELSE jsonb_build_object('ranked_starts', to_jsonb(tp.ranked_starts), 'strictness', tp.strictness, 'preferred_days', COALESCE(( SELECT jsonb_agg((public.weekday_names())[(d.d + 1)] ORDER BY d.d) AS jsonb_agg
               FROM unnest(tp.preferred_days) d(d)), '[]'::jsonb), 'avoid_back_to_back', tp.avoid_back_to_back, 'keep_routine', tp.keep_routine, 'temporary_overrides', COALESCE(( SELECT jsonb_agg(jsonb_build_object('start', (o.value ->> 'start'::text), 'end', (o.value ->> 'end'::text), 'note', COALESCE((o.value ->> 'note'::text), ''::text), 'availability', public.availability_to_engine((o.value -> 'availability'::text))) ORDER BY (o.value ->> 'start'::text)) AS jsonb_agg
               FROM jsonb_array_elements(tp.temporary_overrides) o(value)), '[]'::jsonb), 'source', tp.source, 'source_note', COALESCE(tp.source_note, ''::text))
        END)) ||
        CASE
            WHEN (s.status = 'past'::public.student_status) THEN jsonb_build_object('status', 'LEFT', 'left_date', COALESCE(s.left_on, ((s.left_at AT TIME ZONE (select public.academy_tz())))::date, public.ist_today()))
            WHEN (upper(COALESCE((base.j ->> 'status'::text), ''::text)) = ANY (ARRAY['ARCHIVED'::text, 'REMOVED_FROM_SCHEDULE'::text])) THEN jsonb_build_object('status', (base.j ->> 'status'::text))
            ELSE jsonb_build_object('status', 'ACTIVE')
        END) ||
        CASE
            WHEN (s.availability IS NOT NULL) THEN jsonb_build_object('availability', public.availability_to_engine(s.availability), 'mon_pref',
            CASE
                WHEN (jsonb_array_length(COALESCE((s.availability -> '0'::text), '[]'::jsonb)) > 0) THEN 'Available'::text
                ELSE 'Not Available'::text
            END, 'tue_pref',
            CASE
                WHEN (jsonb_array_length(COALESCE((s.availability -> '1'::text), '[]'::jsonb)) > 0) THEN 'Available'::text
                ELSE 'Not Available'::text
            END, 'wed_pref',
            CASE
                WHEN (jsonb_array_length(COALESCE((s.availability -> '2'::text), '[]'::jsonb)) > 0) THEN 'Available'::text
                ELSE 'Not Available'::text
            END, 'thu_pref',
            CASE
                WHEN (jsonb_array_length(COALESCE((s.availability -> '3'::text), '[]'::jsonb)) > 0) THEN 'Available'::text
                ELSE 'Not Available'::text
            END, 'fri_pref',
            CASE
                WHEN (jsonb_array_length(COALESCE((s.availability -> '4'::text), '[]'::jsonb)) > 0) THEN 'Available'::text
                ELSE 'Not Available'::text
            END, 'sat_pref',
            CASE
                WHEN (jsonb_array_length(COALESCE((s.availability -> '5'::text), '[]'::jsonb)) > 0) THEN 'Available'::text
                ELSE 'Not Available'::text
            END, 'sun_pref',
            CASE
                WHEN (jsonb_array_length(COALESCE((s.availability -> '6'::text), '[]'::jsonb)) > 0) THEN 'Available'::text
                ELSE 'Not Available'::text
            END)
            WHEN (NOT ((base.j ? 'mon_pref'::text) OR (base.j ? 'availability'::text))) THEN jsonb_build_object('availability', '{}'::jsonb, 'availability_missing', true, 'mon_pref', 'Not Available', 'tue_pref', 'Not Available', 'wed_pref', 'Not Available', 'thu_pref', 'Not Available', 'fri_pref', 'Not Available', 'sat_pref', 'Not Available', 'sun_pref', 'Not Available')
            ELSE '{}'::jsonb
        END))::text AS data_json
   FROM ((((((((public.students s
     LEFT JOIN public.academy_batch_types bt ON ((bt.code = s.batch_type)))
     LEFT JOIN app_private.main_batch_type main ON (true))
     CROSS JOIN ( SELECT academy_settings.monthly_quota,
            academy_settings.quota_mode
           FROM public.academy_settings
          WHERE (academy_settings.id = 1)) cfg)
     LEFT JOIN scheduler.student_prefs p ON ((p.student_id = s.id)))
     LEFT JOIN public.coach_scheduling pc ON ((pc.profile_id = s.preferred_coach_id)))
     LEFT JOIN public.students ls ON ((ls.id = s.linked_student_id)))
     LEFT JOIN public.student_time_prefs tp ON ((tp.student_id = s.id)))
     CROSS JOIN LATERAL ( SELECT COALESCE(
                CASE
                    WHEN (jsonb_typeof(scheduler.try_jsonb(p.data_json)) = 'object'::text) THEN scheduler.try_jsonb(p.data_json)
                    ELSE NULL::jsonb
                END, '{}'::jsonb) AS j) base)
  WHERE ((s.student_code IS NOT NULL) AND (NOT scheduler.legacy_profile()))
UNION ALL
 SELECT s.student_code AS student_id,
    s.full_name AS student_name,
    COALESCE(p.level_name, public.level_to_name(s.level)) AS student_level,
    COALESCE(bt.engine_code, main.engine_code) AS batch_type,
    s.region_timezone,
    p.required_classes,
    p.data_json
   FROM (((public.students s
     JOIN scheduler.student_prefs p ON ((p.student_id = s.id)))
     LEFT JOIN public.academy_batch_types bt ON ((bt.code = s.batch_type)))
     LEFT JOIN app_private.main_batch_type main ON (true))
  WHERE ((s.status = 'current'::public.student_status) AND (s.student_code IS NOT NULL) AND scheduler.legacy_profile());
