-- ─────────────────────────────────────────────────────────────────────────────
-- Monthly quota: one number for the whole academy, or one per batch type (owner 2026-12-29).
--   quota_scope = 'academy'     every student follows academy_settings.monthly_quota; the numbers of the batch types are kept, not used
--   quota_scope = 'batch_type'  every student follows the number of their batch type; each type in use must have one
-- A student's own number (students.monthly_classes) always wins. Who plays tournaments stays academy_settings.tournament_batch_types.
-- Nobody's number changes: where a batch type already has its own number, the academy starts with 'batch_type' and the types without
-- one get the academy's. Only when the column is new, so running it again never overwrites a choice made in Settings.
-- ─────────────────────────────────────────────────────────────────────────────
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'academy_settings' and column_name = 'quota_scope') then
    alter table public.academy_settings
      add column quota_scope text not null default 'academy' check (quota_scope in ('academy', 'batch_type'));
    if exists (select 1 from public.academy_batch_types where active and monthly_quota is not null) then
      update public.academy_settings set quota_scope = 'batch_type' where id = 1;
      update public.academy_batch_types set monthly_quota = (select monthly_quota from public.academy_settings where id = 1)
      where active and monthly_quota is null;
    end if;
  end if;
end $$;
comment on column public.academy_settings.quota_scope is 'academy = one monthly number for everyone; batch_type = each batch type''s own number.';
comment on column public.students.monthly_classes is 'The student''s own classes a month; null = follows the batch type''s number (quota_scope batch_type) or the academy''s.';

/* THE rule: the student's own number, then the batch type's (only when each type has its own), then the academy's.
   The view scheduler.students writes the same rule out, because the engine's login may not call this function. */
create or replace function app_private.monthly_count(p_own int, p_batch_type text)
returns int language sql stable security definer set search_path = '' as $$
  select coalesce(p_own, case when s.quota_scope = 'batch_type' then (select b.monthly_quota from public.academy_batch_types b where b.code = p_batch_type) end,
                  s.monthly_quota)::int
  from public.academy_settings s where s.id = 1
$$;
revoke all on function app_private.monthly_count(int, text) from public, anon, authenticated;

-- ───────────────────────────── What the engine reads (latest body: 20261231241000) ─────────────────────────────
create or replace view scheduler.students as
 SELECT s.student_code AS student_id,
    s.full_name AS student_name,
    ('Level '::text || s.level) AS student_level,
    COALESCE(bt.engine_code, main.engine_code) AS batch_type,
    s.region_timezone,
    (COALESCE(s.monthly_classes, CASE WHEN cfg.quota_scope = 'batch_type'::text THEN bt.monthly_quota END, cfg.monthly_quota))::integer AS required_classes,
    (((((((base.j - 'schedule_prefs'::text) -
        CASE
            WHEN (s.availability IS NOT NULL) THEN ARRAY['availability'::text, 'mon_pref'::text, 'tue_pref'::text, 'wed_pref'::text, 'thu_pref'::text, 'fri_pref'::text, 'sat_pref'::text, 'sun_pref'::text]
            ELSE '{}'::text[]
        END) - ARRAY['status'::text, 'left_date'::text]) || jsonb_build_object('student_id', s.student_code, 'student_name', s.full_name, 'student_level', ('Level '::text || s.level), 'batch_type', COALESCE(bt.engine_code, main.engine_code), 'batch', COALESCE(bt.engine_code, main.engine_code), 'assigned_batch_id', s.batch_id, 'required_classes', COALESCE(s.monthly_classes, CASE WHEN cfg.quota_scope = 'batch_type'::text THEN bt.monthly_quota END, cfg.monthly_quota), 'requirement_mode',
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
            academy_settings.quota_scope,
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

-- latest body: 20261231241000
create or replace function public.scheduler_required_classes()
returns TABLE(student_id uuid, student_code text, required_classes integer) language sql stable security definer set search_path = '' as $$
  select s.id, s.student_code, app_private.monthly_count(s.monthly_classes, s.batch_type) from public.students s where s.status = 'current'
$$;
revoke execute on function public.scheduler_required_classes() from public, anon, authenticated;
grant execute on function public.scheduler_required_classes() to service_role;

-- ───────────────────────────── The configuration (latest bodies: 20261231220000, batch types 20261231239000) ─────────────────────────────
create or replace function app_private.cfg_read_scheduling(p_academy uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'scheduling', jsonb_build_object('monthly_quota', s.monthly_quota, 'quota_mode', s.quota_mode, 'quota_scope', s.quota_scope,
                                     'level_mixing', s.level_mixing, 'pattern_source', s.pattern_source,
                                     'tournaments_count_in_quota', s.tournaments_count_in_quota,
                                     'max_classes_per_student_per_day', s.max_classes_per_student_per_day,
                                     'regular_classes_on_sunday', s.regular_classes_on_sunday,
                                     'move_classes_of_closed_days', s.move_classes_of_closed_days),
    'timetable', jsonb_build_object('style', s.timetable_style, 'new_students_policy', s.new_students_policy))
  from public.academy_settings s where s.academy_id = p_academy
$$;

create or replace function app_private.cfg_check_scheduling(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_err jsonb := '{}'::jsonb;
  v_sch jsonb := p -> 'scheduling';
  v_tt  jsonb := p -> 'timetable';
begin
  if jsonb_typeof(v_sch) is distinct from 'object' then
    v_err := v_err || jsonb_build_object('scheduling', 'Scheduling settings are missing.');
  else
    if coalesce((v_sch ->> 'monthly_quota')::int, 0) not between 1 and 31 then
      v_err := v_err || jsonb_build_object('scheduling.monthly_quota', 'The monthly quota is 1–31 classes (at most one class a day).');
    end if;
    if coalesce(v_sch ->> 'quota_mode', '') not in ('fixed', 'usual_weekdays') then
      v_err := v_err || jsonb_build_object('scheduling.quota_mode', 'Choose fixed or usual weekdays.');
    end if;
    if coalesce(v_sch ->> 'quota_scope', '') not in ('academy', 'batch_type') then
      v_err := v_err || jsonb_build_object('scheduling.quota_scope', 'Choose one number for the whole academy, or a number for each batch type.');
    end if;
    if coalesce(v_sch ->> 'level_mixing', '') not in ('straight', 'mixed') then
      v_err := v_err || jsonb_build_object('scheduling.level_mixing', 'Choose Straight or Mixed.');
    end if;
    if coalesce((v_sch ->> 'max_classes_per_student_per_day')::int, 0) not between 1 and 4 then
      v_err := v_err || jsonb_build_object('scheduling.max_classes_per_student_per_day', 'A student has 1–4 classes a day at most.');
    end if;
    if coalesce(jsonb_typeof(v_sch -> 'regular_classes_on_sunday'), 'null') not in ('null', 'boolean') then
      v_err := v_err || jsonb_build_object('scheduling.regular_classes_on_sunday', 'Choose on or off, or leave it as it is today.');
    end if;
    if jsonb_typeof(v_sch -> 'move_classes_of_closed_days') is distinct from 'boolean' then
      v_err := v_err || jsonb_build_object('scheduling.move_classes_of_closed_days', 'Choose on or off.');
    end if;
  end if;
  if coalesce(v_tt ->> 'style', '') not in ('build', 'follow', 'mixed') then
    v_err := v_err || jsonb_build_object('timetable.style', 'Choose Build, Follow my timetable or Mixed.');
  end if;
  if coalesce(v_tt ->> 'new_students_policy', '') not in ('engine_places', 'fill_free_seats_first') then
    v_err := v_err || jsonb_build_object('timetable.new_students_policy', 'Choose how new students get their classes.');
  end if;
  return v_err;
end $$;

create or replace function app_private.cfg_write_scheduling(p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare s jsonb := p -> 'scheduling'; t jsonb := p -> 'timetable';
begin
  update public.academy_settings set
    monthly_quota = (s ->> 'monthly_quota')::smallint,
    quota_mode = s ->> 'quota_mode',
    quota_scope = s ->> 'quota_scope',
    level_mixing = s ->> 'level_mixing',
    tournaments_count_in_quota = coalesce((s ->> 'tournaments_count_in_quota')::boolean, true),
    max_classes_per_student_per_day = (s ->> 'max_classes_per_student_per_day')::smallint,
    regular_classes_on_sunday = (s ->> 'regular_classes_on_sunday')::boolean,
    move_classes_of_closed_days = (s ->> 'move_classes_of_closed_days')::boolean,
    timetable_style = t ->> 'style',
    new_students_policy = t ->> 'new_students_policy'
  where id = 1;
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
    elsif v_x ->> 'monthly_quota' is null and v_x ->> 'active' = 'true' and p #>> '{scheduling,quota_scope}' = 'batch_type' then
      v_err := v_err || jsonb_build_object(v_at || '.monthly_quota', format('Enter the monthly quota of %s (1–31): each batch type has its own number.', coalesce(nullif(btrim(v_x ->> 'name'), ''), v_code)));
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
    -- empty = no limit; otherwise a whole number 0–31 (0 = the main coach only)
    if (case when coalesce(jsonb_typeof(v_x -> 'cover_max_classes'), 'null') = 'null' then false
             when jsonb_typeof(v_x -> 'cover_max_classes') <> 'number' or (v_x ->> 'cover_max_classes') !~ '^[0-9]{1,2}$' then true
             else (v_x ->> 'cover_max_classes')::int > 31 end) then
      v_err := v_err || jsonb_build_object(v_at || '.cover_max_classes', 'Classes from a second coach are 0–31 a month, or empty for no limit.');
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

-- ───────────────────────────── The months: a changed batch type counts like a changed own number (latest body: 20261231244000) ─────────────
create or replace function public.students_monthly_classes_quota()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_q     record;
  v_actor uuid := coalesce(auth.uid(), nullif(current_setting('clevermate.actor', true), '')::uuid);
  v_count int := app_private.monthly_count(new.monthly_classes, new.batch_type);
  v_new   int;
begin
  if new.status <> 'current' or new.deleted_at is not null then
    return null;
  end if;
  -- another batch type with the same number: a number typed in Attendance stays. Counted by usual weekdays, the type's number does
  -- not say how many classes a month has, so nothing is written either
  if old.monthly_classes is not distinct from new.monthly_classes and old.start_date is not distinct from new.start_date
     and (app_private.monthly_count(old.monthly_classes, old.batch_type) is not distinct from v_count
          or (select quota_mode from public.academy_settings where id = 1) <> 'fixed') then
    return null;
  end if;
  for v_q in select * from public.monthly_quotas where student_id = new.id
               and month >= to_char(public.att_today(), 'YYYY-MM') order by month for update loop
    v_new := public.student_month_share(new.id, v_q.month, v_count);
    if v_new = v_q.quota and v_q.source = 'scheduler' then continue; end if;
    update public.monthly_quotas set quota = v_new, source = 'scheduler', updated_by = v_actor, updated_at = now()
    where student_id = v_q.student_id and month = v_q.month;
    perform public.att_audit(v_actor, 'quota_set', null, null, new.id, null, null, v_q.quota::text, v_new::text, null,
      jsonb_build_object('month', v_q.month, 'from_source', v_q.source,
        'why', case when old.monthly_classes is distinct from new.monthly_classes then 'own_monthly_classes_changed'
                     when old.start_date is distinct from new.start_date then 'start_date_changed' else 'batch_type_changed' end));
  end loop;
  return null;
end $$;
revoke execute on function public.students_monthly_classes_quota() from public, anon, authenticated;
drop trigger if exists students_monthly_classes_quota on public.students;
create trigger students_monthly_classes_quota after update of monthly_classes, start_date, batch_type on public.students
  for each row when (old.monthly_classes is distinct from new.monthly_classes or old.start_date is distinct from new.start_date
                     or old.batch_type is distinct from new.batch_type)
  execute function public.students_monthly_classes_quota();

-- ───────────────────────────── Attendance (latest body: 20261231250000) and the student's month (20261231252000) ─────────────────────────────
CREATE OR REPLACE FUNCTION public.attendance_quota_rows(p_actor uuid, p_month text, p_student uuid DEFAULT NULL::uuid)
 RETURNS TABLE(student_id uuid, full_name text, level smallint, student_code text, status text, coach_id uuid, coach_name text, quota integer, quota_source text, completed integer, pending integer, remaining integer, percent integer, over_quota boolean, last_class date)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_staff boolean := public.actor_is_staff(p_actor);
  -- counted by usual weekdays, the number is the month's weekdays: only the schedule knows it
  v_fixed boolean := (select quota_mode = 'fixed' from public.academy_settings where id = 1);
  v_ahead boolean := p_month >= to_char(public.att_today(), 'YYYY-MM');
begin
  if public.actor_role(p_actor) is null then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    raise exception 'Month must be YYYY-MM.' using errcode = '22023';
  end if;
  return query
  with pool as (
    select s.id from public.students s
    where (p_student is null or s.id = p_student)
      and (
        (v_staff and (s.status = 'current'
           or exists (select 1 from public.attendance_records r where r.student_id = s.id and r.month = p_month)
           or exists (select 1 from public.monthly_quotas q where q.student_id = s.id and q.month = p_month)))
        or (not v_staff and (s.assigned_coach_id = p_actor or exists (
             select 1 from public.class_session_students css join public.class_sessions cs on cs.id = css.session_id
             where css.student_id = s.id and cs.coach_id = p_actor and cs.month = p_month)))
      )
  ), agg as (
    select p.id,
      (select count(*)::int from public.attendance_records r where r.student_id = p.id and r.month = p_month and r.status = 'active') done,
      (select count(*)::int from public.attendance_request_students rs join public.attendance_requests rq on rq.id = rs.request_id
        where rs.student_id = p.id and rq.month = p_month and rq.status = 'pending' and rs.decision = 'pending') pend,
      (select max(r.class_date) from public.attendance_records r where r.student_id = p.id and r.status = 'active') last_c,
      -- features/05: a compensation class placed in another month takes one class of allowance with it
      (select count(*)::int from public.absence_cases ac where ac.student_id = p.id and ac.status = 'rescheduled'
        and ac.compensation ->> 'month' = p_month and ac.month <> p_month) moved_in,
      (select count(*)::int from public.absence_cases ac where ac.student_id = p.id and ac.status = 'rescheduled'
        and ac.month = p_month and coalesce(ac.compensation ->> 'month', p_month) <> p_month) moved_out,
      -- Group J (owner Q94): a class given by a compensation request is an explicit extra, never the month's quota — each one
      -- attended brings one class of allowance with it, so "remaining" and "over quota" count the regular classes only
      (select count(*)::int from public.attendance_records r
        join public.class_sessions cs on cs.session_key = r.session_key
        join public.class_session_students css on css.session_id = cs.id and css.student_id = r.student_id
        where r.student_id = p.id and r.month = p_month and r.status = 'active'
          and (css.compensation ->> 'kind' = 'request'
               -- Class kind (owner 2026-12-23, Q128): a seat in an EXTRA tournament (an admin-made one, tournament.extra) is
               -- counted as attended but never uses a class of the month; a seat that is a make-up stays a make-up
               or (cs.kind = 'tournament' and coalesce((cs.tournament ->> 'extra')::boolean, false)
                   and coalesce(css.compensation, '{}'::jsonb) = '{}'::jsonb))) extra
    from pool p
  )
  select s.id, s.full_name, s.level, s.student_code, s.status::text, s.assigned_coach_id, c.full_name,
         q.quota, q.source, a.done, a.pend,
         case when q.quota is null then null else q.quota - a.moved_out + a.moved_in + a.extra - a.done end,
         case when q.quota is null or q.quota - a.moved_out + a.moved_in + a.extra <= 0 then null
              else round(100.0 * a.done / (q.quota - a.moved_out + a.moved_in + a.extra))::int end,
         coalesce(a.done > q.quota - a.moved_out + a.moved_in + a.extra, false), a.last_c
  from agg a
  join public.students s on s.id = a.id
  left join public.profiles c on c.id = s.assigned_coach_id
  -- A month from this one on that was never published has no row yet: the student's number counts at once: the own one (owner
  -- 2026-12-21), else the batch type's or the academy's (owner 2026-12-29)
  left join lateral (
    select mq.quota, mq.source::text as source from public.monthly_quotas mq where mq.student_id = s.id and mq.month = p_month
    union all
    select public.student_month_share(s.id, p_month, app_private.monthly_count(s.monthly_classes, s.batch_type)),
           case when s.monthly_classes is null then 'default' else 'own' end
    where v_ahead and s.status = 'current' and (s.monthly_classes is not null or v_fixed)
      and not exists (select 1 from public.monthly_quotas mq where mq.student_id = s.id and mq.month = p_month)
  ) q on true
  order by s.full_name;
end $function$;
revoke execute on function public.attendance_quota_rows(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.attendance_quota_rows(uuid, text, uuid) to service_role;

CREATE OR REPLACE FUNCTION public.student_month_json(p_student uuid, p_month text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_from date; v_to date; v_today date := public.att_today();
begin
  if p_month is null or p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    raise exception 'Month must be YYYY-MM.' using errcode = '22023';
  end if;
  v_from := (p_month || '-01')::date;
  v_to := (v_from + interval '1 month' - interval '1 day')::date;
  return (
    with sess as (
      select cs.session_key, cs.id as session_id, cs.class_date, cs.start_time, cs.kind, cs.status, cs.cancel_reason,
             cs.is_compensation, cs.coach_id, cs.coach_name, cs.batch_label, css.compensation
      from public.class_session_students css join public.class_sessions cs on cs.id = css.session_id
      where css.student_id = p_student and cs.class_date between v_from and v_to
    ),
    rec as (
      select r.session_key, r.class_date, r.request_id, r.source, r.coach_id
      from public.attendance_records r
      where r.student_id = p_student and r.status = 'active' and r.class_date between v_from and v_to
    ),
    req as (
      select distinct on (q.session_key) q.session_key, q.id as request_id, q.class_date, q.start_time, q.status, q.class_log_id,
             q.coach_id, q.batch_label, x.decision
      from public.attendance_request_students x join public.attendance_requests q on q.id = x.request_id
      where x.student_id = p_student and q.class_date between v_from and v_to and q.status <> 'withdrawn'
      order by q.session_key, q.submitted_at desc
    ),
    keys as (select session_key from sess union select session_key from rec union select session_key from req),
    cls_rows as (
      select k.session_key,
             coalesce(s.class_date, r.class_date, q.class_date) as d,
             coalesce(s.start_time, q.start_time) as t,
             coalesce(s.kind, 'regular') as kind,
             coalesce(s.coach_name, (select full_name from public.profiles where id = coalesce(s.coach_id, r.coach_id, q.coach_id))) as coach,
             coalesce(s.batch_label, q.batch_label) as label,
             -- the class log of this class: the student's own request, else any request for the class (an absent student)
             coalesce(q.class_log_id,
                      (select q2.class_log_id from public.attendance_requests q2
                        where q2.session_key = k.session_key and q2.status in ('approved', 'partially_approved', 'pending')
                          and q2.class_log_id is not null order by q2.submitted_at desc limit 1)) as class_log_id,
             case
               when s.status = 'cancelled' and s.cancel_reason = 'holiday' then 'holiday'
               when s.status = 'cancelled' then 'cancelled'
               when r.session_key is not null then
                 case when (s.compensation ->> 'case_id') is not null or s.is_compensation then 'compensatory' else 'present' end
               when q.status = 'pending' and q.decision = 'pending' then 'waiting'
               when (q.status in ('approved', 'partially_approved') and q.decision = 'rejected')
                 or exists (select 1 from public.absence_cases ac where ac.student_id = p_student and ac.session_key = k.session_key
                              and ac.kind = 'absence' and ac.status <> 'undone')
                 or app_private.missed_extra_tournament(k.session_key, p_student)
                 or (s.session_key is not null and exists (select 1 from public.attendance_requests q3
                        where q3.session_key = k.session_key and q3.status in ('approved', 'partially_approved')))
                 then 'absent'
               when coalesce(s.class_date, r.class_date, q.class_date) >= v_today then 'upcoming'
               else 'not_recorded'
             end as status,
             (select ac.class_date from public.absence_cases ac
               where (s.compensation ->> 'case_id') ~* '^[0-9a-f-]{36}$' and ac.id = (s.compensation ->> 'case_id')::uuid) as for_date,
             (select ac.kind from public.absence_cases ac
               where (s.compensation ->> 'case_id') ~* '^[0-9a-f-]{36}$' and ac.id = (s.compensation ->> 'case_id')::uuid) as case_kind
      from keys k
      left join sess s on s.session_key = k.session_key
      left join rec r on r.session_key = k.session_key
      left join req q on q.session_key = k.session_key
    ),
    shown as (
      select r.*,
             -- counts in the attendance %: regular / extra classes, and a make-up of a holiday class (owner, Q82);
             -- never a make-up of an absence (owner, Q84: the absence stays in the %)
             ((r.kind in ('regular', 'extra') and r.case_kind is null) or r.case_kind = 'holiday') as in_pct,
             (select coalesce(jsonb_agg(jsonb_build_object(
                        'name', case when coalesce(ct.is_other, bt.kind = 'manual') then 'Other: ' || coalesce(bt.description, bt.name) else bt.name end,
                        'state', case r.status when 'present' then case when bt.finished then 'learned' else 'continuing' end
                                               when 'compensatory' then case when bt.finished then 'learned' else 'continuing' end
                                               when 'absent' then 'missed' when 'waiting' then 'waiting' end,
                        'other', coalesce(ct.is_other, bt.kind = 'manual')) order by bt.position), '[]'::jsonb)
                from public.batch_topics bt left join public.curriculum_topics ct on ct.id = bt.topic_id
                join public.batches b on b.id = bt.batch_id and b.deleted_at is null
               where bt.batch_id = r.class_log_id and r.status in ('present', 'compensatory', 'absent', 'waiting')) as topics
      from cls_rows r
    )
    select jsonb_build_object(
      'month', p_month,
      'rows', (select coalesce(jsonb_agg(jsonb_build_object(
                 'date', d, 'time', to_char(t, 'HH24:MI'), 'kind', kind, 'coach', coach, 'label', label, 'status', status,
                 'for_date', for_date, 'topics', topics) order by d, t nulls last), '[]'::jsonb) from shown),
      'counts', (select jsonb_build_object(
                   'present', count(*) filter (where status = 'present' and kind in ('regular', 'extra') and case_kind is null),
                   'absent', count(*) filter (where status = 'absent' and kind in ('regular', 'extra') and case_kind is null),
                   'compensatory', count(*) filter (where status = 'compensatory'),
                   'waiting', count(*) filter (where status = 'waiting'),
                   'holiday', count(*) filter (where status = 'holiday'),
                   'upcoming', count(*) filter (where status = 'upcoming'),
                   -- real attendance: regular classes present ÷ regular classes held so far (an absence stays in it,
                   -- even after it is made up; holidays, upcoming and not-yet-recorded classes are not in it)
                   'attendance_pct', case when count(*) filter (where in_pct and status in ('present', 'compensatory', 'absent')) = 0 then null
                                          else round(100.0 * count(*) filter (where in_pct and status in ('present', 'compensatory'))
                                                     / count(*) filter (where in_pct and status in ('present', 'compensatory', 'absent'))) end,
                   'classes_given', (select count(*) from public.attendance_records r
                                     where r.student_id = p_student and r.status = 'active' and r.class_date between v_from and v_to),
                   'promised', coalesce((select quota from public.monthly_quotas mq where mq.student_id = p_student and mq.month = p_month),
                                        (select public.student_month_share(st.id, p_month, app_private.monthly_count(st.monthly_classes, st.batch_type)) from public.students st
                                          where st.id = p_student and st.status = 'current'
                                            and (st.monthly_classes is not null or (select quota_mode = 'fixed' from public.academy_settings where id = 1))
                                            and p_month >= to_char(v_today, 'YYYY-MM'))))
                 from shown)
    ));
end $function$;
