-- Dynamic academy configuration, step 2 (docs/features/14_dynamic_academy_config.md): any number of levels (1 to 50) and of
-- batch types (codes of 1 to 4 letters). For Clevermate nothing changes: the same ten levels and three types, the same
-- IDs, the same rows for the engine (web/scripts/db/levelsAndTypes.test.ts compares them before and after).
--   • the fixed lists (levels 1 to 10, letters I / S / G) are replaced by the academy's own levels and types. The column rules
--     only check the form; whether a level or type exists is checked where it is written (a student: the trigger)
--   • a batch type is found by its code, the engine's code for it (Squad: L), another spelling or its name
--     (public.batch_type_code); nothing reads a first letter
--   • Settings can add, order and hide levels and types. Nothing in use is deleted or hidden: the preview lists who must move
--   • a type may have its own number of classes a month and its own start of the student IDs
--   • new rule for classes under the minimum: "allow" (not shown), next to flag and block
-- Safe to run more than once.

-- ───────────────────────────── Column rules: the form only ─────────────────────────────
do $$
declare v record;
begin
  for v in select * from (values
    ('batch_topics', 'batch_topics_level_number_check', 'level_number'),
    ('class_handovers', 'class_handovers_level_number_check', 'level_number'),
    ('class_sessions', 'class_sessions_level_check', 'level'),
    ('coach_attendance_records', 'coach_attendance_records_level_number_check', 'level_number'),
    ('compensation_requests', 'compensation_requests_level_check', 'level'),
    ('curriculum_levels', 'curriculum_levels_level_number_check', 'level_number'),
    ('level_names', 'level_names_level_check', 'level'),
    ('student_level_history', 'student_level_history_level_check', 'level'),
    ('student_topic_marks', 'student_topic_marks_level_number_check', 'level_number'),
    ('students', 'students_level_check', 'level')) x(tab, rule, col) loop
    execute format('alter table public.%I drop constraint if exists %I, add constraint %I check (%I between 1 and 50)', v.tab, v.rule, v.rule, v.col);
  end loop;
  for v in select * from (values
    ('academy_batch_types', 'academy_batch_types_code_check', 'code'),
    ('academy_batch_types', 'academy_batch_types_engine_code_check', 'engine_code'),
    ('class_sessions', 'class_sessions_batch_type_v2', 'batch_type'),
    ('coach_attendance_records', 'coach_attendance_records_class_type_code_check', 'class_type_code'),
    ('compensation_requests', 'compensation_requests_batch_type_check', 'batch_type'),
    ('student_id_counters', 'student_id_counters_batch_type_check', 'batch_type'),
    ('students', 'students_batch_type_v2', 'batch_type')) x(tab, rule, col) loop
    execute format('alter table public.%I drop constraint if exists %I, add constraint %I check (%I ~ ''^[A-Z]{1,4}$'')', v.tab, v.rule, v.rule, v.col);
  end loop;
end $$;
alter table public.academy_batch_types drop constraint if exists academy_batch_types_under_size_policy_check,
  add constraint academy_batch_types_under_size_policy_check check (under_size_policy in ('flag', 'block', 'allow'));

-- ───────────────────────────── Finding a level or a batch type ─────────────────────────────
/* The batch type a text means: its code, the engine's code for it, another spelling or its name, in small or capital letters.
   Null = none. A hidden type is found too (old records keep theirs). Every word means one type only (cfg_check_batch_types). */
create or replace function public.batch_type_code(p text)
returns text language sql stable security definer set search_path = '' as $$
  select b.code from public.academy_batch_types b
  where upper(btrim(p)) in (b.code, b.engine_code, upper(btrim(b.name)))
     or exists (select 1 from unnest(b.aliases) a where upper(btrim(a)) = upper(btrim(p)))
  order by (b.code = upper(btrim(p))) desc, b.sort_order limit 1
$$;
revoke execute on function public.batch_type_code(text) from public, anon, authenticated;
grant execute on function public.batch_type_code(text) to service_role;

/* The type that is meant when nothing says which one: the biggest shared one (Clevermate: Group). One row. */
create or replace view app_private.main_batch_type as
  select b.code, b.engine_code from public.academy_batch_types b
  order by b.active desc, b.one_on_one, b.max_size desc, b.min_size desc, b.sort_order desc, b.code limit 1;

/* "Choose Individual, Squad or Group." with the academy's own names. */
create or replace function app_private.batch_type_choice()
returns text language sql stable security definer set search_path = '' as $$
  select 'Choose ' || case when count(*) > 1 then string_agg(x.name, ', ' order by x.pos) filter (where x.pos < x.times) || ' or ' else '' end
         || max(x.name) filter (where x.pos = x.times) || '.'
  from (select b.name, row_number() over (order by b.sort_order, b.code) pos, count(*) over () times
        from public.academy_batch_types b where b.active) x
$$;

/* A level by any of its names: a name it ever had ("Level 3", "Beginner 1"), its name in the syllabus or its short name. */
create or replace function public.level_from_name(p_name text)
returns smallint language sql stable set search_path = '' as $$
  select case when exists (select 1 from public.level_names l where lower(l.name) = lower(btrim(p_name)))
    then (select l.level from public.level_names l where lower(l.name) = lower(btrim(p_name)))
    else (select c.level_number from public.curriculum_levels c
          where lower(btrim(p_name)) in (lower(btrim(c.name)), lower(coalesce(c.short_code, 'L' || c.level_number)))
          order by c.level_number limit 1) end
$$;

-- ───────────────────────────── The engine's views: each student's type and number of classes from the configuration ─────────────────────────────
create or replace view scheduler.students as
  select s.student_code                                                          as student_id,
         s.full_name                                                             as student_name,
         'Level ' || s.level                                                     as student_level,
         coalesce(bt.engine_code, main.engine_code) as batch_type,
         s.region_timezone                                                       as region_timezone,
         coalesce(bt.monthly_quota, cfg.monthly_quota)::int                                                  as required_classes,
         (
           (base.j - 'schedule_prefs' - case when s.availability is not null
                          then array['availability', 'mon_pref', 'tue_pref', 'wed_pref', 'thu_pref', 'fri_pref', 'sat_pref', 'sun_pref']
                          else '{}'::text[] end
                   - array['status', 'left_date'])
           || jsonb_build_object(
                'student_id', s.student_code, 'student_name', s.full_name, 'student_level', 'Level ' || s.level,
                'batch_type', coalesce(bt.engine_code, main.engine_code),
                'batch', coalesce(bt.engine_code, main.engine_code),
                'assigned_batch_id', s.batch_id,
                'required_classes', coalesce(bt.monthly_quota, cfg.monthly_quota),
                'requirement_mode', case when cfg.quota_mode = 'usual_weekdays' then 'count_by_weekdays' else 'fixed' end,
                'level_unresolved', s.level_unresolved, 'batch_type_unresolved', s.batch_type is null,
                'preferred_coach', pc.engine_key,
                'standing_exceptions', to_jsonb(s.standing_exceptions),
                'linked_student_id', ls.student_code,
                'start_date', s.start_date,
                'is_morning_available', s.time_preference = 'morning',
                'time_preference', s.time_preference,
                'region_timezone', s.region_timezone,
                'replan_from', s.replan_from,
                'clevermate_student_id', s.id,
                'is_demo', s.is_demo,
                -- Group H, H2: ranked times, strictness, day wishes, temporary changes, source (Engine v2 reads them)
                'schedule_prefs', case when tp.student_id is null then null else jsonb_build_object(
                  'ranked_starts', to_jsonb(tp.ranked_starts), 'strictness', tp.strictness,
                  'preferred_days', coalesce((select jsonb_agg((public.weekday_names())[d + 1] order by d) from unnest(tp.preferred_days) d), '[]'::jsonb),
                  'avoid_back_to_back', tp.avoid_back_to_back, 'keep_routine', tp.keep_routine,
                  'temporary_overrides', coalesce((select jsonb_agg(jsonb_build_object('start', o ->> 'start', 'end', o ->> 'end',
                                                                   'note', coalesce(o ->> 'note', ''), 'availability', public.availability_to_engine(o -> 'availability'))
                                                   order by o ->> 'start') from jsonb_array_elements(tp.temporary_overrides) o), '[]'::jsonb),
                  'source', tp.source, 'source_note', coalesce(tp.source_note, '')) end)
           || case
                when s.status = 'past' then jsonb_build_object('status', 'LEFT', 'left_date',
                  coalesce(s.left_on, (s.left_at at time zone 'Asia/Kolkata')::date, public.ist_today()))
                when upper(coalesce(base.j ->> 'status', '')) in ('ARCHIVED', 'REMOVED_FROM_SCHEDULE') then jsonb_build_object('status', base.j ->> 'status')
                else jsonb_build_object('status', 'ACTIVE') end
           || case
                when s.availability is not null then jsonb_build_object(
                  'availability', public.availability_to_engine(s.availability),
                  'mon_pref', case when jsonb_array_length(coalesce(s.availability -> '0', '[]')) > 0 then 'Available' else 'Not Available' end,
                  'tue_pref', case when jsonb_array_length(coalesce(s.availability -> '1', '[]')) > 0 then 'Available' else 'Not Available' end,
                  'wed_pref', case when jsonb_array_length(coalesce(s.availability -> '2', '[]')) > 0 then 'Available' else 'Not Available' end,
                  'thu_pref', case when jsonb_array_length(coalesce(s.availability -> '3', '[]')) > 0 then 'Available' else 'Not Available' end,
                  'fri_pref', case when jsonb_array_length(coalesce(s.availability -> '4', '[]')) > 0 then 'Available' else 'Not Available' end,
                  'sat_pref', case when jsonb_array_length(coalesce(s.availability -> '5', '[]')) > 0 then 'Available' else 'Not Available' end,
                  'sun_pref', case when jsonb_array_length(coalesce(s.availability -> '6', '[]')) > 0 then 'Available' else 'Not Available' end)
                when not (base.j ? 'mon_pref' or base.j ? 'availability') then jsonb_build_object(
                  'availability', '{}'::jsonb, 'availability_missing', true,
                  'mon_pref', 'Not Available', 'tue_pref', 'Not Available', 'wed_pref', 'Not Available', 'thu_pref', 'Not Available',
                  'fri_pref', 'Not Available', 'sat_pref', 'Not Available', 'sun_pref', 'Not Available')
                else '{}'::jsonb end
         )::text                                                                 as data_json
  from public.students s
  left join public.academy_batch_types bt on bt.code = s.batch_type
  left join app_private.main_batch_type main on true
  cross join (select monthly_quota, quota_mode from public.academy_settings where id = 1) cfg
  left join scheduler.student_prefs p on p.student_id = s.id
  left join public.coach_scheduling pc on pc.profile_id = s.preferred_coach_id
  left join public.students ls on ls.id = s.linked_student_id
  left join public.student_time_prefs tp on tp.student_id = s.id
  cross join lateral (select coalesce(case when jsonb_typeof(scheduler.try_jsonb(p.data_json)) = 'object'
                                           then scheduler.try_jsonb(p.data_json) end, '{}'::jsonb) j) base
  where s.student_code is not null and not scheduler.legacy_profile()
  union all
  -- Reference profile (scheduler test-suite only): the Phase 1 composition
  select s.student_code, s.full_name, coalesce(p.level_name, public.level_to_name(s.level)),
         coalesce(bt.engine_code, main.engine_code), s.region_timezone, p.required_classes, p.data_json
  from public.students s join scheduler.student_prefs p on p.student_id = s.id
  left join public.academy_batch_types bt on bt.code = s.batch_type
  left join app_private.main_batch_type main on true
  where s.status = 'current' and s.student_code is not null and scheduler.legacy_profile();

create or replace view scheduler.engine_waiting_list as
  select w.id::text                                                          as entry_id,
         s.student_code                                                      as student_id,
         (public.weekday_names())[w.weekday + 1]                             as weekday,
         w.start_time                                                        as start,
         'Level ' || s.level                                                 as level,
         coalesce(bt.engine_code, main.engine_code) as batch_type,
         to_char(w.requested_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI:SS') as requested_at,
         w.status,
         w.change_set_id::text                                               as change_set_id,
         ''::text                                                            as note
  from public.engine_waiting_list w
  join public.students s on s.id = w.student_id
  left join public.academy_batch_types bt on bt.code = s.batch_type
  left join app_private.main_batch_type main on true
  where w.status in ('waiting', 'offered') and s.status = 'current' and s.student_code is not null;

create or replace view scheduler.engine_join_history as
  select s.student_code                                                                  as student_id,
         'Level ' || s.level                                                             as level,
         coalesce(bt.engine_code, main.engine_code)     as batch_type,
         s.joining_date                                                                  as joined_on,
         case when s.status = 'past'
              then coalesce(s.left_on, (s.left_at at time zone 'Asia/Kolkata')::date) end as left_on
  from public.students s
  left join public.academy_batch_types bt on bt.code = s.batch_type
  left join app_private.main_batch_type main on true
  where s.student_code is not null and not coalesce(s.is_demo, false);

-- ───────────────────────────── Students ─────────────────────────────
create or replace function public.next_clevermate_id(p_batch_type text, p_level integer)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_bt   text := public.batch_type_code(p_batch_type);
  v_pre  text;
  v_n    int;
  v_code text;
begin
  if v_bt is null or p_level is null or p_level < 1 then
    return null;   -- the ID is given when the batch type is first saved
  end if;
  select coalesce(b.student_id_prefix, 'CM' || b.code) into v_pre from public.academy_batch_types b where b.code = v_bt;
  loop
    insert into public.student_id_counters as c (batch_type, level, last_number) values (v_bt, p_level, 1)
    on conflict (batch_type, level) do update set last_number = c.last_number + 1, updated_at = now()
    returning c.last_number into v_n;
    v_code := v_pre || p_level::text || lpad(v_n::text, 3, '0');
    exit when not exists (select 1 from public.students s where upper(s.student_code) = v_code or v_code = any(s.previous_codes));
  end loop;
  return v_code;
end $$;

create or replace function public.students_before_write()
returns trigger language plpgsql security definer set search_path = '' as $$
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
  new.region_timezone   := case when upper(btrim(coalesce(new.region_timezone, ''))) in ('', 'IST') then 'Asia/Kolkata'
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
      new.left_on := coalesce(new.left_on, (coalesce(new.left_at, now()) at time zone 'Asia/Kolkata')::date);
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
      new.left_at := least(now(), (new.left_on::timestamp at time zone 'Asia/Kolkata'));
      new.left_by := coalesce(auth.uid(), nullif(current_setting('clevermate.actor', true), '')::uuid);
    elsif new.status = 'current' and old.status = 'past' then
      new.left_at := null;
      new.left_by := null;
      new.left_on := null;
    elsif new.status = 'past' then
      new.left_on := coalesce(new.left_on, old.left_on);
      new.left_at := case when new.left_on is distinct from old.left_on
                          then least(now(), (new.left_on::timestamp at time zone 'Asia/Kolkata')) else old.left_at end;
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
end $$;

create or replace function public.student_save(p_actor uuid, p_id uuid, p_fields jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
  if upper(coalesce(v_tz, 'IST')) = 'IST' then v_tz := 'Asia/Kolkata'; end if;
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
end $$;

create or replace function public.student_converted(p_actor uuid, p_student uuid, p_from text, p_to text, p_effective date, p_old_batch text, p_new_batch text, p_new_batch_name text, p_change_set uuid, p_placed boolean, p_released integer, p_request uuid DEFAULT NULL::uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_s public.students%rowtype; v_old public.students%rowtype; v_to text := public.batch_type_code(p_to);
        v_ticket uuid; v_res jsonb; v_err jsonb;
begin
  perform public.require_staff_actor(p_actor);
  v_res := public.lifecycle_request_result(p_request);
  if v_res is not null then return v_res; end if;
  if not exists (select 1 from public.academy_batch_types b where b.code = v_to and b.active) then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'status', 422, 'message', app_private.batch_type_choice());
  end if;
  select * into v_old from public.students where id = p_student for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', 'Student not found.');
  end if;
  v_err := public.joining_date_error(p_student, p_effective, 'The conversion can''t take effect');
  if v_err is not null then return v_err; end if;
  perform set_config('clevermate.actor', p_actor::text, true);
  update public.students set batch_type = v_to, batch_id = nullif(p_new_batch, '') where id = p_student returning * into v_s;
  -- An earlier conversion still waiting is superseded by this one
  perform public.student_ticket_close(p_student, array['conversion_pending'], null, 'converted_again');
  if not coalesce(p_placed, false) then
    v_ticket := public.student_ticket_open(p_actor, p_student, 'conversion_pending', 'convert:' || v_to || ':' || to_char(now(), 'YYYYMMDDHH24MISS'),
      p_effective, jsonb_build_object('from', p_from, 'to', v_to, 'effective_date', p_effective, 'new_batch', nullif(p_new_batch_name, ''),
                                      'released_classes', p_released));
  end if;
  perform public.write_audit(p_actor, 'student.converted', 'student', p_student::text,
    jsonb_build_object('module', 'people', 'page', 'Students', 'student_code', v_s.student_code, 'name', v_s.full_name,
                       'effective_date', p_effective, 'released_classes', p_released, 'placed', coalesce(p_placed, false),
                       'change_set_id', p_change_set, 'ticket_id', v_ticket,
                       'changes', jsonb_build_object('batch_type', jsonb_build_object('from', p_from, 'to', v_to),
                                                     'batch', jsonb_build_object('from', nullif(p_old_batch, ''), 'to', nullif(p_new_batch, '')))));
  v_res := jsonb_build_object('ok', true, 'ticket_id', v_ticket);
  perform public.lifecycle_request_done(p_request, v_res);
  return v_res;
end $$;

create or replace function scheduler.students_view_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_id     uuid;
  v_level  smallint;
  v_unres  boolean;
  v_code   text;
  v_name   text;
  v_d      jsonb;
  v_av     jsonb := null;
  v_ok     boolean := true;
  v_day    text;
  v_wins   jsonb;
  v_pref   text;
  v_list   jsonb;
  v_w      jsonb;
  v_x      jsonb;
  v_i      int;
  v_tp     text;
  v_pc     uuid;
  v_link   uuid;
  v_start  date;
  v_h      public.academy_hours%rowtype;
  v_bt     text;
  v_est    text;
  v_status text;
  v_left   date;
  v_keep   text[] := array['student_id', 'student_name', 'student_level', 'batch_type', 'batch', 'assigned_batch_id', 'required_classes',
                           'requirement_mode', 'level_unresolved', 'batch_type_unresolved', 'preferred_coach', 'standing_exceptions',
                           'linked_student_id', 'start_date', 'is_morning_available', 'time_preference', 'region_timezone',
                           'clevermate_student_id', 'is_demo', 'availability_missing', 'replan_from'];
begin
  perform set_config('clevermate.source', 'scheduler', true);
  if tg_op = 'DELETE' then
    -- "Delete" from the engine = move to Past Students (records are never erased).
    update public.students set status = 'past' where upper(student_code) = upper(old.student_id) and status = 'current';
    return old;
  end if;

  v_code := upper(btrim(new.student_id));
  v_name := left(coalesce(nullif(regexp_replace(btrim(coalesce(new.student_name, '')), '\s+', ' ', 'g'), ''), v_code), 120);
  if scheduler.legacy_profile() then
    -- Reference profile (scheduler test-suite only): Phase 1 behaviour, the engine's record kept as it is.
    select l.level, l.unresolved into v_level, v_unres from public.level_names l where lower(l.name) = lower(btrim(coalesce(new.student_level, '')));
    select s.id into v_id from public.students s where upper(s.student_code) = (case when tg_op = 'UPDATE' then upper(old.student_id) else v_code end);
    if v_id is null then
      insert into public.students (full_name, student_code, level, level_unresolved, batch_type, region_timezone)
      values (v_name, v_code, coalesce(v_level, 1), coalesce(v_unres, false) or v_level is null,
              public.batch_type_code(new.batch_type), nullif(btrim(coalesce(new.region_timezone, '')), ''))
      returning id into v_id;
    else
      update public.students s set full_name = v_name, student_code = v_code, level = coalesce(v_level, s.level),
        level_unresolved = coalesce(v_unres, false) or v_level is null,
        batch_type = coalesce(public.batch_type_code(new.batch_type), s.batch_type),
        region_timezone = nullif(btrim(coalesce(new.region_timezone, '')), ''), status = 'current'
      where s.id = v_id;
    end if;
    insert into scheduler.student_prefs (student_id, level_name, required_classes, data_json, updated_at)
    values (v_id, new.student_level, coalesce(new.required_classes, 0), coalesce(new.data_json, '{}'), now())
    on conflict (student_id) do update set level_name = excluded.level_name, required_classes = excluded.required_classes,
      data_json = excluded.data_json, updated_at = now();
    return new;
  end if;
  v_level := (regexp_match(btrim(coalesce(new.student_level, '')), '^Level\s+(\d{1,2})$', 'i'))[1]::smallint;
  if v_level is null then
    select l.level, l.unresolved into v_level, v_unres from public.level_names l where lower(l.name) = lower(btrim(coalesce(new.student_level, '')));
  end if;
  if v_level is not null and not exists (select 1 from public.curriculum_levels c where c.level_number = v_level) then
    v_level := null;
  end if;
  v_bt := public.batch_type_code(new.batch_type);
  v_d := coalesce(case when jsonb_typeof(scheduler.try_jsonb(new.data_json)) = 'object' then scheduler.try_jsonb(new.data_json) end, '{}'::jsonb);
  v_est := upper(btrim(coalesce(v_d ->> 'status', '')));

  -- Availability: the engine's windows (or its day preferences) → {"0": [[from, to]], …}; unreadable → keep as it was.
  if (v_d ? 'availability' and jsonb_typeof(v_d -> 'availability') = 'object' and not coalesce((v_d ->> 'availability_missing')::boolean, false))
     or v_d ? 'mon_pref' then
    v_av := '{}'::jsonb;
    for v_i in 0..6 loop
      v_day := (public.weekday_names())[v_i + 1];
      v_wins := v_d -> 'availability' -> v_day;
      v_pref := btrim(coalesce(v_d ->> (lower(left(v_day, 3)) || '_pref'), ''));
      v_list := '[]'::jsonb;
      if jsonb_typeof(v_wins) = 'array' and jsonb_array_length(v_wins) > 0 then
        for v_w in select * from jsonb_array_elements(v_wins) loop
          v_x := public.window_from_engine(v_w);
          if v_x is null then v_ok := false; else v_list := v_list || jsonb_build_array(v_x); end if;
        end loop;
      elsif lower(v_pref) in ('not available', 'na', 'no', 'off', 'false', '0') then
        v_list := '[]'::jsonb;
      elsif lower(v_pref) in ('', 'no preference', 'any', 'any time', 'anytime', 'flexible', 'all', 'available') then
        select * into v_h from public.academy_hours where weekday = v_i;
        if coalesce(v_h.is_open, false) then v_list := jsonb_build_array(jsonb_build_array(public.hhmm(v_h.opens), public.hhmm(v_h.closes))); end if;
      else
        v_x := public.window_from_engine(to_jsonb(v_pref));
        if v_x is null then v_ok := false; else v_list := jsonb_build_array(v_x); end if;
      end if;
      v_av := v_av || jsonb_build_object(v_i::text, v_list);
    end loop;
    if not v_ok then v_av := null; end if;
  end if;

  v_tp := case when v_d ->> 'time_preference' in ('evening', 'morning', 'sunday', 'none') then v_d ->> 'time_preference'
               when coalesce((v_d ->> 'is_morning_available')::boolean, false) then 'morning' end;
  if nullif(v_d ->> 'preferred_coach', '') is not null then
    select cs.profile_id into v_pc from public.coach_scheduling cs
    where upper(cs.engine_key) = upper(btrim(v_d ->> 'preferred_coach')) or upper(btrim(v_d ->> 'preferred_coach')) = any(cs.aliases) limit 1;
  end if;
  if nullif(v_d ->> 'linked_student_id', '') is not null then
    select ls.id into v_link from public.students ls where upper(ls.student_code) = upper(btrim(v_d ->> 'linked_student_id'));
  end if;
  begin v_start := nullif(v_d ->> 'start_date', '')::date; exception when others then v_start := null; end;
  v_left := public.try_date(v_d ->> 'left_date');

  select s.id, s.status::text into v_id, v_status from public.students s
  where upper(s.student_code) = (case when tg_op = 'UPDATE' then upper(old.student_id) else v_code end);

  if v_id is null then
    insert into public.students (full_name, student_code, level, level_unresolved, batch_type, region_timezone, availability,
                                 time_preference, preferred_coach_id, linked_student_id, start_date, standing_exceptions, status, left_on)
    values (v_name, v_code, coalesce(v_level, 1), coalesce(v_unres, false) or v_level is null, v_bt,
            nullif(btrim(coalesce(new.region_timezone, '')), ''), v_av, coalesce(v_tp, 'none'), v_pc, v_link, v_start,
            coalesce((select array_agg(x) from jsonb_array_elements_text(case when jsonb_typeof(v_d -> 'standing_exceptions') = 'array' then v_d -> 'standing_exceptions' else '[]' end) x), '{}'),
            (case when v_est = 'LEFT' then 'past' else 'current' end)::public.student_status, case when v_est = 'LEFT' then coalesce(v_left, public.ist_today()) end)
    returning id into v_id;
  else
    update public.students s set
      full_name        = v_name,
      level            = coalesce(v_level, s.level),
      level_unresolved = coalesce(v_unres, false) or v_level is null,
      batch_type       = coalesce(v_bt, s.batch_type),
      region_timezone  = nullif(btrim(coalesce(new.region_timezone, '')), ''),
      availability     = coalesce(v_av, s.availability),
      time_preference  = coalesce(v_tp, s.time_preference),
      preferred_coach_id = case when v_d ? 'preferred_coach' then v_pc else s.preferred_coach_id end,
      linked_student_id  = case when v_d ? 'linked_student_id' then v_link else s.linked_student_id end,
      start_date       = case when v_d ? 'start_date' then v_start else s.start_date end,
      standing_exceptions = case when jsonb_typeof(v_d -> 'standing_exceptions') = 'array'
                                 then coalesce((select array_agg(x) from jsonb_array_elements_text(v_d -> 'standing_exceptions') x), '{}')
                                 else s.standing_exceptions end,
      -- The engine's Mark as left / Reactivate are the Clevermate status (one lifecycle, features/06 D)
      status           = case when v_est = 'LEFT' then 'past' when s.status = 'past' and v_est = 'ACTIVE' then 'current' else s.status end,
      left_on          = case when v_est = 'LEFT' then coalesce(v_left, s.left_on, public.ist_today()) else s.left_on end
    where s.id = v_id;
  end if;

  -- Engine-only extras (breaks, status history, leaving reason, review notes, …). Typed values are not stored twice.
  v_d := v_d - v_keep;
  if v_est in ('LEFT', 'ACTIVE', '') then
    v_d := v_d - array['status', 'left_date'];
  end if;
  if v_av is not null then
    v_d := v_d - array['availability', 'mon_pref', 'tue_pref', 'wed_pref', 'thu_pref', 'fri_pref', 'sat_pref', 'sun_pref'];
  end if;
  insert into scheduler.student_prefs (student_id, level_name, required_classes, data_json, updated_at)
  values (v_id, new.student_level, coalesce(new.required_classes, 0), v_d::text, now())
  on conflict (student_id) do update set
    level_name = excluded.level_name, required_classes = excluded.required_classes,
    data_json = excluded.data_json, updated_at = now();
  return new;
end $$;

create or replace function public.level_history_backfill()
returns integer language plpgsql security definer set search_path = '' as $$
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
         coalesce(t.joining_date, (t.created_at at time zone 'Asia/Kolkata')::date), 'joining', null
  from todo t left join first_change fc on fc.student_id = t.id
  union all
  select ch.student_id, ch.lv_to, (ch.action_timestamp at time zone 'Asia/Kolkata')::date, 'audit', ch.actor_user_id
  from ch join todo t on t.id = ch.student_id
  where ch.lv_to between 1 and 50;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create or replace function public.students_level_history()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.level is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    insert into public.student_level_history (student_id, level, from_date, source, changed_by)
    values (new.id, new.level, coalesce(new.joining_date, public.att_today()), 'joining',
            coalesce(auth.uid(), nullif(current_setting('clevermate.actor', true), '')::uuid));
  elsif new.level is distinct from old.level then
    insert into public.student_level_history (student_id, level, from_date, source, changed_by)
    values (new.id, new.level, public.att_today(), 'change',
            coalesce(auth.uid(), nullif(current_setting('clevermate.actor', true), '')::uuid));
  end if;
  return new;
end $$;

create or replace function public.scheduler_required_classes()
returns TABLE(student_id uuid, student_code text, required_classes integer) language sql stable security definer set search_path = '' as $$
  select s.id, s.student_code, coalesce(bt.monthly_quota, (select monthly_quota from public.academy_settings where id = 1))::int
  from public.students s left join public.academy_batch_types bt on bt.code = s.batch_type where s.status = 'current'
$$;

-- ───────────────────────────── Coach attendance and tournament targets ─────────────────────────────
create or replace function public.coach_attendance_sync(p_actor uuid, p_month text, p_coach uuid DEFAULT NULL::uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_today    date := public.att_today();
  v_cur      text := to_char(public.att_today(), 'YYYY-MM');
  v_past     boolean;
  v_s        record;
  v_r        public.coach_attendance_records%rowtype;
  v_sug      jsonb;
  v_matched  uuid[] := '{}';
  v_ins      int := 0;
  v_upd      int := 0;
  v_moved    int := 0;
  v_orphaned int := 0;
  v_skipped  int := 0;
  v_snap     jsonb;
  v_present  int;
  -- looked up once per call, not once per class
  v_types    jsonb;
  v_codes    jsonb;
  v_levels   jsonb;
  v_name     text;
  v_type     text;
  v_code     text;
  v_level    text;
  v_origin   text;
  v_ho       record;
  v_absent   int := 0;
  v_base     int := 0;
begin
  if p_actor is not null then
    perform public.require_staff_actor(p_actor);
  end if;
  if p_month is null or p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    raise exception 'Month must be YYYY-MM.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('clevermate.coach_attendance:' || p_month));
  v_past := p_month < v_cur;
  -- the academy's own class-type names (Academy Configuration) and level names, as they are right now
  select coalesce(jsonb_object_agg(bt.code, bt.name), '{}'::jsonb),
         coalesce(jsonb_object_agg(bt.engine_code, bt.code), '{}'::jsonb) || coalesce(jsonb_object_agg(bt.code, bt.code), '{}'::jsonb)
  into v_types, v_codes from public.academy_batch_types bt;
  select coalesce(jsonb_object_agg(x.level::text, x.name), '{}'::jsonb) into v_levels
  from (select distinct on (ln.level) ln.level, ln.name from public.level_names ln where ln.level is not null
        order by ln.level, ln.sort_order, ln.name) x;

  for v_s in
    select cs.id, cs.session_key, cs.class_date, cs.start_time, cs.end_time, cs.coach_id,
           coalesce(nullif(btrim(p.full_name), ''), cs.coach_name, '') as coach_name,
           cs.batch_type as type_code,
           cs.level, cs.level_name, cs.kind, cs.batch_label, cs.tournament, cs.is_compensation,
           cs.status = 'cancelled' as cancelled, cs.cancel_reason,
           -- BREAK_HANDOVER Part 6.2: this class was handed to this coach (a cover class): EXTRA, never in Absolute Attendance
           exists (select 1 from public.class_handovers h where h.status = 'active' and h.session_key = cs.session_key
                    and h.class_date = cs.class_date and h.cover_coach_id = cs.coach_id) as is_cover,
           (cs.cancel_reason = 'coach_leave'
            or exists (select 1 from public.holidays h where h.id = cs.holiday_id and h.scope = 'coaches')) as coach_leave,
           ro.students, ro.ids, ro.n,
           (select count(distinct ar.student_id)::int from public.attendance_records ar
             where ar.session_id = cs.id and ar.status = 'active' and ar.coach_id = cs.coach_id) as present,
           exists (select 1 from public.attendance_requests q where q.session_id = cs.id and q.coach_id = cs.coach_id
                    and q.status in ('approved', 'partially_approved', 'rejected')) as reviewed,
           exists (select 1 from public.attendance_requests q where q.session_id = cs.id and q.coach_id = cs.coach_id
                    and q.status = 'pending') as pending
    from public.class_sessions cs
    left join public.profiles p on p.id = cs.coach_id
    cross join lateral (
      select coalesce(jsonb_agg(jsonb_build_object('id', st.id, 'name', st.full_name, 'code', st.student_code,
                                                   'makeup', css.compensation is not null) order by st.full_name), '[]'::jsonb) as students,
             coalesce(array_agg(st.id order by st.full_name), '{}') as ids,
             count(st.id)::int as n
      from public.class_session_students css join public.students st on st.id = css.student_id
      where css.session_id = cs.id) ro
    where cs.month = p_month and cs.coach_id is not null
      and (p_coach is null or cs.coach_id = p_coach)
      -- a past month: only a coach's first capture
      and (not v_past or not exists (select 1 from public.coach_attendance_records x where x.month = p_month and x.coach_id = cs.coach_id))
    order by cs.class_date, cs.start_time, cs.session_key
  loop
    v_sug := app_private.coach_att_suggest(v_today, v_s.class_date, v_s.cancelled, v_s.cancel_reason, v_s.coach_leave,
                                           v_s.present, v_s.n, v_s.reviewed, v_s.pending);
    v_snap := jsonb_build_object(
      'title', coalesce(nullif(v_s.tournament ->> 'label', ''), v_s.batch_label, v_s.level_name),
      'batch_label', v_s.batch_label,
      'students', v_s.students);
    v_name   := left(v_s.coach_name, 200);
    v_code   := v_codes ->> v_s.type_code;
    v_type   := left(v_types ->> v_code, 80);
    v_level  := left(coalesce(v_s.level_name, v_levels ->> (v_s.level::text)), 80);
    v_origin := case when v_s.is_compensation or v_s.kind = 'extra' or v_s.is_cover then 'EXTRA' else 'REGULAR' end;

    -- this coach's row for this class: the one at the same slot first, else one that can still follow the class
    select * into v_r from public.coach_attendance_records r
    where r.schedule_session_id = v_s.id and r.coach_id = v_s.coach_id
    order by (r.class_date = v_s.class_date and r.start_time = v_s.start_time) desc,
             (r.class_date >= v_today and r.status_source <> 'ADMIN_VERIFIED') desc, r.class_date desc
    limit 1
    for update;

    if not found
       or ((v_r.class_date, v_r.start_time) is distinct from (v_s.class_date, v_s.start_time)
           and (v_r.class_date < v_today or v_r.status_source = 'ADMIN_VERIFIED' or v_past)) then
      -- a new row (first capture, a new class, or a class that moved away from a row that must stay as it was)
      insert into public.coach_attendance_records as r (coach_id, schedule_session_id, session_key, class_date, start_time, end_time,
        coach_name_snapshot, class_type_snapshot, class_type_code, level_snapshot, level_number, batch_or_student_snapshot,
        roster_student_ids, is_tournament, class_origin, status, status_source, student_attendance_summary)
      values (v_s.coach_id, v_s.id, v_s.session_key, v_s.class_date, v_s.start_time, v_s.end_time,
        v_name, v_type, v_code, v_level, v_s.level, v_snap, v_s.ids, v_s.kind = 'tournament', v_origin,
        v_sug ->> 'status', v_sug ->> 'source', v_sug -> 'summary')
      on conflict on constraint coach_attendance_natural_key do nothing
      returning r.id into v_r.id;
      if v_r.id is not null then
        v_ins := v_ins + 1;
        v_matched := v_matched || v_r.id;
      end if;
      continue;
    end if;

    v_matched := v_matched || v_r.id;
    if v_r.status_source = 'ADMIN_VERIFIED' or v_past then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    if v_r.class_date >= v_today then
      -- a class still to come follows the published schedule entirely (written only when something differs)
      if (v_r.class_date, v_r.start_time, v_r.end_time, v_r.session_key, v_r.coach_name_snapshot, v_r.class_type_snapshot,
          v_r.class_type_code, v_r.level_snapshot, v_r.level_number, v_r.batch_or_student_snapshot, v_r.roster_student_ids,
          v_r.is_tournament, v_r.class_origin, v_r.status, v_r.status_source, v_r.student_attendance_summary)
         is distinct from
         (v_s.class_date, v_s.start_time, v_s.end_time, v_s.session_key, v_name, v_type, v_code, v_level, v_s.level::smallint,
          v_snap, v_s.ids, v_s.kind = 'tournament', v_origin, v_sug ->> 'status', v_sug ->> 'source', v_sug -> 'summary') then
        if (v_r.class_date, v_r.start_time) is distinct from (v_s.class_date, v_s.start_time) then
          v_moved := v_moved + 1;
        end if;
        update public.coach_attendance_records r set
          class_date = v_s.class_date, start_time = v_s.start_time, end_time = v_s.end_time, session_key = v_s.session_key,
          coach_name_snapshot = v_name, class_type_snapshot = v_type, class_type_code = v_code, level_snapshot = v_level,
          level_number = v_s.level, batch_or_student_snapshot = v_snap, roster_student_ids = v_s.ids,
          is_tournament = v_s.kind = 'tournament', class_origin = v_origin,
          status = v_sug ->> 'status', status_source = v_sug ->> 'source', student_attendance_summary = v_sug -> 'summary',
          updated_at = now()
        where r.id = v_r.id;
        v_upd := v_upd + 1;
      end if;
    else
      -- the class took place: its snapshot stays; only the suggestion may change (from its own roster)
      v_sug := app_private.coach_att_suggest(v_today, v_r.class_date, v_s.cancelled, v_s.cancel_reason, v_s.coach_leave,
                                             v_s.present, cardinality(v_r.roster_student_ids), v_s.reviewed, v_s.pending);
      if (v_r.status, v_r.status_source, v_r.student_attendance_summary)
         is distinct from (v_sug ->> 'status', v_sug ->> 'source', v_sug -> 'summary') then
        update public.coach_attendance_records r set
          status = v_sug ->> 'status', status_source = v_sug ->> 'source', student_attendance_summary = v_sug -> 'summary', updated_at = now()
        where r.id = v_r.id;
        v_upd := v_upd + 1;
      end if;
    end if;
  end loop;

  -- Rows whose class is no longer in this coach's schedule (removed, given to another coach, moved): CANCELLED unless
  -- the students' official attendance with this coach says the class took place. Never in a past month.
  if not v_past then
    for v_r in
      select r.* from public.coach_attendance_records r
      where r.month = p_month and (p_coach is null or r.coach_id = p_coach)
        and r.status_source <> 'ADMIN_VERIFIED'
        and not exists (select 1 from unnest(v_matched) m(id) where m.id = r.id)
      for update of r
    loop
      select count(distinct ar.student_id)::int into v_present from public.attendance_records ar
      where v_r.schedule_session_id is not null and ar.session_id = v_r.schedule_session_id and ar.status = 'active'
        and ar.coach_id = v_r.coach_id;
      -- BREAK_HANDOVER Part 6.1 (owner 2026-12-14): the class was handed over because this coach is on a break / a
      -- short leave → Absent (Break) / Absent (Leave), no attendance credit. Confirming the handover is the admin's
      -- decision; Undo of the handover brings the class back and the next sync follows it again.
      select h.leave_type, h.cover_coach_id, coalesce(nullif(btrim(p.full_name), ''), h.cover_coach_key) as cover_name
        into v_ho
      from public.class_handovers h left join public.profiles p on p.id = h.cover_coach_id
      where h.status = 'active' and h.original_coach_id = v_r.coach_id and h.class_date = v_r.class_date
        and (h.session_key = v_r.session_key or (v_r.schedule_session_id is not null
             and h.session_key = (select cs.session_key from public.class_sessions cs where cs.id = v_r.schedule_session_id)))
      order by h.created_at desc limit 1;
      if found and coalesce(v_present, 0) = 0 then
        v_sug := jsonb_build_object('status', 'ABSENT', 'source', 'SCHEDULE_SYNC', 'summary', jsonb_build_object(
          'present', 0, 'expected', cardinality(v_r.roster_student_ids), 'label', null,
          'leave', v_ho.leave_type, 'cover_coach_id', v_ho.cover_coach_id, 'cover_coach', v_ho.cover_name,
          'hint', case v_ho.leave_type when 'break' then 'Absent (Break)' else 'Absent (Leave)' end
                  || ' — handed over to ' || coalesce(v_ho.cover_name, 'another coach')));
        v_absent := v_absent + 1;
      else
        v_sug := app_private.coach_att_suggest(v_today, v_r.class_date, true, 'moved', false, v_present,
                                               cardinality(v_r.roster_student_ids), false, false);
      end if;
      if (v_r.status, v_r.status_source, v_r.student_attendance_summary)
         is distinct from (v_sug ->> 'status', v_sug ->> 'source', v_sug -> 'summary') then
        update public.coach_attendance_records r set
          status = v_sug ->> 'status', status_source = v_sug ->> 'source', student_attendance_summary = v_sug -> 'summary', updated_at = now()
        where r.id = v_r.id;
        v_orphaned := v_orphaned + 1;
      end if;
    end loop;
  end if;

  -- BREAK_HANDOVER Part 6.2: each coach's baseline for the month — their own regular classes at the first sync ON OR
  -- AFTER the month's 1st (academy date). A month published ahead (or opened ahead on Coach work) is NOT captured early,
  -- so classes added before the 1st still count. Written once, never changed afterwards.
  insert into public.coach_month_baselines (coach_id, month, baseline_classes, source)
  select r.coach_id, p_month, count(*)::int, case when v_past then 'first_capture_past' else 'first_capture' end
  from public.coach_attendance_records r
  where r.month = p_month and r.coach_id is not null and (p_coach is null or r.coach_id = p_coach)
    and r.class_origin = 'REGULAR' and r.status <> 'CANCELLED'
    and v_today >= to_date(p_month || '-01', 'YYYY-MM-DD')
  group by r.coach_id
  having count(*) > 0
  on conflict (coach_id, month) do nothing;
  get diagnostics v_base = row_count;

  return jsonb_build_object('ok', true, 'month', p_month, 'frozen', v_past, 'inserted', v_ins, 'updated', v_upd, 'moved', v_moved,
                            'no_longer_scheduled', v_orphaned, 'kept', v_skipped, 'absent_handed_over', v_absent, 'baselines', v_base);
end $$;

create or replace function public.tournament_targets_save(p_actor uuid, p_targets jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_k text; v_v jsonb; v_level smallint; v_new smallint; v_old smallint; v_changes jsonb := '{}'::jsonb;
begin
  perform public.lock_require_super(p_actor);
  if p_targets is null or jsonb_typeof(p_targets) <> 'object' then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', 'Send the targets per level.');
  end if;
  for v_k, v_v in select * from jsonb_each(p_targets) loop
    if not exists (select 1 from public.curriculum_levels l where l.level_number::text = v_k) then
      return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', format('There is no level %s.', v_k));
    end if;
    v_level := v_k::smallint;
    if jsonb_typeof(v_v) = 'null' then
      v_new := null;
    elsif jsonb_typeof(v_v) = 'number' and (v_v #>> '{}') ~ '^\d+$' and (v_v #>> '{}')::int between 0 and 100 then
      v_new := (v_v #>> '{}')::smallint;
    else
      return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', format('Level %s: the target is a whole number from 0 to 100, or empty.', v_level));
    end if;
    select target into v_old from public.level_tournament_targets where level_number = v_level for update;
    if not found then
      insert into public.level_tournament_targets (level_number, target, updated_by) values (v_level, v_new, p_actor);
      v_changes := v_changes || jsonb_build_object('level_' || v_level, jsonb_build_object('from', null, 'to', v_new));
    elsif v_old is distinct from v_new then
      update public.level_tournament_targets set target = v_new, updated_by = p_actor, updated_at = now() where level_number = v_level;
      v_changes := v_changes || jsonb_build_object('level_' || v_level, jsonb_build_object('from', v_old, 'to', v_new));
    end if;
  end loop;
  if v_changes <> '{}'::jsonb then
    perform public.write_audit(p_actor, 'settings.tournament_targets_saved', 'settings', 'tournament_targets',
      jsonb_build_object('changes', v_changes, 'module', 'academy_config', 'page', 'Settings · Tournament targets'));
  end if;
  return jsonb_build_object('ok', true, 'changed', v_changes <> '{}'::jsonb);
end $$;

-- ───────────────────────────── Configuration: adding, ordering and hiding levels and types ─────────────────────────────
/* A level or type that is new in the document: what it starts with when the page leaves something out. */
create or replace function app_private.cfg_new_entry(p_topic text, p_item jsonb, p_now jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case p_topic
    when 'batch_types' then jsonb_build_object(
      'one_on_one', false, 'under_size_policy', 'flag', 'aliases', '[]'::jsonb, 'engine_code', p_item -> 'code',
      'sort_order', (select coalesce(max((x ->> 'sort_order')::int), 0) + 1 from jsonb_array_elements(p_now -> 'batch_types') x),
      'monthly_quota', null, 'class_minutes', null, 'level_mixing', null, 'can_run_parallel', false, 'distribution_weight', 1,
      'fill_order', 'fill_existing_first', 'student_id_prefix', null, 'active', true)
    when 'levels' then jsonb_build_object(
      'short_code', null, 'sort_order', p_item -> 'number', 'rating_min', null, 'rating_max', null, 'isolated', false,
      'tournament_day', 'none', 'tournament_group', null, 'active', true)
    else '{}'::jsonb end
$$;

create or replace function app_private.cfg_complete(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_now jsonb := public.academy_config_json();
  v_out jsonb := p;
  v_k   text;
  v_id  text;
begin
  if jsonb_typeof(p) is distinct from 'object' then return p; end if;
  foreach v_k in array array['basics', 'coach_rules', 'timetable'] loop                        -- new topics
    if not p ? v_k then v_out := v_out || jsonb_build_object(v_k, v_now -> v_k); end if;
  end loop;
  if jsonb_typeof(v_out #> '{tournaments,grand}') = 'object' then
    v_out := jsonb_set(v_out, '{tournaments,grand}', (v_now #> '{tournaments,grand}') || (v_out #> '{tournaments,grand}'));
  end if;
  foreach v_k in array array['basics', 'coach_rules', 'timetable', 'morning', 'tournaments', 'scheduling'] loop
    if jsonb_typeof(v_out -> v_k) = 'object' then
      v_out := jsonb_set(v_out, array[v_k], (v_now -> v_k) || (v_out -> v_k));
    end if;
  end loop;
  for v_k, v_id in select x.topic, x.id from (values ('batch_types', 'code'), ('levels', 'number'), ('hours', 'weekday')) x(topic, id) loop
    if jsonb_typeof(v_out -> v_k) = 'array' then
      v_out := jsonb_set(v_out, array[v_k], (
        select coalesce(jsonb_agg(case when jsonb_typeof(n.item) = 'object' then coalesce(o.item, app_private.cfg_new_entry(v_k, n.item, v_now)) || n.item else n.item end
                                  order by n.pos), '[]'::jsonb)
        from jsonb_array_elements(v_out -> v_k) with ordinality n(item, pos)
        left join jsonb_array_elements(v_now -> v_k) o(item) on o.item ->> v_id = n.item ->> v_id));
    end if;
  end loop;
  return v_out;
end $$;

create or replace function app_private.cfg_check_batch_types(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_err   jsonb := '{}'::jsonb;
  v_x     jsonb;
  v_had   public.academy_batch_types%rowtype;
  v_code  text;
  v_codes text[] := '{}';
  v_at    text;
  v_min   int;
  v_max   int;
  v_one   boolean;
begin
  if jsonb_typeof(p -> 'batch_types') is distinct from 'array' then
    return jsonb_build_object('batch_types', 'Batch types are missing.');
  end if;
  for v_x in select * from jsonb_array_elements(p -> 'batch_types') loop
    v_code := coalesce(v_x ->> 'code', '?');
    v_codes := v_codes || v_code;
    v_at := 'batch_types.' || v_code;
    v_min := (v_x ->> 'min_size')::int;
    v_max := (v_x ->> 'max_size')::int;
    v_one := coalesce((v_x ->> 'one_on_one')::boolean, false);
    select * into v_had from public.academy_batch_types b where b.code = v_code;
    if v_code !~ '^[A-Z]{1,4}$' then
      v_err := v_err || jsonb_build_object(v_at || '.code', 'The code has 1–4 capital letters (A–Z).');
    end if;
    if v_had.code is not null and (v_x ->> 'engine_code' is distinct from v_had.engine_code or v_one is distinct from v_had.one_on_one) then
      v_err := v_err || jsonb_build_object(v_at || '.one_on_one', 'Whether a type is one-on-one, and its code, can''t change later. Add a new type instead.');
    elsif v_had.code is null and v_x ->> 'engine_code' is distinct from v_code then
      v_err := v_err || jsonb_build_object(v_at || '.engine_code', 'A new type has one code for everything.');
    end if;
    if nullif(btrim(coalesce(v_x ->> 'name', '')), '') is null or char_length(btrim(v_x ->> 'name')) > 40 then
      v_err := v_err || jsonb_build_object(v_at || '.name', 'Give the batch type a name (up to 40 characters).');
    end if;
    if v_min is null or v_max is null or v_min < 1 or v_max > 50 or v_min > v_max then
      v_err := v_err || jsonb_build_object(v_at || '.size', 'Sizes are 1–50 and the minimum cannot be above the maximum.');
    end if;
    if v_one and (v_min <> 1 or v_max <> 1) then
      v_err := v_err || jsonb_build_object(v_at || '.size', format('%s is always exactly 1 student.', v_x ->> 'name'));
    end if;
    if not v_one and v_max < 2 then
      v_err := v_err || jsonb_build_object(v_at || '.size', 'A shared class needs room for at least 2 students.');
    end if;
    if coalesce(v_x ->> 'under_size_policy', 'flag') not in ('flag', 'block', 'allow') then
      v_err := v_err || jsonb_build_object(v_at || '.under_size_policy', 'Choose flag, block or allow.');
    end if;
    if jsonb_typeof(v_x -> 'aliases') is distinct from 'array' then
      v_err := v_err || jsonb_build_object(v_at || '.aliases', 'Other spellings are missing.');
    elsif jsonb_array_length(v_x -> 'aliases') > 20
          or exists (select 1 from jsonb_array_elements_text(v_x -> 'aliases') a where char_length(btrim(a)) not between 1 and 40) then
      v_err := v_err || jsonb_build_object(v_at || '.aliases', 'Up to 20 other spellings, each with 1–40 characters.');
    end if;
    if coalesce((v_x ->> 'sort_order')::int, 0) not between 1 and 999 then
      v_err := v_err || jsonb_build_object(v_at || '.sort_order', 'The place in the list is 1–999.');
    end if;
    if (v_x ->> 'monthly_quota')::int not between 1 and 31 then
      v_err := v_err || jsonb_build_object(v_at || '.monthly_quota', 'Classes a month are 1–31, or empty for the academy''s number.');
    end if;
    if (v_x ->> 'class_minutes')::int not between 30 and 180 then
      v_err := v_err || jsonb_build_object(v_at || '.class_minutes', 'A class is 30–180 minutes, or empty for the academy''s length.');
    end if;
    if nullif(v_x ->> 'level_mixing', '') not in ('same_level', 'neighbour_levels', 'any') then
      v_err := v_err || jsonb_build_object(v_at || '.level_mixing', 'Choose own level, next level or any level.');
    end if;
    if coalesce((v_x ->> 'distribution_weight')::numeric, 0) not between 0.1 and 10 then
      v_err := v_err || jsonb_build_object(v_at || '.distribution_weight', 'The weight is between 0.1 and 10.');
    end if;
    if coalesce(v_x ->> 'fill_order', '') not in ('fill_existing_first', 'balance_sizes') then
      v_err := v_err || jsonb_build_object(v_at || '.fill_order', 'Choose fill existing classes first, or balance the sizes.');
    end if;
    if nullif(v_x ->> 'student_id_prefix', '') !~ '^[A-Z0-9]{1,8}$' then
      v_err := v_err || jsonb_build_object(v_at || '.student_id_prefix', 'Use 1–8 capital letters or digits for the start of student IDs.');
    end if;
    v_err := v_err || app_private.cfg_check_switches(v_x, v_at, array['can_run_parallel', 'active']);
    if v_one and coalesce((v_x ->> 'can_run_parallel')::boolean, false) then
      v_err := v_err || jsonb_build_object(v_at || '.can_run_parallel', 'In a one-on-one class the coach has only this student, so it can''t run beside another class.');
    end if;
  end loop;

  -- One word, one type: a code, the engine's code, another spelling or a name never means two of them, nor a word the engine keeps.
  select v_err || coalesce(jsonb_object_agg(x.at, x.text), '{}'::jsonb) into v_err from (
    with words as (
      select b ->> 'code' code, w.field, upper(btrim(w.word)) word
      from jsonb_array_elements(p -> 'batch_types') b,
           lateral (select 'code' field, b ->> 'code' word union all select 'code', b ->> 'engine_code' union all select 'name', b ->> 'name'
                    union all select 'aliases', a from jsonb_array_elements_text(case when jsonb_typeof(b -> 'aliases') = 'array' then b -> 'aliases' else '[]' end) a) w
      where b ->> 'code' is not null and nullif(btrim(w.word), '') is not null)
    select format('batch_types.%s.%s', a.code, a.field) at,
           case when min(o.code) is null then format('"%s" is kept for something else. Choose another word.', min(a.word))
                else format('"%s" already means the batch type %s.', min(a.word) filter (where o.code is not null), min(o.code)) end text
    from words a left join words o on o.word = a.word and o.code <> a.code
    where o.code is not null or a.word in ('T', 'MIXED', 'TOURNAMENT', 'UNASSIGNED', 'NONE')
    group by a.code, a.field) x;
  if (select count(distinct c) from unnest(v_codes) c) <> cardinality(v_codes)
     or exists (select 1 from public.academy_batch_types b where b.code <> all (v_codes)) then
    v_err := v_err || jsonb_build_object('batch_types', 'Every batch type must be listed once. A type that is no longer used is hidden, not removed.');
  elsif cardinality(v_codes) > 30 then
    v_err := v_err || jsonb_build_object('batch_types', 'An academy has up to 30 batch types.');
  elsif not exists (select 1 from jsonb_array_elements(p -> 'batch_types') x where x ->> 'active' = 'true') then
    v_err := v_err || jsonb_build_object('batch_types', 'At least one batch type must stay active.');
  end if;
  return v_err;
end $$;

create or replace function app_private.cfg_check_levels(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_err  jsonb := '{}'::jsonb;
  v_x    jsonb;
  v_at   text;
  v_nums int[] := '{}';
begin
  if jsonb_typeof(p -> 'levels') is distinct from 'array' then
    return jsonb_build_object('levels', 'Levels are missing.');
  end if;
  for v_x in select * from jsonb_array_elements(p -> 'levels') loop
    v_at := 'levels.' || coalesce(v_x ->> 'number', '?');
    if coalesce(v_x ->> 'number', '') !~ '^[0-9]{1,2}$' or (v_x ->> 'number')::int not between 1 and 50 then
      v_err := v_err || jsonb_build_object(v_at || '.number', 'Levels are numbered 1–50.');
    else
      v_nums := v_nums || (v_x ->> 'number')::int;
    end if;
    if char_length(btrim(coalesce(v_x ->> 'name', ''))) not between 1 and 80 then
      v_err := v_err || jsonb_build_object(v_at || '.name', 'Give the level a name (up to 80 characters).');
    end if;
    if coalesce((v_x ->> 'sort_order')::int, 0) not between 1 and 999 then
      v_err := v_err || jsonb_build_object(v_at || '.sort_order', 'The place in the list is 1–999.');
    end if;
    if coalesce(v_x ->> 'tournament_day', 'none') not in ('none', 'sunday') then
      v_err := v_err || jsonb_build_object(v_at || '.tournament_day', 'Regular tournaments are on Sunday: choose Sunday or none. A tournament on another day is added by hand.');
    end if;
    if v_x ? 'tournament_group' and jsonb_typeof(v_x -> 'tournament_group') = 'number'
       and (v_x ->> 'tournament_group')::int not between 1 and 20 then
      v_err := v_err || jsonb_build_object(v_at || '.tournament_group', 'Tournament group is 1–20.');
    end if;
    if nullif(v_x ->> 'short_code', '') !~ '^[A-Za-z0-9+-]{1,6}$' then
      v_err := v_err || jsonb_build_object(v_at || '.short_code', 'The short name has 1–6 letters or digits.');
    end if;
    if (v_x ->> 'rating_min')::int not between 0 and 3500 or (v_x ->> 'rating_max')::int not between 0 and 3500
       or (v_x ->> 'rating_min')::int > (v_x ->> 'rating_max')::int then
      v_err := v_err || jsonb_build_object(v_at || '.rating', 'Ratings are 0–3500 and the lowest cannot be above the highest.');
    end if;
  end loop;
  if (select count(distinct n) from unnest(v_nums) n) <> cardinality(v_nums)
     or exists (select 1 from public.curriculum_levels l where l.level_number <> all (v_nums)) then
    v_err := v_err || jsonb_build_object('levels', 'Every curriculum level must be listed once. A level that is no longer used is hidden, not removed.');
  end if;
  -- no two levels with the same short name; a new level never with the name of another one (names are changed in Curriculum)
  select v_err || coalesce(jsonb_object_agg('levels.' || d.num || '.short_code', format('"%s" is also the short name of another level.', d.code)), '{}'::jsonb)
    into v_err
  from (select x ->> 'number' num, c.code, count(*) over (partition by upper(c.code)) times
        from jsonb_array_elements(p -> 'levels') x,
             lateral (select coalesce(nullif(x ->> 'short_code', ''), 'L' || (x ->> 'number')) code) c) d
  where d.times > 1 and d.num is not null;
  select v_err || coalesce(jsonb_object_agg('levels.' || d.num || '.name', format('"%s" is also the name of another level.', d.name)), '{}'::jsonb)
    into v_err
  from (select x ->> 'number' num, btrim(x ->> 'name') as name, count(*) over (partition by lower(btrim(x ->> 'name'))) times
        from jsonb_array_elements(p -> 'levels') x) d
  where d.times > 1 and d.num is not null and not exists (select 1 from public.curriculum_levels l where l.level_number::text = d.num);
  if not exists (select 1 from jsonb_array_elements(p -> 'levels') x where coalesce((x ->> 'active')::boolean, true)) then
    v_err := v_err || jsonb_build_object('levels', 'At least one level must stay active.');
  end if;
  return v_err;
end $$;

create or replace function app_private.cfg_check_tournaments(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_err  jsonb := '{}'::jsonb;
  v_tour jsonb := p -> 'tournaments';
  v_mins int := coalesce((p ->> 'class_minutes')::int, 0);
  v_sun  jsonb;
  v_t    text;
begin
  if jsonb_typeof(v_tour) is distinct from 'object' then
    return jsonb_build_object('tournaments', 'Tournament settings are missing.');
  end if;
  if coalesce(v_tour ->> 'mode', '') not in ('automatic', 'manual') then
    v_err := v_err || jsonb_build_object('tournaments.mode', 'Choose Automatic or Manual.');
  end if;
  if coalesce((v_tour ->> 'min_size')::int, 0) < 2 or coalesce((v_tour ->> 'max_size')::int, 0) > 100
     or (v_tour ->> 'min_size')::int > (v_tour ->> 'max_size')::int then
    v_err := v_err || jsonb_build_object('tournaments.size', 'Tournament size is 2–100 players, minimum not above maximum.');
  end if;
  if jsonb_typeof(v_tour -> 'batch_types') is distinct from 'array'
     or exists (select 1 from jsonb_array_elements_text(v_tour -> 'batch_types') b
                where not (p -> 'batch_types') @> jsonb_build_array(jsonb_build_object('code', b))) then
    v_err := v_err || jsonb_build_object('tournaments.batch_types', 'Pick the batch types that play from the academy''s own.');
  end if;
  if (v_tour ->> 'per_student_per_month')::int not between 1 and 10 then
    v_err := v_err || jsonb_build_object('tournaments.per_student_per_month', 'A student plays 1–10 tournaments a month, or empty for no limit.');
  end if;
  select h into v_sun from jsonb_array_elements(coalesce(p -> 'hours', '[]'::jsonb)) h where (h ->> 'weekday') = '6';
  if jsonb_typeof(v_tour -> 'sunday_slots') is distinct from 'array' then
    v_err := v_err || jsonb_build_object('tournaments.sunday_slots', 'Sunday tournament times are missing.');
  else
    for v_t in select * from jsonb_array_elements_text(v_tour -> 'sunday_slots') loop
      if not public.academy_time_ok(v_t) then
        v_err := v_err || jsonb_build_object('tournaments.sunday_slots', 'Use HH:MM for tournament times.');
      elsif v_sun is not null and coalesce((v_sun ->> 'is_open')::boolean, false) and public.academy_time_ok(v_sun ->> 'opens')
            and (v_t::time < (v_sun ->> 'opens')::time or v_t::time + make_interval(mins => greatest(v_mins, 1)) > (v_sun ->> 'closes')::time) then
        v_err := v_err || jsonb_build_object('tournaments.sunday_slots', format('The %s tournament would run outside Sunday''s hours.', v_t));
      end if;
    end loop;
  end if;
  if coalesce((v_tour ->> 'coordinator_min_per_sunday')::int, 0) > coalesce((v_tour ->> 'coordinator_max_per_sunday')::int, 0) then
    v_err := v_err || jsonb_build_object('tournaments.coordinator', 'The coordinator''s minimum cannot be above the maximum.');
  end if;
  if nullif(v_tour ->> 'coordinator_profile_id', '') is not null and not exists (
    select 1 from public.profiles pr where pr.id = (v_tour ->> 'coordinator_profile_id')::uuid and pr.account_status = 'active') then
    v_err := v_err || jsonb_build_object('tournaments.coordinator', 'The coordinator must be an active account.');
  end if;
  if jsonb_typeof(v_tour -> 'grand') = 'object' and (
       not public.academy_time_ok(v_tour -> 'grand' ->> 'starts') or not public.academy_time_ok(v_tour -> 'grand' ->> 'ends')
       or (v_tour -> 'grand' ->> 'starts')::time >= (v_tour -> 'grand' ->> 'ends')::time) then
    v_err := v_err || jsonb_build_object('tournaments.grand', 'The grand tournament must start before it ends (HH:MM).');
  end if;
  if coalesce(v_tour -> 'grand' ->> 'date_rule', '') !~ '^(by_hand|(first|second|third|fourth|last)_(monday|tuesday|wednesday|thursday|friday|saturday|sunday))$' then
    v_err := v_err || jsonb_build_object('tournaments.grand_date', 'Choose the day of the month for the grand tournament, or set the date by hand.');
  end if;
  return v_err || app_private.cfg_check_switches(v_tour, 'tournaments', array['enabled', 'sunday_enabled']);
end $$;

create or replace function app_private.cfg_write_batch_types(p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_x jsonb;
begin
  for v_x in select * from jsonb_array_elements(p -> 'batch_types') loop
    -- code, engine code and one-on-one are given once
    insert into public.academy_batch_types (academy_id, code, engine_code, one_on_one, name, min_size, max_size, sort_order)
    select public.default_academy(), v_x ->> 'code', v_x ->> 'engine_code', (v_x ->> 'one_on_one')::boolean, btrim(v_x ->> 'name'),
           (v_x ->> 'min_size')::smallint, (v_x ->> 'max_size')::smallint, (v_x ->> 'sort_order')::smallint
    where not exists (select 1 from public.academy_batch_types b where b.code = v_x ->> 'code');
    update public.academy_batch_types set
      name = btrim(v_x ->> 'name'), min_size = (v_x ->> 'min_size')::smallint, max_size = (v_x ->> 'max_size')::smallint,
      under_size_policy = coalesce(v_x ->> 'under_size_policy', 'flag'),
      aliases = array(select btrim(a) from jsonb_array_elements_text(v_x -> 'aliases') a),
      sort_order = (v_x ->> 'sort_order')::smallint,
      monthly_quota = (v_x ->> 'monthly_quota')::smallint,
      class_minutes = (v_x ->> 'class_minutes')::smallint,
      level_mixing = nullif(v_x ->> 'level_mixing', ''),
      can_run_parallel = (v_x ->> 'can_run_parallel')::boolean,
      distribution_weight = (v_x ->> 'distribution_weight')::numeric,
      fill_order = v_x ->> 'fill_order',
      student_id_prefix = nullif(v_x ->> 'student_id_prefix', ''),
      active = (v_x ->> 'active')::boolean,
      updated_at = now()
    where code = v_x ->> 'code';
  end loop;
end $$;

/* A new level starts with an empty syllabus, as its own version of the curriculum. Names of older levels are changed in Curriculum. */
create or replace function app_private.cfg_write_levels(p jsonb, p_actor uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_x jsonb; v_n smallint; v_ver int;
begin
  for v_x in select * from jsonb_array_elements(p -> 'levels') loop
    v_n := (v_x ->> 'number')::smallint;
    if not exists (select 1 from public.curriculum_levels l where l.level_number = v_n) then
      insert into public.curriculum_levels (academy_id, level_number, name, updated_by)
      values (public.default_academy(), v_n, btrim(v_x ->> 'name'), p_actor);
      insert into public.level_names (name, level, unresolved, sort_order) values ('Level ' || v_n, v_n, false, 100 + v_n) on conflict (name) do nothing;
      update public.curriculum_state set version = version + 1, updated_by = p_actor, updated_at = now() where id = 1 returning version into v_ver;
      insert into public.curriculum_versions (version, action, summary, details, changed_by)
      values (v_ver, 'level_added', format('Level %s added: "%s"', v_n, btrim(v_x ->> 'name')), jsonb_build_object('level_number', v_n, 'name', btrim(v_x ->> 'name')), p_actor);
    end if;
    update public.curriculum_levels set
      sort_order = (v_x ->> 'sort_order')::smallint,
      isolated = coalesce((v_x ->> 'isolated')::boolean, false),
      tournament_day = coalesce(v_x ->> 'tournament_day', 'none'),
      tournament_group = case when jsonb_typeof(v_x -> 'tournament_group') = 'number' then (v_x ->> 'tournament_group')::smallint end,
      active = coalesce((v_x ->> 'active')::boolean, true),
      -- "L<number>" is what an empty short name means, so it is not stored
      short_code = nullif(nullif(v_x ->> 'short_code', ''), 'L' || level_number),
      rating_min = (v_x ->> 'rating_min')::smallint,
      rating_max = (v_x ->> 'rating_max')::smallint
    where level_number = v_n;
  end loop;
end $$;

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

  -- 3. Hours / morning / class length: upcoming published classes that fit the current hours but not the new ones.
  with h as (
    select (x ->> 'weekday')::int wd, coalesce((x ->> 'is_open')::boolean, false) open,
           nullif(x ->> 'opens', '')::time opens, nullif(x ->> 'closes', '')::time closes
    from jsonb_array_elements(p -> 'hours') x
  ), oh as (
    select (x ->> 'weekday')::int wd, coalesce((x ->> 'is_open')::boolean, false) open,
           nullif(x ->> 'opens', '')::time opens, nullif(x ->> 'closes', '')::time closes
    from jsonb_array_elements(v_old -> 'hours') x
  ), s as (
    select cs.class_date, cs.start_time, coalesce(cs.end_time, cs.start_time + interval '60 minutes') end_time, cs.coach_name,
           extract(isodow from cs.class_date)::int - 1 wd
    from public.class_sessions cs where cs.status = 'scheduled' and cs.class_date >= v_today
  ), judged as (
    select s.*,
      ((h.open and s.start_time >= h.opens and s.end_time <= h.closes)
        or (coalesce((p -> 'morning' ->> 'enabled')::boolean, false)
            and (p -> 'morning' -> 'days') @> to_jsonb(s.wd)
            and s.start_time >= (p -> 'morning' ->> 'opens')::time and s.end_time <= (p -> 'morning' ->> 'closes')::time)) fits_new,
      ((oh.open and s.start_time >= oh.opens and s.end_time <= oh.closes)
        or (coalesce((v_old -> 'morning' ->> 'enabled')::boolean, false)
            and (v_old -> 'morning' -> 'days') @> to_jsonb(s.wd)
            and s.start_time >= (v_old -> 'morning' ->> 'opens')::time and s.end_time <= (v_old -> 'morning' ->> 'closes')::time)) fits_old
    from s left join h on h.wd = s.wd left join oh on oh.wd = s.wd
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
  return v_out;
end $$;

create or replace function public.academy_config_save(p_actor uuid, p jsonb, p_expected_version bigint, p_confirm_hash text DEFAULT NULL::text, p_reason text DEFAULT NULL::text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_old     jsonb;
  v_err     jsonb;
  v_impact  jsonb;
  v_hash    text;
  v_version bigint;
  v_changes jsonb := '{}'::jsonb;
  v_k       text;
  v_new     jsonb;
begin
  perform public.require_staff_actor(p_actor);
  perform 1 from public.academy_settings where id = 1 for update;
  v_old := public.academy_config_json();
  if (v_old ->> 'version')::bigint is distinct from p_expected_version then
    return jsonb_build_object('ok', false, 'error', 'stale', 'status', 409,
      'message', 'Someone else changed the configuration. Reload it and make your change again.');
  end if;
  p := app_private.cfg_complete(p);
  v_err := public.academy_config_errors(p);
  if v_err <> '{}'::jsonb then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'status', 422, 'message', 'Some settings are invalid.', 'details', v_err);
  end if;
  v_impact := public.academy_config_impact(p);
  v_hash := md5(v_impact::text);
  if exists (select 1 from jsonb_array_elements(v_impact) i where i ->> 'severity' = 'block') then
    return jsonb_build_object('ok', false, 'error', 'blocked', 'status', 422,
      'message', 'This change would break existing records. Fix the listed items first.', 'impact', v_impact, 'impact_hash', v_hash);
  end if;
  if exists (select 1 from jsonb_array_elements(v_impact) i where i ->> 'severity' = 'confirm')
     and p_confirm_hash is distinct from v_hash then
    return jsonb_build_object('ok', false, 'error', 'needs_confirm', 'status', 409,
      'message', 'Please review what this change affects and confirm.', 'impact', v_impact, 'impact_hash', v_hash);
  end if;

  perform app_private.cfg_write_batch_types(p);
  perform app_private.cfg_write_levels(p, p_actor);
  perform app_private.cfg_write_hours(p);
  perform app_private.cfg_write_coach_rules(p);
  perform app_private.cfg_write_tournaments(p);
  perform app_private.cfg_write_scheduling(p);
  v_version := app_private.cfg_write_basics(p, p_actor);

  v_new := public.academy_config_json();
  for v_k in select k from jsonb_object_keys(v_new) k where k not in ('version', 'updated_at') order by k loop
    if (v_old -> v_k) is distinct from (v_new -> v_k) then
      v_changes := v_changes || jsonb_build_object(v_k, jsonb_build_object('from', v_old -> v_k, 'to', v_new -> v_k));
    end if;
  end loop;
  insert into public.academy_config_versions (version, config, reason, impact, changed_by)
  values (v_version, v_new, nullif(btrim(coalesce(p_reason, '')), ''), v_impact, p_actor);
  perform public.write_audit(p_actor, 'academy_config.updated', 'academy_config', v_version::text,
    jsonb_build_object('module', 'academy_config', 'page', 'Settings · Academy Configuration', 'version', v_version,
                       'changes', v_changes, 'impact', v_impact, 'reason', nullif(btrim(coalesce(p_reason, '')), '')));
  return jsonb_build_object('ok', true, 'version', v_version, 'config', v_new, 'changed', (select coalesce(jsonb_agg(k), '[]'::jsonb) from jsonb_object_keys(v_changes) k));
end $$;
drop function if exists app_private.cfg_write_levels(jsonb);
