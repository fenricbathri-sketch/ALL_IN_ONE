-- ============================================================================
-- Customizable levels (docs/LEVELS_CUSTOMIZABLE_PLAN_2026-12-22.md, step A; owner decisions 2026-12-22)
--
-- An academy keeps only the levels it uses. A removed (hidden) level disappears from every list; old records keep its name;
-- Settings can bring it back. A level that nothing has ever used can be deleted for good. For Clevermate nothing changes: all
-- ten levels stay in use, every student ID stays, and the engine reads nothing new (no function or view the engine reads
-- changes what it returns while every level is in use).
--   * academy_settings.student_id_start     the start of new student IDs ('CM' here, so no ID changes); a batch type's own
--                                           start still wins. Set in the setup wizard (from the academy's initials) or Settings.
--   * next_clevermate_id                    uses it
--   * students_before_write                 a student can't be put on a removed level (copied from 20261231235000)
--   * scheduler.students_view_write         the engine's upload never puts a student on a removed level: the level is asked
--                                           for in the Action Center instead (copied from 20261231190000)
--   * student_progress                      previous / next level = the levels in use before and after, in the Settings order
--   * tournament_targets_get / _save        levels in use only, in the Settings order; any level number the academy has
--   * app_private.excel_student             a new student always gets an automatic ID; the file's ID is kept as an old ID
--                                           (copied from 20261231242000)
--   * academy_level_delete                  erase a removed level nothing ever used (Admin / Super Admin, Settings PIN on
--                                           the server, audited)
--   * academy_batch_type_delete             erase a hidden batch type nothing ever used, under any of its spellings
--                                           (same rules as a level; audited with the whole row)
--   * academy_id_start_save                 change the ID start (audited)
--   * academy_setup_apply                   also saves the ID start and erases the removed levels nothing ever used
--                                           (copied from 20261231236000; one more parameter)
-- Safe to run more than once.
-- ============================================================================

-- ───────────────────────────── Where new student IDs start ─────────────────────────────
alter table public.academy_settings add column if not exists student_id_start text not null default 'CM';
do $$ begin
  alter table public.academy_settings add constraint academy_settings_student_id_start check (student_id_start ~ '^[A-Z0-9]{1,8}$');
exception when duplicate_object then null; end $$;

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
  -- the batch type's own start, else the academy's start + the type's code (Clevermate: CM + G = CMG)
  select coalesce(b.student_id_prefix, coalesce((select s.student_id_start from public.academy_settings s where s.id = 1), 'CM') || b.code)
    into v_pre from public.academy_batch_types b where b.code = v_bt;
  loop
    insert into public.student_id_counters as c (batch_type, level, last_number) values (v_bt, p_level, 1)
    on conflict (batch_type, level) do update set last_number = c.last_number + 1, updated_at = now()
    returning c.last_number into v_n;
    v_code := v_pre || p_level::text || lpad(v_n::text, 3, '0');
    exit when not exists (select 1 from public.students s where upper(s.student_code) = v_code or v_code = any(s.previous_codes));
  end loop;
  return v_code;
end $$;

-- ───────────────────────────── A student on a removed level: refused ─────────────────────────────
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
  -- a removed level takes nobody new (owner 2026-12-22): as for a hidden batch type
  if new.status is distinct from 'past' and (tg_op = 'INSERT' or new.level is distinct from old.level or old.status = 'past')
     and exists (select 1 from public.curriculum_levels l where l.level_number = new.level and not l.active) then
    raise exception 'Level % is removed in Settings. Choose another level, or bring the level back first.', new.level using errcode = '22023';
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

-- The engine's upload: a removed level is asked for in the Action Center, as an unknown one (copied from 20261231190000).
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
  if v_level is not null and not exists (select 1 from public.curriculum_levels c where c.level_number = v_level and c.active) then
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
    values (v_name, v_code, coalesce(v_level, (select c.level_number from public.curriculum_levels c where c.active order by c.sort_order nulls last, c.level_number limit 1), 1),
            coalesce(v_unres, false) or v_level is null, v_bt,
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

-- ───────────────────────────── Profile: the levels before and after, in use, in order ─────────────────────────────
/* Level readiness for the Admin profile: the student's level and the levels in use just before and after it in the Settings
   order (Clevermate: number − 1, number, number + 1, as before). Finished + approved or an Admin mark; "Other" never counts. */
create or replace function public.student_progress(p_actor uuid, p_student uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_level smallint;
begin
  perform public.require_staff_actor(p_actor);
  select level into v_level from public.students where id = p_student;
  if v_level is null then
    raise exception 'Student not found.' using errcode = 'P0002';
  end if;
  return (
    with done as (select distinct e.topic_id from public.syllabus_evidence(p_student) e where e.state = 'done' and e.topic_id is not null),
    lv as (select l.level_number, l.name, l.active, row_number() over (order by l.sort_order nulls last, l.level_number) pos
           from public.curriculum_levels l),
    cur as (select pos from lv where level_number = v_level),
    shown as (
      select lv.level_number, lv.name, lv.pos from lv where lv.level_number = v_level
      union all
      (select lv.level_number, lv.name, lv.pos from lv, cur where lv.active and lv.pos < cur.pos order by lv.pos desc limit 1)
      union all
      (select lv.level_number, lv.name, lv.pos from lv, cur where lv.active and lv.pos > cur.pos order by lv.pos limit 1))
    select jsonb_build_object(
      'current_level', v_level,
      'levels', (
        select coalesce(jsonb_agg(jsonb_build_object(
            'level', l.level_number, 'name', l.name,
            'total', (select count(*) from public.curriculum_topics t where t.level_number = l.level_number and t.deleted_at is null and not t.is_other),
            'covered', (select count(*) from public.curriculum_topics t join done d on d.topic_id = t.id
                        where t.level_number = l.level_number and t.deleted_at is null and not t.is_other),
            'topics', (select coalesce(jsonb_agg(jsonb_build_object('name', t.name, 'covered', exists (select 1 from done d where d.topic_id = t.id))
                                                 order by t.position), '[]'::jsonb)
                       from public.curriculum_topics t where t.level_number = l.level_number and t.deleted_at is null and not t.is_other)
          ) order by l.pos), '[]'::jsonb)
        from shown l),
      'classes', (
        select coalesce(jsonb_agg(x order by x ->> 'date' desc), '[]'::jsonb) from (
          select jsonb_build_object('date', r.class_date, 'source', r.source, 'coach', p.full_name,
                                    'topic', b.topic, 'homework', b.homework, 'class', coalesce(b.class_name, cs.batch_label)) x
          from public.attendance_records r
          left join public.attendance_requests q on q.id = r.request_id
          left join public.batches b on b.id = q.class_log_id and b.deleted_at is null
          left join public.class_sessions cs on cs.id = r.session_id
          left join public.profiles p on p.id = r.coach_id
          where r.student_id = p_student and r.status = 'active'
          order by r.class_date desc limit 60) z)
    ));
end $$;

-- ───────────────────────────── Tournament targets: levels in use, in order ─────────────────────────────
create or replace function public.tournament_targets_get(p_actor uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_staff_actor(p_actor);
  return (select coalesce(jsonb_agg(jsonb_build_object('level', l.level_number, 'name', l.name, 'target', t.target,
                                                       'updated_at', t.updated_at,
                                                       'updated_by', (select full_name from public.profiles where id = t.updated_by))
                                    order by l.sort_order nulls last, l.level_number), '[]'::jsonb)
          from public.curriculum_levels l left join public.level_tournament_targets t on t.level_number = l.level_number
          where l.active);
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
    if v_k !~ '^[0-9]{1,2}$' then
      return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', format('There is no level %s in use.', v_k));
    end if;
    if not exists (select 1 from public.curriculum_levels l where l.level_number = v_k::smallint and l.active) then
      return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', format('There is no level %s in use.', v_k));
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

-- ───────────────────────────── Excel start: new students get an automatic ID ─────────────────────────────
create or replace function app_private.excel_student(p_actor uuid, p_id uuid, p jsonb, p_month text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_id    uuid := p_id;
  v_s     public.students%rowtype;
  v_lvl   smallint := nullif(p ->> 'level', '')::smallint;
  v_bt    text := public.batch_type_code(p ->> 'batch_type');
  v_mc    smallint := nullif(p ->> 'monthly_classes', '')::smallint;
  v_free  jsonb;
  v_av    jsonb;
  v_old   jsonb;
  v_notes text[] := '{}';
  v_had   boolean;
  v_file  text;
begin
  select availability into v_old from public.students where id = p_id;
  v_free := app_private.excel_free(p -> 'free', p -> 'free_unread', v_old);
  v_av := nullif(v_free -> 'free', 'null'::jsonb);
  if (v_free ->> 'bad')::boolean then
    v_notes := array_append(v_notes, 'The free times cannot be used (outside the academy''s opening hours, or more than 4 a day), so none are saved. Add them on the student''s page.');
  end if;
  if v_id is null then
    if v_bt is null then
      raise exception 'The batch type is missing. Write it: a new student''s ID starts with it.' using errcode = '22023';
    end if;
    -- the ID is always the academy's own (owner 2026-12-22); the file's ID is kept as an old ID, so search and later uploads find the student
    v_file := nullif(upper(btrim(coalesce(p ->> 'id', ''))), '');
    if v_file !~ '^[A-Z0-9 &_.-]{1,64}$' then
      raise exception 'bad ID' using errcode = '23514';
    end if;
    if v_file is not null and exists (select 1 from public.students s where upper(s.student_code) = v_file or v_file = any(s.previous_codes)) then
      v_notes := array_append(v_notes, format('The ID %s in the file belongs to another student, so it is not kept as an old ID.', v_file));
      v_file := null;
    end if;
    -- without a level the student waits: the Action Center asks for it (level_unresolved), and the engine places nobody by a guess
    insert into public.students (full_name, student_code, previous_codes, level, level_unresolved, batch_type, monthly_classes, availability, joining_date)
    values (btrim(p ->> 'name'), null, case when v_file is null then '{}'::text[] else array[v_file] end,
            coalesce(v_lvl, (select l.level_number from public.curriculum_levels l where l.active order by l.sort_order nulls last, l.level_number limit 1)),
            v_lvl is null, v_bt, v_mc, v_av,
            least(public.att_today(), coalesce((p_month || '-01')::date, public.att_today())))
    returning * into v_s;
    v_id := v_s.id;
  else
    update public.students set level = coalesce(v_lvl, level), level_unresolved = level_unresolved and v_lvl is null,
      batch_type = coalesce(v_bt, batch_type), monthly_classes = coalesce(v_mc, monthly_classes), availability = coalesce(v_av, availability)
    where id = v_id and status = 'current' returning * into v_s;
    if not found then
      raise exception 'This student is not a current student any more.' using errcode = '22023';
    end if;
  end if;
  if nullif(p ->> 'dob', '') is not null then
    select true into v_had from public.student_contacts where student_id = v_id;
    insert into public.student_contacts as c (student_id, date_of_birth, updated_by, updated_at) values (v_id, (p ->> 'dob')::date, p_actor, now())
    on conflict (student_id) do update set date_of_birth = excluded.date_of_birth, updated_by = p_actor, updated_at = now() where c.date_of_birth is null;
    if found then
      perform public.write_audit(p_actor, case when v_had then 'contact.updated' else 'contact.created' end, 'student_contact', v_id::text,
        jsonb_build_object('changed_fields', jsonb_build_array('date_of_birth'), 'module', 'contacts', 'page', 'Excel upload'));
    end if;
  end if;
  return jsonb_build_object('id', v_id, 'code', v_s.student_code, 'cut', v_free -> 'cut', 'free_changed', p_id is not null and v_av is not null and v_av is distinct from v_old, 'notes', to_jsonb(v_notes));
end $$;

-- ───────────────────────────── Deleting a level nothing ever used ─────────────────────────────
/* What has used the level, in words (the first thing found), or null when nothing ever did: a student of any status (also
   deleted or demo), level history, a class, a class log or report topic, a topic mark, a handover, coach attendance, a
   compensation request, a tournament or the engine's batches. */
create or replace function app_private.level_used_by(p_level smallint)
returns text language plpgsql stable security definer set search_path = '' as $$
declare v_n bigint;
begin
  select count(*) into v_n from public.students where level = p_level;
  if v_n > 0 then return format('%s student%s ha%s it (current, past or deleted)', v_n, case when v_n = 1 then '' else 's' end, case when v_n = 1 then 's' else 've' end); end if;
  if exists (select 1 from public.student_level_history where level = p_level) then return 'a student had it before (level history)'; end if;
  if exists (select 1 from public.class_sessions where level = p_level) then return 'classes of the schedule have it'; end if;
  if exists (select 1 from scheduler.batches where level ~ ('(^|[^0-9])' || p_level || '([^0-9]|$)')) then return 'batches of the engine have it'; end if;
  if exists (select 1 from public.batch_topics where level_number = p_level) then return 'class logs or class reports name its topics'; end if;
  if exists (select 1 from public.student_topic_marks where level_number = p_level) then return 'topics of it are marked as learned'; end if;
  if exists (select 1 from public.class_handovers where level_number = p_level) then return 'class handovers have it'; end if;
  if exists (select 1 from public.coach_attendance_records where level_number = p_level) then return 'coach attendance has it'; end if;
  if exists (select 1 from public.compensation_requests where level = p_level) then return 'compensation requests have it'; end if;
  if exists (select 1 from public.tournaments where p_level = any(levels)) then return 'tournaments were held for it'; end if;
  return null;
end $$;

/* Erases one level nothing ever used: its topics, other names, coach rows and tournament target go with it; it leaves the grand
   tournament groups and the slot windows that name other levels too. A curriculum version and one audit line. The caller has
   checked that the level is hidden and unused, and makes the new configuration version. ID counters stay, so a number once
   given is never given again. */
create or replace function app_private.level_erase(p_actor uuid, p_level smallint, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_l      public.curriculum_levels%rowtype;
  v_topics int;
  v_coaches int;
  v_ver    int;
begin
  select * into v_l from public.curriculum_levels where level_number = p_level for update;
  select count(*) into v_topics from public.curriculum_topics where level_number = p_level;
  select count(*) into v_coaches from public.coach_level_priority where level = p_level;
  delete from public.curriculum_topics where level_number = p_level;
  delete from public.level_names where level = p_level;
  update public.academy_slot_windows set levels = array_remove(levels, p_level) where p_level = any(levels);
  update public.academy_settings s set grand_groups = coalesce((
      select jsonb_agg(g.kept order by g.o) from (
        select (select jsonb_agg(x order by xo) from jsonb_array_elements(grp) with ordinality y(x, xo) where x <> to_jsonb(p_level::int)) kept, o
        from jsonb_array_elements(s.grand_groups) with ordinality z(grp, o)) g
      where g.kept is not null), '[]'::jsonb)
  where s.id = 1 and jsonb_typeof(s.grand_groups) = 'array'
    and exists (select 1 from jsonb_array_elements(s.grand_groups) grp, jsonb_array_elements(case when jsonb_typeof(grp) = 'array' then grp else '[]'::jsonb end) x
                where x = to_jsonb(p_level::int));
  delete from public.curriculum_levels where level_number = p_level;   -- coach rows and the tournament target go with it (cascade)
  update public.curriculum_state set version = version + 1, updated_by = p_actor, updated_at = now() where id = 1 returning version into v_ver;
  insert into public.curriculum_versions (version, action, summary, details, changed_by)
  values (v_ver, 'level_deleted', format('Level %s deleted: "%s"', p_level, v_l.name),
          jsonb_build_object('level_number', p_level, 'name', v_l.name, 'topics', v_topics, 'coach_rows', v_coaches), p_actor);
  perform public.write_audit(p_actor, 'academy_config.level_deleted', 'curriculum_level', p_level::text,
    jsonb_build_object('module', 'academy_config', 'page', 'Settings · Academy configuration', 'summary', format('Level %s deleted: "%s"', p_level, v_l.name),
                       'level_number', p_level, 'name', v_l.name, 'short_code', v_l.short_code, 'topics', v_topics, 'coach_rows', v_coaches,
                       'curriculum_version', v_ver, 'reason', p_reason));
end $$;

/* Settings → Levels → Removed levels → Delete. Admin / Super Admin (the server asks for the Settings PIN). Only a removed level
   that nothing ever used; one new configuration version; audited. */
create or replace function public.academy_level_delete(p_actor uuid, p_level smallint, p_expected_version bigint default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_l       public.curriculum_levels%rowtype;
  v_used    text;
  v_window  text;
  v_version bigint;
begin
  perform public.require_staff_actor(p_actor);
  select version into v_version from public.academy_settings where id = 1 for update;
  if p_expected_version is not null and v_version is distinct from p_expected_version then
    return jsonb_build_object('ok', false, 'error', 'conflict', 'status', 409,
      'message', 'The settings were changed in the meantime. Load them again, then delete the level.');
  end if;
  select * into v_l from public.curriculum_levels where level_number = p_level for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', format('There is no level %s.', p_level));
  end if;
  if v_l.active then
    return jsonb_build_object('ok', false, 'error', 'in_use', 'status', 409,
      'message', format('Level %s is in use. Remove it first (set it to Removed and save), then delete it.', p_level));
  end if;
  v_used := app_private.level_used_by(p_level);
  if v_used is not null then
    return jsonb_build_object('ok', false, 'error', 'used', 'status', 409,
      'message', format('Level %s can''t be deleted: %s. It stays removed, and Bring back shows it again.', p_level, v_used));
  end if;
  select w.name into v_window from public.academy_slot_windows w where w.levels = array[p_level] limit 1;
  if v_window is not null then
    return jsonb_build_object('ok', false, 'error', 'window', 'status', 409,
      'message', format('The slot window "%s" is only for level %s. Change or remove that window first.', v_window, p_level));
  end if;
  perform app_private.level_erase(p_actor, p_level, 'Deleted in Settings');
  update public.academy_settings set version = version + 1, updated_by = p_actor, updated_at = now() where id = 1 returning version into v_version;
  insert into public.academy_config_versions (version, config, reason, changed_by)
  values (v_version, public.academy_config_json(), format('Level %s deleted', p_level), p_actor);
  return jsonb_build_object('ok', true, 'version', v_version, 'config', public.academy_config_json());
end $$;

-- ───────────────────────────── The ID start ─────────────────────────────
/* Settings: where new student IDs start (1–8 capital letters or digits). IDs already given never change. Admin / Super Admin
   (the server asks for the Settings PIN); audited before → after. */
create or replace function public.academy_id_start_save(p_actor uuid, p_start text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_new text := upper(btrim(coalesce(p_start, '')));
  v_old text;
begin
  perform public.require_staff_actor(p_actor);
  if v_new !~ '^[A-Z0-9]{1,8}$' then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'status', 422,
      'message', 'The ID start has 1 to 8 letters (A–Z) or digits.', 'details', jsonb_build_object('student_id_start', 'Use 1 to 8 letters (A–Z) or digits.'));
  end if;
  select student_id_start into v_old from public.academy_settings where id = 1 for update;
  if v_old = v_new then
    return jsonb_build_object('ok', true, 'changed', false, 'student_id_start', v_new);
  end if;
  update public.academy_settings set student_id_start = v_new, updated_by = p_actor, updated_at = now() where id = 1;
  perform public.write_audit(p_actor, 'settings.student_id_start_saved', 'settings', 'student_id_start',
    jsonb_build_object('module', 'academy_config', 'page', 'Settings · Academy configuration',
                       'changes', jsonb_build_object('student_id_start', jsonb_build_object('from', v_old, 'to', v_new))));
  return jsonb_build_object('ok', true, 'changed', true, 'student_id_start', v_new);
end $$;

-- ───────────────────────────── The setup wizard ─────────────────────────────
/* Super Admin only. As before (20261231236000), and: p_id_start = where new student IDs start (the wizard suggests the academy's
   initials; null = keep it); the removed levels that nothing ever used are erased, so the next new level takes the first free
   number (an academy that keeps Levels 1–3 adds Level 4). */
drop function if exists public.academy_setup_apply(uuid, jsonb, bigint, text);
create or replace function public.academy_setup_apply(p_actor uuid, p jsonb, p_expected_version bigint, p_confirm_hash text default null,
                                                      p_id_start text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_err    jsonb;
  v_result jsonb;
  v_ver    int;
  v_l      record;
  v_start  text := nullif(upper(btrim(coalesce(p_id_start, ''))), '');
  v_n      smallint;
  v_gone   int := 0;
  v_cfg    bigint;
begin
  if public.actor_role(p_actor) is distinct from 'super_admin' then
    raise exception 'Super Admins only.' using errcode = '42501';
  end if;
  perform 1 from public.academy_settings where id = 1 for update;
  if not (public.academy_setup_state() ->> 'can_apply')::boolean then
    return jsonb_build_object('ok', false, 'error', 'has_students', 'status', 409,
      'message', 'This academy already has students, so the setup can''t replace its settings. Change them in Settings, Academy configuration.');
  end if;
  v_err := public.academy_config_errors(app_private.cfg_complete(p));
  if v_err = '{}'::jsonb then        -- two levels that exist may have had the same name; the check above leaves those alone
    select coalesce(jsonb_object_agg('levels.' || d.num || '.name', format('"%s" is also the name of another level.', d.name)), '{}'::jsonb) into v_err
    from (select x ->> 'number' num, btrim(x ->> 'name') as name, count(*) over (partition by lower(btrim(x ->> 'name'))) times
          from jsonb_array_elements(p -> 'levels') x) d
    where d.times > 1;
  end if;
  if v_start !~ '^[A-Z0-9]{1,8}$' then
    v_err := v_err || jsonb_build_object('student_id_start', 'The ID start has 1 to 8 letters (A–Z) or digits.');
  end if;
  if v_err <> '{}'::jsonb then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'status', 422, 'message', 'Some settings are invalid.', 'details', v_err);
  end if;

  begin
    for v_l in
      select l.level_number, l.name as old_name, btrim(x ->> 'name') as new_name
      from jsonb_array_elements(p -> 'levels') x
      join public.curriculum_levels l on l.level_number = (x ->> 'number')::int
      where l.name <> btrim(x ->> 'name') order by l.level_number
    loop
      update public.curriculum_state set version = version + 1, updated_by = p_actor, updated_at = now() where id = 1 returning version into v_ver;
      insert into public.curriculum_versions (version, action, summary, details, changed_by)
      values (v_ver, 'level_renamed', format('Level %s renamed: "%s" → "%s"', v_l.level_number, v_l.old_name, v_l.new_name),
              jsonb_build_object('level_number', v_l.level_number, 'from', v_l.old_name, 'to', v_l.new_name), p_actor);
      perform public.write_audit(p_actor, 'curriculum.level_renamed', 'curriculum', v_ver::text,
        jsonb_build_object('summary', format('Level %s renamed: "%s" → "%s"', v_l.level_number, v_l.old_name, v_l.new_name), 'version', v_ver,
                           'level_number', v_l.level_number, 'from', v_l.old_name, 'to', v_l.new_name));
      update public.curriculum_levels set name = v_l.new_name, updated_by = p_actor, updated_at = now() where level_number = v_l.level_number;
    end loop;
    v_result := public.academy_config_save(p_actor, p, p_expected_version, p_confirm_hash, 'Setup of the academy');
    if not (v_result ->> 'ok')::boolean then
      raise exception using errcode = 'CM001', message = 'setup not saved';
    end if;
    if v_start is not null then
      perform public.academy_id_start_save(p_actor, v_start);
    end if;
    for v_n in select l.level_number from public.curriculum_levels l
               where not l.active and app_private.level_used_by(l.level_number) is null
                 and not exists (select 1 from public.academy_slot_windows w where w.levels = array[l.level_number])
               order by l.level_number loop
      perform app_private.level_erase(p_actor, v_n, 'Not used at setup');
      v_gone := v_gone + 1;
    end loop;
    if v_gone > 0 then
      update public.academy_settings set version = version + 1, updated_by = p_actor, updated_at = now() where id = 1 returning version into v_cfg;
      insert into public.academy_config_versions (version, config, reason, changed_by)
      values (v_cfg, public.academy_config_json(), format('Setup of the academy: %s level%s that nothing used deleted', v_gone, case when v_gone = 1 then '' else 's' end), p_actor);
      v_result := v_result || jsonb_build_object('version', v_cfg, 'config', public.academy_config_json());
    end if;
  exception when sqlstate 'CM001' then
    return v_result;                -- the names above are taken back with this block
  end;
  return v_result;
end $$;

-- ───────────────────────────── Deleting a batch type nothing ever used ─────────────────────────────
/* Owner 2026-12-22: like a level, a hidden batch type that nothing ever used can be erased. Records keep a type under its code,
   the engine's code (Squad: L), its name or another spelling (public.batch_type_code), and every word means one type only, so
   all of them are looked for. */
create or replace function app_private.batch_type_spellings(p_code text)
returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct s), '{}') from public.academy_batch_types b,
    lateral unnest(array[b.code, b.engine_code, upper(btrim(b.name))] || array(select upper(btrim(a)) from unnest(b.aliases) a)) s
  where b.code = p_code and coalesce(s, '') <> ''
$$;

/* What has used the type, in words (the first thing found), or null when nothing ever did: a student of any status (also
   deleted or demo), a class, the engine's batches, a student ID given with it (the counters stay after a student is erased),
   a compensation request, coach attendance, a class handover or a tournament. */
create or replace function app_private.batch_type_used_by(p_code text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  v_sp text[] := app_private.batch_type_spellings(p_code);
  v_n  bigint;
begin
  select count(*) into v_n from public.students where upper(btrim(batch_type)) = any(v_sp);
  if v_n > 0 then return format('%s student%s ha%s it (current, past or deleted)', v_n, case when v_n = 1 then '' else 's' end, case when v_n = 1 then 's' else 've' end); end if;
  if exists (select 1 from public.class_sessions where upper(btrim(batch_type)) = any(v_sp)) then return 'classes of the schedule have it'; end if;
  if exists (select 1 from scheduler.batches where upper(btrim(batch_type)) = any(v_sp)) then return 'batches of the engine have it'; end if;
  if exists (select 1 from public.student_id_counters where upper(btrim(batch_type)) = any(v_sp)) then return 'student IDs were given with it'; end if;
  if exists (select 1 from public.compensation_requests where upper(btrim(batch_type)) = any(v_sp)) then return 'compensation requests have it'; end if;
  if exists (select 1 from public.coach_attendance_records where upper(btrim(class_type_code)) = any(v_sp)) then return 'coach attendance has it'; end if;
  if exists (select 1 from public.class_handovers where upper(btrim(batch_type)) = any(v_sp)) then return 'class handovers have it'; end if;
  if exists (select 1 from public.tournaments t, unnest(t.batch_types) x where upper(btrim(x)) = any(v_sp)) then return 'tournaments were held for it'; end if;
  return null;
end $$;

/* Settings → Batch types → Delete. Admin / Super Admin (the server asks for the Settings PIN). Only a hidden type that nothing
   ever used; it leaves the tournament types and the slot windows that name other types too (a window only for it blocks: empty
   would mean every type). ID counters are never touched. One new configuration version; audited with the whole row. */
create or replace function public.academy_batch_type_delete(p_actor uuid, p_code text, p_expected_version bigint default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_code    text := upper(btrim(coalesce(p_code, '')));
  v_b       public.academy_batch_types%rowtype;
  v_sp      text[];
  v_used    text;
  v_window  text;
  v_version bigint;
begin
  perform public.require_staff_actor(p_actor);
  select version into v_version from public.academy_settings where id = 1 for update;
  if p_expected_version is not null and v_version is distinct from p_expected_version then
    return jsonb_build_object('ok', false, 'error', 'conflict', 'status', 409,
      'message', 'The settings were changed in the meantime. Load them again, then delete the batch type.');
  end if;
  select * into v_b from public.academy_batch_types where code = v_code for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', format('There is no batch type %s.', v_code));
  end if;
  if v_b.active then
    return jsonb_build_object('ok', false, 'error', 'in_use', 'status', 409,
      'message', format('Batch type %s is in use. Remove it first (Remove, then save), then delete it.', v_code));
  end if;
  v_used := app_private.batch_type_used_by(v_code);
  if v_used is not null then
    return jsonb_build_object('ok', false, 'error', 'used', 'status', 409,
      'message', format('Batch type %s can''t be deleted: %s. It stays hidden, and Bring back shows it again.', v_code, v_used));
  end if;
  v_sp := app_private.batch_type_spellings(v_code);
  select w.name into v_window from public.academy_slot_windows w
  where cardinality(w.batch_types) > 0 and not exists (select 1 from unnest(w.batch_types) x where not (upper(btrim(x)) = any(v_sp)))
  limit 1;
  if v_window is not null then
    return jsonb_build_object('ok', false, 'error', 'window', 'status', 409,
      'message', format('The slot window "%s" is only for batch type %s. Change or remove that window first.', v_window, v_code));
  end if;
  update public.academy_slot_windows w set batch_types = array(select x from unnest(w.batch_types) x where not (upper(btrim(x)) = any(v_sp)))
  where exists (select 1 from unnest(w.batch_types) x where upper(btrim(x)) = any(v_sp));
  update public.academy_settings s set tournament_batch_types = array(select x from unnest(s.tournament_batch_types) x where not (upper(btrim(x)) = any(v_sp)))
  where s.id = 1 and exists (select 1 from unnest(s.tournament_batch_types) x where upper(btrim(x)) = any(v_sp));
  delete from public.academy_batch_types where code = v_code;
  update public.academy_settings set version = version + 1, updated_by = p_actor, updated_at = now() where id = 1 returning version into v_version;
  insert into public.academy_config_versions (version, config, reason, changed_by)
  values (v_version, public.academy_config_json(), format('Batch type %s deleted', v_code), p_actor);
  perform public.write_audit(p_actor, 'academy_config.batch_type_deleted', 'academy_batch_type', v_code,
    jsonb_build_object('module', 'academy_config', 'page', 'Settings · Academy configuration', 'summary', format('Batch type %s deleted: "%s"', v_code, v_b.name),
                       'code', v_code, 'name', v_b.name, 'row', to_jsonb(v_b), 'version', v_version, 'reason', 'Deleted in Settings'));
  return jsonb_build_object('ok', true, 'version', v_version, 'config', public.academy_config_json());
end $$;

-- ───────────────────────────── Privileges: server only ─────────────────────────────
revoke all on function app_private.batch_type_spellings(text), app_private.batch_type_used_by(text) from public, anon, authenticated;
revoke all on function public.academy_batch_type_delete(uuid, text, bigint) from public, anon, authenticated;
grant execute on function public.academy_batch_type_delete(uuid, text, bigint) to service_role;
revoke all on function app_private.level_used_by(smallint), app_private.level_erase(uuid, smallint, text) from public, anon, authenticated;
revoke all on function public.academy_level_delete(uuid, smallint, bigint), public.academy_id_start_save(uuid, text),
                       public.academy_setup_apply(uuid, jsonb, bigint, text, text) from public, anon, authenticated;
grant execute on function public.academy_level_delete(uuid, smallint, bigint), public.academy_id_start_save(uuid, text),
                          public.academy_setup_apply(uuid, jsonb, bigint, text, text) to service_role;
