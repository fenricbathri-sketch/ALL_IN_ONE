-- ============================================================================
-- Clevermate: who may be marked in a class, by the class date (full fix 2026-12-23, DB-01)
--
-- Function bodies only, no data is changed. Safe to run more than once. 20261231244000 is applied live and not changed here.
--
--   * public.attendance_not_markable: ONE rule for who a coach may mark in a class on a date: a current student, or one on this
--     class's own list who left or was deleted after it (owner 2026-12-21); who had joined by then (owner R1 2026-11-21, already
--     enforced by the trigger on attendance_request_students, which named only the first student); not on a break that day.
--   * public.attendance_submit (latest body 20261231244000): uses it; the refusal now names everyone refused and why (a past student
--     the coach never saw stays a count), and returns details.blocked = [{student_id, reason}] so the form can untick them.
--   * public.attendance_eligibility: the same answer before submitting (Finish class asks when it opens and when the date or the
--     students change). Own classes only, writes nothing. Admin direct entry and corrections are not changed.
--   * public.finish_class (latest body 20261116010000): a refused request is returned with its details (the class log written
--     with it is rolled back, as before), so the form gets the list of who to untick.
--   * public.absence_detect (latest body 20261125000000): a student on the class list who had not joined by the class date is not
--     absent. Before, the joining-date trigger refused that absence case and so failed the approval of the whole class.
-- ============================================================================

create or replace function public.attendance_not_markable(p_session_id uuid, p_date date, p_ids uuid[])
returns table (student_id uuid, reason text, full_name text, joining_date date)
language sql stable security definer set search_path = '' as $$
  with ids as (select distinct x as id from unnest(coalesce(p_ids, '{}'::uuid[])) x where x is not null),
  s as (
    select i.id, st.id is not null as known, st.full_name, st.status, st.joining_date,
           (p_session_id is not null and exists (select 1 from public.class_session_students css
                                                 where css.session_id = p_session_id and css.student_id = i.id)) as listed,
           coalesce(st.left_on, (coalesce(st.left_at, st.deleted_at) at time zone (select public.academy_tz()))::date) as gone_on
    from ids i left join public.students st on st.id = i.id
  ),
  r as (
    select s.*, case
             when not s.known or not (s.status = 'current' or (s.listed and s.gone_on > p_date)) then 'not_current'
             when s.joining_date > p_date then 'joined_later'
             when public.student_on_break(s.id, p_date) then 'on_break'
           end as why
    from s
  )
  -- A name (and joining date) only for a student the coach can see: a current one or one on this class's list.
  select r.id, r.why,
         case when r.known and (r.status = 'current' or r.listed) then r.full_name end,
         case when r.known and (r.status = 'current' or r.listed) then r.joining_date end
  from r where r.why is not null;
$$;
revoke execute on function public.attendance_not_markable(uuid, date, uuid[]) from public, anon, authenticated;
grant execute on function public.attendance_not_markable(uuid, date, uuid[]) to service_role;

-- Latest body: 20261231244000. New: the shared rule above, one answer naming everyone refused.
CREATE OR REPLACE FUNCTION public.attendance_submit(p_actor uuid, p_session_id uuid, p_manual jsonb, p_student_ids uuid[], p_class_log_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_sess     public.class_sessions%rowtype;
  v_key      text;
  v_date     date;
  v_start    time;
  v_label    text;
  v_ids      uuid[];
  v_req      public.attendance_requests%rowtype;
  v_replaced boolean := false;
  v_gone     text;
  v_hidden   int;
  v_late     text;
  v_away     text;
  v_blocked  jsonb;
  v_msg      text;
  v_sid      uuid;
begin
  if not public.is_active_coach(p_actor) then
    return jsonb_build_object('ok', false, 'error', 'not_authorized', 'status', 403, 'message', 'Only active coaches can submit attendance requests.');
  end if;
  select array_agg(distinct x) into v_ids from unnest(coalesce(p_student_ids, '{}')) x where x is not null;
  if v_ids is null or cardinality(v_ids) = 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', 'Tick at least one student who attended.');
  end if;
  -- A tournament may have any number of players (class kind 2026-12-23, rule 3): 500 only stops a broken request (it was 40)
  if cardinality(v_ids) > 500 then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', 'Too many students for one class (max 500).');
  end if;

  if p_session_id is not null then
    select * into v_sess from public.class_sessions where id = p_session_id;
    -- Same answer for "missing" and "someone else's" so coaches can't probe other coaches' classes.
    if not found or v_sess.coach_id is distinct from p_actor then
      return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', 'Class not found in your schedule.');
    end if;
    if v_sess.status <> 'scheduled' then
      return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', 'This class was cancelled in the schedule.');
    end if;
    v_key := v_sess.session_key; v_date := v_sess.class_date; v_start := v_sess.start_time; v_label := v_sess.batch_label;
  else
    begin
      v_date  := (p_manual ->> 'date')::date;
      v_start := (p_manual ->> 'start_time')::time;
    exception when others then
      return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', 'Give the class date and start time.');
    end;
    if v_date is null or v_start is null then
      return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', 'Give the class date and start time.');
    end if;
    v_label := left(nullif(btrim(coalesce(p_manual ->> 'batch_label', '')), ''), 200);
    v_key := public.att_manual_key(v_date, v_start, p_actor);
  end if;
  if v_date > public.att_today() then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', 'Attendance can only be submitted for a class that has happened.');
  end if;
  if v_date < public.att_today() - 62 then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', 'This class is too old to submit. Ask an Admin to record it directly.');
  end if;
  -- Who may be marked goes by the class date (owner 2026-12-21): a current student, or one on this class's own list who left or was
  -- deleted after it; who had joined by then (owner R1 2026-11-21, the table trigger also refuses it); who was not on a break that
  -- day. One answer names everyone refused and why (DB-01, 2026-12-23); `details.blocked` lets the form untick them.
  select string_agg(b.full_name, ', ' order by b.full_name) filter (where b.reason = 'not_current' and b.full_name is not null),
         count(*) filter (where b.reason = 'not_current' and b.full_name is null),
         string_agg(format('%s (joined %s)', b.full_name, to_char(b.joining_date, 'DD Mon YYYY')), ', ' order by b.full_name)
           filter (where b.reason = 'joined_later'),
         string_agg(b.full_name, ', ' order by b.full_name) filter (where b.reason = 'on_break'),
         jsonb_agg(jsonb_build_object('student_id', b.student_id, 'reason', b.reason) order by b.reason, b.student_id)
    into v_gone, v_hidden, v_late, v_away, v_blocked
    from public.attendance_not_markable(p_session_id, v_date, v_ids) b;
  if v_blocked is not null then
    v_msg := concat_ws(' ',
      case when v_gone is not null or v_hidden > 0 then
        format('Only current students can be marked as attended. Not current on that day: %s.',
          concat_ws(', ', v_gone, case when v_hidden = 1 then '1 other student' when v_hidden > 1 then v_hidden || ' other students' end)) end,
      case when v_late is not null then format('Joined after this class: %s.', v_late) end,
      case when v_away is not null then format('On a break on that day: %s.', v_away) end,
      'Untick them, or ask an Admin to record the class.');
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', v_msg, 'details', jsonb_build_object('blocked', v_blocked));
  end if;
  if p_class_log_id is not null and not exists (select 1 from public.batches b where b.id = p_class_log_id and b.user_id = p_actor and b.deleted_at is null) then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', 'The class log entry does not belong to you.');
  end if;

  select * into v_req from public.attendance_requests
  where coach_id = p_actor and session_key = v_key and status <> 'withdrawn' for update;
  if found then
    if v_req.status <> 'pending' then
      return jsonb_build_object('ok', false, 'error', 'conflict', 'status', 409,
        'message', 'This class was already reviewed. Ask an Admin to correct it.');
    end if;
    v_replaced := true;
    delete from public.attendance_request_students where request_id = v_req.id;
    update public.attendance_requests set submitted_at = now(), class_log_id = coalesce(p_class_log_id, class_log_id),
           batch_label = coalesce(v_label, batch_label)
    where id = v_req.id;
  else
    insert into public.attendance_requests (session_id, session_key, coach_id, class_date, start_time, batch_label, class_log_id)
    values (case when p_session_id is not null then p_session_id end, v_key, p_actor, v_date, v_start, v_label, p_class_log_id)
    returning * into v_req;
  end if;

  foreach v_sid in array v_ids loop
    insert into public.attendance_request_students (request_id, student_id) values (v_req.id, v_sid);
    perform public.att_audit(p_actor, case when v_replaced then 'resubmitted' else 'submitted' end, v_req.id, null, v_sid,
      v_key, v_date, null, 'pending', null, jsonb_build_object('session_id', p_session_id, 'manual', p_session_id is null));
  end loop;
  return jsonb_build_object('ok', true, 'request_id', v_req.id, 'replaced', v_replaced, 'students', cardinality(v_ids));
end $function$;

create or replace function public.attendance_eligibility(p_actor uuid, p_session_id uuid, p_date date, p_student_ids uuid[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_date    date;
  v_blocked jsonb;
begin
  if not public.is_active_coach(p_actor) then
    return jsonb_build_object('ok', false, 'error', 'not_authorized', 'status', 403, 'message', 'Only active coaches can submit attendance requests.');
  end if;
  if cardinality(coalesce(p_student_ids, '{}')) > 40 then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', 'Too many students for one class (max 40).');
  end if;
  if p_session_id is not null then
    -- Same answer for "missing" and "someone else's", as attendance_submit.
    select cs.class_date into v_date from public.class_sessions cs where cs.id = p_session_id and cs.coach_id = p_actor;
    if not found then
      return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', 'Class not found in your schedule.');
    end if;
  else
    v_date := p_date;
    if v_date is null then
      return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', 'Give the class date.');
    end if;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('student_id', b.student_id, 'reason', b.reason, 'joining_date', b.joining_date)
                            order by b.reason, b.student_id), '[]'::jsonb)
    into v_blocked
    from public.attendance_not_markable(p_session_id, v_date, p_student_ids) b;
  return jsonb_build_object('ok', true, 'date', v_date, 'blocked', v_blocked);
end $$;
revoke execute on function public.attendance_eligibility(uuid, uuid, date, uuid[]) from public, anon, authenticated;
grant execute on function public.attendance_eligibility(uuid, uuid, date, uuid[]) to service_role;

-- Latest body: 20261125000000. New: skip a listed student who had not joined by the class date.
create or replace function public.absence_detect(p_session_key text)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_sess public.class_sessions%rowtype;
  v_src  text;
  v_n    int := 0;
  v_case public.absence_cases%rowtype;
  r      record;
begin
  select * into v_sess from public.class_sessions where session_key = p_session_key;
  if not found or v_sess.status <> 'scheduled' then
    return 0;
  end if;
  select case
           when exists (select 1 from public.attendance_requests rq where rq.session_key = p_session_key
                        and rq.status in ('approved', 'partially_approved', 'rejected')) then 'request'
           when exists (select 1 from public.attendance_records ar where ar.session_key = p_session_key
                        and ar.status = 'active' and ar.source = 'direct') then 'direct'
         end into v_src;
  if v_src is null then
    return 0;   -- not submitted / still pending: never "absent" (Q36)
  end if;

  for r in
    select css.student_id, css.compensation from public.class_session_students css
    where css.session_id = v_sess.id
      -- DB-01: someone on the list who had not joined by the class date was not absent (and the joining-date trigger would
      -- refuse the case, failing the whole approval or direct entry of the class)
      and not exists (select 1 from public.students s where s.id = css.student_id and s.joining_date > v_sess.class_date)
      -- Owner 2026-12-24 (Q133): a missed EXTRA tournament owes nothing, so it opens no case; a make-up seat in it still does
      and not (v_sess.kind = 'tournament' and coalesce((v_sess.tournament ->> 'extra')::boolean, false)
               and coalesce(css.compensation, '{}'::jsonb) = '{}'::jsonb)
      and not exists (select 1 from public.attendance_records ar
                      where ar.student_id = css.student_id and ar.session_key = p_session_key and ar.status = 'active')
  loop
    select * into v_case from public.absence_cases where student_id = r.student_id and session_key = p_session_key for update;
    if not found then
      insert into public.absence_cases (kind, student_id, session_key, session_id, class_date, start_time, coach_id, coach_name,
                                        batch_label, status, detected_from, previous_case_id)
      values ('absence', r.student_id, p_session_key, v_sess.id, v_sess.class_date, v_sess.start_time, v_sess.coach_id,
              v_sess.coach_name, v_sess.batch_label, 'open', v_src,
              case when (r.compensation ->> 'case_id') ~* '^[0-9a-f-]{36}$'
                   and exists (select 1 from public.absence_cases p where p.id = (r.compensation ->> 'case_id')::uuid)
                   then (r.compensation ->> 'case_id')::uuid end)
      returning * into v_case;
      perform public.att_audit(null, 'absence_detected', null, null, r.student_id, p_session_key, v_sess.class_date, null, 'open', null,
        jsonb_build_object('case_id', v_case.id, 'from', v_src, 'compensation_class', r.compensation is not null));
      v_n := v_n + 1;
    elsif v_case.status = 'auto_closed' then
      update public.absence_cases set status = 'open', updated_at = now() where id = v_case.id;
      perform public.att_audit(null, 'absence_reopened', null, null, r.student_id, p_session_key, v_sess.class_date, 'auto_closed', 'open',
        'Attendance changed back to absent', jsonb_build_object('case_id', v_case.id));
      v_n := v_n + 1;
    end if;
  end loop;

  for v_case in
    select ac.* from public.absence_cases ac
    where ac.session_key = p_session_key and ac.kind = 'absence' and ac.status in ('open', 'on_hold')
      and exists (select 1 from public.attendance_records ar
                  where ar.student_id = ac.student_id and ar.session_key = p_session_key and ar.status = 'active')
    for update
  loop
    update public.absence_cases set status = 'auto_closed', updated_at = now() where id = v_case.id;
    perform public.att_audit(null, 'absence_auto_closed', null, null, v_case.student_id, p_session_key, v_case.class_date,
      v_case.status, 'auto_closed', 'Attendance corrected to present', jsonb_build_object('case_id', v_case.id));
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- Latest body: 20261116010000. New: a refusal with details comes back as data (rolled back to the savepoint).
create or replace function public.finish_class(
  p_actor uuid, p_session_id uuid, p_manual jsonb, p_student_ids uuid[], p_log jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_sess   public.class_sessions%rowtype;
  v_date   date;
  v_start  time;
  v_end    time;
  v_label  text;
  v_key    text;
  v_log    uuid;
  v_res    jsonb;
  v_type   text := case when coalesce(p_log ->> 'class_type', 'general') = 'demo' then 'demo' else 'general' end;
  v_names  text;
begin
  if not public.is_active_coach(p_actor) then
    return jsonb_build_object('ok', false, 'error', 'not_authorized', 'status', 403, 'message', 'Only active coaches can finish a class.');
  end if;
  -- Act as the coach for the existing class-log rules (ownership checks, topic snapshots, history).
  perform set_config('request.jwt.claim.sub', p_actor::text, true);

  if p_session_id is not null then
    select * into v_sess from public.class_sessions where id = p_session_id;
    if not found or v_sess.coach_id is distinct from p_actor then
      return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', 'Class not found in your schedule.');
    end if;
    v_date := v_sess.class_date; v_start := v_sess.start_time; v_end := v_sess.end_time; v_label := v_sess.batch_label; v_key := v_sess.session_key;
  else
    begin
      v_date := (p_manual ->> 'date')::date;
      v_start := (p_manual ->> 'start_time')::time;
      v_end := nullif(p_manual ->> 'end_time', '')::time;
    exception when others then
      return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', 'Give the class date and start time.');
    end;
    v_label := left(nullif(btrim(coalesce(p_manual ->> 'batch_label', '')), ''), 200);
    v_key := public.att_manual_key(v_date, v_start, p_actor);
  end if;
  if v_date is null or v_start is null then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', 'Give the class date and start time.');
  end if;
  v_end := coalesce(v_end, (v_start + interval '60 minutes')::time);

  select string_agg(s.full_name, ', ' order by s.full_name) into v_names
  from public.students s where s.id = any(coalesce(p_student_ids, '{}'));

  -- Reuse the class log of a still-pending request for the same class.
  select r.class_log_id into v_log from public.attendance_requests r
  where r.coach_id = p_actor and r.session_key = v_key and r.status = 'pending' and r.class_log_id is not null;

  -- DB-01 (2026-12-23): the class log and the request are one savepoint. A refused request (who may not be marked) rolls the
  -- class log back and is returned as it came (`details.blocked` included) so the form can untick them; any other error is raised.
  begin
    if v_log is null then
      insert into public.batches (user_id, work_date, start_time, end_time, class_name, topic, homework, class_type, class_status, notes)
      values (p_actor, v_date, to_char(v_start, 'HH12:MI AM'), to_char(v_end, 'HH12:MI AM'),
              left(coalesce(v_label, v_names, 'Class'), 200), left(coalesce(p_log ->> 'topic', ''), 500),
              left(coalesce(p_log ->> 'homework', ''), 2000), v_type, 'completed', left(coalesce(p_log ->> 'notes', ''), 2000))
      returning id into v_log;
    else
      update public.batches set topic = left(coalesce(p_log ->> 'topic', topic), 500),
             homework = left(coalesce(p_log ->> 'homework', homework), 2000), notes = left(coalesce(p_log ->> 'notes', notes), 2000),
             class_type = v_type, class_status = 'completed'
      where id = v_log;
    end if;
    if jsonb_typeof(p_log -> 'topics') = 'array' then
      perform public.set_class_topics(v_log, p_log -> 'topics');
    end if;

    v_res := public.attendance_submit(p_actor, p_session_id, p_manual, p_student_ids, v_log);
    if not coalesce((v_res ->> 'ok')::boolean, false) then
      -- Roll back the class log too: the submission is one unit.
      raise exception '%', coalesce(v_res ->> 'message', 'The attendance request was refused.') using errcode = 'P0001';
    end if;
  exception when sqlstate 'P0001' then
    if v_res is not null and not coalesce((v_res ->> 'ok')::boolean, false) and v_res ? 'details' then
      return v_res;
    end if;
    raise;
  end;
  return v_res || jsonb_build_object('class_log_id', v_log);
end $$;
