-- ─────────────────────────────────────────────────────────────────────────────
-- Dynamic academy, build step 4c: the engine rules (docs/features/14_dynamic_academy_config.md §2.8).
--   • academy_engine_rules: one row per rule with its name, meaning, kind, default, limits and the academy's value. The document
--     carries them as engine_rules {key: value}, so they have versions, an audit line and one save like every other setting
--   • the values saved until now are taken over: the engine policy (public.engine_policy) and the suggestion weights in the
--     engine's own settings (scheduler.active_metadata['engine_settings']). engine_policy keeps one thing, which engine builds
--     (v1 / shadow / v2): that is a switch of the installation, not a rule of the academy
--   • the old view and functions (scheduler.engine_policy, engine_policy_get / _save, engine_churn_check) read and write the rules
--   • scheduling.move_classes_of_closed_days: where classes follow the usual weekdays, those of a closed weekday move to other days
-- Safe to run more than once: a saved value is never changed.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.academy_engine_rules (
  academy_id    uuid not null default public.default_academy() references public.academies(id),
  key           text not null check (key ~ '^[a-z][a-z0-9_]{1,60}$'),
  rule_group    text not null,
  name          text not null,                          -- {main} / {shared} = the academy's batch types
  meaning       text not null,
  kind          text not null check (kind in ('switch', 'whole', 'decimal', 'choice', 'times', 'times_by_day', 'weekdays', 'months')),
  default_value jsonb not null,
  min_value     numeric,
  max_value     numeric,
  options       text[],
  advanced      boolean not null default false,         -- changed by a Super Admin only
  sort_order    smallint not null,
  value         jsonb not null,
  updated_at    timestamptz not null default now(),
  primary key (academy_id, key)
);
comment on table public.academy_engine_rules is 'The academy''s engine rules, one row each. Written only by academy_config_save, engine_rules_save and engine_policy_save.';
alter table public.academy_engine_rules enable row level security;          -- no browser access: the server reads it
revoke all on public.academy_engine_rules from anon, authenticated;
drop trigger if exists bump_data_version on public.academy_engine_rules;
create trigger bump_data_version after insert or update or delete on public.academy_engine_rules
  for each statement execute function scheduler.bump_data_version();

alter table public.academy_settings add column if not exists move_classes_of_closed_days boolean not null default true;

-- ───────────────────────────── Read, check, write ─────────────────────────────
create or replace function app_private.cfg_read_engine_rules(p_academy uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('engine_rules', coalesce(jsonb_object_agg(r.key, r.value), '{}'::jsonb))
  from public.academy_engine_rules r where r.academy_id = p_academy
$$;

/* What is wrong with one value (null = nothing). */
create or replace function app_private.engine_rule_problem(r public.academy_engine_rules, v jsonb)
returns text language plpgsql immutable security definer set search_path = '' as $$
declare
  v_type text := coalesce(jsonb_typeof(v), 'null');
  v_all  jsonb;
  v_days constant text[] := array['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  v_form text := case r.kind when 'weekdays' then '^(' || array_to_string(v_days, '|') || ')$' when 'months' then '^\d{4}-(0[1-9]|1[0-2])$'
                             else '^([01]\d|2[0-3]):[0-5]\d$' end;
begin
  if r.kind = 'switch' then
    return case when v_type <> 'boolean' then 'Choose on or off.' end;
  elsif r.kind in ('whole', 'decimal') then
    if v_type <> 'number' then return 'Enter a number.'; end if;
    if (v #>> '{}')::numeric not between r.min_value and r.max_value or (r.kind = 'whole' and (v #>> '{}')::numeric <> trunc((v #>> '{}')::numeric)) then
      return format('Enter a %s from %s to %s.', case r.kind when 'whole' then 'whole number' else 'number' end, r.min_value, r.max_value);
    end if;
    return null;
  elsif r.kind = 'choice' then
    return case when v_type <> 'string' or not (v #>> '{}') = any(r.options) then 'Choose one of: ' || array_to_string(r.options, ', ') || '.' end;
  end if;
  if r.kind = 'times_by_day' then
    if v_type <> 'object' then return 'Give the times of each weekday.'; end if;
    if exists (select 1 from jsonb_each(v) d where not d.key = any(v_days) or jsonb_typeof(d.value) <> 'array') then
      return 'Give the times of each weekday.';
    end if;
    select coalesce(jsonb_agg(x.t), '[]'::jsonb) into v_all from jsonb_each(v) d cross join lateral jsonb_array_elements(d.value) x(t);
  elsif v_type <> 'array' then
    return 'Send a list.';
  else
    v_all := v;
  end if;
  if jsonb_array_length(v_all) > 60 or exists (select 1 from jsonb_array_elements(v_all) x(t) where jsonb_typeof(x.t) <> 'string' or (x.t #>> '{}') !~ v_form) then
    return case r.kind when 'weekdays' then 'Choose weekdays.' when 'months' then 'Months are written YYYY-MM.' else 'Times are written HH:MM.' end;
  end if;
  return null;
end $$;

/* p: {key: value}, all rules or some of them. */
create or replace function app_private.cfg_check_engine_rules(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if jsonb_typeof(p) is distinct from 'object' then
    return jsonb_build_object('engine_rules', 'The engine rules are missing.');
  end if;
  return (select coalesce(jsonb_object_agg('engine_rules.' || x.key, x.problem), '{}'::jsonb) from (
    select n.key, case when r.key is null then 'There is no such rule.' else app_private.engine_rule_problem(r, n.value) end as problem
    from jsonb_each(p) n left join public.academy_engine_rules r on r.academy_id = public.default_academy() and r.key = n.key) x
    where x.problem is not null);
end $$;

create or replace function app_private.cfg_write_engine_rules(p jsonb)
returns void language sql security definer set search_path = '' as $$
  update public.academy_engine_rules r set value = p -> r.key, updated_at = now()
  where r.academy_id = public.default_academy() and p ? r.key and r.value is distinct from p -> r.key
$$;

/* True when somebody who is not a Super Admin changes an advanced rule. */
create or replace function app_private.engine_rules_need_owner(p_actor uuid, p jsonb)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.actor_role(p_actor) is distinct from 'super_admin' and exists (
    select 1 from public.academy_engine_rules r
    where r.academy_id = public.default_academy() and r.advanced and p ? r.key and r.value is distinct from p -> r.key)
$$;

-- ───────────────────────────── The rules are a topic of the configuration ─────────────────────────────
create or replace function app_private.cfg_read_scheduling(p_academy uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'scheduling', jsonb_build_object('monthly_quota', s.monthly_quota, 'quota_mode', s.quota_mode,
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
    level_mixing = s ->> 'level_mixing',
    tournaments_count_in_quota = coalesce((s ->> 'tournaments_count_in_quota')::boolean, true),
    max_classes_per_student_per_day = (s ->> 'max_classes_per_student_per_day')::smallint,
    regular_classes_on_sunday = (s ->> 'regular_classes_on_sunday')::boolean,
    move_classes_of_closed_days = (s ->> 'move_classes_of_closed_days')::boolean,
    timetable_style = t ->> 'style',
    new_students_policy = t ->> 'new_students_policy'
  where id = 1;
end $$;

create or replace function app_private.cfg_json(p_academy uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('version', s.version, 'updated_at', s.updated_at)
      || app_private.cfg_read_basics(p_academy) || app_private.cfg_read_batch_types(p_academy) || app_private.cfg_read_levels(p_academy)
      || app_private.cfg_read_hours(p_academy) || app_private.cfg_read_coach_rules(p_academy)
      || app_private.cfg_read_tournaments(p_academy) || app_private.cfg_read_scheduling(p_academy)
      || app_private.cfg_read_engine_rules(p_academy)
  from public.academy_settings s where s.academy_id = p_academy
$$;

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
  foreach v_k in array array['basics', 'coach_rules', 'timetable', 'engine_rules'] loop                        -- new topics
    if not p ? v_k then v_out := v_out || jsonb_build_object(v_k, v_now -> v_k); end if;
  end loop;
  if jsonb_typeof(v_out #> '{tournaments,grand}') = 'object' then
    v_out := jsonb_set(v_out, '{tournaments,grand}', (v_now #> '{tournaments,grand}') || (v_out #> '{tournaments,grand}'));
  end if;
  foreach v_k in array array['basics', 'coach_rules', 'timetable', 'morning', 'tournaments', 'scheduling', 'engine_rules'] loop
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
  return v_err;
exception when invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow
          or invalid_datetime_format then
  return v_err || jsonb_build_object('config', 'Some values have the wrong format.');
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
  if app_private.engine_rules_need_owner(p_actor, p -> 'engine_rules') then
    return jsonb_build_object('ok', false, 'error', 'forbidden', 'status', 403, 'message', 'Only a Super Admin can change the advanced engine rules.');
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
  perform app_private.cfg_write_engine_rules(p -> 'engine_rules');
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

-- ───────────────────────────── Some rules on their own (the engine's settings, learning, the policy page) ─────────────────────────────
/* Saves the rules in p_rules, the others stay: a new configuration version and one audit line when anything changed. */
create or replace function app_private.engine_rules_store(p_actor uuid, p_rules jsonb, p_action text, p_more jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_err     jsonb;
  v_old     jsonb;
  v_new     jsonb;
  v_changes jsonb;
  v_version bigint;
begin
  perform public.require_staff_actor(p_actor);
  perform 1 from public.academy_settings where id = 1 for update;
  v_err := app_private.cfg_check_engine_rules(p_rules);
  if v_err <> '{}'::jsonb then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'status', 422, 'details', v_err, 'message', (
      select coalesce(r.name || ': ', '') || e.value from jsonb_each_text(v_err) e
      left join public.academy_engine_rules r on r.academy_id = public.default_academy() and 'engine_rules.' || r.key = e.key
      order by r.sort_order nulls last limit 1));
  end if;
  if app_private.engine_rules_need_owner(p_actor, p_rules) then
    return jsonb_build_object('ok', false, 'error', 'forbidden', 'status', 403, 'message', 'Only a Super Admin can change the advanced engine rules.');
  end if;
  v_old := app_private.cfg_read_engine_rules(public.default_academy()) -> 'engine_rules';
  perform app_private.cfg_write_engine_rules(p_rules);
  v_new := app_private.cfg_read_engine_rules(public.default_academy()) -> 'engine_rules';
  select coalesce(jsonb_object_agg(n.key, jsonb_build_object('from', v_old -> n.key, 'to', n.value)), '{}'::jsonb) into v_changes
  from jsonb_each(v_new) n where v_old -> n.key is distinct from n.value;
  if v_changes <> '{}'::jsonb then
    update public.academy_settings set version = version + 1, updated_by = p_actor, updated_at = now() where id = 1 returning version into v_version;
    insert into public.academy_config_versions (version, config, reason, changed_by) values (v_version, public.academy_config_json(), 'Engine rules', p_actor);
  end if;
  if v_changes || p_more <> '{}'::jsonb then
    perform public.write_audit(p_actor, p_action, 'settings', 'engine_rules',
      jsonb_build_object('module', 'settings', 'page', 'Settings', 'version', v_version, 'changes', v_changes || p_more));
  end if;
  return jsonb_build_object('ok', true, 'changed', (select coalesce(jsonb_agg(k), '[]'::jsonb) from jsonb_object_keys(v_changes) k));
end $$;

create or replace function public.engine_rules_save(p_actor uuid, p_rules jsonb)
returns jsonb language sql security definer set search_path = '' as $$
  select app_private.engine_rules_store(p_actor, p_rules, 'settings.engine_rules_saved')
$$;

-- ───────────────────────────── The engine policy in its old shape ─────────────────────────────
/* The weights of the old policy (higher = better) that are costs of the month plan (higher = worse). */
create or replace function app_private.engine_policy_costs()
returns table (weight text, rule text) language sql immutable set search_path = '' as $$
  values ('rank_2nd', 'cost_rank_2nd'), ('rank_3rd', 'cost_rank_3rd'), ('joins_batch', 'cost_join'), ('new_class', 'cost_new_class'),
         ('solo_new_class', 'cost_one_student_class'), ('level_apart', 'cost_one_level_apart'), ('coach_priority', 'cost_coach_rank_step'),
         ('group_under_min', 'cost_group_under_min'), ('coach_load', 'cost_above_monthly_target'), ('extra_weekly_slot', 'cost_extra_weekly_slot')
$$;

/* A policy of the old shape → the rules it names. */
create or replace function app_private.engine_rules_of_policy(p jsonb)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(x.key, x.value), '{}'::jsonb) from (
    select r.key, p -> r.key as value from public.academy_engine_rules r
    where r.academy_id = public.default_academy() and p ? r.key and r.key !~ '^(cost|score|premium)_'
    union all
    select 'premium_' || k.key, k.value from jsonb_each(case when jsonb_typeof(p -> 'premiums') = 'object' then p -> 'premiums' else '{}'::jsonb end) k
    where k.key in ('strict', 'prefers_golden', 'flexible_strong', 'flexible_normal')
    union all
    select c.rule, to_jsonb(round(-(w.v #>> '{}')::float8)::int)
    from app_private.engine_policy_costs() c
    cross join lateral (select case when jsonb_typeof(p -> 'weights' -> c.weight) = 'object' then p -> 'weights' -> c.weight -> 'value'
                                    else p -> 'weights' -> c.weight end as v) w
    where jsonb_typeof(w.v) = 'number' and case when jsonb_typeof(w.v) = 'number' then abs((w.v #>> '{}')::numeric) < 1000000 end
  ) x
$$;

create or replace function public.engine_policy_json()
returns jsonb language sql stable security definer set search_path = '' as $$
  with r as (select x.key, x.value, x.name from public.academy_engine_rules x where x.academy_id = public.default_academy())
  select (select coalesce(jsonb_object_agg(r.key, r.value), '{}'::jsonb) from r where r.key !~ '^(cost|score|premium)_')
      || jsonb_build_object(
           'premiums', (select coalesce(jsonb_object_agg(substr(r.key, 9), r.value), '{}'::jsonb) from r where r.key ~ '^premium_'),
           'weights', (select coalesce(jsonb_object_agg(c.weight, jsonb_build_object('value', -(r.value #>> '{}')::numeric, 'label', r.name)), '{}'::jsonb)
                       from app_private.engine_policy_costs() c join r on r.key = c.rule))
      || coalesce((select jsonb_build_object('engine_version', p.policy -> 'engine_version') from public.engine_policy p
                   where p.id = 1 and p.policy ? 'engine_version'), '{}'::jsonb)
$$;

create or replace view scheduler.engine_policy as
  select public.engine_policy_json() as policy, p.updated_at from public.engine_policy p where p.id = 1;

create or replace function public.engine_policy_get(p_actor uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_staff_actor(p_actor);
  return (select jsonb_build_object('policy', public.engine_policy_json(), 'updated_at', p.updated_at) from public.engine_policy p where p.id = 1);
end $$;

/* p_policy: the old shape; what it leaves out keeps its value. engine_version stays in public.engine_policy. */
create or replace function public.engine_policy_save(p_actor uuid, p_policy jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_before jsonb;
  v_more   jsonb := '{}'::jsonb;
  v_res    jsonb;
begin
  perform public.require_staff_actor(p_actor);
  if p_policy is null or jsonb_typeof(p_policy) <> 'object' or char_length(p_policy::text) > 20000
     or coalesce(p_policy ->> 'engine_version', 'v1') not in ('v1', 'shadow', 'v2') then
    return jsonb_build_object('ok', false, 'status', 422, 'message', 'The engine policy is not valid.');
  end if;
  perform 1 from public.academy_settings where id = 1 for update;
  select policy -> 'engine_version' into v_before from public.engine_policy where id = 1 for update;
  if p_policy ? 'engine_version' and coalesce(v_before, '"v1"'::jsonb) <> p_policy -> 'engine_version' then
    v_more := jsonb_build_object('engine_version', jsonb_build_object('from', v_before, 'to', p_policy -> 'engine_version'));
  end if;
  v_res := app_private.engine_rules_store(p_actor, app_private.engine_rules_of_policy(p_policy), 'settings.engine_policy_saved', v_more);
  if (v_res ->> 'ok')::boolean then
    update public.engine_policy set updated_by = p_actor, updated_at = now(),
      policy = case when v_more = '{}'::jsonb then policy else policy || jsonb_build_object('engine_version', p_policy -> 'engine_version') end
    where id = 1;
  end if;
  return v_res;
end $$;

create or replace function public.engine_churn_check(p_moves jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_pol jsonb := app_private.cfg_read_engine_rules(public.default_academy()) -> 'engine_rules';
  v_per_month int := coalesce((v_pol ->> 'churn_moves_per_month')::int, 3);
  v_months int := coalesce((v_pol ->> 'churn_months_per_student')::int, 3);
  v_m jsonb;
  v_month text;
  v_n int;
  v_new int := 0;
  v_mi int;
begin
  for v_m in select * from jsonb_array_elements(coalesce(p_moves, '[]'::jsonb)) loop
    v_month := v_m ->> 'month';
    if coalesce(v_month, '') !~ '^\d{4}-(0[1-9]|1[0-2])$' then
      return jsonb_build_object('ok', false, 'status', 422, 'error', 'invalid_input', 'message', 'Each move needs its month.');
    end if;
    v_mi := split_part(v_month, '-', 1)::int * 12 + split_part(v_month, '-', 2)::int;
    select count(*) into v_n from public.engine_moves m join public.change_sets cs on cs.id = m.change_set_id
    where cs.status = 'applied' and m.month = v_month;
    v_new := v_new + 1;
    if v_n + v_new > v_per_month then
      return jsonb_build_object('ok', false, 'status', 409, 'error', 'churn_budget',
        'message', format('The churn budget is used up: at most %s moves of existing students in %s (Settings → Engine rules).', v_per_month, v_month));
    end if;
    if exists (select 1 from public.engine_moves m join public.change_sets cs on cs.id = m.change_set_id
               where cs.status = 'applied' and m.student_id = (v_m ->> 'student_id')::uuid
                 and abs(v_mi - (split_part(m.month, '-', 1)::int * 12 + split_part(m.month, '-', 2)::int)) < v_months) then
      return jsonb_build_object('ok', false, 'status', 409, 'error', 'churn_budget',
        'message', format('That student was moved less than %s months ago; a student is moved at most once in %s months.', v_months, v_months));
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'per_month', v_per_month, 'months_per_student', v_months);
end $$;

revoke execute on function public.engine_rules_save(uuid, jsonb), public.engine_policy_json() from public, anon, authenticated;
grant execute on function public.engine_rules_save(uuid, jsonb), public.engine_policy_json() to service_role;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'scheduler_engine') then
    grant execute on function public.engine_policy_json() to scheduler_engine;
  end if;
end $$;

-- ───────────────────────────── The rules, and the values saved until now (once) ─────────────────────────────
do $$
declare
  v_first boolean := not exists (select 1 from public.academy_engine_rules where academy_id = public.default_academy());
  v_saved jsonb := '{}'::jsonb;
begin
  insert into public.academy_engine_rules (sort_order, key, rule_group, name, meaning, kind, default_value, min_value, max_value, options, advanced, value)
  select x.n, x.k, x.g, x.nm, x.mn, x.kd, x.d::jsonb, x.lo, x.hi, x.op, x.adv, x.d::jsonb from (values
    (1, 'golden_enabled', 'golden_hour', 'Protect the golden hour', 'The time most parents want: students who can only come then get it first.', 'switch', 'true', null::numeric, null::numeric, null::text[], false),
    (2, 'golden_slots', 'golden_hour', 'Golden times', 'The golden start times of each weekday.', 'times_by_day', '{"Monday": ["19:00"], "Tuesday": ["19:00"], "Wednesday": ["19:00"], "Thursday": ["19:00"], "Friday": ["19:00"], "Saturday": ["19:00"]}', null::numeric, null::numeric, null::text[], false),
    (3, 'flexible_order', 'golden_hour', 'Flexible students: try these times first', 'In this order, for students who can come at several times.', 'times', '["18:00", "20:00", "19:00"]', null::numeric, null::numeric, null::text[], false),
    (4, 'flexible_order_auto', 'golden_hour', 'Auto order by pressure', 'Flexible students fill the time with the least demand from ''only this time'' students first.', 'switch', 'false', null::numeric, null::numeric, null::text[], false),
    (5, 'order_cost_2nd', 'golden_hour', 'Second time of that order: cost', 'How much worse the second time is than the first.', 'whole', '10', 0, 10000, null::text[], false),
    (6, 'order_cost_3rd', 'golden_hour', 'Third time of that order: cost', 'How much worse the third time is than the first.', 'whole', '25', 0, 10000, null::text[], false),
    (7, 'order_cost_other', 'golden_hour', 'Any other time: cost', 'How much worse a time outside that order is.', 'whole', '40', 0, 10000, null::text[], false),
    (8, 'protection_strength', 'golden_hour', 'Protection for flexible students', 'Which extra cost a golden seat has for someone who could come at another time.', 'choice', '"normal"', null::numeric, null::numeric, array['strong', 'normal', 'off'], false),
    (9, 'premium_strict', 'golden_hour', 'Golden seat: cost for ''only this time'' students', '0 = they are never held back.', 'whole', '0', 0, 10000, null::text[], false),
    (10, 'premium_prefers_golden', 'golden_hour', 'Golden seat: cost for students who prefer it', 'For students whose first choice is a golden time.', 'whole', '30', 0, 10000, null::text[], false),
    (11, 'premium_flexible_strong', 'golden_hour', 'Golden seat: cost for flexible students (strong)', 'Used when the protection is Strong.', 'whole', '200', 0, 10000, null::text[], false),
    (12, 'premium_flexible_normal', 'golden_hour', 'Golden seat: cost for flexible students (normal)', 'Used when the protection is Normal.', 'whole', '100', 0, 10000, null::text[], false),
    (13, 'pressure_quiet_days', 'golden_hour', 'Quiet weekday after … days', 'No ''only this time'' request for that long: the extra cost is lowered.', 'whole', '60', 1, 365, null::text[], false),
    (14, 'pressure_quiet_factor', 'golden_hour', 'Quiet weekday: cost ×', '0.5 halves the extra cost.', 'decimal', '0.5', 0, 5, null::text[], false),
    (15, 'pressure_waiting_factor', 'golden_hour', 'Someone waiting: cost ×', 'While that weekday''s golden waiting list is not empty.', 'decimal', '1.5', 0, 5, null::text[], false),
    (16, 'held_seats_per_golden_group_batch', 'golden_hour', 'Seats held in each golden {main} class', 'For students who can only come at the golden time.', 'whole', '1', 0, 60, null::text[], false),
    (17, 'release_days_before', 'golden_hour', 'Release a held seat … days before the class', 'When nobody is waiting.', 'whole', '7', 0, 60, null::text[], false),
    (18, 'release_if_batch_below', 'golden_hour', 'Release a held seat when the class would be under … students', 'A class is not kept small for a held seat.', 'whole', '4', 0, 60, null::text[], false),
    (19, 'release_mode_weekdays', 'golden_hour', 'Release mode: weekdays', 'Opens the held seats to every student on these weekdays.', 'weekdays', '[]', null::numeric, null::numeric, null::text[], false),
    (20, 'release_mode_months', 'golden_hour', 'Release mode: months', 'Opens the held seats to every student in these months.', 'months', '[]', null::numeric, null::numeric, null::text[], false),
    (21, 'churn_moves_per_month', 'moves', 'Moves of existing students a month (most)', 'Each move is approved by an Admin.', 'whole', '3', 0, 60, null::text[], false),
    (22, 'churn_months_per_student', 'moves', 'A student is moved at most once in … months', 'So nobody''s routine changes again and again.', 'whole', '3', 0, 60, null::text[], false),
    (23, 'break_hold_days', 'moves', 'Hold a seat on a break for … days', '0 = freed at once.', 'whole', '0', 0, 60, null::text[], false),
    (24, 'makeup_policy', 'moves', 'Make-up classes', 'Where a missed class may be made up.', 'choice', '"within_month"', null::numeric, null::numeric, array['within_month', 'next_month', 'none'], false),
    (25, 'fair_across_months', 'months', 'Fair across months', 'A student the engine could not give every class goes first next month. Priority only, never an extra class.', 'switch', 'false', null::numeric, null::numeric, null::text[], false),
    (26, 'fair_months_back', 'months', 'Fair across months: look back … months', 'A student short in these months goes first.', 'whole', '2', 1, 3, null::text[], false),
    (27, 'owed_classes_cap', 'months', 'Most classes owed to one student', 'No more than this many missed classes count for the priority.', 'whole', '8', 1, 60, null::text[], false),
    (28, 'months_ahead', 'months', 'Months planned ahead', 'The most months the engine plans one after the other.', 'whole', '3', 2, 6, null::text[], false),
    (29, 'cost_rank_1st', 'plan_costs', 'Class at the student''s 1st choice time', 'Cost in the new engine''s month plan. Higher is avoided more; below 0 is preferred.', 'whole', '0', -10000, 10000, null::text[], false),
    (30, 'cost_rank_2nd', 'plan_costs', 'Class at the student''s 2nd choice time', 'Cost in the new engine''s month plan. Higher is avoided more; below 0 is preferred.', 'whole', '10', -10000, 10000, null::text[], false),
    (31, 'cost_rank_3rd', 'plan_costs', 'Class at the student''s 3rd choice time', 'Cost in the new engine''s month plan. Higher is avoided more; below 0 is preferred.', 'whole', '25', -10000, 10000, null::text[], false),
    (32, 'cost_rank_other', 'plan_costs', 'Class at a time the student did not choose', 'Cost in the new engine''s month plan. Higher is avoided more; below 0 is preferred.', 'whole', '40', -10000, 10000, null::text[], false),
    (33, 'cost_join', 'plan_costs', 'Class that joins an existing batch', 'Cost in the new engine''s month plan. Higher is avoided more; below 0 is preferred.', 'whole', '-60', -10000, 10000, null::text[], false),
    (34, 'cost_new_class', 'plan_costs', 'New class opened', 'Cost in the new engine''s month plan. Higher is avoided more; below 0 is preferred.', 'whole', '60', -10000, 10000, null::text[], false),
    (35, 'cost_one_student_class', 'plan_costs', 'New {shared} class with one student', 'Cost in the new engine''s month plan. Higher is avoided more; below 0 is preferred.', 'whole', '40', -10000, 10000, null::text[], false),
    (36, 'cost_group_under_min', 'plan_costs', 'Each student a {main} class is short of its minimum', 'Cost in the new engine''s month plan. Higher is avoided more; below 0 is preferred.', 'whole', '20', -10000, 10000, null::text[], false),
    (37, 'cost_one_level_apart', 'plan_costs', 'Class one level apart', 'Cost in the new engine''s month plan. Higher is avoided more; below 0 is preferred.', 'whole', '120', -10000, 10000, null::text[], false),
    (38, 'cost_not_wished_coach', 'plan_costs', 'Class with another coach than the wished one', 'Cost in the new engine''s month plan. Higher is avoided more; below 0 is preferred.', 'whole', '15', -10000, 10000, null::text[], false),
    (39, 'cost_coach_rank_step', 'plan_costs', 'Each step down the coach priority list', 'Cost in the new engine''s month plan. Higher is avoided more; below 0 is preferred.', 'whole', '3', -10000, 10000, null::text[], false),
    (40, 'cost_coach_preferred_miss', 'plan_costs', 'Class outside the coach''s preferred times', 'Cost in the new engine''s month plan. Higher is avoided more; below 0 is preferred.', 'whole', '8', -10000, 10000, null::text[], false),
    (41, 'cost_above_monthly_target', 'plan_costs', 'Each class for a coach above their monthly number', 'Cost in the new engine''s month plan. Higher is avoided more; below 0 is preferred.', 'whole', '2', -10000, 10000, null::text[], false),
    (42, 'cost_pref_miss', 'plan_costs', 'Class outside the day''s preferred times', 'Cost in the new engine''s month plan. Higher is avoided more; below 0 is preferred.', 'whole', '6', -10000, 10000, null::text[], false),
    (43, 'cost_preferred_day_miss', 'plan_costs', 'Class on a day the student did not prefer', 'Cost in the new engine''s month plan. Higher is avoided more; below 0 is preferred.', 'whole', '5', -10000, 10000, null::text[], false),
    (44, 'cost_two_days_in_a_row', 'plan_costs', 'Classes on two days in a row', 'Cost in the new engine''s month plan. Higher is avoided more; below 0 is preferred.', 'whole', '4', -10000, 10000, null::text[], false),
    (45, 'cost_extra_weekly_slot', 'plan_costs', 'Each weekly time beyond what''s needed', 'Cost in the new engine''s month plan. Higher is avoided more; below 0 is preferred.', 'whole', '12', -10000, 10000, null::text[], false),
    (46, 'cost_routine_continuity', 'plan_costs', 'Class that keeps the student''s routine', 'Cost in the new engine''s month plan. Higher is avoided more; below 0 is preferred.', 'whole', '-15', -10000, 10000, null::text[], false),
    (47, 'cost_no_backup', 'plan_costs', 'Class no other coach could take over', 'Cost in the new engine''s month plan. Higher is avoided more; below 0 is preferred.', 'whole', '0', -10000, 10000, null::text[], false),
    (48, 'cost_golden_share', 'plan_costs', 'Uneven share of golden hours between coaches', 'Cost in the new engine''s month plan. Higher is avoided more; below 0 is preferred.', 'whole', '0', -10000, 10000, null::text[], false),
    (49, 'cost_weekend_share', 'plan_costs', 'Uneven share of weekend classes between coaches', 'Cost in the new engine''s month plan. Higher is avoided more; below 0 is preferred.', 'whole', '0', -10000, 10000, null::text[], false),
    (50, 'cost_idle_hour', 'plan_costs', 'Each idle hour between a coach''s classes', 'Cost in the new engine''s month plan. Higher is avoided more; below 0 is preferred.', 'whole', '0', -10000, 10000, null::text[], false),
    (51, 'score_classes_covered', 'suggestions', 'Each missing class covered', 'Points when the app compares ways to fix and suggestions. Higher is offered first.', 'decimal', '1000', -100000, 100000, null::text[], false),
    (52, 'score_joins_batch', 'suggestions', 'Each class that joins an existing batch', 'Points when the app compares ways to fix and suggestions. Higher is offered first.', 'decimal', '60', -100000, 100000, null::text[], false),
    (53, 'score_new_class', 'suggestions', 'Each new class opened', 'Points when the app compares ways to fix and suggestions. Higher is offered first.', 'decimal', '-60', -100000, 100000, null::text[], false),
    (54, 'score_solo_new_class', 'suggestions', 'Each new {shared} class that starts with one student', 'Points when the app compares ways to fix and suggestions. Higher is offered first.', 'decimal', '-40', -100000, 100000, null::text[], false),
    (55, 'score_level_apart', 'suggestions', 'Each class one level apart', 'Points when the app compares ways to fix and suggestions. Higher is offered first.', 'decimal', '-120', -100000, 100000, null::text[], false),
    (56, 'score_one_off_class', 'suggestions', 'Each class at a one-off time (not the same weekday, time and coach every week)', 'Points when the app compares ways to fix and suggestions. Higher is offered first.', 'decimal', '-150', -100000, 100000, null::text[], false),
    (57, 'score_one_off_hours', 'suggestions', 'Each hour a one-off class is away from the usual time', 'Points when the app compares ways to fix and suggestions. Higher is offered first.', 'decimal', '-5', -100000, 100000, null::text[], false),
    (58, 'score_same_coach', 'suggestions', 'Each class with the student''s current coach', 'Points when the app compares ways to fix and suggestions. Higher is offered first.', 'decimal', '15', -100000, 100000, null::text[], false),
    (59, 'score_same_routine', 'suggestions', 'Each class at the student''s usual day and time', 'Points when the app compares ways to fix and suggestions. Higher is offered first.', 'decimal', '10', -100000, 100000, null::text[], false),
    (60, 'score_extra_weekly_slot', 'suggestions', 'Each weekly time beyond what''s needed', 'Points when the app compares ways to fix and suggestions. Higher is offered first.', 'decimal', '-12', -100000, 100000, null::text[], false),
    (61, 'score_extra_coach', 'suggestions', 'Each coach beyond the first', 'Points when the app compares ways to fix and suggestions. Higher is offered first.', 'decimal', '-25', -100000, 100000, null::text[], false),
    (62, 'score_preference', 'suggestions', 'Each class on the student''s preferred days/times', 'Points when the app compares ways to fix and suggestions. Higher is offered first.', 'decimal', '6', -100000, 100000, null::text[], false),
    (63, 'score_coach_priority', 'suggestions', 'Each step down the coach priority list', 'Points when the app compares ways to fix and suggestions. Higher is offered first.', 'decimal', '-3', -100000, 100000, null::text[], false),
    (64, 'score_coach_load', 'suggestions', 'Each class for a coach above their monthly number', 'Points when the app compares ways to fix and suggestions. Higher is offered first.', 'decimal', '-2', -100000, 100000, null::text[], false),
    (65, 'score_finish_day', 'suggestions', 'Each day later the plan finishes', 'Points when the app compares ways to fix and suggestions. Higher is offered first.', 'decimal', '-0.5', -100000, 100000, null::text[], false),
    (66, 'limit_build_seconds', 'limits', 'Building a month: seconds', 'The most time the new engine uses for its plan.', 'decimal', '10', 1, 60, null::text[], true),
    (67, 'limit_joint_students', 'limits', 'Plan for everyone who is short: students', 'Planned together, the furthest behind first.', 'whole', '40', 1, 200, null::text[], true),
    (68, 'limit_joint_seconds', 'limits', 'Plan for everyone who is short: seconds', 'Runs in the background.', 'decimal', '6', 0.5, 60, null::text[], true),
    (69, 'limit_what_if_students', 'limits', 'What-if and hiring advice: students', 'Planned in each try, the furthest behind first.', 'whole', '40', 1, 200, null::text[], true),
    (70, 'limit_what_if_seconds', 'limits', 'What-if and hiring advice: seconds', 'For each try.', 'decimal', '4', 0.5, 60, null::text[], true),
    (71, 'limit_repair_seconds', 'limits', 'Repair after a change: seconds', 'When a coach is away or a seat is freed.', 'decimal', '0.8', 0.1, 10, null::text[], true),
    (72, 'limit_repair_students', 'limits', 'New coach hours: students planned at once', 'The furthest behind first; ask again for the next.', 'whole', '6', 1, 60, null::text[], true),
    (73, 'limit_change_trials', 'limits', 'Smallest change that helps: changes tried', 'For one student.', 'whole', '10', 1, 50, null::text[], true),
    (74, 'limit_change_seconds', 'limits', 'Smallest change that helps: seconds', 'For each change tried.', 'decimal', '2', 0.1, 20, null::text[], true)
  ) x(n, k, g, nm, mn, kd, d, lo, hi, op, adv)
  on conflict (academy_id, key) do update set sort_order = excluded.sort_order, rule_group = excluded.rule_group, name = excluded.name,
    meaning = excluded.meaning, kind = excluded.kind, default_value = excluded.default_value, min_value = excluded.min_value,
    max_value = excluded.max_value, options = excluded.options, advanced = excluded.advanced;

  if v_first then
    select app_private.engine_rules_of_policy(p.policy) into v_saved from public.engine_policy p where p.id = 1;
    v_saved := coalesce(v_saved, '{}'::jsonb) || coalesce((
      select jsonb_object_agg('score_' || w.key, w.value) from scheduler.active_metadata m
      cross join lateral jsonb_each(case when jsonb_typeof(m.value::jsonb -> 'objective_weights') = 'object' then m.value::jsonb -> 'objective_weights' else '{}'::jsonb end) w
      where m.key = 'engine_settings'), '{}'::jsonb);
    -- (what the engine itself ignored, an unknown name or a value of the wrong kind, stays out)
    perform app_private.cfg_write_engine_rules(v_saved - array(
      select substr(k, 14) from jsonb_object_keys(app_private.cfg_check_engine_rules(v_saved)) k));
  end if;
end $$;
