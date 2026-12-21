-- Excel start, step 2 (docs/PLAN_excel_start_2026-12-21.md section 3, owner 2026-12-21): a student can have their own number of
-- classes a month. Which number wins: the student's own, then the batch type's, then the academy's. It stays until the
-- admin changes it; empty = the Settings number again. A month already built keeps its number until its next Build (the
-- build saves each student's count with the month). Additive; safe to run more than once.

alter table public.students add column if not exists monthly_classes smallint
  check (monthly_classes is null or monthly_classes between 1 and 31);
-- students is read column by column (20261212000000): the class count is not private, coaches already see it in Attendance
grant select (monthly_classes) on public.students to authenticated;
comment on column public.students.monthly_classes is 'The student''s own classes a month; null = the batch type''s number, then the academy''s.';

-- ───────────────────────────── What the engine reads (latest body: 20261231235000) ─────────────────────────────
create or replace view scheduler.students as
 SELECT s.student_code AS student_id,
    s.full_name AS student_name,
    ('Level '::text || s.level) AS student_level,
    COALESCE(bt.engine_code, main.engine_code) AS batch_type,
    s.region_timezone,
    (COALESCE(s.monthly_classes, bt.monthly_quota, cfg.monthly_quota))::integer AS required_classes,
    (((((((base.j - 'schedule_prefs'::text) -
        CASE
            WHEN (s.availability IS NOT NULL) THEN ARRAY['availability'::text, 'mon_pref'::text, 'tue_pref'::text, 'wed_pref'::text, 'thu_pref'::text, 'fri_pref'::text, 'sat_pref'::text, 'sun_pref'::text]
            ELSE '{}'::text[]
        END) - ARRAY['status'::text, 'left_date'::text]) || jsonb_build_object('student_id', s.student_code, 'student_name', s.full_name, 'student_level', ('Level '::text || s.level), 'batch_type', COALESCE(bt.engine_code, main.engine_code), 'batch', COALESCE(bt.engine_code, main.engine_code), 'assigned_batch_id', s.batch_id, 'required_classes', COALESCE(s.monthly_classes, bt.monthly_quota, cfg.monthly_quota), 'requirement_mode',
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
            WHEN (s.monthly_classes IS NOT NULL) THEN jsonb_build_object('own_monthly_classes', s.monthly_classes)
            ELSE '{}'::jsonb
        END ||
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

-- latest body: 20261231190000
create or replace function public.scheduler_required_classes()
returns TABLE(student_id uuid, student_code text, required_classes integer) language sql stable security definer set search_path = '' as $$
  select s.id, s.student_code, coalesce(s.monthly_classes, bt.monthly_quota, (select monthly_quota from public.academy_settings where id = 1))::int
  from public.students s left join public.academy_batch_types bt on bt.code = s.batch_type where s.status = 'current'
$$;
revoke execute on function public.scheduler_required_classes() from public, anon, authenticated;
grant execute on function public.scheduler_required_classes() to service_role;

-- A changed number must reach the engine at once, like every other field it reads (latest list: 20261127000000).
drop trigger if exists bump_data_version_upd on public.students;
create trigger bump_data_version_upd after update of
    full_name, student_code, level, level_unresolved, batch_type, batch_id, status, left_at, left_on, joining_date, start_date,
    availability, time_preference, preferred_coach_id, linked_student_id, standing_exceptions, region_timezone,
    name_keep_exact, is_demo, replan_from, monthly_classes
  on public.students
  for each statement execute function scheduler.bump_data_version();

-- ───────────────────────────── Saving and the audit (latest bodies: 20261231235000, 20261127000000) ─────────────────────────────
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
  v_mc   smallint;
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
  -- the student's own classes a month: 1-31, empty = the batch type's number, then the academy's
  if nullif(btrim(coalesce(v_get ->> 'monthly_classes', '')), '') is not null then
    if btrim(v_get ->> 'monthly_classes') ~ '^\d{1,2}$' and (v_get ->> 'monthly_classes')::int between 1 and 31 then
      v_mc := (v_get ->> 'monthly_classes')::smallint;
    else
      v_err := v_err || jsonb_build_object('monthly_classes', 'Classes a month are 1–31, or empty for the academy''s number.');
    end if;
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
                                   name_keep_exact, start_date, standing_exceptions, linked_student_id, notes, region_timezone, monthly_classes)
      values (btrim(v_get ->> 'full_name'), v_lvl, v_bt, v_av, v_pref, nullif(v_get ->> 'preferred_coach_id', '')::uuid,
              nullif(v_get ->> 'assigned_coach_id', '')::uuid, v_get ->> 'batch_id', v_get ->> 'chesscom_username', v_get ->> 'lichess_username',
              coalesce(nullif(v_get ->> 'joining_date', '')::date, public.ist_today()),
              nullif(btrim(coalesce(v_get ->> 'fide_classical_id', '')), ''), nullif(v_get ->> 'fide_classical', '')::smallint,
              nullif(btrim(coalesce(v_get ->> 'fide_rapid_id', '')), ''), nullif(v_get ->> 'fide_rapid', '')::smallint,
              nullif(btrim(coalesce(v_get ->> 'fide_blitz_id', '')), ''), nullif(v_get ->> 'fide_blitz', '')::smallint,
              coalesce((v_get ->> 'name_keep_exact')::boolean, false), nullif(v_get ->> 'start_date', '')::date,
              coalesce((select array_agg(x) from jsonb_array_elements_text(case when jsonb_typeof(v_get -> 'standing_exceptions') = 'array' then v_get -> 'standing_exceptions' else '[]' end) x), '{}'),
              nullif(v_get ->> 'linked_student_id', '')::uuid, v_get ->> 'notes', v_tz, v_mc)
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
        linked_student_id = nullif(v_get ->> 'linked_student_id', '')::uuid, notes = v_get ->> 'notes', region_timezone = v_tz,
        monthly_classes = v_mc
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
revoke execute on function public.student_save(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.student_save(uuid, uuid, jsonb) to service_role;

create or replace function public.students_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_action  text;
  v_changes jsonb := '{}'::jsonb;
  v_col     text;
  v_fide    text[] := array['fide_id', 'fide_classical', 'fide_rapid', 'fide_blitz', 'fide_classical_id', 'fide_rapid_id', 'fide_blitz_id'];
begin
  if tg_op = 'INSERT' then
    v_action := 'student.added';
  elsif new.status = 'past' and old.status = 'current' then
    v_action := 'student.moved_to_past';
  elsif new.status = 'current' and old.status = 'past' then
    v_action := 'student.restored';
  else
    v_action := 'student.updated';
  end if;

  if tg_op = 'UPDATE' then
    foreach v_col in array array['full_name', 'chesscom_username', 'lichess_username', 'joining_date', 'level',
                                 'assigned_coach_id', 'student_code', 'batch_type', 'region_timezone',
                                 'tournament_pref', 'level_unresolved', 'time_preference', 'availability',
                                 'preferred_coach_id', 'batch_id', 'fide_id', 'fide_classical', 'fide_rapid', 'fide_blitz',
                                 'fide_classical_id', 'fide_rapid_id', 'fide_blitz_id', 'left_on', 'replan_from',
                                 'name_keep_exact', 'start_date', 'standing_exceptions', 'linked_student_id',
                                 'monthly_classes'] loop
      if (to_jsonb(old) -> v_col) is distinct from (to_jsonb(new) -> v_col) then
        v_changes := v_changes || jsonb_build_object(v_col, jsonb_build_object('from', to_jsonb(old) -> v_col, 'to', to_jsonb(new) -> v_col));
      end if;
    end loop;
    if (to_jsonb(old) -> 'notes') is distinct from (to_jsonb(new) -> 'notes') then
      v_changes := v_changes || jsonb_build_object('notes', jsonb_build_object('changed', true));
    end if;
    if v_action = 'student.updated' and v_changes = '{}'::jsonb then
      return new;
    end if;
    -- A FIDE value set from the rating history is audited there (fide.rating_recorded), not twice
    if v_action = 'student.updated' and current_setting('clevermate.fide_sync', true) = 'on'
       and not exists (select 1 from jsonb_object_keys(v_changes) k where k <> all (v_fide)) then
      return new;
    end if;
  end if;

  perform public.write_audit(coalesce(auth.uid(), nullif(current_setting('clevermate.actor', true), '')::uuid), v_action, 'student', new.id::text,
    jsonb_build_object('name', new.full_name, 'level', new.level, 'student_code', new.student_code, 'module', 'people', 'page', 'Students') ||
    case when v_changes = '{}'::jsonb then '{}'::jsonb else jsonb_build_object('changes', v_changes) end ||
    case when new.is_demo then jsonb_build_object('demo', true) else '{}'::jsonb end ||
    case when auth.uid() is null then jsonb_build_object('source', coalesce(nullif(current_setting('clevermate.source', true), ''), 'system')) else '{}'::jsonb end);
  return new;
end $$;
revoke execute on function public.students_audit() from public, anon, authenticated;

-- ───────────────────────────── Attendance shows the same number ─────────────────────────────
/* A number typed in Attendance for one month wins over the engine's there. When the student's own number changes, those typed
   for the months ahead are given back to the schedule, so both pages show the same number. This month and past ones stay. */
create or replace function public.students_monthly_classes_quota()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_q     record;
  v_actor uuid := coalesce(auth.uid(), nullif(current_setting('clevermate.actor', true), '')::uuid);
  v_new   int := coalesce(new.monthly_classes, (select bt.monthly_quota from public.academy_batch_types bt where bt.code = new.batch_type),
                          (select monthly_quota from public.academy_settings where id = 1));
begin
  for v_q in select * from public.monthly_quotas where student_id = new.id and source = 'manual'
               and month > to_char(public.att_today(), 'YYYY-MM') for update loop
    update public.monthly_quotas set quota = v_new, source = 'scheduler', updated_by = v_actor, updated_at = now()
    where student_id = v_q.student_id and month = v_q.month;
    perform public.att_audit(v_actor, 'quota_set', null, null, new.id, null, null, v_q.quota::text, v_new::text, null,
      jsonb_build_object('month', v_q.month, 'from_source', 'manual', 'why', 'own_monthly_classes_changed'));
  end loop;
  return null;
end $$;
revoke execute on function public.students_monthly_classes_quota() from public, anon, authenticated;
drop trigger if exists students_monthly_classes_quota on public.students;
create trigger students_monthly_classes_quota after update of monthly_classes on public.students
  for each row when (old.monthly_classes is distinct from new.monthly_classes) execute function public.students_monthly_classes_quota();
