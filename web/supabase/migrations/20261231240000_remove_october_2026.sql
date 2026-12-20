-- Owner 2026-12-20: "delete October 2026 completely". October was removed on the owner's order on 2026-12-15
-- (no October, no old academy), but a build on 2026-12-19 created it again: an unpublished draft with no class sessions.
-- Removes every scheduling trace of October 2026 — nothing else:
--   • scheduler.schedules           its engine run(s)
--   • scheduler.absolute_baselines  its plan versions (Active and saved)
--   • scheduler.exception_records   its changes (there are none today)
--   • scheduler.active_metadata     its Action Center notes (keys ending in :2026-10)
--   • public.schedule_months        its month row
-- Only while October is not published and holds no class session (attendance, coach attendance, fees and every other
-- record page are never touched). A copy goes to the hidden app_private.purge_snapshots first, one audit row is written,
-- and the engine's caches are refreshed. Idempotent: a second run finds nothing and does nothing.
do $$
declare v_snap jsonb; v_n int;
  v_month constant text := '2026-10';
begin
  perform pg_advisory_xact_lock(hashtext('clevermate.purge'));
  if exists (select 1 from public.class_sessions where month = v_month)
     or exists (select 1 from public.schedule_months where month = v_month and state = 'locked') then
    raise notice 'October 2026 is published or has class sessions: nothing removed';
    return;
  end if;

  select jsonb_build_object(
    'scheduler.schedules', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from scheduler.schedules t
                            where substr(t.start_date::text, 1, 7) = v_month and substr(t.end_date::text, 1, 7) = v_month),
    'scheduler.absolute_baselines', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from scheduler.absolute_baselines t where t.month = v_month),
    'scheduler.exception_records', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from scheduler.exception_records t where t.month = v_month),
    'scheduler.active_metadata', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from scheduler.active_metadata t where t.key like '%:' || v_month),
    'public.schedule_months', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.schedule_months t where t.month = v_month))
  into v_snap;
  select (select count(*) from scheduler.schedules where substr(start_date::text, 1, 7) = v_month and substr(end_date::text, 1, 7) = v_month)
       + (select count(*) from scheduler.absolute_baselines where month = v_month)
       + (select count(*) from scheduler.exception_records where month = v_month)
       + (select count(*) from scheduler.active_metadata where key like '%:' || v_month)
       + (select count(*) from public.schedule_months where month = v_month)
  into v_n;
  if v_n = 0 then return; end if;

  insert into app_private.purge_snapshots (kind, actor_id, label, data) values ('page', null, 'October 2026 schedule (owner 2026-12-20)', v_snap);
  perform set_config('clevermate.purge', 'on', true);
  delete from scheduler.schedules where substr(start_date::text, 1, 7) = v_month and substr(end_date::text, 1, 7) = v_month;
  delete from scheduler.absolute_baselines where month = v_month;
  delete from scheduler.exception_records where month = v_month;
  delete from scheduler.active_metadata where key like '%:' || v_month;
  delete from public.schedule_months where month = v_month;
  perform set_config('clevermate.purge', 'off', true);
  update scheduler.data_version set version = version + 1, changed_at = now() where id = 1;  -- the engine's caches
  perform public.write_audit(null, 'data.old_removed', 'database', 'october_2026', jsonb_build_object(
    'module', 'schedule', 'page', 'October 2026 schedule', 'month', v_month, 'rows', v_n,
    'runs', jsonb_array_length(v_snap -> 'scheduler.schedules'), 'plan_versions', jsonb_array_length(v_snap -> 'scheduler.absolute_baselines')));
end $$;
