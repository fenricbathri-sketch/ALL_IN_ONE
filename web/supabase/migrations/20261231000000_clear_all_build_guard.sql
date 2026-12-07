-- Clear all must leave no month behind (owner 2026-12-05: "in home page, it still shows the January 200 students … every
-- upcoming month data should be gone"). Today's Schedule card reads public.schedule_months.build_summary, which Clear all
-- empties — but a build that was running (or finished but not yet recorded) during Clear all could put the old month back:
-- the engine saved the run it had made from the old students, and the page then recorded its summary (200 students).
--
--   • public.data_clear_all also stamps scheduler.active_metadata['data_cleared_at'] (the engine reads that table).
--   • The engine reads the stamp when a build starts, refuses to save if it changed meanwhile, and sends it with the build
--     summary (data_epoch).
--   • public.schedule_month_record_build refuses a summary whose data_epoch is not the current stamp. A summary without
--     data_epoch (an engine older than this change) is recorded as before.
-- Everything else in both functions is unchanged (same checks, snapshot, audit lines, safe-update WHERE clauses).

create or replace function public.data_clear_all(p_actor uuid, p_pin text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_err jsonb; v_tbl text; v_snap jsonb := '{}'::jsonb; v_counts jsonb := '{}'::jsonb; v_n bigint; v_order text[];
  v_meta text := 'key like ''action\_%'' or key like ''attention\_%'' or key like ''latest\_schedule\_%'''
    || ' or key in (''parsing_errors'', ''last_filename'', ''last_upload_timestamp'')';
begin
  v_err := app_private.force_gate(p_actor, p_pin);
  if v_err is not null then return v_err; end if;
  perform pg_advisory_xact_lock(hashtext('clevermate.purge'));
  select array_agg(tbl) into v_order from (select tbl from app_private.purge_tables() union all select * from app_private.purge_all_only()) x;
  foreach v_tbl in array v_order loop
    v_snap := v_snap || jsonb_build_object(v_tbl, app_private.purge_rows(v_tbl, 'true', null, null, null));
  end loop;
  v_snap := v_snap || jsonb_build_object(
    'scheduler.active_metadata', app_private.purge_rows('scheduler.active_metadata', v_meta, null, null, null),
    'public.curriculum_levels', app_private.purge_rows('public.curriculum_levels', 'true', null, null, null));
  insert into app_private.purge_snapshots (kind, actor_id, label, data) values ('clear_all', p_actor, 'Clear all data', v_snap);

  perform set_config('clevermate.purge', 'on', true);
  update public.holidays set change_set_id = null where change_set_id is not null;
  foreach v_tbl in array v_order loop
    execute format('delete from %s where true', v_tbl);
    get diagnostics v_n = row_count;
    if v_n > 0 then v_counts := v_counts || jsonb_build_object(v_tbl, v_n); end if;
  end loop;
  execute 'delete from scheduler.active_metadata where ' || v_meta;
  -- New: the moment of this clear. A month build that started before it is never saved or recorded afterwards.
  insert into scheduler.active_metadata (key, value)
  values ('data_cleared_at', to_char(clock_timestamp() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))
  on conflict (key) do update set value = excluded.value;
  perform app_private.curriculum_reset();
  delete from public.engine_events where true;
  delete from public.audit_logs where true;
  perform set_config('clevermate.purge', 'off', true);

  perform app_private.purge_touch();
  perform public.write_audit(p_actor, 'data.cleared_all', 'database', 'all', jsonb_build_object(
    'module', 'settings', 'page', 'Clear all data', 'removed', v_counts,
    'kept', 'accounts and logins, coach details, availability and rules, academy settings and rules, engine rules, page-lock PINs'));
  return jsonb_build_object('ok', true, 'removed', v_counts,
    'students', coalesce((v_counts ->> 'public.students')::int, 0), 'classes', coalesce((v_counts ->> 'public.class_sessions')::int, 0));
end $$;

revoke execute on function public.data_clear_all(uuid, text) from public, anon, authenticated;
grant execute on function public.data_clear_all(uuid, text) to service_role;

create or replace function public.schedule_month_record_build(p_actor uuid, p_month text, p_mixing text, p_summary jsonb, p_task_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_row public.schedule_months%rowtype;
begin
  perform public.require_staff_actor(p_actor);
  if p_month !~ '^\d{4}-\d{2}$' then raise exception 'Month must be YYYY-MM.' using errcode = '22023'; end if;
  -- New: a build made before the latest Clear all (its students no longer exist) is never recorded
  if p_summary ? 'data_epoch' and (p_summary ->> 'data_epoch') is distinct from
     (select m.value from scheduler.active_metadata m where m.key = 'data_cleared_at') then
    return jsonb_build_object('ok', false, 'error', 'cleared', 'status', 409,
      'message', 'All data was cleared while this month was being built, so this build was not kept. Build the month again.');
  end if;
  select * into v_row from public.schedule_months where month = p_month for update;
  if found and v_row.build_task_id is not distinct from p_task_id and p_task_id is not null then
    return jsonb_build_object('ok', true, 'recorded', false);   -- the same build reported twice (polling)
  end if;
  if found and v_row.state = 'locked' then
    return jsonb_build_object('ok', false, 'error', 'locked', 'status', 409,
      'message', format('%s is published and locked; it was not rebuilt.', p_month));
  end if;
  insert into public.schedule_months (month, state, level_mixing, build_summary, build_task_id, built_at, built_by, updated_at)
  values (p_month, 'draft', nullif(p_mixing, ''), p_summary, p_task_id, now(), p_actor, now())
  on conflict (month) do update set level_mixing = excluded.level_mixing, build_summary = excluded.build_summary,
    build_task_id = excluded.build_task_id, built_at = now(), built_by = p_actor, updated_at = now();
  perform public.write_audit(p_actor, 'schedule.built', 'schedule_month', p_month,
    jsonb_build_object('module', 'schedule', 'page', 'Schedule · Month plans', 'month', p_month, 'level_mixing', p_mixing,
                       'summary', p_summary - 'schedule_id' - 'data_epoch'));
  return jsonb_build_object('ok', true, 'recorded', true);
end $$;

revoke execute on function public.schedule_month_record_build(uuid, text, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.schedule_month_record_build(uuid, text, text, jsonb, text) to service_role;
