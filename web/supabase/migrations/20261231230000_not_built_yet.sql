-- ─────────────────────────────────────────────────────────────────────────────
-- Dynamic academy, build step 4d: settings the engine does not follow yet are refused (docs/features/14_dynamic_academy_config.md §2.9).
--   • an own class length of a batch type or of an opening window: empty, or the same as the academy's
--   • more than one class a day for a student
-- Until now they could be saved and nothing happened. The length of the whole academy is free as before: the engine follows it.
-- No table, row or value changes. Safe to run more than once. When one of them is built, its part of cfg_check_not_built goes.
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function app_private.cfg_check_not_built(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_err  jsonb := '{}'::jsonb;
  v_x    jsonb;
  v_mins int := (p ->> 'class_minutes')::int;
begin
  if jsonb_typeof(p -> 'batch_types') = 'array' then
    for v_x in select * from jsonb_array_elements(p -> 'batch_types') loop
      if (v_x ->> 'class_minutes')::int <> v_mins then
        v_err := v_err || jsonb_build_object('batch_types.' || coalesce(v_x ->> 'code', '') || '.class_minutes',
          format('%s can''t have its own class length yet. Leave it empty: every class is %s minutes.', coalesce(v_x ->> 'name', 'A batch type'), v_mins));
      end if;
    end loop;
  end if;
  if jsonb_typeof(p -> 'windows') = 'array' then
    for v_x in select * from jsonb_array_elements(p -> 'windows') loop
      if (v_x ->> 'class_minutes')::int <> v_mins then
        v_err := v_err || jsonb_build_object('windows.' || coalesce(v_x ->> 'weekday', ''),
          format('%s can''t have its own class length yet. Leave it empty: every class is %s minutes.', coalesce(v_x ->> 'name', 'A window'), v_mins));
      end if;
    end loop;
  end if;
  if (p #>> '{scheduling,max_classes_per_student_per_day}')::int > 1 then
    v_err := v_err || jsonb_build_object('scheduling.max_classes_per_student_per_day',
      'More than one class a day for a student can''t be planned yet. Choose 1.');
  end if;
  return v_err;
end $$;

-- (the body is the one of 20261231220000; only the line with cfg_check_not_built is new. It comes last: the other messages win)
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
  v_err := app_private.cfg_check_not_built(p) || v_err;
  return v_err;
exception when invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow
          or invalid_datetime_format then
  return v_err || jsonb_build_object('config', 'Some values have the wrong format.');
end $$;

revoke all on function app_private.cfg_check_not_built(jsonb) from public, anon, authenticated;
revoke all on function public.academy_config_errors(jsonb) from public, anon, authenticated;
grant execute on function public.academy_config_errors(jsonb) to service_role;
