-- Three findings of the big test (Gemini, 2026-12-31), F01, F02 and a remark. Only functions and one trigger: no row and no column is
-- changed, safe to run more than once. Take back: drop trigger batches_times on public.batches; the website before it does not use the rest.
--
-- 1. Two people edit one student (F01). The form sent every field, so the second Save put the first person's new value back to the old
--    one without a word. Now it sends the fields that were changed and what each of them was when the form was opened. Here, under the
--    row's lock and in the transaction of the save: a field that somebody else has changed meanwhile stops the save (409, with the
--    values of now); different fields are both kept.
-- 2. "Classes start from" is not before the joining date (when one of the two is saved: older records stay editable).
-- 3. A class log ends after it starts (F02). The browser writes public.batches itself, so the form alone is not enough.

/* One value for comparing: null, '' and spaces are the same, 2.50 is 2.5, "Group" is its code, a week is
   the same with or without its days off. Other objects and lists as they are. */
create or replace function app_private.student_field_text(p_key text, p_value jsonb)
returns text language plpgsql stable set search_path = '' as $$
declare v text;
begin
  if p_key = 'standing_exceptions' and jsonb_typeof(p_value) = 'array' then -- stored without doubles, in any order
    return coalesce((select string_agg(distinct x, '|' order by x) from (select regexp_replace(btrim(e), '\s+', ' ', 'g') x from jsonb_array_elements_text(p_value) e) y where x <> ''), '');
  end if;
  if p_key = 'availability' then return coalesce(public.availability_clean(p_value)::text, ''); end if; -- stored with all seven days, sorted
  if p_value is null or jsonb_typeof(p_value) in ('object', 'array') then return coalesce(p_value::text, ''); end if;
  v := regexp_replace(btrim(coalesce(p_value #>> '{}', '')), '\s+', ' ', 'g');
  if p_key = 'batch_type' then return coalesce(public.batch_type_code(v), v); end if;
  if p_key = 'clevermate_credit' and v ~ '^\d+(\.\d+)?$' then return trim_scale(v::numeric)::text; end if;
  return v;
end $$;
revoke execute on function app_private.student_field_text(text, jsonb) from public, anon, authenticated;

/* student_save, but it never overwrites what somebody else saved since the form was opened. p_seen = the changed fields as the form got
   them; a field that is not in it is not checked (an older open window, an import). p_id null = a new student. */
create or replace function public.student_save_checked(p_actor uuid, p_id uuid, p_fields jsonb, p_seen jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_now   jsonb := '{}'::jsonb;
  v_other jsonb := '{}'::jsonb;
  v_k     text;
  v_start date;
  v_join  date;
begin
  perform public.require_staff_actor(p_actor);
  if p_id is not null then
    select to_jsonb(s) into v_now from public.students s where s.id = p_id for update;
    if not found then return public.student_save(p_actor, p_id, p_fields); end if; -- it answers "not found"
    if coalesce(p_seen, '{}'::jsonb) ? 'clevermate_credit' then
      v_now := v_now || jsonb_build_object('clevermate_credit', (select c.credit from public.student_credits c where c.student_id = p_id));
    end if;
    for v_k in select k from jsonb_object_keys(coalesce(p_seen, '{}'::jsonb)) k where p_fields ? k and v_now ? k loop
      -- changed by somebody else, and not to the same value
      if app_private.student_field_text(v_k, v_now -> v_k) <> app_private.student_field_text(v_k, p_seen -> v_k)
         and app_private.student_field_text(v_k, v_now -> v_k) <> app_private.student_field_text(v_k, p_fields -> v_k) then
        v_other := v_other || jsonb_build_object(v_k, v_now -> v_k);
      end if;
    end loop;
    if v_other <> '{}'::jsonb then
      return jsonb_build_object('ok', false, 'error', 'stale', 'status', 409,
        'message', 'Someone else changed the same details while this form was open. Nothing was saved.',
        'details', jsonb_build_object('current', v_other));
    end if;
  end if;

  -- only when one of the two is really changed: a window opened before this update sends every field of the student
  if nullif((v_now || p_fields) ->> 'start_date', '') is distinct from (v_now ->> 'start_date')
     or nullif((v_now || p_fields) ->> 'joining_date', '') is distinct from (v_now ->> 'joining_date') then
    v_start := public.try_date(nullif((v_now || p_fields) ->> 'start_date', ''));
    v_join := coalesce(public.try_date(nullif((v_now || p_fields) ->> 'joining_date', '')), public.try_date(v_now ->> 'joining_date'), public.ist_today());
    if v_start < v_join then
      return jsonb_build_object('ok', false, 'error', 'invalid_input', 'status', 422, 'message', 'Some details are missing or invalid.',
        'details', jsonb_build_object('start_date', format('Classes can''t start before the joining date (%s).', public.date_label(v_join))));
    end if;
  end if;
  return public.student_save(p_actor, p_id, p_fields);
end $$;
revoke execute on function public.student_save_checked(uuid, uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.student_save_checked(uuid, uuid, jsonb, jsonb) to service_role;

/* The same for the student's preferred times, which are one record: p_seen = its updated_at as the form got it, null = there was none. */
create or replace function public.student_time_prefs_save_checked(p_actor uuid, p_student uuid, p_prefs jsonb, p_seen timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_now timestamptz;
begin
  perform public.require_staff_actor(p_actor);
  perform 1 from public.students s where s.id = p_student for update;
  select tp.updated_at into v_now from public.student_time_prefs tp where tp.student_id = p_student;
  if v_now is distinct from p_seen then
    return jsonb_build_object('ok', false, 'error', 'stale', 'status', 409,
      'message', 'Someone else saved other preferred times while this form was open.');
  end if;
  return public.student_time_prefs_save(p_actor, p_student, p_prefs);
end $$;
revoke execute on function public.student_time_prefs_save_checked(uuid, uuid, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.student_time_prefs_save_checked(uuid, uuid, jsonb, timestamptz) to service_role;

/* The end is after the start. A class that runs over midnight may be up to three hours long, the longest class the academy can set:
   Finish class makes such an end by itself (23:30 to 00:30). The same rule in the form: classTimesError in web/src/lib/dateUtils.ts.
   Looked at only when a time is new or changed, so an older row can still be corrected, finished or deleted. */
create or replace function public.batches_times_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_start time; v_end time;
begin
  if current_setting('clevermate.source', true) = 'migration' then return new; end if;
  if tg_op = 'UPDATE' and new.start_time = old.start_time and new.end_time = old.end_time then return new; end if;
  begin
    v_start := new.start_time::time;
    v_end := new.end_time::time;
  exception when others then
    return new; -- a time written in some older way: not this rule's business
  end;
  if v_end > v_start or (v_end < v_start and v_end - v_start + interval '24 hours' <= interval '3 hours') then return new; end if;
  if tg_op = 'UPDATE' then
    begin -- the same times in another writing ("7:00 PM" comes back as "07:00 PM"): not changed
      if v_start = old.start_time::time and v_end = old.end_time::time then return new; end if;
    exception when others then null;
    end;
  end if;
  raise exception 'The end time must be after the start time.' using errcode = 'P0001';
end $$;
revoke execute on function public.batches_times_guard() from public, anon, authenticated;
drop trigger if exists batches_times on public.batches;
create trigger batches_times before insert or update of start_time, end_time on public.batches
  for each row execute function public.batches_times_guard();
