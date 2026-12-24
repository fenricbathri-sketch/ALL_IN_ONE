-- ============================================================================
-- Clevermate: Delete in Settings also looks at the engine's history (full fix 2026-12-23, CUST-09)
--
-- 20261231245000 (applied live, not changed here) lets Settings erase a removed level or a hidden batch type that nothing ever
-- used, and the number or code can then be used again (the next new level takes the first free number). Its usage checks
-- looked at every public table and at the engine's batches, but not at the engine's history, which can bring old work back:
--
--   * a month plan and its saved versions (scheduler.absolute_baselines, every status: Month plans → Versions → Use)
--   * a schedule run (scheduler.schedules: locking a month finalizes its latest run)
--   * a change of the schedule (scheduler.exception_records, also set aside or undone: Undo, deleted-class Restore)
--   * a batch or a student in the recycle bin (scheduler.deleted_records not yet restored: Restore)
--
-- So a level or type only such a record named could be erased, a new one could take its number or code, and restoring the
-- record would put the old classes on the new definition. Now Delete is refused while any of them names it, with the reason.
--
--   * app_private.scheduler_history_words  the values of named fields only (student_level, level, batch_type) in those
--                                          records; free text (reasons, notes) and the configuration history never count, nor
--                                          a tournament's `levels` (the settings' group, not the levels its players are on);
--                                          a stored text that is not JSON is skipped (scheduler.try_jsonb)
--   * app_private.level_used_by            the same checks as in 20261231245000, then that history: the engine's number form
--                                          only ("Level 7", "7", "6-7"; a digit inside a name such as "Intermediate 2" is not a
--                                          number) or the level's name / short code (public.level_from_name)
--   * app_private.batch_type_used_by       the same checks, then that history under any spelling of the type
--
-- A coach in the recycle bin does not block: a coach's levels go with a deleted level, as they do for active coaches. Nothing
-- is deleted or rewritten here; Remove (Bring back) is unchanged. Idempotent (create or replace; the revokes of 245000 stay).
-- ============================================================================

/* The level / type words the engine's history holds, from named fields only, with where each was found:
   plan (a month plan or a saved version), run (a schedule run), change (a change of the schedule), bin (the recycle bin). */
create or replace function app_private.scheduler_history_words(p_paths text[])
returns table (src text, word text) language sql stable security definer set search_path = '' as $$
  with docs (src, j) as (
    select 'plan', scheduler.try_jsonb(b.classes_data_json) from scheduler.absolute_baselines b
    union all select 'plan', scheduler.try_jsonb(b.students_data_json) from scheduler.absolute_baselines b
    union all select 'plan', scheduler.try_jsonb(b.baseline_exceptions_json) from scheduler.absolute_baselines b
    union all select 'run', scheduler.try_jsonb(s.data_json) from scheduler.schedules s
    union all select 'change', scheduler.try_jsonb(e.before_json) from scheduler.exception_records e
    union all select 'change', scheduler.try_jsonb(e.after_json) from scheduler.exception_records e
    union all select 'bin', scheduler.try_jsonb(d.data_json) from scheduler.deleted_records d
      where d.record_type in ('batch', 'student') and d.deletion_scope is distinct from 'restored_active'
  )
  select distinct d.src, w #>> '{}'
  from docs d, unnest(p_paths) p, lateral jsonb_path_query(d.j, p::jsonpath) w
  where d.j is not null and jsonb_typeof(w) in ('string', 'number')
$$;

/* Where the history names it, in words, or null. */
create or replace function app_private.scheduler_history_text(p_src text)
returns text language sql immutable set search_path = '' as $$
  select case p_src
    when 'plan'   then 'a month plan or one of its saved versions has it (Month plans → Versions can use it again)'
    when 'run'    then 'a schedule run has it'
    when 'change' then 'a change of the schedule has it (Undo or Restore can bring it back)'
    when 'bin'    then 'a batch or student in the recycle bin has it (Restore would bring it back)'
  end
$$;

/* What has used the level, in words (the first thing found), or null when nothing ever did: a student of any status (also
   deleted or demo), level history, a class, a class log or report topic, a topic mark, a handover, coach attendance, a
   compensation request, a tournament, the engine's batches or the engine's history. */
create or replace function app_private.level_used_by(p_level smallint)
returns text language plpgsql stable security definer set search_path = '' as $$
declare v_n bigint; v_src text;
begin
  select count(*) into v_n from public.students where level = p_level;
  if v_n > 0 then return format('%s student%s ha%s it (current, past or deleted)', v_n, case when v_n = 1 then '' else 's' end, case when v_n = 1 then 's' else 've' end); end if;
  if exists (select 1 from public.student_level_history where level = p_level) then return 'a student had it before (level history)'; end if;
  if exists (select 1 from public.class_sessions where level = p_level) then return 'classes of the schedule have it'; end if;
  if exists (select 1 from scheduler.batches where level ~ ('(^|[^0-9])' || p_level || '([^0-9]|$)')) then return 'batches of the engine have it'; end if;
  if exists (select 1 from public.batch_topics where level_number = p_level) then return 'class logs or class reports name its topics'; end if;
  if exists (select 1 from public.student_topic_marks where level_number = p_level) then return 'topics of it are marked as learned'; end if;
  if exists (select 1 from public.class_handovers where level_number = p_level) then return 'class handovers have it'; end if;
  if exists (select 1 from public.coach_attendance_records where level_number = p_level) then return 'coach attendance has it'; end if;
  if exists (select 1 from public.compensation_requests where level = p_level) then return 'compensation requests have it'; end if;
  if exists (select 1 from public.tournaments where p_level = any(levels)) then return 'tournaments were held for it'; end if;
  select h.src into v_src
  from app_private.scheduler_history_words(array['lax $.**.student_level', 'lax $.**.level']) h
  where (h.word ~* '^\s*(level\s*)?[0-9]+(\s*-\s*(level\s*)?[0-9]+)*\s*$' and h.word ~ ('(^|[^0-9])' || p_level || '([^0-9]|$)'))
     or public.level_from_name(h.word) = p_level
  order by array_position(array['plan', 'run', 'change', 'bin'], h.src) limit 1;
  return app_private.scheduler_history_text(v_src);
end $$;

/* What has used the type, in words (the first thing found), or null when nothing ever did: a student of any status (also
   deleted or demo), a class, the engine's batches, a student ID given with it (the counters stay after a student is erased),
   a compensation request, coach attendance, a class handover, a tournament or the engine's history. */
create or replace function app_private.batch_type_used_by(p_code text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  v_sp  text[] := app_private.batch_type_spellings(p_code);
  v_n   bigint;
  v_src text;
begin
  select count(*) into v_n from public.students where upper(btrim(batch_type)) = any(v_sp);
  if v_n > 0 then return format('%s student%s ha%s it (current, past or deleted)', v_n, case when v_n = 1 then '' else 's' end, case when v_n = 1 then 's' else 've' end); end if;
  if exists (select 1 from public.class_sessions where upper(btrim(batch_type)) = any(v_sp)) then return 'classes of the schedule have it'; end if;
  if exists (select 1 from scheduler.batches where upper(btrim(batch_type)) = any(v_sp)) then return 'batches of the engine have it'; end if;
  if exists (select 1 from public.student_id_counters where upper(btrim(batch_type)) = any(v_sp)) then return 'student IDs were given with it'; end if;
  if exists (select 1 from public.compensation_requests where upper(btrim(batch_type)) = any(v_sp)) then return 'compensation requests have it'; end if;
  if exists (select 1 from public.coach_attendance_records where upper(btrim(class_type_code)) = any(v_sp)) then return 'coach attendance has it'; end if;
  if exists (select 1 from public.class_handovers where upper(btrim(batch_type)) = any(v_sp)) then return 'class handovers have it'; end if;
  if exists (select 1 from public.tournaments t, unnest(t.batch_types) x where upper(btrim(x)) = any(v_sp)) then return 'tournaments were held for it'; end if;
  select h.src into v_src
  from app_private.scheduler_history_words(array['lax $.**.batch_type']) h
  where upper(btrim(h.word)) = any(v_sp)
  order by array_position(array['plan', 'run', 'change', 'bin'], h.src) limit 1;
  return app_private.scheduler_history_text(v_src);
end $$;

revoke all on function app_private.scheduler_history_words(text[]), app_private.scheduler_history_text(text) from public, anon, authenticated;
