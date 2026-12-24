-- ============================================================================
-- Clevermate: a level whose student IDs are all used is refused (full fix 2026-12-23, CUST-01)
--
-- A student ID is the batch type's start + the level + a three-digit number (CMG3001 … CMG3999). In
-- 20261231245000 (applied live, not changed here) lpad(v_n::text, 3, '0') cut a number above 999 to its first three digits:
-- 1000 became "100", so a full level was given an ID an earlier student already had, or the search for a free number never
-- ended. A wider number (CMG11000) is not used: it could read as another level (level 1 number 1000 = level 11 number 000).
--
--   * next_clevermate_id   the same as in 20261231245000, but the search stops at 999: a level with no number left is refused
--                          with a clear message (errcode 22023), so the student is not saved and the counter does not move.
--                          IDs already given, old IDs (previous_codes), the academy's start and a type's own start are unchanged.
--
-- How IDs continue after 999 is the owner's choice (docs/OPEN_QUESTIONS.md 124). Safe to run more than once.
-- ============================================================================

create or replace function public.next_clevermate_id(p_batch_type text, p_level integer)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_bt   text := public.batch_type_code(p_batch_type);
  v_pre  text;
  v_n    int;
  v_code text;
begin
  if v_bt is null or p_level is null or p_level < 1 then
    return null;   -- the ID is given when the batch type is first saved
  end if;
  -- the batch type's own start, else the academy's start + the type's code (Clevermate: CM + G = CMG)
  select coalesce(b.student_id_prefix, coalesce((select s.student_id_start from public.academy_settings s where s.id = 1), 'CM') || b.code)
    into v_pre from public.academy_batch_types b where b.code = v_bt;
  loop
    insert into public.student_id_counters as c (batch_type, level, last_number) values (v_bt, p_level, 1)
    on conflict (batch_type, level) do update set last_number = c.last_number + 1, updated_at = now()
    returning c.last_number into v_n;
    if v_n > 999 then
      -- the whole save is undone, so the counter stays where it was
      raise exception 'No student ID is left for level % of batch type %: % to % are all used. Ask the academy owner how IDs should continue.',
        p_level, v_bt, v_pre || p_level::text || '001', v_pre || p_level::text || '999'
        using errcode = '22023';
    end if;
    v_code := v_pre || p_level::text || lpad(v_n::text, 3, '0');
    exit when not exists (select 1 from public.students s where upper(s.student_code) = v_code or v_code = any(s.previous_codes));
  end loop;
  return v_code;
end $$;
