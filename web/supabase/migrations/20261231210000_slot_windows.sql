-- ─────────────────────────────────────────────────────────────────────────────
-- Dynamic academy, build step 4b: named opening windows (docs/features/14_dynamic_academy_config.md §2.4).
--   • any number of windows a weekday (Morning, Afternoon, Evening or own names), each with its own times, start times, batch
--     types and levels; a weekday without a window in use is a day off
--   • the windows are the one place where opening times are kept. hours[] and morning in the document are worked out from them,
--     and academy_hours / academy_settings.morning_* are copies of that for the database functions that read them. Only
--     academy_config_save writes any of it
--   • an academy starts with the windows its hours and morning already say: hours, morning, start times and checks stay the same
-- Safe to run more than once.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.academy_slot_windows (
  academy_id        uuid not null default public.default_academy() references public.academies(id),
  weekday           smallint not null check (weekday between 0 and 6),                        -- 0 = Monday
  name              text not null check (name = btrim(name) and char_length(name) between 1 and 40),
  opens             time not null,
  closes            time not null,
  kind              text not null default 'standard' check (kind in ('standard', 'permission_only')),
  class_minutes     smallint check (class_minutes between 30 and 180),                         -- empty = the academy's
  slot_step_minutes smallint check (slot_step_minutes between 15 and 120),                     -- empty = the academy's
  batch_types       text[] not null default '{}',                                              -- empty = all
  levels            smallint[] not null default '{}',                                          -- empty = all
  active            boolean not null default true,
  updated_at        timestamptz not null default now(),
  primary key (academy_id, weekday, name),
  constraint academy_slot_windows_times check (opens < closes)
);
comment on table public.academy_slot_windows is 'The academy''s opening windows per weekday. Written only by academy_config_save.';

alter table public.academy_slot_windows enable row level security;
revoke all on public.academy_slot_windows from anon, authenticated;
grant select on public.academy_slot_windows to authenticated;
drop policy if exists academy_slot_windows_select on public.academy_slot_windows;
create policy academy_slot_windows_select on public.academy_slot_windows for select to authenticated using (public.is_active_user());
drop trigger if exists bump_data_version on public.academy_slot_windows;
create trigger bump_data_version after insert or update or delete on public.academy_slot_windows
  for each statement execute function scheduler.bump_data_version();

-- ───────────────────────────── A list of windows, as the document has it ─────────────────────────────
/* A JSON list without doubles, in one order. Nothing = an empty list; anything else stays as it is (the checks refuse it). */
create or replace function app_private.cfg_sorted_set(p jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case when coalesce(jsonb_typeof(p), 'null') = 'null' then '[]'::jsonb when jsonb_typeof(p) <> 'array' then p
              else (select coalesce(jsonb_agg(distinct x), '[]'::jsonb) from jsonb_array_elements(p) x) end
$$;

/* One window with every setting; what is missing gets its usual value. */
create or replace function app_private.cfg_window(p jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('weekday', p -> 'weekday', 'name', btrim(p ->> 'name'), 'opens', p -> 'opens', 'closes', p -> 'closes',
    'kind', coalesce(p -> 'kind', '"standard"'::jsonb), 'class_minutes', p -> 'class_minutes', 'slot_step_minutes', p -> 'slot_step_minutes',
    'batch_types', app_private.cfg_sorted_set(p -> 'batch_types'), 'levels', app_private.cfg_sorted_set(p -> 'levels'),
    'active', coalesce(p -> 'active', 'true'::jsonb))
$$;

/* The list in its one order: weekday, opening time, name. */
create or replace function app_private.cfg_windows_in_order(p jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(app_private.cfg_window(w) order by w ->> 'weekday', w ->> 'opens', btrim(w ->> 'name')), '[]'::jsonb)
  from jsonb_array_elements(p) w
$$;

/* hours[]: from the first opening to the last closing of a day's standard windows in use; a day without one is closed. */
create or replace function app_private.cfg_hours_of(p_windows jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_agg(jsonb_build_object('weekday', d, 'is_open', x.n > 0, 'opens', x.opens, 'closes', x.closes) order by d)
  from generate_series(0, 6) d
  cross join lateral (
    select count(*) n, min(w ->> 'opens') opens, max(w ->> 'closes') closes from jsonb_array_elements(p_windows) w
    where w ->> 'weekday' = d::text and w ->> 'kind' = 'standard' and w -> 'active' = 'true'::jsonb) x
$$;

/* morning: the permission-only windows (when none is in use: the ones that are kept). p_else = the settings when there is none. */
create or replace function app_private.cfg_morning_of(p_windows jsonb, p_else jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  with w as (select x ->> 'opens' opens, x ->> 'closes' closes, x -> 'weekday' weekday, coalesce(x -> 'active' = 'true'::jsonb, false) in_use
             from jsonb_array_elements(p_windows) x where x ->> 'kind' = 'permission_only'),
       u as (select * from w where in_use or not exists (select 1 from w y where y.in_use))
  select case when exists (select 1 from u)
    then (select jsonb_build_object('enabled', bool_or(in_use), 'days', jsonb_agg(distinct weekday), 'opens', min(opens), 'closes', max(closes)) from u)
    else coalesce(p_else, '{}'::jsonb) || '{"enabled": false}'::jsonb end
$$;

/* Morning settings in one form, to compare two of them. */
create or replace function app_private.cfg_morning_form(p jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('enabled', coalesce(p -> 'enabled' = 'true'::jsonb, false), 'days', app_private.cfg_sorted_set(p -> 'days'),
                            'opens', p ->> 'opens', 'closes', p ->> 'closes')
$$;

/* A class as minutes of the day (one that passes midnight counts until midnight). */
create or replace function app_private.minutes_range(p_from time, p_to time)
returns int4range language sql immutable set search_path = '' as $$
  select int4range((extract(epoch from p_from) / 60)::int, case when p_to > p_from then (extract(epoch from p_to) / 60)::int else 1440 end)
$$;

/* When the academy is open on a weekday; windows that follow each other without a break are one. p_kind empty = every kind. */
create or replace function app_private.cfg_open(p_windows jsonb, p_weekday int, p_kind text default null)
returns int4multirange language sql stable set search_path = '' as $$
  select coalesce(range_agg(app_private.minutes_range((w ->> 'opens')::time, (w ->> 'closes')::time)), '{}'::int4multirange)
  from jsonb_array_elements(p_windows) w
  where w ->> 'weekday' = p_weekday::text and w -> 'active' = 'true'::jsonb and (p_kind is null or w ->> 'kind' = p_kind)
$$;

/*
 * Hours and morning of a page that does not know windows, put into the windows. What can't be said that way (a day with several
 * windows, morning windows that differ from day to day) stays as it is, and cfg_check_hours refuses the document.
 */
create or replace function app_private.cfg_windows_with_hours(p_windows jsonb, p_hours jsonb, p_morning jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  v_out   jsonb := p_windows;
  v_h     jsonb;
  v_was   jsonb;
  v_day   text;
  v_open  boolean;
  v_on    int;
  v_all   int;
  v_base  text;
  v_name  text;
  v_n     int;
  v_days  jsonb;
begin
  if jsonb_typeof(p_hours) = 'array' then
    for v_h in select * from jsonb_array_elements(p_hours) loop
      v_day := v_h ->> 'weekday';
      continue when v_day is null or v_day !~ '^[0-6]$';
      v_open := coalesce(v_h -> 'is_open' = 'true'::jsonb, false);
      v_was := app_private.cfg_hours_of(v_out) -> v_day::int;
      continue when v_open = (v_was ->> 'is_open')::boolean
                and (not v_open or (v_h ->> 'opens' is not distinct from v_was ->> 'opens' and v_h ->> 'closes' is not distinct from v_was ->> 'closes'));
      if not v_open then
        select jsonb_agg(case when w ->> 'weekday' = v_day and w ->> 'kind' = 'standard' then w || '{"active": false}'::jsonb else w end) into v_out
        from jsonb_array_elements(v_out) w;
        continue;
      end if;
      continue when not public.academy_time_ok(v_h ->> 'opens') or not public.academy_time_ok(v_h ->> 'closes');
      select count(*) filter (where w -> 'active' = 'true'::jsonb), count(*) into v_on, v_all
      from jsonb_array_elements(v_out) w where w ->> 'weekday' = v_day and w ->> 'kind' = 'standard';
      if v_all = 0 then
        v_base := case when v_h ->> 'opens' >= '16:00' then 'Evening' when v_h ->> 'opens' >= '12:00' then 'Afternoon' else 'Day' end;
        v_name := v_base;
        v_n := 1;
        while exists (select 1 from jsonb_array_elements(v_out) w where w ->> 'weekday' = v_day and lower(w ->> 'name') = lower(v_name)) loop
          v_n := v_n + 1;
          v_name := v_base || ' ' || v_n;
        end loop;
        v_out := v_out || jsonb_build_array(app_private.cfg_window(jsonb_build_object(
          'weekday', v_day::int, 'name', v_name, 'opens', v_h ->> 'opens', 'closes', v_h ->> 'closes')));
      elsif v_on = 1 or (v_on = 0 and v_all = 1) then
        select jsonb_agg(case when w ->> 'weekday' = v_day and w ->> 'kind' = 'standard' and (v_on = 0 or w -> 'active' = 'true'::jsonb)
                              then w || jsonb_build_object('opens', v_h ->> 'opens', 'closes', v_h ->> 'closes', 'active', true) else w end) into v_out
        from jsonb_array_elements(v_out) w;
      elsif v_on = 0 then                                                       -- a closed day with several windows opens again
        select jsonb_agg(case when w ->> 'weekday' = v_day and w ->> 'kind' = 'standard' then w || '{"active": true}'::jsonb else w end) into v_out
        from jsonb_array_elements(v_out) w;
      end if;
    end loop;
  end if;

  if jsonb_typeof(p_morning) = 'object' and jsonb_typeof(p_morning -> 'days') = 'array'
     and public.academy_time_ok(p_morning ->> 'opens') and public.academy_time_ok(p_morning ->> 'closes')
     and not exists (select 1 from jsonb_array_elements_text(p_morning -> 'days') d where d !~ '^[0-6]$')
     and app_private.cfg_morning_form(p_morning) <> app_private.cfg_morning_form(app_private.cfg_morning_of(v_out, p_morning))
     and not exists (select 1 from jsonb_array_elements(v_out) w where w ->> 'kind' = 'permission_only' group by w ->> 'weekday' having count(*) > 1)
     and (select count(distinct (w ->> 'opens') || (w ->> 'closes')) from jsonb_array_elements(v_out) w where w ->> 'kind' = 'permission_only') <= 1 then
    v_days := app_private.cfg_sorted_set(p_morning -> 'days');
    v_out := (select coalesce(jsonb_agg(w), '[]'::jsonb) from jsonb_array_elements(v_out) w where w ->> 'kind' <> 'permission_only')
          || (select coalesce(jsonb_agg(
                coalesce((select w from jsonb_array_elements(v_out) w where w ->> 'kind' = 'permission_only' and w -> 'weekday' = d),
                         app_private.cfg_window(jsonb_build_object('weekday', d, 'kind', 'permission_only', 'name',
                           case when exists (select 1 from jsonb_array_elements(v_out) w where w -> 'weekday' = d and lower(w ->> 'name') = 'morning')
                                then 'Morning (on request)' else 'Morning' end)))
                || jsonb_build_object('opens', p_morning ->> 'opens', 'closes', p_morning ->> 'closes',
                                      'active', coalesce(p_morning -> 'enabled' = 'true'::jsonb, false))), '[]'::jsonb)
              from jsonb_array_elements(v_days) d);
  end if;
  return app_private.cfg_windows_in_order(v_out);
end $$;

-- ───────────────────────────── Read ─────────────────────────────
create or replace function app_private.cfg_read_hours(p_academy uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('windows', w.list, 'hours', app_private.cfg_hours_of(w.list),
    'morning', app_private.cfg_morning_of(w.list, jsonb_build_object('enabled', s.morning_enabled, 'days', to_jsonb(s.morning_days),
                                                                     'opens', public.hhmm(s.morning_opens), 'closes', public.hhmm(s.morning_closes))))
  from public.academy_settings s
  cross join lateral (
    select app_private.cfg_windows_in_order(coalesce(jsonb_agg(jsonb_build_object('weekday', x.weekday, 'name', x.name, 'opens', public.hhmm(x.opens),
      'closes', public.hhmm(x.closes), 'kind', x.kind, 'class_minutes', x.class_minutes, 'slot_step_minutes', x.slot_step_minutes,
      'batch_types', to_jsonb(x.batch_types), 'levels', to_jsonb(x.levels), 'active', x.active)), '[]'::jsonb)) list
    from public.academy_slot_windows x where x.academy_id = p_academy) w
  where s.academy_id = p_academy
$$;

-- ───────────────────────────── Complete: what a document leaves out keeps its value ─────────────────────────────
create or replace function app_private.cfg_complete(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_now jsonb := public.academy_config_json();
  v_out jsonb := p;
  v_k   text;
  v_id  text;
  v_win jsonb := v_now -> 'windows';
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
  -- Opening windows: hours and morning are worked out from them. A page that does not know windows changes the hours or the
  -- morning; while the windows are as they were, that change goes into them (cfg_check_hours says where it can't).
  if v_out ? 'windows' and jsonb_typeof(v_out -> 'windows') is distinct from 'array' then
    return v_out;                                                              -- (refused by cfg_check_windows)
  elsif v_out ? 'windows' then
    v_win := app_private.cfg_windows_in_order((
      select coalesce(jsonb_agg(coalesce(o.item, '{}'::jsonb) || case when jsonb_typeof(n.item) = 'object' then n.item else '{}'::jsonb end), '[]'::jsonb)
      from jsonb_array_elements(v_out -> 'windows') n(item)
      left join jsonb_array_elements(v_now -> 'windows') o(item)
        on o.item ->> 'weekday' = n.item ->> 'weekday' and o.item ->> 'name' = btrim(n.item ->> 'name')));
  end if;
  if v_win = v_now -> 'windows' then
    return v_out || jsonb_build_object('windows', app_private.cfg_windows_with_hours(v_win, v_out -> 'hours', v_out -> 'morning'));
  end if;
  return v_out || jsonb_build_object('windows', v_win, 'hours', app_private.cfg_hours_of(v_win),
                                     'morning', app_private.cfg_morning_of(v_win, v_now -> 'morning'));
end $$;

-- ───────────────────────────── Check ─────────────────────────────
create or replace function app_private.cfg_check_windows(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_err  jsonb := '{}'::jsonb;
  v_w    jsonb;
  v_x    jsonb;
  v_at   text;
  v_mins int := coalesce((p ->> 'class_minutes')::int, 0);
  v_sun  int4multirange;
  v_t    text;
begin
  if jsonb_typeof(p -> 'windows') is distinct from 'array' then
    return jsonb_build_object('windows', 'The opening windows are missing.');
  end if;
  for v_w in select * from jsonb_array_elements(p -> 'windows') loop
    if coalesce(v_w ->> 'weekday', '') !~ '^[0-6]$' then
      v_err := v_err || jsonb_build_object('windows', 'A window belongs to a weekday.');
      continue;
    end if;
    v_at := 'windows.' || (v_w ->> 'weekday');
    if coalesce(v_w ->> 'name', '') = '' or char_length(v_w ->> 'name') > 40 then
      v_err := v_err || jsonb_build_object(v_at, 'Give every window a name (up to 40 characters).');
    elsif (select count(*) from jsonb_array_elements(p -> 'windows') x where x ->> 'weekday' = v_w ->> 'weekday' and lower(x ->> 'name') = lower(v_w ->> 'name')) > 1 then
      v_err := v_err || jsonb_build_object(v_at, format('Two windows of one day are called %s. Give each its own name.', v_w ->> 'name'));
    elsif not public.academy_time_ok(v_w ->> 'opens') or not public.academy_time_ok(v_w ->> 'closes') or (v_w ->> 'opens')::time >= (v_w ->> 'closes')::time then
      v_err := v_err || jsonb_build_object(v_at, format('%s must open before it closes (HH:MM, 24-hour).', v_w ->> 'name'));
    elsif (v_w ->> 'class_minutes')::int not between 30 and 180 then
      v_err := v_err || jsonb_build_object(v_at, format('%s: a class is 30–180 minutes.', v_w ->> 'name'));
    elsif (v_w ->> 'slot_step_minutes')::int not between 15 and 120 then
      v_err := v_err || jsonb_build_object(v_at, format('%s: start times are 15–120 minutes apart.', v_w ->> 'name'));
    elsif (v_w ->> 'closes')::time - (v_w ->> 'opens')::time < make_interval(mins => greatest(coalesce((v_w ->> 'class_minutes')::int, v_mins), 1)) then
      v_err := v_err || jsonb_build_object(v_at, format('%s must be at least one class long.', v_w ->> 'name'));
    elsif coalesce(v_w ->> 'kind', '') not in ('standard', 'permission_only') then
      v_err := v_err || jsonb_build_object(v_at, format('%s is either for everybody or only for students who ask for it.', v_w ->> 'name'));
    elsif jsonb_typeof(v_w -> 'active') is distinct from 'boolean' then
      v_err := v_err || jsonb_build_object(v_at, format('%s is either in use or not.', v_w ->> 'name'));
    elsif jsonb_typeof(v_w -> 'batch_types') is distinct from 'array' or exists (
      select 1 from jsonb_array_elements_text(v_w -> 'batch_types') b where not (p -> 'batch_types') @> jsonb_build_array(jsonb_build_object('code', b))) then
      v_err := v_err || jsonb_build_object(v_at, format('%s: pick the batch types from the academy''s own.', v_w ->> 'name'));
    elsif jsonb_typeof(v_w -> 'levels') is distinct from 'array' or exists (
      select 1 from jsonb_array_elements(v_w -> 'levels') l where not (p -> 'levels') @> jsonb_build_array(jsonb_build_object('number', l))) then
      v_err := v_err || jsonb_build_object(v_at, format('%s: pick the levels from the academy''s own.', v_w ->> 'name'));
    end if;
  end loop;
  if v_err <> '{}'::jsonb then return v_err; end if;

  if (select max(n) from (select count(*) n from jsonb_array_elements(p -> 'windows') w group by w ->> 'weekday') x) > 12 then
    v_err := v_err || jsonb_build_object('windows', 'A day can have up to 12 windows.');
  end if;
  for v_w, v_x in
    select a.w, b.w from jsonb_array_elements(p -> 'windows') with ordinality a(w, n)
    join jsonb_array_elements(p -> 'windows') with ordinality b(w, n)
      on a.n < b.n and a.w ->> 'weekday' = b.w ->> 'weekday' and a.w -> 'active' = 'true'::jsonb and b.w -> 'active' = 'true'::jsonb
     and a.w ->> 'opens' < b.w ->> 'closes' and b.w ->> 'opens' < a.w ->> 'closes'
  loop
    v_err := v_err || jsonb_build_object('windows.' || (v_w ->> 'weekday'), format('%s (%s–%s) and %s (%s–%s) overlap.',
      v_w ->> 'name', v_w ->> 'opens', v_w ->> 'closes', v_x ->> 'name', v_x ->> 'opens', v_x ->> 'closes'));
    if v_w ->> 'kind' <> v_x ->> 'kind' then
      v_err := v_err || jsonb_build_object('morning', 'The morning window must end before the day''s normal hours start.');
    end if;
  end loop;

  -- A Sunday tournament inside the day's hours, but in a break between two windows (outside the hours: cfg_check_tournaments)
  v_sun := app_private.cfg_open(p -> 'windows', 6, 'standard');
  if not isempty(v_sun) and jsonb_typeof(p #> '{tournaments,sunday_slots}') = 'array' then
    for v_t in select * from jsonb_array_elements_text(p #> '{tournaments,sunday_slots}') loop
      if public.academy_time_ok(v_t)
         and range_merge(v_sun) @> app_private.minutes_range(v_t::time, v_t::time + make_interval(mins => greatest(v_mins, 1)))
         and not v_sun @> app_private.minutes_range(v_t::time, v_t::time + make_interval(mins => greatest(v_mins, 1))) then
        v_err := v_err || jsonb_build_object('tournaments.sunday_slots', format('The %s tournament would run in a break between two windows of Sunday.', v_t));
      end if;
    end loop;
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
  end if;
  v_err := app_private.cfg_check_windows(p) || v_err;
  if v_err <> '{}'::jsonb then return v_err; end if;
  -- Hours or morning of a page that does not know windows, which the windows can't say
  for v_x in select x from jsonb_array_elements(p -> 'hours') x
             join jsonb_array_elements(app_private.cfg_hours_of(p -> 'windows')) h on h ->> 'weekday' = x ->> 'weekday'
             where coalesce((x ->> 'is_open')::boolean, false) <> (h ->> 'is_open')::boolean
                or ((h ->> 'is_open')::boolean and (x ->> 'opens' <> h ->> 'opens' or x ->> 'closes' <> h ->> 'closes')) loop
    v_err := v_err || jsonb_build_object('hours.' || (v_x ->> 'weekday'), 'This day has several opening windows. Change the windows themselves.');
  end loop;
  if app_private.cfg_morning_form(v_mo) <> app_private.cfg_morning_form(app_private.cfg_morning_of(p -> 'windows', v_mo)) then
    v_err := v_err || jsonb_build_object('morning', 'The permission-only windows are not the same on every day. Change the windows themselves.');
  end if;
  return v_err;
end $$;

-- ───────────────────────────── What a change affects ─────────────────────────────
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
  return v_out;
end $$;

-- ───────────────────────────── Write (the document is complete and checked) ─────────────────────────────
create or replace function app_private.cfg_write_hours(p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_x jsonb;
begin
  if p -> 'windows' is distinct from (public.academy_config_json() -> 'windows') then
    delete from public.academy_slot_windows where academy_id = public.default_academy();
    insert into public.academy_slot_windows (weekday, name, opens, closes, kind, class_minutes, slot_step_minutes, batch_types, levels, active)
    select (w ->> 'weekday')::smallint, w ->> 'name', (w ->> 'opens')::time, (w ->> 'closes')::time, w ->> 'kind', (w ->> 'class_minutes')::smallint,
           (w ->> 'slot_step_minutes')::smallint, array(select jsonb_array_elements_text(w -> 'batch_types')),
           array(select x::smallint from jsonb_array_elements_text(w -> 'levels') x), (w ->> 'active')::boolean
    from jsonb_array_elements(p -> 'windows') w;
  end if;
  -- The copies for the database functions that read them (availability checks, students written by the engine)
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

-- ───────────────────────────── The academy's hours and morning as windows (once) ─────────────────────────────
-- A switched-off morning becomes switched-off windows, so switching it on again needs no new times.
insert into public.academy_slot_windows (weekday, name, opens, closes, kind, active)
select (w ->> 'weekday')::smallint, w ->> 'name', (w ->> 'opens')::time, (w ->> 'closes')::time, w ->> 'kind',
       (w ->> 'active')::boolean and (w ->> 'kind' = 'standard' or s.morning_enabled)
from public.academy_settings s
cross join lateral jsonb_array_elements(app_private.cfg_windows_with_hours('[]'::jsonb,
  (select jsonb_agg(jsonb_build_object('weekday', h.weekday, 'is_open', h.is_open, 'opens', public.hhmm(h.opens), 'closes', public.hhmm(h.closes)))
   from public.academy_hours h where h.academy_id = s.academy_id),
  jsonb_build_object('enabled', true, 'days', to_jsonb(s.morning_days), 'opens', public.hhmm(s.morning_opens), 'closes', public.hhmm(s.morning_closes)))) w
where s.academy_id = public.default_academy() and not exists (select 1 from public.academy_slot_windows x where x.academy_id = s.academy_id);
