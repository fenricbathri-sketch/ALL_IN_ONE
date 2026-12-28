-- Settings → Clear all data also clears the family app (Bathri 2026-12-28): families, their children links, guardians, codes,
-- sign-ins, alerts, notices, the achievements and the web form's deletion requests. Kept on purpose:
--   app_private.family_post_trash     the list of picture files to remove from storage: clearing the posts writes it, and the
--                                     server's worker empties it;
--   app_private.family_app_settings   settings, like the academy's other settings.
-- What hangs on a family (codes, sign-ins, devices, consents, alerts, pushes, its deletion requests) goes with the family's row
-- and is not copied to app_private.purge_snapshots. Latest body: 20261231242000_excel_start.sql. Safe to run more than once.
create or replace function app_private.purge_all_only()
returns setof text language sql immutable set search_path = '' as $$
  values ('app_private.family_post_students'), ('app_private.family_posts'), ('app_private.family_notices'),
         ('app_private.family_guardians'), ('app_private.family_children'), ('app_private.families'),
         ('app_private.family_web_deletion_requests'),
         ('public.excel_questions'), ('public.excel_imports'),
         ('public.tournaments'), ('public.schedule_clash_cards'), ('public.change_sets'), ('public.schedule_months'),
         ('public.month_end_progress'), ('public.holidays'), ('public.curriculum_topics'), ('public.curriculum_versions'),
         ('scheduler.schedules'), ('scheduler.exception_records'), ('scheduler.absolute_baselines'),
         ('scheduler.assignments_layer'), ('scheduler.deleted_records'), ('scheduler.engine_shadow_runs'), ('scheduler.batches'),
         ('scheduler.historical_coaches'), ('scheduler.activity_log')
$$;
revoke execute on function app_private.purge_all_only() from public, anon, authenticated;
