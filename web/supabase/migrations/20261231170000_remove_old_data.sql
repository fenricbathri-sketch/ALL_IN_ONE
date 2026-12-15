-- Owner 2026-12-15: "delete the demo class db … the old data never ever affect us … just delete those data permanently",
-- and the same for HEMA. Removes what was left from the demo academy and from the old engine; current students, coaches,
-- the December draft and its changes are not touched.
--   • scheduler.batches       the empty DEMO-… batches (the demo students themselves were deleted earlier)
--   • public.schedule_months  November 2026: the demo month (200 demo students), only while it holds no class
--   • scheduler.active_metadata  the demo marker, Action Center history made before the first current student (2026-12-13),
--                             and the saved configuration of the old academy (its levels and coaches; every rule switch
--                             in it was the default, and the engine builds the configuration from Academy Configuration)
--   • scheduler.coach_rules   HEMA: an inactive coordinator without an account that the old engine created by itself
-- A copy goes to the hidden app_private.purge_snapshots first, and one audit row is written. Idempotent.
do $$
declare v_snap jsonb; v_n int;
  v_cut constant text := '2026-12-13';
begin
  perform pg_advisory_xact_lock(hashtext('clevermate.purge'));
  create temp table _old_batches on commit drop as
    select b.batch_id from scheduler.batches b
    where b.batch_id like 'DEMO-%' and b.data_json::jsonb -> 'is_demo' = 'true'::jsonb
      and coalesce(b.data_json::jsonb -> 'student_ids', '[]'::jsonb) = '[]'::jsonb
      and not exists (select 1 from public.students s where s.is_demo);
  create temp table _old_months on commit drop as
    select m.month from public.schedule_months m
    where m.month = '2026-11' and m.build_summary ->> 'schedule_id' = 'SCH_7DAF0420'
      and not exists (select 1 from public.class_sessions cs where cs.month = m.month);
  -- Action Center history: the new text of each row; null = the whole row goes
  create temp table _old_meta on commit drop as
    select m.key, (select jsonb_agg(e order by o)::text from jsonb_array_elements(m.value::jsonb) with ordinality x(e, o)
                   where e ->> 'at' >= v_cut) as keep
    from scheduler.active_metadata m
    where m.key like 'action\_done:%'
      and exists (select 1 from jsonb_array_elements(m.value::jsonb) e where e ->> 'at' < v_cut)
    union all
    select m.key, null from scheduler.active_metadata m
    where m.key = 'action_snoozed:2026-11'
       or (m.key = 'demo_seed' and not exists (select 1 from public.students where is_demo)
                               and not exists (select 1 from public.coach_scheduling where is_demo))
       or (m.key = 'system_config' and m.value::jsonb -> 'coach_priority' ? 'Basic 1' and not scheduler.legacy_profile());
  create temp table _old_coaches on commit drop as
    select r.coach_name from scheduler.coach_rules r
    where r.coach_name = 'HEMA' and r.profile_id is null and not r.active;

  select jsonb_build_object(
    'scheduler.batches', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from scheduler.batches t where t.batch_id in (select batch_id from _old_batches)),
    'public.schedule_months', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.schedule_months t where t.month in (select month from _old_months)),
    'scheduler.active_metadata', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from scheduler.active_metadata t where t.key in (select key from _old_meta)),
    'scheduler.coach_rules', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from scheduler.coach_rules t where t.coach_name in (select coach_name from _old_coaches)))
  into v_snap;
  select (select count(*) from _old_batches) + (select count(*) from _old_months) + (select count(*) from _old_meta)
       + (select count(*) from _old_coaches) into v_n;
  if v_n = 0 then return; end if;

  insert into app_private.purge_snapshots (kind, actor_id, label, data) values ('page', null, 'Old demo and old-engine data', v_snap);
  perform set_config('clevermate.purge', 'on', true);
  delete from scheduler.batches where batch_id in (select batch_id from _old_batches);
  delete from public.schedule_months where month in (select month from _old_months);
  delete from scheduler.active_metadata where key in (select key from _old_meta where keep is null);
  update scheduler.active_metadata m set value = o.keep from _old_meta o where o.key = m.key and o.keep is not null;
  delete from scheduler.coach_rules where coach_name in (select coach_name from _old_coaches);
  perform set_config('clevermate.purge', 'off', true);
  update scheduler.data_version set version = version + 1, changed_at = now() where id = 1;  -- the engine's caches
  perform public.write_audit(null, 'data.old_removed', 'database', 'old_data', jsonb_build_object(
    'module', 'settings', 'page', 'Old demo and old-engine data', 'batches', (select count(*) from _old_batches),
    'months', (select count(*) from _old_months), 'engine_notes', (select count(*) from _old_meta), 'coach_rules', (select count(*) from _old_coaches)));
end $$;

-- Clear all also removes the demo marker. Everything else as in 20261231000000.
create or replace function public.data_clear_all(p_actor uuid, p_pin text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_err jsonb; v_tbl text; v_snap jsonb := '{}'::jsonb; v_counts jsonb := '{}'::jsonb; v_n bigint; v_order text[];
  v_meta text := 'key like ''action\_%'' or key like ''attention\_%'' or key like ''latest\_schedule\_%'''
    || ' or key in (''parsing_errors'', ''last_filename'', ''last_upload_timestamp'', ''demo_seed'')';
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
