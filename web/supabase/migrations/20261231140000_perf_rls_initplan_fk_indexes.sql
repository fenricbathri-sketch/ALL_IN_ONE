-- Optimisation pass 2026-12-14 (docs/perf/BASELINE_2026-12-14.md §F3, hotspots #18 and #21). Speed only: no rule,
-- grant or data changes.
--
-- 1. Row-level security rules that call auth.uid() / auth.jwt() / auth.role() bare are re-evaluated for EVERY row a
--    query reads (Supabase advisor 0003 auth_rls_initplan, 19 rules). Written as (select auth.uid()) Postgres works the
--    value out once per query. The value is the same within one query, so every rule allows exactly what it allowed
--    before. Each rule is rewritten from its own stored text (ALTER POLICY keeps its name, command and roles); a rule
--    that is already in the (select ...) form is left alone, so running this twice changes nothing.
do $$
declare
  p record;
  pat constant text := '(?<!SELECT )auth\.(uid|jwt|role)\(\)';
  q text;
  c text;
  stmt text;
begin
  for p in
    select schemaname, tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (coalesce(qual, '') ~ pat or coalesce(with_check, '') ~ pat)
  loop
    q := case when p.qual is null then null else regexp_replace(p.qual, pat, '(select auth.\1())', 'g') end;
    c := case when p.with_check is null then null else regexp_replace(p.with_check, pat, '(select auth.\1())', 'g') end;
    stmt := format('alter policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
    if q is not null then stmt := stmt || format(' using (%s)', q); end if;
    if c is not null then stmt := stmt || format(' with check (%s)', c); end if;
    execute stmt;
  end loop;
end $$;

-- 2. Foreign keys without an index (advisor 0001, 17): deleting an account or a change set checked these tables row by
--    row. Mostly "who changed it" columns; small tables today, so the indexes cost next to nothing.
create index if not exists academy_settings_academy_id_fk_idx          on public.academy_settings (academy_id);
create index if not exists batches_syllabus_user_fk_idx                on public.batches (syllabus_id, user_id);
create index if not exists dashboard_links_updated_by_fk_idx           on public.dashboard_links (updated_by);
create index if not exists engine_event_repairs_change_set_fk_idx      on public.engine_event_repairs (change_set_id);
create index if not exists engine_event_repairs_updated_by_fk_idx      on public.engine_event_repairs (updated_by);
create index if not exists engine_policy_updated_by_fk_idx             on public.engine_policy (updated_by);
create index if not exists level_tournament_targets_updated_by_fk_idx  on public.level_tournament_targets (updated_by);
create index if not exists mail_settings_updated_by_fk_idx             on public.mail_settings (updated_by);
create index if not exists schedule_clash_cards_change_set_fk_idx      on public.schedule_clash_cards (change_set_id);
create index if not exists schedule_clash_cards_created_by_fk_idx      on public.schedule_clash_cards (created_by);
create index if not exists schedule_clash_cards_updated_by_fk_idx      on public.schedule_clash_cards (updated_by);
create index if not exists student_level_history_changed_by_fk_idx     on public.student_level_history (changed_by);
create index if not exists student_time_prefs_updated_by_fk_idx        on public.student_time_prefs (updated_by);
create index if not exists student_topic_marks_marked_by_fk_idx        on public.student_topic_marks (marked_by);
create index if not exists student_topic_marks_topic_fk_idx            on public.student_topic_marks (topic_id);
create index if not exists student_topic_marks_undone_by_fk_idx        on public.student_topic_marks (undone_by);
create index if not exists students_deleted_by_fk_idx                  on public.students (deleted_by);

-- 3. Two identical indexes on batches (work_date, live rows), from migrations 20261103000000 and 20261109000000
--    (advisor 0009). The first stays; the copy only slowed every batch write.
drop index if exists public.batches_work_date_live_idx;

-- The 74 "unused" indexes (advisor 0005) are NOT dropped: most tables are still empty in production, so "never used"
-- is no evidence yet. Re-check after a month of real use.
