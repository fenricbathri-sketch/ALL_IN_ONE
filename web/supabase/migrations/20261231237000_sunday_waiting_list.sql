-- ============================================================================
-- Dynamic academy, step 7e: a waiting list for Sundays (docs/features/14_dynamic_academy_config.md §2.7)
--
-- An academy that has "Regular classes on Sunday" on may put a student on the list for a Sunday class. For every other
-- academy nothing changes. A wider rule on one column and one function; no data changes. Safe to run more than once.
-- ============================================================================

alter table public.engine_waiting_list drop constraint if exists engine_waiting_list_weekday_check;
alter table public.engine_waiting_list add constraint engine_waiting_list_weekday_check check (weekday between 0 and 6);

create or replace function public.engine_waiting_add(p_actor uuid, p_student uuid, p_weekday int, p_start text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_s public.students%rowtype;
  v_id uuid;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_row jsonb;
begin
  perform public.require_staff_actor(p_actor);
  select * into v_s from public.students where id = p_student;
  if not found then
    return jsonb_build_object('ok', false, 'status', 404, 'error', 'not_found', 'message', 'Student not found.');
  end if;
  if v_s.status <> 'current' then
    return jsonb_build_object('ok', false, 'status', 409, 'error', 'conflict', 'message', 'Only a current student can wait for a class.');
  end if;
  if p_weekday is null or p_weekday not between 0 and 6
     or (p_weekday = 6 and not coalesce((select s.regular_classes_on_sunday from public.academy_settings s where s.id = 1), false)) then
    return jsonb_build_object('ok', false, 'status', 422, 'error', 'invalid_input', 'message', 'Choose Monday to Saturday (Sundays are tournaments).');
  end if;
  if coalesce(p_start, '') !~ '^([01]\d|2[0-3]):[0-5]\d$' then
    return jsonb_build_object('ok', false, 'status', 422, 'error', 'invalid_input', 'message', 'Start time as HH:MM (24-hour).');
  end if;
  if v_note is not null and char_length(v_note) > 300 then
    return jsonb_build_object('ok', false, 'status', 422, 'error', 'invalid_input', 'message', 'At most 300 characters.');
  end if;
  if exists (select 1 from public.engine_waiting_list where student_id = p_student and weekday = p_weekday and start_time = p_start
             and status in ('waiting', 'offered')) then
    return jsonb_build_object('ok', false, 'status', 409, 'error', 'duplicate', 'message', 'This student is already waiting for that time.');
  end if;
  insert into public.engine_waiting_list (student_id, weekday, start_time, note, created_by, updated_by)
  values (p_student, p_weekday, p_start, v_note, p_actor, p_actor) returning id into v_id;
  v_row := public.engine_waiting_row(v_id);
  perform public.engine_waiting_audit(p_actor, 'waiting_list.added', v_row);
  return jsonb_build_object('ok', true, 'entry', v_row);
end $$;
