-- ─────────────────────────────────────────────────────────────────────────────
-- Same coach per batch type (owner 2026-12-20, docs/PLAN_same_coach_2026-12-20.md, step 3).
-- A student has one main coach. What the main coach cannot give goes to ONE second coach (never a third; fixed, not a setting),
-- for at most this many classes a month: Settings → Batch types → "Most classes from a second coach". Empty (null) = no limit.
-- The engine reads it as batch_types.*.cover_max_classes (scheduler/app/engine/coach_load.py cover_limit).
-- Clevermate standard: Individual no limit, Squad 2, Group 3. A NEW type starts at no limit.
-- ─────────────────────────────────────────────────────────────────────────────

-- The column and its one-time starting values. Only when the column is new, so a value changed later in Settings is never
-- overwritten when the migrations run again. Matching "Squad" by its code or name happens here once, never as ongoing behaviour.
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'academy_batch_types' and column_name = 'cover_max_classes') then
    alter table public.academy_batch_types
      add column cover_max_classes smallint check (cover_max_classes is null or cover_max_classes between 0 and 31);
    update public.academy_batch_types set cover_max_classes =
      case when one_on_one then null
           when code = 'S' or engine_code = 'L' or btrim(name) ilike 'squad' then 2
           else 3 end;
  end if;
end $$;

-- 20261231180000 with the new key
create or replace function app_private.cfg_read_batch_types(p_academy uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('batch_types', coalesce(jsonb_agg(jsonb_build_object(
      'code', b.code, 'name', b.name, 'min_size', b.min_size, 'max_size', b.max_size, 'one_on_one', b.one_on_one,
      'under_size_policy', b.under_size_policy, 'aliases', to_jsonb(b.aliases), 'engine_code', b.engine_code,
      'sort_order', b.sort_order, 'monthly_quota', b.monthly_quota, 'class_minutes', b.class_minutes, 'level_mixing', b.level_mixing,
      'can_run_parallel', b.can_run_parallel, 'distribution_weight', trim_scale(b.distribution_weight), 'fill_order', b.fill_order,
      'cover_max_classes', b.cover_max_classes,
      'student_id_prefix', b.student_id_prefix, 'active', b.active) order by b.sort_order, b.code), '[]'::jsonb))
  from public.academy_batch_types b where b.academy_id = p_academy
$$;

-- 20261231190000 with the new key: a new type starts at no limit
create or replace function app_private.cfg_new_entry(p_topic text, p_item jsonb, p_now jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case p_topic
    when 'batch_types' then jsonb_build_object(
      'one_on_one', false, 'under_size_policy', 'flag', 'aliases', '[]'::jsonb, 'engine_code', p_item -> 'code',
      'sort_order', (select coalesce(max((x ->> 'sort_order')::int), 0) + 1 from jsonb_array_elements(p_now -> 'batch_types') x),
      'monthly_quota', null, 'class_minutes', null, 'level_mixing', null, 'can_run_parallel', false, 'distribution_weight', 1,
      'fill_order', 'fill_existing_first', 'cover_max_classes', null, 'student_id_prefix', null, 'active', true)
    when 'levels' then jsonb_build_object(
      'short_code', null, 'sort_order', p_item -> 'number', 'rating_min', null, 'rating_max', null, 'isolated', false,
      'tournament_day', 'none', 'tournament_group', null, 'active', true)
    else '{}'::jsonb end
$$;

-- 20261231190000 with the new check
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

-- 20261231190000 with the new key (audited by public.academy_config_save, as every batch type setting)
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
      cover_max_classes = (v_x ->> 'cover_max_classes')::smallint,
      student_id_prefix = nullif(v_x ->> 'student_id_prefix', ''),
      active = (v_x ->> 'active')::boolean,
      updated_at = now()
    where code = v_x ->> 'code';
  end loop;
end $$;
