-- Dynamic academy configuration, step 1 (docs/features/14_dynamic_academy_config.md): the configuration model and its one
-- reader and writer. Nothing the engine or a page does today changes: every new setting starts at the value the code uses
-- now (the "Clevermate standard"), and the database test engineConfig.test.ts proves the old part of the document is equal.
--   • new settings on academy_settings, curriculum_levels, academy_batch_types and coach_scheduling
--   • the big functions are split into one small reader / checker / writer per topic (app_private.cfg_*), so a later step
--     replaces only its own topic. academy_config_json / _save / _preview keep their names, rights and answers
--   • academy_config_errors is for the server only now (no page calls it): it says whether an account id is an active
--     account, so a signed-in user could have tried ids with it
--   • a key that is missing when saving keeps its value (app_private.cfg_complete): an older page or version can be saved
--   • owner 2026-12-16: the Friday tournament is removed; a level plays the regular Sunday tournament or none
-- Safe to run more than once.

-- ───────────────────────────── Settings of the academy (one row) ─────────────────────────────
alter table public.academy_settings
  add column if not exists mode            text not null default 'online' check (mode in ('online', 'offline', 'hybrid')),
  add column if not exists timezone        text not null default 'Asia/Kolkata' check (char_length(timezone) between 1 and 64),
  add column if not exists week_starts_on  smallint not null default 0 check (week_starts_on between 0 and 6),        -- 0 = Monday
  add column if not exists level_display   text not null default 'number' check (level_display in ('number', 'name')),
  add column if not exists template_key    text not null default 'clevermate_standard' check (template_key ~ '^[a-z0-9_]{1,60}$'),
  add column if not exists setup_done      boolean not null default true,
  -- Coach rules: ON = a coach teaches one class at a time (today)
  add column if not exists one_class_at_a_time      boolean not null default true,
  add column if not exists max_parallel_classes     smallint not null default 2 check (max_parallel_classes between 2 and 6),
  add column if not exists max_students_at_once     smallint check (max_students_at_once is null or max_students_at_once between 2 and 200),
  add column if not exists parallel_same_level_only boolean not null default true,
  -- Tournaments: three independent switches (the grand tournament's is grand_enabled)
  add column if not exists tournaments_enabled        boolean not null default true,
  add column if not exists sunday_tournaments_enabled boolean not null default true,
  add column if not exists tournaments_per_student_per_month smallint
    check (tournaments_per_student_per_month is null or tournaments_per_student_per_month between 1 and 10),
  add column if not exists grand_date_rule text not null default 'by_hand'
    check (grand_date_rule ~ '^(by_hand|(first|second|third|fourth|last)_(monday|tuesday|wednesday|thursday|friday|saturday|sunday))$'),
  -- Scheduling
  add column if not exists max_classes_per_student_per_day smallint not null default 1 check (max_classes_per_student_per_day between 1 and 4),
  -- null = as each engine does today (v2 plans no regular class on a Sunday, v1 may use a free Sunday hour)
  add column if not exists regular_classes_on_sunday boolean,
  -- Timetable style
  add column if not exists timetable_style     text not null default 'build' check (timetable_style in ('build', 'follow', 'mixed')),
  add column if not exists new_students_policy text not null default 'engine_places' check (new_students_policy in ('engine_places', 'fill_free_seats_first'));

-- ───────────────────────────── Batch types ─────────────────────────────
alter table public.academy_batch_types
  add column if not exists monthly_quota       smallint check (monthly_quota is null or monthly_quota between 1 and 31),        -- null = the academy's
  add column if not exists class_minutes       smallint check (class_minutes is null or class_minutes between 30 and 180),      -- null = the academy's
  add column if not exists level_mixing        text check (level_mixing is null or level_mixing in ('same_level', 'neighbour_levels', 'any')),
  add column if not exists can_run_parallel    boolean not null default false,
  add column if not exists distribution_weight numeric(4, 2) not null default 1 check (distribution_weight between 0.1 and 10),
  add column if not exists fill_order          text not null default 'fill_existing_first' check (fill_order in ('fill_existing_first', 'balance_sizes')),
  add column if not exists student_id_prefix   text check (student_id_prefix is null or student_id_prefix ~ '^[A-Z0-9]{1,8}$'),
  add column if not exists active              boolean not null default true;

-- ───────────────────────────── Levels ─────────────────────────────
alter table public.curriculum_levels
  add column if not exists short_code text check (short_code is null or short_code ~ '^[A-Za-z0-9+-]{1,6}$'),                    -- null = L<number>
  add column if not exists rating_min smallint check (rating_min is null or rating_min between 0 and 3500),
  add column if not exists rating_max smallint check (rating_max is null or rating_max between 0 and 3500);
do $$ begin
  alter table public.curriculum_levels add constraint curriculum_levels_rating_range check (rating_min is null or rating_max is null or rating_min <= rating_max);
exception when duplicate_object then null; end $$;

-- ───────────────────────────── One coach's own rule ─────────────────────────────
alter table public.coach_scheduling
  add column if not exists parallel_mode        text not null default 'academy_default' check (parallel_mode in ('academy_default', 'one_only', 'parallel')),
  add column if not exists max_parallel_classes smallint check (max_parallel_classes is null or max_parallel_classes between 2 and 6),
  add column if not exists max_students_at_once smallint check (max_students_at_once is null or max_students_at_once between 2 and 200);

-- ───────────────────────────── Whose configuration it is ─────────────────────────────
-- (the keys change with separate data per academy, step 9; until then there is one academy)
-- The readers below look a row up by its academy, so the settings row must have one.
update public.academy_settings set academy_id = public.default_academy() where academy_id is null;
alter table public.academy_settings alter column academy_id set not null;
alter table public.academy_batch_types     add column if not exists academy_id uuid not null default public.default_academy() references public.academies(id);
alter table public.academy_hours           add column if not exists academy_id uuid not null default public.default_academy() references public.academies(id);
alter table public.curriculum_levels       add column if not exists academy_id uuid not null default public.default_academy() references public.academies(id);
alter table public.academy_config_versions add column if not exists academy_id uuid not null default public.default_academy() references public.academies(id);
create index if not exists academy_batch_types_academy_idx     on public.academy_batch_types (academy_id);
create index if not exists academy_hours_academy_idx           on public.academy_hours (academy_id);
create index if not exists curriculum_levels_academy_idx       on public.curriculum_levels (academy_id);
create index if not exists academy_config_versions_academy_idx on public.academy_config_versions (academy_id);

-- ───────────────────────────── Read: one function per topic ─────────────────────────────
create or replace function app_private.cfg_read_basics(p_academy uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('class_minutes', s.class_minutes, 'slot_step_minutes', s.slot_step_minutes,
    'basics', jsonb_build_object('mode', s.mode, 'timezone', s.timezone, 'week_starts_on', s.week_starts_on,
                                 'level_display', s.level_display, 'template_key', s.template_key, 'setup_done', s.setup_done))
  from public.academy_settings s where s.academy_id = p_academy
$$;

create or replace function app_private.cfg_read_batch_types(p_academy uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('batch_types', coalesce(jsonb_agg(jsonb_build_object(
      'code', b.code, 'name', b.name, 'min_size', b.min_size, 'max_size', b.max_size, 'one_on_one', b.one_on_one,
      'under_size_policy', b.under_size_policy, 'aliases', to_jsonb(b.aliases), 'engine_code', b.engine_code,
      'sort_order', b.sort_order, 'monthly_quota', b.monthly_quota, 'class_minutes', b.class_minutes, 'level_mixing', b.level_mixing,
      'can_run_parallel', b.can_run_parallel, 'distribution_weight', trim_scale(b.distribution_weight), 'fill_order', b.fill_order,
      'student_id_prefix', b.student_id_prefix, 'active', b.active) order by b.sort_order, b.code), '[]'::jsonb))
  from public.academy_batch_types b where b.academy_id = p_academy
$$;

create or replace function app_private.cfg_read_levels(p_academy uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('levels', coalesce(jsonb_agg(jsonb_build_object(
      'number', l.level_number, 'name', l.name, 'short_code', coalesce(l.short_code, 'L' || l.level_number),
      'sort_order', coalesce(l.sort_order, l.level_number), 'rating_min', l.rating_min, 'rating_max', l.rating_max,
      'isolated', l.isolated, 'tournament_day', l.tournament_day, 'tournament_group', l.tournament_group,
      'active', l.active) order by coalesce(l.sort_order, l.level_number), l.level_number), '[]'::jsonb))
  from public.curriculum_levels l where l.academy_id = p_academy
$$;

create or replace function app_private.cfg_read_hours(p_academy uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'hours', (select coalesce(jsonb_agg(jsonb_build_object(
        'weekday', h.weekday, 'is_open', h.is_open, 'opens', public.hhmm(h.opens), 'closes', public.hhmm(h.closes)) order by h.weekday), '[]'::jsonb)
      from public.academy_hours h where h.academy_id = p_academy),
    'morning', jsonb_build_object('enabled', s.morning_enabled, 'days', to_jsonb(s.morning_days),
                                  'opens', public.hhmm(s.morning_opens), 'closes', public.hhmm(s.morning_closes)))
  from public.academy_settings s where s.academy_id = p_academy
$$;

create or replace function app_private.cfg_read_coach_rules(p_academy uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('coach_rules', jsonb_build_object(
    'one_class_at_a_time', s.one_class_at_a_time, 'max_parallel_classes', s.max_parallel_classes,
    'max_students_at_once', s.max_students_at_once, 'parallel_same_level_only', s.parallel_same_level_only))
  from public.academy_settings s where s.academy_id = p_academy
$$;

create or replace function app_private.cfg_read_tournaments(p_academy uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('tournaments', jsonb_build_object(
      'enabled', s.tournaments_enabled, 'sunday_enabled', s.sunday_tournaments_enabled,
      'mode', s.tournament_mode,
      'sunday_slots', (select coalesce(jsonb_agg(public.hhmm(x) order by x), '[]'::jsonb) from unnest(s.tournament_sunday_slots) x),
      'min_size', s.tournament_min_size, 'max_size', s.tournament_max_size,
      'batch_types', to_jsonb(s.tournament_batch_types), 'every_sunday', s.tournament_every_sunday,
      'per_student_per_month', s.tournaments_per_student_per_month,
      'coordinator_profile_id', s.coordinator_profile_id,
      'coordinator_min_per_sunday', s.coordinator_min_per_sunday, 'coordinator_max_per_sunday', s.coordinator_max_per_sunday,
      'excluded_profile_ids', to_jsonb(s.tournament_excluded_profile_ids),
      'lowest_priority_profile_ids', to_jsonb(s.tournament_lowest_profile_ids),
      'auto_from', s.tournaments_auto_from,
      'grand', jsonb_build_object('enabled', s.grand_enabled, 'groups', s.grand_groups, 'starts', public.hhmm(s.grand_starts),
                                  'ends', public.hhmm(s.grand_ends), 'date_rule', s.grand_date_rule)))
  from public.academy_settings s where s.academy_id = p_academy
$$;

create or replace function app_private.cfg_read_scheduling(p_academy uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'scheduling', jsonb_build_object('monthly_quota', s.monthly_quota, 'quota_mode', s.quota_mode,
                                     'level_mixing', s.level_mixing, 'pattern_source', s.pattern_source,
                                     'tournaments_count_in_quota', s.tournaments_count_in_quota,
                                     'max_classes_per_student_per_day', s.max_classes_per_student_per_day,
                                     'regular_classes_on_sunday', s.regular_classes_on_sunday),
    'timetable', jsonb_build_object('style', s.timetable_style, 'new_students_policy', s.new_students_policy))
  from public.academy_settings s where s.academy_id = p_academy
$$;

/* The whole configuration of one academy. */
create or replace function app_private.cfg_json(p_academy uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('version', s.version, 'updated_at', s.updated_at)
      || app_private.cfg_read_basics(p_academy) || app_private.cfg_read_batch_types(p_academy) || app_private.cfg_read_levels(p_academy)
      || app_private.cfg_read_hours(p_academy) || app_private.cfg_read_coach_rules(p_academy)
      || app_private.cfg_read_tournaments(p_academy) || app_private.cfg_read_scheduling(p_academy)
  from public.academy_settings s where s.academy_id = p_academy
$$;

/* The one reader (web: server/core/config.ts; engine: engine_config_json() adds the coaches' keys and the closures). */
create or replace function public.academy_config_json()
returns jsonb language sql stable security definer set search_path = '' as $$
  select app_private.cfg_json(public.default_academy())
$$;
revoke execute on function public.academy_config_json() from public, anon;
grant execute on function public.academy_config_json() to authenticated, service_role;

-- ───────────────────────────── Owner 2026-12-16: no Friday tournament (a change with history, only where one is set) ─────────────
do $$
declare v_before jsonb := public.academy_config_json(); v_levels jsonb; v_ver bigint;
begin
  select jsonb_agg(level_number order by level_number) into v_levels from public.curriculum_levels where tournament_day = 'friday';
  if v_levels is not null then
    update public.curriculum_levels set tournament_day = 'none' where tournament_day = 'friday';
    update public.academy_settings set version = version + 1, updated_at = now() where id = 1 returning version into v_ver;
    insert into public.academy_config_versions (version, config, reason)
    values (v_ver, public.academy_config_json(), 'Owner decision 2026-12-16: no Friday tournament (a tournament on another day is added by hand)');
    perform public.write_audit(null, 'academy_config.updated', 'academy_config', v_ver::text,
      jsonb_build_object('module', 'academy_config', 'page', 'Settings · Academy Configuration', 'source', 'migration',
                         'reason', 'Owner decision 2026-12-16: no Friday tournament',
                         'changes', jsonb_build_object('levels', jsonb_build_object('from', v_before -> 'levels', 'to', public.academy_config_json() -> 'levels'))));
  end if;
end $$;
alter table public.curriculum_levels drop constraint if exists curriculum_levels_tournament_day_check;
alter table public.curriculum_levels add constraint curriculum_levels_tournament_day_check check (tournament_day in ('none', 'sunday'));

-- ───────────────────────────── Complete: what a document leaves out keeps its value ─────────────────────────────
/*
 * The one place for that rule. academy_config_save and academy_config_preview complete the document first; the checks, the
 * impact list and the writers then always see every setting. Two things are never filled in, so the checks can name them:
 * a topic that every page has always sent (batch types, levels, hours, morning, tournaments, scheduling, class length), and
 * a level, batch type or weekday that is not in the list.
 */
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
        select coalesce(jsonb_agg(case when jsonb_typeof(n.item) = 'object' then coalesce(o.item, '{}'::jsonb) || n.item else n.item end
                                  order by n.pos), '[]'::jsonb)
        from jsonb_array_elements(v_out -> v_k) with ordinality n(item, pos)
        left join jsonb_array_elements(v_now -> v_k) o(item) on o.item ->> v_id = n.item ->> v_id));
    end if;
  end loop;
  return v_out;
end $$;

-- ───────────────────────────── Check: one function per topic (complete document → {path: message}) ─────────────────────────────
/* A message for every on/off setting of a topic that is neither on nor off. */
create or replace function app_private.cfg_check_switches(p jsonb, p_at text, p_keys text[])
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(p_at || '.' || k, 'Choose on or off.'), '{}'::jsonb)
  from unnest(p_keys) k where jsonb_typeof(p -> k) is distinct from 'boolean'
$$;

create or replace function app_private.cfg_check_basics(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_err jsonb := '{}'::jsonb;
  b     jsonb := p -> 'basics';
begin
  if coalesce((p ->> 'class_minutes')::int, 0) not between 30 and 180 then v_err := v_err || jsonb_build_object('class_minutes', 'A class is 30–180 minutes.'); end if;
  if coalesce((p ->> 'slot_step_minutes')::int, 0) not between 15 and 120 then v_err := v_err || jsonb_build_object('slot_step_minutes', 'Start times are 15–120 minutes apart.'); end if;
  if coalesce(b ->> 'mode', '') not in ('online', 'offline', 'hybrid') then
    v_err := v_err || jsonb_build_object('basics.mode', 'Choose Online, Offline or Hybrid.');
  end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = b ->> 'timezone') then
    v_err := v_err || jsonb_build_object('basics.timezone', 'Choose a time zone from the list.');
  end if;
  if coalesce((b ->> 'week_starts_on')::int, -1) not between 0 and 6 then
    v_err := v_err || jsonb_build_object('basics.week_starts_on', 'Choose the first day of the week.');
  end if;
  if coalesce(b ->> 'level_display', '') not in ('number', 'name') then
    v_err := v_err || jsonb_build_object('basics.level_display', 'Show levels by number or by name.');
  end if;
  if coalesce(b ->> 'template_key', '') !~ '^[a-z0-9_]{1,60}$' then
    v_err := v_err || jsonb_build_object('basics.template_key', 'Unknown template.');
  end if;
  return v_err || app_private.cfg_check_switches(b, 'basics', array['setup_done']);
end $$;

create or replace function app_private.cfg_check_batch_types(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_err   jsonb := '{}'::jsonb;
  v_x     jsonb;
  v_code  text;
  v_codes text[] := '{}';
  v_at    text;
  v_min   int;
  v_max   int;
begin
  -- Exactly Individual, Squad and Group (any number of types: step 2).
  if jsonb_typeof(p -> 'batch_types') is distinct from 'array' then
    return jsonb_build_object('batch_types', 'Batch types are missing.');
  end if;
  for v_x in select * from jsonb_array_elements(p -> 'batch_types') loop
    v_code := v_x ->> 'code';
    v_codes := v_codes || v_code;
    v_at := 'batch_types.' || coalesce(v_code, '?');
    v_min := (v_x ->> 'min_size')::int;
    v_max := (v_x ->> 'max_size')::int;
    if nullif(btrim(coalesce(v_x ->> 'name', '')), '') is null or char_length(btrim(v_x ->> 'name')) > 40 then
      v_err := v_err || jsonb_build_object(v_at || '.name', 'Give the batch type a name (up to 40 characters).');
    end if;
    if v_min is null or v_max is null or v_min < 1 or v_max > 50 or v_min > v_max then
      v_err := v_err || jsonb_build_object(v_at || '.size', 'Sizes are 1–50 and the minimum cannot be above the maximum.');
    end if;
    if v_code = 'I' and (v_min <> 1 or v_max <> 1) then
      v_err := v_err || jsonb_build_object('batch_types.I.size', 'Individual is always exactly 1 student.');
    end if;
    if v_code in ('S', 'G') and v_max < 2 then
      v_err := v_err || jsonb_build_object(v_at || '.size', 'A shared class needs room for at least 2 students.');
    end if;
    if coalesce(v_x ->> 'under_size_policy', 'flag') not in ('flag', 'block') then
      v_err := v_err || jsonb_build_object(v_at || '.under_size_policy', 'Choose flag or block.');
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
    if coalesce((v_x ->> 'one_on_one')::boolean, false) and coalesce((v_x ->> 'can_run_parallel')::boolean, false) then
      v_err := v_err || jsonb_build_object(v_at || '.can_run_parallel', 'In a one-on-one class the coach has only this student, so it can''t run beside another class.');
    end if;
  end loop;
  if not (v_codes @> array['I', 'S', 'G'] and cardinality(v_codes) = 3) then
    v_err := v_err || jsonb_build_object('batch_types', 'Individual (I), Squad (S) and Group (G) must each appear once.');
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
    v_nums := v_nums || (v_x ->> 'number')::int;
    v_at := 'levels.' || coalesce(v_x ->> 'number', '?');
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
  if (select count(*) from public.curriculum_levels l where l.level_number = any(v_nums)) <> cardinality(v_nums)
     or cardinality(v_nums) <> (select count(*) from public.curriculum_levels) then
    v_err := v_err || jsonb_build_object('levels', 'Every curriculum level must be listed once.');
  end if;
  select v_err || coalesce(jsonb_object_agg('levels.' || d.num || '.short_code', format('"%s" is also the short name of another level.', d.code)), '{}'::jsonb)
    into v_err
  from (select x ->> 'number' num, c.code, count(*) over (partition by upper(c.code)) times
        from jsonb_array_elements(p -> 'levels') x,
             lateral (select coalesce(nullif(x ->> 'short_code', ''), 'L' || (x ->> 'number')) code) c) d
  where d.times > 1 and d.num is not null;
  if not exists (select 1 from jsonb_array_elements(p -> 'levels') x where coalesce((x ->> 'active')::boolean, true)) then
    v_err := v_err || jsonb_build_object('levels', 'At least one level must stay active.');
  end if;
  return v_err;
end $$;

create or replace function app_private.cfg_check_hours(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_err  jsonb := '{}'::jsonb;
  v_x    jsonb;
  v_day  int;
  v_mins int := coalesce((p ->> 'class_minutes')::int, 0);
  v_mo   jsonb := p -> 'morning';
begin
  if jsonb_typeof(p -> 'hours') is distinct from 'array' or jsonb_array_length(p -> 'hours') <> 7 then
    v_err := v_err || jsonb_build_object('hours', 'Give the hours for all seven days.');
  else
    for v_x in select * from jsonb_array_elements(p -> 'hours') loop
      v_day := (v_x ->> 'weekday')::int;
      if v_day is null or v_day not between 0 and 6 then
        v_err := v_err || jsonb_build_object('hours', 'Unknown weekday.');
      elsif coalesce((v_x ->> 'is_open')::boolean, false) then
        if not public.academy_time_ok(v_x ->> 'opens') or not public.academy_time_ok(v_x ->> 'closes') then
          v_err := v_err || jsonb_build_object('hours.' || v_day, 'Use HH:MM (24-hour) for opening and closing.');
        elsif (v_x ->> 'closes')::time - (v_x ->> 'opens')::time < make_interval(mins => greatest(v_mins, 1)) then
          v_err := v_err || jsonb_build_object('hours.' || v_day, 'The day must be open at least one class long.');
        end if;
      end if;
    end loop;
    if (select count(distinct (x ->> 'weekday')) from jsonb_array_elements(p -> 'hours') x) <> 7 then
      v_err := v_err || jsonb_build_object('hours', 'Each weekday must appear once.');
    end if;
    if not exists (select 1 from jsonb_array_elements(p -> 'hours') x where coalesce((x ->> 'is_open')::boolean, false)) then
      v_err := v_err || jsonb_build_object('hours', 'The academy must be open on at least one day.');
    end if;
  end if;

  -- Morning window: before that day's normal hours.
  if jsonb_typeof(v_mo) is distinct from 'object' then
    v_err := v_err || jsonb_build_object('morning', 'Morning settings are missing.');
  elsif not public.academy_time_ok(v_mo ->> 'opens') or not public.academy_time_ok(v_mo ->> 'closes')
        or (v_mo ->> 'opens')::time >= (v_mo ->> 'closes')::time then
    v_err := v_err || jsonb_build_object('morning', 'Morning start must be before its end (HH:MM).');
  elsif (v_mo ->> 'closes')::time - (v_mo ->> 'opens')::time < make_interval(mins => greatest(v_mins, 1)) then
    v_err := v_err || jsonb_build_object('morning', 'The morning window must be at least one class long.');
  elsif jsonb_typeof(v_mo -> 'days') is distinct from 'array'
        or exists (select 1 from jsonb_array_elements_text(v_mo -> 'days') d where d !~ '^[0-6]$') then
    v_err := v_err || jsonb_build_object('morning.days', 'Pick the morning days (Monday–Sunday).');
  elsif coalesce((v_mo ->> 'enabled')::boolean, false) and jsonb_array_length(v_mo -> 'days') = 0 then
    v_err := v_err || jsonb_build_object('morning.days', 'Pick at least one morning day, or switch morning slots off.');
  elsif jsonb_typeof(p -> 'hours') = 'array' and exists (
    select 1 from jsonb_array_elements(p -> 'hours') h
    where coalesce((h ->> 'is_open')::boolean, false) and (h ->> 'weekday') in (select jsonb_array_elements_text(v_mo -> 'days'))
      and public.academy_time_ok(h ->> 'opens') and (v_mo ->> 'closes')::time > (h ->> 'opens')::time) then
    v_err := v_err || jsonb_build_object('morning', 'The morning window must end before the day''s normal hours start.');
  end if;
  return v_err;
end $$;

create or replace function app_private.cfg_check_coach_rules(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_err jsonb := '{}'::jsonb;
  r     jsonb := p -> 'coach_rules';
begin
  if coalesce((r ->> 'max_parallel_classes')::int, 0) not between 2 and 6 then
    v_err := v_err || jsonb_build_object('coach_rules.max_parallel_classes', 'A coach may have 2–6 classes at the same time.');
  end if;
  if (r ->> 'max_students_at_once')::int not between 2 and 200 then
    v_err := v_err || jsonb_build_object('coach_rules.max_students_at_once', 'Students at once are 2–200, or empty for no limit.');
  end if;
  return v_err || app_private.cfg_check_switches(r, 'coach_rules', array['one_class_at_a_time', 'parallel_same_level_only']);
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
     or exists (select 1 from jsonb_array_elements_text(v_tour -> 'batch_types') b where b not in ('I', 'S', 'G')) then
    v_err := v_err || jsonb_build_object('tournaments.batch_types', 'Pick the batch types that play (I, S, G).');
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
    if coalesce(v_sch ->> 'level_mixing', '') not in ('straight', 'mixed') then
      v_err := v_err || jsonb_build_object('scheduling.level_mixing', 'Choose Straight or Mixed.');
    end if;
    if coalesce((v_sch ->> 'max_classes_per_student_per_day')::int, 0) not between 1 and 4 then
      v_err := v_err || jsonb_build_object('scheduling.max_classes_per_student_per_day', 'A student has 1–4 classes a day at most.');
    end if;
    if coalesce(jsonb_typeof(v_sch -> 'regular_classes_on_sunday'), 'null') not in ('null', 'boolean') then
      v_err := v_err || jsonb_build_object('scheduling.regular_classes_on_sunday', 'Choose on or off, or leave it as it is today.');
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

/* Everything that is wrong with a complete document (app_private.cfg_complete), by setting. */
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
  return v_err;
exception when invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow
          or invalid_datetime_format then
  return v_err || jsonb_build_object('config', 'Some values have the wrong format.');
end $$;
revoke execute on function public.academy_config_errors(jsonb) from public, anon, authenticated;
grant execute on function public.academy_config_errors(jsonb) to service_role;

-- ───────────────────────────── Write: one function per topic (the document is complete and checked) ─────────────────────────────
create or replace function app_private.cfg_write_batch_types(p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_x jsonb;
begin
  for v_x in select * from jsonb_array_elements(p -> 'batch_types') loop
    update public.academy_batch_types set
      name = btrim(v_x ->> 'name'), min_size = (v_x ->> 'min_size')::smallint, max_size = (v_x ->> 'max_size')::smallint,
      under_size_policy = coalesce(v_x ->> 'under_size_policy', 'flag'),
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

create or replace function app_private.cfg_write_levels(p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_x jsonb;
begin
  for v_x in select * from jsonb_array_elements(p -> 'levels') loop
    update public.curriculum_levels set
      isolated = coalesce((v_x ->> 'isolated')::boolean, false),
      tournament_day = coalesce(v_x ->> 'tournament_day', 'none'),
      tournament_group = case when jsonb_typeof(v_x -> 'tournament_group') = 'number' then (v_x ->> 'tournament_group')::smallint end,
      active = coalesce((v_x ->> 'active')::boolean, true),
      -- "L<number>" is what an empty short name means, so it is not stored
      short_code = nullif(nullif(v_x ->> 'short_code', ''), 'L' || level_number),
      rating_min = (v_x ->> 'rating_min')::smallint,
      rating_max = (v_x ->> 'rating_max')::smallint
    where level_number = (v_x ->> 'number')::smallint;
  end loop;
end $$;

create or replace function app_private.cfg_write_hours(p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_x jsonb;
begin
  for v_x in select * from jsonb_array_elements(p -> 'hours') loop
    update public.academy_hours set
      is_open = coalesce((v_x ->> 'is_open')::boolean, false),
      opens = case when coalesce((v_x ->> 'is_open')::boolean, false) then (v_x ->> 'opens')::time end,
      closes = case when coalesce((v_x ->> 'is_open')::boolean, false) then (v_x ->> 'closes')::time end,
      updated_at = now()
    where weekday = (v_x ->> 'weekday')::smallint;
  end loop;
  update public.academy_settings set
    morning_enabled = coalesce((p -> 'morning' ->> 'enabled')::boolean, false),
    morning_days = (select coalesce(array_agg(distinct d::smallint order by d::smallint), '{}') from jsonb_array_elements_text(p -> 'morning' -> 'days') d),
    morning_opens = (p -> 'morning' ->> 'opens')::time,
    morning_closes = (p -> 'morning' ->> 'closes')::time
  where id = 1;
end $$;

create or replace function app_private.cfg_write_coach_rules(p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare r jsonb := p -> 'coach_rules';
begin
  update public.academy_settings set
    one_class_at_a_time = (r ->> 'one_class_at_a_time')::boolean,
    max_parallel_classes = (r ->> 'max_parallel_classes')::smallint,
    max_students_at_once = (r ->> 'max_students_at_once')::smallint,
    parallel_same_level_only = (r ->> 'parallel_same_level_only')::boolean
  where id = 1;
end $$;

create or replace function app_private.cfg_write_tournaments(p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare t jsonb := p -> 'tournaments'; g jsonb := p -> 'tournaments' -> 'grand';
begin
  update public.academy_settings set
    tournaments_enabled = (t ->> 'enabled')::boolean,
    sunday_tournaments_enabled = (t ->> 'sunday_enabled')::boolean,
    tournament_mode = t ->> 'mode',
    tournament_sunday_slots = (select coalesce(array_agg(distinct x::time order by x::time), '{}') from jsonb_array_elements_text(t -> 'sunday_slots') x),
    tournament_min_size = (t ->> 'min_size')::smallint,
    tournament_max_size = (t ->> 'max_size')::smallint,
    tournament_batch_types = (select coalesce(array_agg(distinct b order by b), '{}') from jsonb_array_elements_text(t -> 'batch_types') b),
    tournament_every_sunday = coalesce((t ->> 'every_sunday')::boolean, true),
    tournaments_per_student_per_month = (t ->> 'per_student_per_month')::smallint,
    coordinator_profile_id = nullif(t ->> 'coordinator_profile_id', '')::uuid,
    coordinator_min_per_sunday = coalesce((t ->> 'coordinator_min_per_sunday')::smallint, 0),
    coordinator_max_per_sunday = coalesce((t ->> 'coordinator_max_per_sunday')::smallint, 0),
    tournament_excluded_profile_ids = (select coalesce(array_agg(distinct x::uuid), '{}') from jsonb_array_elements_text(coalesce(t -> 'excluded_profile_ids', '[]')) x),
    tournament_lowest_profile_ids = (select coalesce(array_agg(distinct x::uuid), '{}') from jsonb_array_elements_text(coalesce(t -> 'lowest_priority_profile_ids', '[]')) x),
    grand_enabled = coalesce((g ->> 'enabled')::boolean, grand_enabled),
    grand_groups = coalesce(g -> 'groups', grand_groups),
    grand_starts = coalesce((g ->> 'starts')::time, grand_starts),
    grand_ends = coalesce((g ->> 'ends')::time, grand_ends),
    grand_date_rule = g ->> 'date_rule'
  where id = 1;
end $$;

create or replace function app_private.cfg_write_scheduling(p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare s jsonb := p -> 'scheduling'; t jsonb := p -> 'timetable';
begin
  update public.academy_settings set
    monthly_quota = (s ->> 'monthly_quota')::smallint,
    quota_mode = s ->> 'quota_mode',
    level_mixing = s ->> 'level_mixing',
    tournaments_count_in_quota = coalesce((s ->> 'tournaments_count_in_quota')::boolean, true),
    max_classes_per_student_per_day = (s ->> 'max_classes_per_student_per_day')::smallint,
    regular_classes_on_sunday = (s ->> 'regular_classes_on_sunday')::boolean,
    timetable_style = t ->> 'style',
    new_students_policy = t ->> 'new_students_policy'
  where id = 1;
end $$;

/* The single numbers and the version go last: one new version for the whole save. */
create or replace function app_private.cfg_write_basics(p jsonb, p_actor uuid)
returns bigint language plpgsql security definer set search_path = '' as $$
declare b jsonb := p -> 'basics'; v_version bigint;
begin
  update public.academy_settings set
    version = version + 1,
    class_minutes = (p ->> 'class_minutes')::smallint,
    slot_step_minutes = (p ->> 'slot_step_minutes')::smallint,
    mode = b ->> 'mode',
    timezone = b ->> 'timezone',
    week_starts_on = (b ->> 'week_starts_on')::smallint,
    level_display = b ->> 'level_display',
    template_key = b ->> 'template_key',
    setup_done = (b ->> 'setup_done')::boolean,
    updated_by = p_actor, updated_at = now()
  where id = 1
  returning version into v_version;
  return v_version;
end $$;

-- ───────────────────────────── Save and preview ─────────────────────────────
/*
 * Saves a configuration (what it leaves out keeps its value). p_expected_version = the version the admin edited (409 if it changed);
 * p_confirm_hash = md5 of the impact list the admin saw and confirmed (needed when anything is "confirm";
 * a different impact means "check again"). "block" items always refuse. Audited with before → after: every key of the
 * document that changed, so a new topic can never be saved without an audit line.
 */
create or replace function public.academy_config_save(p_actor uuid, p jsonb, p_expected_version bigint,
                                                      p_confirm_hash text default null, p_reason text default null)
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
  perform app_private.cfg_write_levels(p);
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
revoke execute on function public.academy_config_save(uuid, jsonb, bigint, text, text) from public, anon, authenticated;
grant execute on function public.academy_config_save(uuid, jsonb, bigint, text, text) to service_role;

/* For the page: errors, what would be affected and the hash the admin confirms with. Changes nothing. */
create or replace function public.academy_config_preview(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_all    jsonb := app_private.cfg_complete(p);
  v_err    jsonb := public.academy_config_errors(v_all);
  v_impact jsonb := '[]'::jsonb;
begin
  if v_err = '{}'::jsonb then v_impact := public.academy_config_impact(v_all); end if;
  return jsonb_build_object('errors', v_err, 'impact', v_impact, 'impact_hash', md5(v_impact::text),
    'blocking', exists (select 1 from jsonb_array_elements(v_impact) i where i ->> 'severity' = 'block'),
    'needs_confirm', exists (select 1 from jsonb_array_elements(v_impact) i where i ->> 'severity' = 'confirm'),
    'version', (select version from public.academy_settings where id = 1));
end $$;
revoke execute on function public.academy_config_preview(jsonb) from public, anon, authenticated;
grant execute on function public.academy_config_preview(jsonb) to service_role;

-- ───────────────────────────── The academy's settings, now complete, as their own version ─────────────────────────────
do $$
declare
  v_ver    bigint;
  v_reason constant text := 'Clevermate standard: the same settings, with the new ones at the values used until now';
begin
  if not exists (select 1 from public.academy_config_versions where changed_by is null and reason = v_reason) then
    update public.academy_settings set version = version + 1, updated_at = now() where id = 1 returning version into v_ver;
    insert into public.academy_config_versions (version, config, reason) values (v_ver, public.academy_config_json(), v_reason);
    perform public.write_audit(null, 'academy_config.updated', 'academy_config', v_ver::text,
      jsonb_build_object('module', 'academy_config', 'page', 'Settings · Academy Configuration', 'source', 'migration', 'version', v_ver,
                         'reason', 'Dynamic academy configuration: new settings added at the values used until now', 'changes', '{}'::jsonb));
  end if;
end $$;
