-- Group K, phase K3 — Tournament Age Segregation: the one read it needs (docs/features/10 §4 items 2.2–2.4, CQ1).
--
-- tournament_age_roster(actor): every current student with their date of birth (Contacts data) and, live, their level,
-- class type, batch and coach — a fixed list of columns (no e-mail, phone, address, photo, fee or note).
--   • date of birth: student_contacts.date_of_birth (Feature 01 — the only DOB field), as 'YYYY-MM-DD' text so no time
--     zone ever touches it. No age is stored or returned: the server and the page work it out every time
--     (web/shared/ageSegregation.ts).
--   • level: students.level with the curriculum's level name; class type: the academy's own name (Academy
--     Configuration, by the academy code I / S / G in students.batch_type); batch: the engine's batch name for
--     students.batch_id.
--   • coach: the assigned coach (students.assigned_coach_id); with none, the coach of most of the student's published
--     classes this month (coach_source 'schedule').
-- Who: Admin + Super Admin, through the server only (/api/contacts/age-segregation, behind the Contacts PIN when that
-- lock is on — CQ1). Browsers and coaches cannot call it. Additive: a new function, no table, no column. Safe to run again.

create or replace function public.tournament_age_roster(p_actor uuid)
returns table (student_id uuid, full_name text, name_keep_exact boolean, student_code text, date_of_birth text,
               level smallint, level_name text, batch_type text, batch_type_name text, batch_id text, batch_name text,
               coach_id uuid, coach_name text, coach_source text)
language plpgsql stable security definer set search_path = '' as $$
declare v_month text := to_char(public.att_today(), 'YYYY-MM');
begin
  perform public.require_staff_actor(p_actor);
  return query
  select s.id, s.full_name, s.name_keep_exact, s.student_code,
         to_char(c.date_of_birth, 'YYYY-MM-DD'),
         s.level, cl.name, s.batch_type, bt.name, s.batch_id, b.batch_name,
         coalesce(s.assigned_coach_id, sc.coach_id),
         coalesce(pa.full_name, ps.full_name),
         case when s.assigned_coach_id is not null then 'assigned' when sc.coach_id is not null then 'schedule' end
  from public.students s
  left join public.student_contacts c on c.student_id = s.id
  left join public.curriculum_levels cl on cl.level_number = s.level
  left join public.academy_batch_types bt on bt.code = s.batch_type
  left join scheduler.batches b on b.batch_id = s.batch_id
  left join public.profiles pa on pa.id = s.assigned_coach_id
  left join lateral (
    select cs.coach_id
    from public.class_session_students css join public.class_sessions cs on cs.id = css.session_id
    where s.assigned_coach_id is null and css.student_id = s.id and cs.month = v_month
      and cs.status = 'scheduled' and cs.coach_id is not null
    group by cs.coach_id
    order by count(*) desc, max(cs.class_date) desc, cs.coach_id
    limit 1) sc on true
  left join public.profiles ps on ps.id = sc.coach_id
  where s.status = 'current'
  order by s.full_name, s.id;
end $$;
revoke execute on function public.tournament_age_roster(uuid) from public, anon, authenticated;
grant execute on function public.tournament_age_roster(uuid) to service_role;
