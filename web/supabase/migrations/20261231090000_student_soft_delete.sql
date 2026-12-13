-- Student delete that can be undone (MASTER_ENGINEERING_PROMPT Part A5; owner decision 1, 2026-12-13). Safe to run more
-- than once; changes no existing data.
--
-- The Students-page Delete becomes a soft delete: the student is hidden (Deleted tab, Super Admins only) and Restore puts
-- them back exactly as they were. Force delete (Super Admin + the Force delete PIN, 20261227000000) stays the only way to
-- remove a student for good.
--
-- A soft delete is a pure hide:
--   * status becomes 'past', so every reader that lists current students (coaches, fees, attendance, pickers) leaves the
--     student out with no change; the engine sees them as Left on the delete day (scheduler.students: past → LEFT with
--     left_at), so past classes stay as history and later classes drop out of the effective schedule;
--   * nothing else is touched: batch seat (batch_id), monthly quotas, engine baselines and exception records stay, so
--     Restore (status back) brings every class back as it was; the re-sync of published months re-seeds the quotas;
--   * coaches never see a deleted student (students_select, student_status_list); the Past Students list leaves them out.
-- Audit: student.deleted / student.delete_undone (this file) beside the table trigger's own student.moved_to_past /
-- student.restored field-change rows.
-- deleted_at / deleted_by / deleted_snapshot are not granted to the browser (private by default, studentNotes.test.ts).

alter table public.students add column if not exists deleted_at timestamptz;
alter table public.students add column if not exists deleted_by uuid references public.profiles(id) on delete set null;
alter table public.students add column if not exists deleted_snapshot jsonb;
create index if not exists students_deleted_idx on public.students (deleted_at) where deleted_at is not null;

-- Coaches (and any non-staff account) never read a deleted student's row
drop policy if exists students_select on public.students;
create policy students_select on public.students for select to authenticated
  using (public.is_active_user() and (deleted_at is null or public.is_staff()));

/* A deleted student's status changes only through Restore: Reactivate, Student left or an edit can never make a hidden
   student current (the engine would see them active while coaches no longer see the row). Other fields may still change
   (the engine's batch-seat mirror, a name fix), so the guard looks at status only. */
create or replace function public.students_deleted_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.deleted_at is not null and new.deleted_at is not null and new.status is distinct from old.status then
    raise exception 'This student is deleted. Restore them first (Students → Deleted).' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.students_deleted_guard() from public, anon, authenticated;
drop trigger if exists students_deleted_guard on public.students;
create trigger students_deleted_guard before update of status on public.students
  for each row execute function public.students_deleted_guard();

/* Soft delete one or many students. Super Admin only (the same people who could delete students before). */
create or replace function public.students_soft_delete(p_actor uuid, p_students uuid[], p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_s public.students%rowtype; v_done uuid[] := '{}'; v_codes text[] := '{}'; v_reason text := left(btrim(coalesce(p_reason, '')), 300);
begin
  if public.actor_role(p_actor) is distinct from 'super_admin' then
    raise exception 'Only a Super Admin can delete students.' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_students), 0) = 0 or cardinality(p_students) > 500 then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'status', 422, 'message', 'Choose 1 to 500 students.');
  end if;
  perform set_config('clevermate.actor', p_actor::text, true);
  for v_s in select * from public.students where id = any(p_students) and deleted_at is null order by id for update loop
    update public.students
       set deleted_snapshot = jsonb_build_object('status', v_s.status, 'left_on', v_s.left_on),
           deleted_at = now(), deleted_by = p_actor, status = 'past'
     where id = v_s.id;
    v_done := v_done || v_s.id;
    v_codes := v_codes || coalesce(v_s.student_code, '');
    perform public.write_audit(p_actor, 'student.deleted', 'student', v_s.id::text,
      jsonb_build_object('module', 'people', 'page', 'Students', 'student_code', v_s.student_code, 'name', v_s.full_name,
                         'reason', nullif(v_reason, ''), 'level', v_s.level, 'batch_id', v_s.batch_id,
                         'changes', jsonb_build_object('lifecycle', jsonb_build_object('from', case when v_s.status = 'past' then 'Left' else 'Active' end, 'to', 'Deleted'))));
  end loop;
  return jsonb_build_object('ok', true, 'count', cardinality(v_done), 'ids', to_jsonb(v_done), 'codes', to_jsonb(v_codes),
                            'from', public.ist_today());
end $$;

/* Restore soft-deleted students. A student already restored (or never deleted) is skipped, so pressing Restore twice
   changes nothing; count = 0 tells the caller nothing was restored. */
create or replace function public.students_restore(p_actor uuid, p_students uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_s public.students%rowtype; v_done uuid[] := '{}'; v_codes text[] := '{}'; v_from date; v_back text;
begin
  if public.actor_role(p_actor) is distinct from 'super_admin' then
    raise exception 'Only a Super Admin can restore students.' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_students), 0) = 0 or cardinality(p_students) > 500 then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'status', 422, 'message', 'Choose 1 to 500 students.');
  end if;
  perform set_config('clevermate.actor', p_actor::text, true);
  for v_s in select * from public.students where id = any(p_students) and deleted_at is not null order by id for update loop
    v_back := coalesce(v_s.deleted_snapshot ->> 'status', 'current');
    update public.students
       set status = v_back::public.student_status, deleted_at = null, deleted_by = null, deleted_snapshot = null
     where id = v_s.id;
    v_done := v_done || v_s.id;
    v_codes := v_codes || coalesce(v_s.student_code, '');
    v_from := least(coalesce(v_from, (v_s.deleted_at at time zone 'Asia/Kolkata')::date), (v_s.deleted_at at time zone 'Asia/Kolkata')::date);
    perform public.write_audit(p_actor, 'student.delete_undone', 'student', v_s.id::text,
      jsonb_build_object('module', 'people', 'page', 'Students', 'student_code', v_s.student_code, 'name', v_s.full_name,
                         'deleted_at', v_s.deleted_at, 'deleted_by', v_s.deleted_by,
                         'changes', jsonb_build_object('lifecycle', jsonb_build_object('from', 'Deleted', 'to', case when v_back = 'past' then 'Left' else 'Active' end))));
  end loop;
  return jsonb_build_object('ok', true, 'count', cardinality(v_done), 'ids', to_jsonb(v_done), 'codes', to_jsonb(v_codes), 'from', v_from);
end $$;

/* Students → Deleted tab (Super Admin). */
create or replace function public.students_deleted_list(p_actor uuid)
returns table (id uuid, full_name text, name_keep_exact boolean, student_code text, level smallint, batch_type text,
               deleted_at timestamptz, deleted_by uuid, deleted_by_name text, status_before text, assigned_coach_id uuid, coach_name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.actor_role(p_actor) is distinct from 'super_admin' then
    raise exception 'Only a Super Admin can see deleted students.' using errcode = '42501';
  end if;
  return query
  select s.id, s.full_name, s.name_keep_exact, s.student_code, s.level, s.batch_type, s.deleted_at, s.deleted_by, d.full_name,
         coalesce(s.deleted_snapshot ->> 'status', 'current'), s.assigned_coach_id, c.full_name
  from public.students s
  left join public.profiles d on d.id = s.deleted_by
  left join public.profiles c on c.id = s.assigned_coach_id
  where s.deleted_at is not null
  order by s.deleted_at desc, s.full_name;
end $$;

-- Lifecycle: a deleted student is 'deleted' (not 'left'); same columns as before
create or replace function public.student_lifecycle_rows(p_today date default null)
returns table (student_id uuid, lifecycle text, break_id text, break_start date, break_end date, break_note text,
               upcoming_break_id text, upcoming_break_start date, upcoming_break_end date, left_on date)
language sql stable security definer set search_path = '' as $$
  with t as (select coalesce(p_today, public.ist_today()) d),
  b as (select * from public.student_breaks_all())
  select s.id,
         case when s.deleted_at is not null then 'deleted' when s.status = 'past' then 'left' when cur.break_id is not null then 'on_break' else 'active' end,
         cur.break_id, cur.start_date, cur.end_date, cur.note, up.break_id, up.start_date, up.end_date, s.left_on
  from public.students s cross join t
  left join lateral (select * from b where b.student_id = s.id and b.start_date <= t.d
                       and (b.status = 'active' or (b.status = 'resumed' and b.resumed_on > t.d))
                     order by b.start_date desc limit 1) cur on s.status = 'current'
  left join lateral (select * from b where b.student_id = s.id and b.status = 'active' and b.start_date > t.d
                     order by b.start_date limit 1) up on s.status = 'current'
$$;

-- Coaches get no row for a deleted student; staff see 'deleted'
create or replace function public.student_status_list(p_actor uuid, p_today date default null)
returns table (student_id uuid, lifecycle text, break_id text, break_start date, break_end date, upcoming_break_start date,
               upcoming_break_end date, left_on date, preference_pending boolean, open_tickets int)
language plpgsql stable security definer set search_path = '' as $$
declare v_staff boolean := public.actor_is_staff(p_actor);
begin
  if public.actor_role(p_actor) is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  return query
  select l.student_id, l.lifecycle,
         case when v_staff then l.break_id end, case when v_staff then l.break_start end, case when v_staff then l.break_end end,
         case when v_staff then l.upcoming_break_start end, case when v_staff then l.upcoming_break_end end, l.left_on,
         case when v_staff then exists (select 1 from public.student_preference_requests r where r.student_id = l.student_id and r.status = 'pending') end,
         case when v_staff then (select count(*)::int from public.student_action_tickets k where k.student_id = l.student_id and k.status = 'open') end
  from public.student_lifecycle_rows(p_today) l
  where v_staff or l.lifecycle <> 'deleted';
end $$;

-- Past Students: students who left, not deleted ones (they have their own tab)
create or replace function public.students_past_list(p_actor uuid)
returns table (id uuid, full_name text, name_keep_exact boolean, student_code text, previous_codes text[], level smallint, batch_type text,
               joining_date date, left_on date, left_reason text, last_class date, attended int, assigned_coach_id uuid, coach_name text,
               fide_classical smallint, fide_rapid smallint, fide_blitz smallint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_staff_actor(p_actor);
  return query
  select s.id, s.full_name, s.name_keep_exact, s.student_code, s.previous_codes, s.level, s.batch_type, s.joining_date,
         coalesce(s.left_on, (s.left_at at time zone 'Asia/Kolkata')::date),
         coalesce(nullif(scheduler.try_jsonb(sp.data_json) ->> 'left_reason', ''),
                  (select a.metadata ->> 'reason' from public.audit_logs a where a.action = 'student.left' and a.target_id = s.id::text
                   order by a.action_timestamp desc limit 1)),
         (select max(r.class_date) from public.attendance_records r where r.student_id = s.id and r.status = 'active'),
         (select count(*)::int from public.attendance_records r where r.student_id = s.id and r.status = 'active'),
         s.assigned_coach_id, c.full_name, s.fide_classical, s.fide_rapid, s.fide_blitz
  from public.students s
  left join scheduler.student_prefs sp on sp.student_id = s.id
  left join public.profiles c on c.id = s.assigned_coach_id
  where s.status = 'past' and s.deleted_at is null
  order by coalesce(s.left_on, (s.left_at at time zone 'Asia/Kolkata')::date) desc nulls last, s.full_name;
end $$;

-- The shared person picker never offers a deleted student
create or replace function public.people_search(p_actor uuid, p_q text, p_kind text default 'student', p_level smallint default null,
                                                p_coach uuid default null, p_status text default 'current', p_limit int default 20)
returns table (id uuid, kind text, full_name text, name_keep_exact boolean, code text, level smallint, batch_type text,
               coach_id uuid, coach_name text, coach_keep_exact boolean, status text, lifecycle text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_q   text := lower(btrim(coalesce(p_q, '')));
  v_lim int := least(greatest(coalesce(p_limit, 20), 1), 100);
begin
  if public.actor_role(p_actor) is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if p_kind = 'coach' then
    return query
    select p.id, 'coach'::text, p.full_name, p.name_keep_exact, p.username, null::smallint, null::text, null::uuid, null::text, null::boolean,
           case when c.coach_status = 'active' and p.account_status = 'active' then 'active' else 'inactive' end, null::text
    from public.coach_profiles c join public.profiles p on p.id = c.user_id
    where (v_q = '' or lower(p.full_name) like '%' || v_q || '%' or lower(p.username) like '%' || v_q || '%')
      and (p_level is null or exists (select 1 from public.coach_level_priority lp where lp.profile_id = p.id and lp.level = p_level))
      and (coalesce(p_status, 'all') = 'all' or (p_status = 'current' and c.coach_status = 'active' and p.account_status = 'active'))
    order by (lower(p.full_name) like v_q || '%') desc, p.full_name
    limit v_lim;
  else
    return query
    select s.id, 'student'::text, s.full_name, s.name_keep_exact, s.student_code, s.level, s.batch_type, s.assigned_coach_id,
           cp.full_name, cp.name_keep_exact, s.status::text, coalesce(l.lifecycle, 'active')
    from public.students s
    left join public.profiles cp on cp.id = s.assigned_coach_id
    left join public.student_lifecycle_rows(null) l on l.student_id = s.id
    where s.deleted_at is null
      and (v_q = '' or lower(s.full_name) like '%' || v_q || '%' or lower(coalesce(s.student_code, '')) like '%' || v_q || '%'
           or exists (select 1 from unnest(s.previous_codes) pc where lower(pc) = v_q))
      and (p_level is null or s.level = p_level)
      and (p_coach is null or s.assigned_coach_id = p_coach)
      and (coalesce(p_status, 'all') = 'all' or s.status::text = p_status)
    order by (lower(coalesce(s.student_code, '')) = v_q or exists (select 1 from unnest(s.previous_codes) pc where lower(pc) = v_q)) desc,
             (lower(s.full_name) like v_q || '%') desc, s.full_name
    limit v_lim;
  end if;
end $$;

-- Every lifecycle action reads the student through this one call (server/routes/studentLifecycle.ts context()):
-- same body as 20261129000000, plus the deleted check
create or replace function public.student_action_context(p_actor uuid, p_student uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_s public.students%rowtype; v_d jsonb := '{}'::jsonb; v_life text;
begin
  perform public.require_staff_actor(p_actor);
  select * into v_s from public.students where id = p_student;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', 'Student not found.');
  end if;
  -- Part A5: no Convert / Break / Leave / Reactivate / preference change for a deleted student (Restore first)
  if v_s.deleted_at is not null then
    return jsonb_build_object('ok', false, 'error', 'student_deleted', 'status', 409,
                              'message', 'This student is deleted. Restore them first (Students → Deleted).');
  end if;
  select coalesce(case when jsonb_typeof(scheduler.try_jsonb(p.data_json)) = 'object' then scheduler.try_jsonb(p.data_json) end, '{}'::jsonb)
    into v_d from scheduler.student_prefs p where p.student_id = p_student;
  select l.lifecycle into v_life from public.student_lifecycle_rows(null) l where l.student_id = p_student;
  return jsonb_build_object(
    'ok', true, 'id', v_s.id, 'student_code', v_s.student_code, 'full_name', v_s.full_name, 'level', v_s.level,
    'batch_type', v_s.batch_type, 'status', v_s.status, 'batch_id', v_s.batch_id, 'joining_date', v_s.joining_date, 'left_on', v_s.left_on,
    'lifecycle', coalesce(v_life, case when v_s.status = 'past' then 'left' else 'active' end),
    'breaks', case when jsonb_typeof(coalesce(v_d, '{}'::jsonb) -> 'breaks') = 'array' then v_d -> 'breaks' else '[]'::jsonb end,
    'left_reason', nullif(coalesce(v_d, '{}'::jsonb) ->> 'left_reason', ''),
    'break_details', coalesce((select jsonb_agg(jsonb_build_object('break_id', d.break_id, 'batch_id', d.batch_id, 'batch_name', d.batch_name) order by d.created_at)
                               from public.student_break_details d where d.student_id = p_student), '[]'::jsonb),
    'batches', coalesce((
      select jsonb_agg(jsonb_build_object('batch_id', b.batch_id, 'batch_name', b.batch_name, 'batch_type', b.batch_type, 'level', b.level) order by b.batch_id)
      from scheduler.batches b
      where v_s.student_code is not null
        and (case when jsonb_typeof(scheduler.try_jsonb(b.student_ids_json)) = 'array' then scheduler.try_jsonb(b.student_ids_json) else '[]'::jsonb end) ? v_s.student_code),
      '[]'::jsonb));
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.students_soft_delete(uuid, uuid[], text)', 'public.student_action_context(uuid, uuid)', 'public.students_restore(uuid, uuid[])', 'public.students_deleted_list(uuid)',
    'public.student_lifecycle_rows(date)', 'public.student_status_list(uuid, date)', 'public.students_past_list(uuid)',
    'public.people_search(uuid, text, text, smallint, uuid, text, int)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
