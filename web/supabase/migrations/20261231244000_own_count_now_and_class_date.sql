-- Owner 2026-12-21 (docs/PLAN_deletion_quota_attendance_2026-12-21.md): two things that now work at once.
-- 1. A student's own number of classes a month also counts in the month that is running (before: only in the months ahead).
--    Attendance & Quota shows it in a month that was not published yet, too. Months that are over never change.
-- 2. Attendance goes by the class date: a student who left, was deleted or went on a break after a class can still be marked in it;
--    a student who was on a break that day cannot (an Admin records it).
-- Function bodies and one trigger, no data is changed. Safe to run more than once.

/* The month's classes for a monthly number of p_count, the same sums as the engine (scheduler/app/engine/student_status.py,
   adjusted_quota on the Clevermate profile): a month is 4 weeks; who starts during the month gets the full weeks left, never more
   than the dates they can come; break days are taken out in proportion. */
create or replace function public.student_month_share(p_student uuid, p_month text, p_count int)
returns int language plpgsql stable security definer set search_path = '' as $$
declare
  v_first date := (p_month || '-01')::date;
  v_last  date := (v_first + interval '1 month' - interval '1 day')::date;
  v_s     public.students%rowtype;
  v_days  int;
begin
  select * into v_s from public.students where id = p_student;
  if not found or p_count is null then return null; end if;
  if v_s.start_date > v_last then return 0; end if;
  select count(*)::int into v_days from generate_series(greatest(v_first, v_s.start_date), v_last, interval '1 day') d
  where not exists (select 1 from public.student_breaks_all() b where b.student_id = p_student and b.status <> 'cancelled'
                      and d::date >= b.start_date
                      and (b.status <> 'resumed' or d::date <= coalesce(b.resumed_on - 1, b.end_date, d::date)))
    -- the dates they can come matter only to somebody who starts during the month
    and (v_s.start_date is null or v_s.start_date <= v_first or v_s.availability is null
         or jsonb_array_length(coalesce(v_s.availability -> (extract(isodow from d)::int - 1)::text, '[]'::jsonb)) > 0);
  if v_s.start_date > v_first then
    return least(p_count * least((v_last - v_s.start_date + 1) / 7, 4) / 4, v_days);
  end if;
  return round((p_count * v_days)::float8 / (v_last - v_first + 1))::int;
end $$;
revoke execute on function public.student_month_share(uuid, text, int) from public, anon, authenticated;
grant execute on function public.student_month_share(uuid, text, int) to service_role;

/* On a break on this day, as the schedule sees it (is_blocked_on): a break lasts until the student is back, and one entered late
   counts from the day it was entered (owner Q74). */
create or replace function public.student_on_break(p_student uuid, p_day date)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.student_breaks_all() b
    where b.student_id = p_student and b.status <> 'cancelled' and p_day >= b.start_date and p_day >= coalesce(b.applied_on, b.start_date)
      and (b.status <> 'resumed' or p_day <= coalesce(b.resumed_on - 1, b.end_date, p_day)))
$$;
revoke execute on function public.student_on_break(uuid, date) from public, anon, authenticated;
grant execute on function public.student_on_break(uuid, date) to service_role;

/* The own number or the start date changed: this month's and later saved numbers follow it, also one typed in Attendance. A
   published month's re-sync then writes the engine's own number again. A student who left keeps what the leaving set. */
create or replace function public.students_monthly_classes_quota()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_q     record;
  v_actor uuid := coalesce(auth.uid(), nullif(current_setting('clevermate.actor', true), '')::uuid);
  v_count int := coalesce(new.monthly_classes, (select bt.monthly_quota from public.academy_batch_types bt where bt.code = new.batch_type),
                          (select monthly_quota from public.academy_settings where id = 1));
  v_new   int;
begin
  if new.status <> 'current' or new.deleted_at is not null then
    return null;
  end if;
  for v_q in select * from public.monthly_quotas where student_id = new.id
               and month >= to_char(public.att_today(), 'YYYY-MM') order by month for update loop
    v_new := public.student_month_share(new.id, v_q.month, v_count);
    if v_new = v_q.quota and v_q.source = 'scheduler' then continue; end if;
    update public.monthly_quotas set quota = v_new, source = 'scheduler', updated_by = v_actor, updated_at = now()
    where student_id = v_q.student_id and month = v_q.month;
    perform public.att_audit(v_actor, 'quota_set', null, null, new.id, null, null, v_q.quota::text, v_new::text, null,
      jsonb_build_object('month', v_q.month, 'from_source', v_q.source,
        'why', case when old.monthly_classes is distinct from new.monthly_classes then 'own_monthly_classes_changed' else 'start_date_changed' end));
  end loop;
  return null;
end $$;
revoke execute on function public.students_monthly_classes_quota() from public, anon, authenticated;
-- Before (20261231241000): only a change of the own number. Now the start date too.
drop trigger if exists students_monthly_classes_quota on public.students;
create trigger students_monthly_classes_quota after update of monthly_classes, start_date on public.students
  for each row when (old.monthly_classes is distinct from new.monthly_classes or old.start_date is distinct from new.start_date)
  execute function public.students_monthly_classes_quota();

-- Latest body: 20261216000000. New: the student's own number in a month without a saved one.
CREATE OR REPLACE FUNCTION public.attendance_quota_rows(p_actor uuid, p_month text, p_student uuid DEFAULT NULL::uuid)
 RETURNS TABLE(student_id uuid, full_name text, level smallint, student_code text, status text, coach_id uuid, coach_name text, quota integer, quota_source text, completed integer, pending integer, remaining integer, percent integer, over_quota boolean, last_class date)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_staff boolean := public.actor_is_staff(p_actor);
  v_ahead boolean := p_month >= to_char(public.att_today(), 'YYYY-MM');
begin
  if public.actor_role(p_actor) is null then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    raise exception 'Month must be YYYY-MM.' using errcode = '22023';
  end if;
  return query
  with pool as (
    select s.id from public.students s
    where (p_student is null or s.id = p_student)
      and (
        (v_staff and (s.status = 'current'
           or exists (select 1 from public.attendance_records r where r.student_id = s.id and r.month = p_month)
           or exists (select 1 from public.monthly_quotas q where q.student_id = s.id and q.month = p_month)))
        or (not v_staff and (s.assigned_coach_id = p_actor or exists (
             select 1 from public.class_session_students css join public.class_sessions cs on cs.id = css.session_id
             where css.student_id = s.id and cs.coach_id = p_actor and cs.month = p_month)))
      )
  ), agg as (
    select p.id,
      (select count(*)::int from public.attendance_records r where r.student_id = p.id and r.month = p_month and r.status = 'active') done,
      (select count(*)::int from public.attendance_request_students rs join public.attendance_requests rq on rq.id = rs.request_id
        where rs.student_id = p.id and rq.month = p_month and rq.status = 'pending' and rs.decision = 'pending') pend,
      (select max(r.class_date) from public.attendance_records r where r.student_id = p.id and r.status = 'active') last_c,
      -- features/05: a compensation class placed in another month takes one class of allowance with it
      (select count(*)::int from public.absence_cases ac where ac.student_id = p.id and ac.status = 'rescheduled'
        and ac.compensation ->> 'month' = p_month and ac.month <> p_month) moved_in,
      (select count(*)::int from public.absence_cases ac where ac.student_id = p.id and ac.status = 'rescheduled'
        and ac.month = p_month and coalesce(ac.compensation ->> 'month', p_month) <> p_month) moved_out,
      -- Group J (owner Q94): a class given by a compensation request is an explicit extra, never the month's quota — each one
      -- attended brings one class of allowance with it, so "remaining" and "over quota" count the regular classes only
      (select count(*)::int from public.attendance_records r
        join public.class_sessions cs on cs.session_key = r.session_key
        join public.class_session_students css on css.session_id = cs.id and css.student_id = r.student_id
        where r.student_id = p.id and r.month = p_month and r.status = 'active' and css.compensation ->> 'kind' = 'request') extra
    from pool p
  )
  select s.id, s.full_name, s.level, s.student_code, s.status::text, s.assigned_coach_id, c.full_name,
         q.quota, q.source, a.done, a.pend,
         case when q.quota is null then null else q.quota - a.moved_out + a.moved_in + a.extra - a.done end,
         case when q.quota is null or q.quota - a.moved_out + a.moved_in + a.extra <= 0 then null
              else round(100.0 * a.done / (q.quota - a.moved_out + a.moved_in + a.extra))::int end,
         coalesce(a.done > q.quota - a.moved_out + a.moved_in + a.extra, false), a.last_c
  from agg a
  join public.students s on s.id = a.id
  left join public.profiles c on c.id = s.assigned_coach_id
  -- A month from this one on that was never published has no row yet: the student's own number counts at once (owner 2026-12-21)
  left join lateral (
    select mq.quota, mq.source::text as source from public.monthly_quotas mq where mq.student_id = s.id and mq.month = p_month
    union all
    select public.student_month_share(s.id, p_month, s.monthly_classes), 'own'
    where v_ahead and s.monthly_classes is not null and s.status = 'current'
      and not exists (select 1 from public.monthly_quotas mq where mq.student_id = s.id and mq.month = p_month)
  ) q on true
  order by s.full_name;
end $function$;

-- Latest body: 20261205000000. New: "promised" follows the same number.
CREATE OR REPLACE FUNCTION public.student_month_json(p_student uuid, p_month text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_from date; v_to date; v_today date := public.att_today();
begin
  if p_month is null or p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    raise exception 'Month must be YYYY-MM.' using errcode = '22023';
  end if;
  v_from := (p_month || '-01')::date;
  v_to := (v_from + interval '1 month' - interval '1 day')::date;
  return (
    with sess as (
      select cs.session_key, cs.id as session_id, cs.class_date, cs.start_time, cs.kind, cs.status, cs.cancel_reason,
             cs.is_compensation, cs.coach_id, cs.coach_name, cs.batch_label, css.compensation
      from public.class_session_students css join public.class_sessions cs on cs.id = css.session_id
      where css.student_id = p_student and cs.class_date between v_from and v_to
    ),
    rec as (
      select r.session_key, r.class_date, r.request_id, r.source, r.coach_id
      from public.attendance_records r
      where r.student_id = p_student and r.status = 'active' and r.class_date between v_from and v_to
    ),
    req as (
      select distinct on (q.session_key) q.session_key, q.id as request_id, q.class_date, q.start_time, q.status, q.class_log_id,
             q.coach_id, q.batch_label, x.decision
      from public.attendance_request_students x join public.attendance_requests q on q.id = x.request_id
      where x.student_id = p_student and q.class_date between v_from and v_to and q.status <> 'withdrawn'
      order by q.session_key, q.submitted_at desc
    ),
    keys as (select session_key from sess union select session_key from rec union select session_key from req),
    cls_rows as (
      select k.session_key,
             coalesce(s.class_date, r.class_date, q.class_date) as d,
             coalesce(s.start_time, q.start_time) as t,
             coalesce(s.kind, 'regular') as kind,
             coalesce(s.coach_name, (select full_name from public.profiles where id = coalesce(s.coach_id, r.coach_id, q.coach_id))) as coach,
             coalesce(s.batch_label, q.batch_label) as label,
             -- the class log of this class: the student's own request, else any request for the class (an absent student)
             coalesce(q.class_log_id,
                      (select q2.class_log_id from public.attendance_requests q2
                        where q2.session_key = k.session_key and q2.status in ('approved', 'partially_approved', 'pending')
                          and q2.class_log_id is not null order by q2.submitted_at desc limit 1)) as class_log_id,
             case
               when s.status = 'cancelled' and s.cancel_reason = 'holiday' then 'holiday'
               when s.status = 'cancelled' then 'cancelled'
               when r.session_key is not null then
                 case when (s.compensation ->> 'case_id') is not null or s.is_compensation then 'compensatory' else 'present' end
               when q.status = 'pending' and q.decision = 'pending' then 'waiting'
               when (q.status in ('approved', 'partially_approved') and q.decision = 'rejected')
                 or exists (select 1 from public.absence_cases ac where ac.student_id = p_student and ac.session_key = k.session_key
                              and ac.kind = 'absence' and ac.status <> 'undone')
                 or (s.session_key is not null and exists (select 1 from public.attendance_requests q3
                        where q3.session_key = k.session_key and q3.status in ('approved', 'partially_approved')))
                 then 'absent'
               when coalesce(s.class_date, r.class_date, q.class_date) >= v_today then 'upcoming'
               else 'not_recorded'
             end as status,
             (select ac.class_date from public.absence_cases ac
               where (s.compensation ->> 'case_id') ~* '^[0-9a-f-]{36}$' and ac.id = (s.compensation ->> 'case_id')::uuid) as for_date,
             (select ac.kind from public.absence_cases ac
               where (s.compensation ->> 'case_id') ~* '^[0-9a-f-]{36}$' and ac.id = (s.compensation ->> 'case_id')::uuid) as case_kind
      from keys k
      left join sess s on s.session_key = k.session_key
      left join rec r on r.session_key = k.session_key
      left join req q on q.session_key = k.session_key
    ),
    shown as (
      select r.*,
             -- counts in the attendance %: regular / extra classes, and a make-up of a holiday class (owner, Q82);
             -- never a make-up of an absence (owner, Q84: the absence stays in the %)
             ((r.kind in ('regular', 'extra') and r.case_kind is null) or r.case_kind = 'holiday') as in_pct,
             (select coalesce(jsonb_agg(jsonb_build_object(
                        'name', case when coalesce(ct.is_other, bt.kind = 'manual') then 'Other: ' || coalesce(bt.description, bt.name) else bt.name end,
                        'state', case r.status when 'present' then case when bt.finished then 'learned' else 'continuing' end
                                               when 'compensatory' then case when bt.finished then 'learned' else 'continuing' end
                                               when 'absent' then 'missed' when 'waiting' then 'waiting' end,
                        'other', coalesce(ct.is_other, bt.kind = 'manual')) order by bt.position), '[]'::jsonb)
                from public.batch_topics bt left join public.curriculum_topics ct on ct.id = bt.topic_id
                join public.batches b on b.id = bt.batch_id and b.deleted_at is null
               where bt.batch_id = r.class_log_id and r.status in ('present', 'compensatory', 'absent', 'waiting')) as topics
      from cls_rows r
    )
    select jsonb_build_object(
      'month', p_month,
      'rows', (select coalesce(jsonb_agg(jsonb_build_object(
                 'date', d, 'time', to_char(t, 'HH24:MI'), 'kind', kind, 'coach', coach, 'label', label, 'status', status,
                 'for_date', for_date, 'topics', topics) order by d, t nulls last), '[]'::jsonb) from shown),
      'counts', (select jsonb_build_object(
                   'present', count(*) filter (where status = 'present' and kind in ('regular', 'extra') and case_kind is null),
                   'absent', count(*) filter (where status = 'absent' and kind in ('regular', 'extra') and case_kind is null),
                   'compensatory', count(*) filter (where status = 'compensatory'),
                   'waiting', count(*) filter (where status = 'waiting'),
                   'holiday', count(*) filter (where status = 'holiday'),
                   'upcoming', count(*) filter (where status = 'upcoming'),
                   -- real attendance: regular classes present ÷ regular classes held so far (an absence stays in it,
                   -- even after it is made up; holidays, upcoming and not-yet-recorded classes are not in it)
                   'attendance_pct', case when count(*) filter (where in_pct and status in ('present', 'compensatory', 'absent')) = 0 then null
                                          else round(100.0 * count(*) filter (where in_pct and status in ('present', 'compensatory'))
                                                     / count(*) filter (where in_pct and status in ('present', 'compensatory', 'absent'))) end,
                   'classes_given', (select count(*) from public.attendance_records r
                                     where r.student_id = p_student and r.status = 'active' and r.class_date between v_from and v_to),
                   'promised', coalesce((select quota from public.monthly_quotas mq where mq.student_id = p_student and mq.month = p_month),
                                        (select public.student_month_share(st.id, p_month, st.monthly_classes) from public.students st
                                          where st.id = p_student and st.status = 'current' and st.monthly_classes is not null
                                            and p_month >= to_char(v_today, 'YYYY-MM'))))
                 from shown)
    ));
end $function$;

-- Latest body: 20261116000000. New: who may be marked goes by the class date.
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
  v_bad      int;
  v_away     text;
  v_sid      uuid;
begin
  if not public.is_active_coach(p_actor) then
    return jsonb_build_object('ok', false, 'error', 'not_authorized', 'status', 403, 'message', 'Only active coaches can submit attendance requests.');
  end if;
  select array_agg(distinct x) into v_ids from unnest(coalesce(p_student_ids, '{}')) x where x is not null;
  if v_ids is null or cardinality(v_ids) = 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', 'Tick at least one student who attended.');
  end if;
  if cardinality(v_ids) > 40 then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', 'Too many students for one class (max 40).');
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
  -- deleted after it. A class entered by hand has no list, so it stays with current students.
  select count(*) into v_bad from unnest(v_ids) x
  where not exists (select 1 from public.students s where s.id = x and (s.status = 'current' or (
          p_session_id is not null
          and coalesce(s.left_on, (coalesce(s.left_at, s.deleted_at) at time zone (select public.academy_tz()))::date) > v_date
          and exists (select 1 from public.class_session_students css where css.session_id = p_session_id and css.student_id = s.id))));
  if v_bad > 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', 'Only current students can be marked as attended.');
  end if;
  select string_agg(s.full_name, ', ' order by s.full_name) into v_away from public.students s
  where s.id = any(v_ids) and public.student_on_break(s.id, v_date);
  if v_away is not null then
    return jsonb_build_object('ok', false, 'error', 'invalid_input',
      'message', format('On a break on that day: %s. Untick them, or ask an Admin to record the class.', v_away));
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
