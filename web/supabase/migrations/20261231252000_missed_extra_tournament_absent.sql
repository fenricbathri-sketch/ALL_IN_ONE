-- Owner 2026-12-24 (Q133, docs/features/15_class_kind.md §7a): a missed EXTRA tournament opens no absence case any more
-- (migration 20261231248000), so the pages that read "Absent" from the case ask here. The student is still shown as absent.
create or replace function app_private.missed_extra_tournament(p_session_key text, p_student uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.class_sessions cs
    join public.class_session_students css on css.session_id = cs.id and css.student_id = p_student
    join public.students s on s.id = css.student_id
    where cs.session_key = p_session_key and cs.status = 'scheduled' and cs.kind = 'tournament'
      and coalesce((cs.tournament ->> 'extra')::boolean, false) and coalesce(css.compensation, '{}'::jsonb) = '{}'::jsonb
      and (s.joining_date is null or s.joining_date <= cs.class_date)
      and not exists (select 1 from public.attendance_records ar where ar.student_id = p_student and ar.session_key = p_session_key and ar.status = 'active')
      -- the attendance of the class is decided (as absence_detect): approved, or recorded directly
      and (exists (select 1 from public.attendance_requests rq where rq.session_key = p_session_key and rq.status in ('approved', 'partially_approved', 'rejected'))
           or exists (select 1 from public.attendance_records ar where ar.session_key = p_session_key and ar.status = 'active' and ar.source = 'direct')))
$$;
revoke all on function app_private.missed_extra_tournament(text, uuid) from public, anon, authenticated;

-- Latest body: 20261231235000. New: the missed extra tournament.
CREATE OR REPLACE FUNCTION public.student_class_statuses(p_actor uuid, p_from date, p_to date, p_student uuid DEFAULT NULL::uuid, p_coach uuid DEFAULT NULL::uuid)
 RETURNS TABLE(session_id uuid, session_key text, class_date date, start_time time without time zone, coach_id uuid, coach_name text, batch_label text, kind text, student_id uuid, student_name text, student_code text, status text, label text, is_compensation boolean, compensation jsonb, case_id uuid, case_status text, case_kind text, case_compensation jsonb, holiday_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_staff boolean := public.actor_is_staff(p_actor);
begin
  if public.actor_role(p_actor) is null then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 93 then
    raise exception 'Give a date range of at most three months.' using errcode = '22023';
  end if;
  return query
  select cs.id, cs.session_key, cs.class_date, cs.start_time, cs.coach_id, cs.coach_name, cs.batch_label, cs.kind,
         st.id, st.full_name, st.student_code,
         x.status,
         case x.status
           when 'attended' then 'Attended'
           when 'absent' then 'Absent'
           when 'absent_compensated' then
             format('Absent — %s, %s → C on %s', coalesce(cs.batch_label, 'class'),
                    to_char(cs.class_date, 'Dy DD Mon') || ' ' || ltrim(to_char(cs.start_time, 'HH12:MI AM'), '0'),
                    coalesce(to_char((ac.compensation ->> 'date')::date, 'Dy DD Mon'), '?') ||
                    coalesce(' ' || ltrim(to_char(public.clock_to_time(ac.compensation ->> 'start_time'), 'HH12:MI AM'), '0'), ''))
           when 'absent_pending' then 'Absent (waiting for approval)'
           when 'pending' then 'Waiting for approval'
           when 'not_submitted' then 'Not submitted'
           when 'holiday' then 'Holiday' || coalesce(' — ' || h.name, '')
           when 'cancelled' then 'Cancelled'
           else 'Scheduled' end,
         css.compensation is not null, css.compensation, ac.id, ac.status, ac.kind, ac.compensation, h.name
  from public.class_sessions cs
  join public.class_session_students css on css.session_id = cs.id
  join public.students st on st.id = css.student_id
  left join public.absence_cases ac on ac.student_id = css.student_id and ac.session_key = cs.session_key
  left join public.holidays h on h.id = cs.holiday_id
  cross join lateral (
    select case
      when cs.status = 'cancelled' then case when cs.cancel_reason = 'holiday' then 'holiday' else 'cancelled' end
      when exists (select 1 from public.attendance_records ar where ar.student_id = css.student_id and ar.session_key = cs.session_key and ar.status = 'active') then 'attended'
      when ac.id is not null and ac.status = 'rescheduled' then 'absent_compensated'
      when ac.id is not null and ac.status in ('open', 'on_hold', 'cancelled') then 'absent'
      when ac.id is null and app_private.missed_extra_tournament(cs.session_key, css.student_id) then 'absent'
      when exists (select 1 from public.attendance_requests rq where rq.session_key = cs.session_key and rq.status = 'pending'
                   and exists (select 1 from public.attendance_request_students rs where rs.request_id = rq.id and rs.student_id = css.student_id)) then 'pending'
      when exists (select 1 from public.attendance_requests rq where rq.session_key = cs.session_key and rq.status = 'pending') then 'absent_pending'
      when (cs.class_date + cs.start_time) < (now() at time zone (select public.academy_tz())) then 'not_submitted'
      else 'scheduled' end as status
  ) x
  where cs.class_date between p_from and p_to
    and (p_student is null or css.student_id = p_student)
    and (p_coach is null or cs.coach_id = p_coach)
    and (v_staff or cs.coach_id = p_actor or st.assigned_coach_id = p_actor)
  order by cs.class_date, cs.start_time, st.full_name;
end $function$;

-- Latest body: 20261231244000. New: the missed extra tournament.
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
                 or app_private.missed_extra_tournament(k.session_key, p_student)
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
