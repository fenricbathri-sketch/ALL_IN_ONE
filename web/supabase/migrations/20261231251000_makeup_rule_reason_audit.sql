-- Owner 2026-12-24 (Q133, docs/features/15_class_kind.md §7a): an admin may give a make-up against a rule, with a reason.
-- change_set_applied (latest body: 20261125000000) writes the broken rules and the reason into its audit row. Nothing else changes.
create or replace function public.change_set_applied(p_actor uuid, p_id uuid, p_exception_ids text[], p_result jsonb,
                                                     p_cases jsonb default '[]'::jsonb, p_holiday jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_cs   public.change_sets%rowtype;
  v_case public.absence_cases%rowtype;
  v_x    jsonb;
  v_hol  uuid;
  v_n    int := 0;
  v_new  int := 0;
begin
  perform public.require_staff_actor(p_actor);
  select * into v_cs from public.change_sets where id = p_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', 'Change not found.');
  end if;
  if v_cs.status <> 'preview' then
    return jsonb_build_object('ok', false, 'error', 'conflict', 'status', 409, 'message', format('This change was already %s.', v_cs.status));
  end if;
  update public.change_sets set status = 'applied', applied_by = p_actor, applied_at = now(),
         exception_ids = coalesce(p_exception_ids, '{}'), result = p_result
  where id = p_id;

  if p_holiday is not null then
    insert into public.holidays (id, name, dates, scope, coach_ids, change_set_id, classes_cancelled, students_affected, created_by)
    values (case when (p_holiday ->> 'id') ~* '^[0-9a-f-]{36}$' then (p_holiday ->> 'id')::uuid else gen_random_uuid() end,
            left(btrim(p_holiday ->> 'name'), 120),
            (select array_agg(distinct x::date order by x::date) from jsonb_array_elements_text(p_holiday -> 'dates') x),
            coalesce(p_holiday ->> 'scope', 'academy'),
            coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(coalesce(p_holiday -> 'coach_ids', '[]'::jsonb)) x), '{}'),
            p_id, coalesce(jsonb_array_length(p_holiday -> 'cancelled'), 0), coalesce(jsonb_array_length(p_holiday -> 'cases'), 0), p_actor)
    returning id into v_hol;
    update public.class_sessions cs set cancel_reason = 'holiday', holiday_id = v_hol
    where cs.session_key in (select x ->> 'session_key' from jsonb_array_elements(coalesce(p_holiday -> 'cancelled', '[]'::jsonb)) x);
    for v_x in select * from jsonb_array_elements(coalesce(p_holiday -> 'cases', '[]'::jsonb)) loop
      insert into public.absence_cases as ac (kind, student_id, session_key, session_id, class_date, start_time, coach_id, coach_name,
                                              batch_label, holiday_id, status, detected_from, suggestion, change_set_id)
      select 'holiday', s.id, v_x ->> 'session_key',
             (select cs.id from public.class_sessions cs where cs.session_key = v_x ->> 'session_key'),
             (v_x ->> 'class_date')::date, nullif(v_x ->> 'start_time', '')::time, nullif(v_x ->> 'coach_id', '')::uuid,
             v_x ->> 'coach_name', left(v_x ->> 'batch_label', 200), v_hol, 'open', 'holiday', v_x -> 'suggestion', p_id
      from public.students s where s.id = (v_x ->> 'student_id')::uuid
      on conflict (student_id, session_key) do update set kind = 'holiday', holiday_id = excluded.holiday_id, status = 'open',
        suggestion = excluded.suggestion, change_set_id = excluded.change_set_id, compensation = null,
        compensation_session_key = null, decision_reason = null, hold_note = null, remind_on = null, updated_at = now()
      where ac.status in ('undone', 'auto_closed');
      v_new := v_new + 1;
    end loop;
    perform public.write_audit(p_actor, 'holiday.applied', 'holiday', v_hol::text,
      jsonb_build_object('module', 'schedule', 'page', 'Schedule · Holidays', 'name', p_holiday ->> 'name', 'dates', p_holiday -> 'dates',
                         'scope', p_holiday ->> 'scope', 'classes_cancelled', jsonb_array_length(coalesce(p_holiday -> 'cancelled', '[]'::jsonb)),
                         'students', v_new, 'change_set_id', p_id));
  end if;

  for v_x in select * from jsonb_array_elements(coalesce(p_cases, '[]'::jsonb)) loop
    select * into v_case from public.absence_cases where id = (v_x ->> 'case_id')::uuid for update;
    if not found or v_case.status not in ('open', 'on_hold') then
      raise exception 'Case % was decided meanwhile; nothing was saved.', v_x ->> 'case_id' using errcode = 'P0001';
    end if;
    update public.absence_cases set status = 'rescheduled', compensation = v_x -> 'compensation', change_set_id = p_id,
           decided_by = p_actor, decided_at = now(), updated_at = now()
    where id = v_case.id;
    perform public.att_audit(p_actor, 'absence_rescheduled', null, null, v_case.student_id, v_case.session_key, v_case.class_date,
      v_case.status, 'rescheduled', null, jsonb_build_object('case_id', v_case.id, 'kind', v_case.kind, 'change_set_id', p_id,
                                                              'compensation', v_x -> 'compensation'));
    v_n := v_n + 1;
  end loop;

  perform public.write_audit(p_actor, 'change_set.applied', 'change_set', p_id::text,
    jsonb_build_object('module', case when v_cs.kind in ('tournament', 'grand_tournament') then 'schedule' else 'action_center' end,
                       'page', case v_cs.kind when 'holiday' then 'Schedule · Holidays' when 'tournament' then 'Schedule · Tournaments'
                                              when 'grand_tournament' then 'Schedule · Tournaments' else 'Schedule · Action Center' end,
                       'kind', v_cs.kind, 'title', v_cs.title, 'months', to_jsonb(v_cs.months),
                       'exceptions', coalesce(cardinality(p_exception_ids), 0), 'cases_rescheduled', v_n)
    -- Owner 2026-12-24 (Q133): a make-up given against a rule names the rules and the admin's reason (staff-only audit log)
    || coalesce((select jsonb_build_object('rule_exception', string_agg(distinct r ->> 'rule_name', ', '), 'reason', left(min(r ->> 'reason'), 300))
                 from jsonb_array_elements(case when jsonb_typeof(v_cs.plan -> 'ops') = 'array' then v_cs.plan -> 'ops' else '[]'::jsonb end) o,
                      jsonb_array_elements(case when jsonb_typeof(o -> 'violated_rules') = 'array' then o -> 'violated_rules' else '[]'::jsonb end) r
                 having count(*) > 0), '{}'::jsonb));
  return jsonb_build_object('ok', true, 'holiday_id', v_hol, 'rescheduled', v_n, 'holiday_cases', v_new);
end $$;
