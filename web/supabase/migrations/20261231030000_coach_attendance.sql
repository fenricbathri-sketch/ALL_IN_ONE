-- Group K, phase K1 — Coach Attendance & Performance: the snapshot table and its rules
-- (docs/features/10_coach_attendance_and_age_segregation.md §4 items 1.2–1.4, defaults §3 CQ2–CQ5).
--
-- One row per class a coach is scheduled for, captured from the published schedule (public.class_sessions):
--   • a point-in-time snapshot (coach name, class type, level, batch / students) that later schedule changes never rewrite
--     once the class date has passed, and never at all once its month is over (historical immutability);
--   • class_origin REGULAR | EXTRA. EXTRA = class_sessions.is_compensation (the owner's rule, 2026-12-07: at least one
--     student in the class is a "C" make-up student), or kind = 'extra'. Classes added mid-month for new or moved students
--     are REGULAR (CQ4). See docs/DECISIONS.md 2026-12-07 for why "added after publishing" is not used on its own;
--   • status PRESENT | ABSENT | PENDING | CANCELLED and status_source SCHEDULE_SYNC | STUDENT_INFERRED | ADMIN_VERIFIED.
--     Student attendance only ever suggests PRESENT (≥ 1 student officially present); a class with every student absent
--     stays PENDING with a hint. Nothing but an admin sets ABSENT — not a student's absence, not a coach-leave holiday
--     (CQ5). An ADMIN_VERIFIED row is never touched by the sync again.
--
-- Who: the server only (service role). Browsers have no access to the table or the functions. Verification is staff only,
-- audited. Additive: no existing table or function changes, except the force-delete table list (this table goes with a
-- deleted coach / with Clear all) and live_version() (one more counter). Safe to run more than once.

-- ───────────────────────────── 1. The table ─────────────────────────────
create table if not exists public.coach_attendance_records (
  id                          uuid primary key default gen_random_uuid(),
  coach_id                    uuid references public.profiles(id) on delete set null,
  schedule_session_id         uuid references public.class_sessions(id) on delete set null,
  -- the class's key, kept when the session row itself is gone
  session_key                 text check (session_key is null or char_length(session_key) <= 200),
  class_date                  date not null,
  month                       char(7) generated always as (lpad(extract(year from class_date)::int::text, 4, '0') || '-' || lpad(extract(month from class_date)::int::text, 2, '0')) stored,
  start_time                  time not null,
  end_time                    time,
  -- snapshot (as the class was when captured; frozen once the class date has passed)
  coach_name_snapshot         text not null default '' check (char_length(coach_name_snapshot) <= 200),
  class_type_snapshot         text check (class_type_snapshot is null or char_length(class_type_snapshot) <= 80),
  class_type_code             text check (class_type_code is null or class_type_code in ('I', 'S', 'G')),
  level_snapshot              text check (level_snapshot is null or char_length(level_snapshot) <= 80),
  level_number                smallint check (level_number is null or level_number between 1 and 10),
  batch_or_student_snapshot   jsonb not null default '{}'::jsonb,
  roster_student_ids          uuid[] not null default '{}',
  is_tournament               boolean not null default false,
  class_origin                text not null default 'REGULAR' check (class_origin in ('REGULAR', 'EXTRA')),
  status                      text not null default 'PENDING' check (status in ('PRESENT', 'ABSENT', 'PENDING', 'CANCELLED')),
  status_source               text not null default 'SCHEDULE_SYNC' check (status_source in ('SCHEDULE_SYNC', 'STUDENT_INFERRED', 'ADMIN_VERIFIED')),
  student_attendance_summary  jsonb,
  notes                       text check (notes is null or char_length(notes) <= 500),
  verified_by                 uuid references public.profiles(id) on delete set null,
  verified_at                 timestamptz,
  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now(),
  academy_id                  uuid default public.default_academy() references public.academies(id),
  constraint coach_attendance_verified check ((status_source = 'ADMIN_VERIFIED') = (verified_at is not null)),
  constraint coach_attendance_natural_key unique (coach_id, class_date, start_time, schedule_session_id)
);
create index if not exists coach_attendance_date_idx    on public.coach_attendance_records (class_date);
create index if not exists coach_attendance_coach_idx   on public.coach_attendance_records (coach_id, class_date);
create index if not exists coach_attendance_month_idx   on public.coach_attendance_records (month, coach_id);
create index if not exists coach_attendance_session_idx on public.coach_attendance_records (schedule_session_id);
create index if not exists coach_attendance_roster_idx  on public.coach_attendance_records using gin (roster_student_ids);
create index if not exists coach_attendance_verified_by_idx on public.coach_attendance_records (verified_by);
create index if not exists coach_attendance_academy_idx on public.coach_attendance_records (academy_id);

alter table public.coach_attendance_records enable row level security;
revoke all on public.coach_attendance_records from anon, authenticated;
-- No browser policy and no browser grant: the server reads and writes it (CQ2: Admin + Super Admin through the API).

-- ───────────────────────────── 2. Historical immutability, in the database itself ─────────────────────────────
-- Allowed: the purge / force delete / Clear all path, and changes made from inside another trigger (the foreign keys'
-- ON DELETE SET NULL, the scrub of a force-deleted student's name). Everything else:
--   • rows are never deleted;
--   • an ADMIN_VERIFIED row never goes back to an automatic source;
--   • a row of a month before the academy's current month changes only through coach_attendance_verify();
--   • once the class date has passed, the snapshot (who, when, what, origin) never changes.
create or replace function public.coach_attendance_guard()
returns trigger language plpgsql set search_path = '' as $$
declare v_today date := public.att_today();
begin
  if pg_trigger_depth() > 1 or current_setting('clevermate.purge', true) = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Coach attendance is history: records are never deleted.' using errcode = '42501';
  end if;
  if old.status_source = 'ADMIN_VERIFIED' and new.status_source <> 'ADMIN_VERIFIED' then
    raise exception 'An admin-verified class keeps its verified status; only another admin verification changes it.' using errcode = '42501';
  end if;
  if old.month < to_char(v_today, 'YYYY-MM') and current_setting('clevermate.coach_att_verify', true) is distinct from 'on' then
    raise exception 'Coach attendance of a past month is history: only an admin verification changes it.' using errcode = '42501';
  end if;
  if (old.class_date < v_today or current_setting('clevermate.coach_att_verify', true) = 'on')
     and (new.coach_id, new.schedule_session_id, new.session_key, new.class_date, new.start_time, new.end_time,
          new.coach_name_snapshot, new.class_type_snapshot, new.class_type_code, new.level_snapshot, new.level_number,
          new.batch_or_student_snapshot, new.roster_student_ids, new.is_tournament, new.class_origin, new.created_at)
         is distinct from
         (old.coach_id, old.schedule_session_id, old.session_key, old.class_date, old.start_time, old.end_time,
          old.coach_name_snapshot, old.class_type_snapshot, old.class_type_code, old.level_snapshot, old.level_number,
          old.batch_or_student_snapshot, old.roster_student_ids, old.is_tournament, old.class_origin, old.created_at) then
    raise exception 'A class that already took place keeps its snapshot (coach, time, class type, level, students, origin).' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function public.coach_attendance_guard() from public, anon, authenticated;

drop trigger if exists coach_attendance_guard on public.coach_attendance_records;
create trigger coach_attendance_guard before update or delete on public.coach_attendance_records
  for each row execute function public.coach_attendance_guard();

-- A student deleted for good (Force delete / Clear all) leaves no name behind in another class's snapshot.
create or replace function public.coach_attendance_scrub_students()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_ids uuid[];
begin
  select coalesce(array_agg(o.id), '{}') into v_ids from old_rows o;
  if cardinality(v_ids) = 0 then
    return null;
  end if;
  update public.coach_attendance_records r
     set batch_or_student_snapshot = jsonb_set(r.batch_or_student_snapshot, '{students}', coalesce((
           select jsonb_agg(case when (x.e ->> 'id') is not null and (x.e ->> 'id')::uuid = any(v_ids)
                                 then jsonb_build_object('id', null, 'name', 'Deleted student', 'code', null, 'makeup', coalesce(x.e -> 'makeup', 'false'::jsonb))
                                 else x.e end order by x.o)
           from jsonb_array_elements(coalesce(r.batch_or_student_snapshot -> 'students', '[]'::jsonb)) with ordinality x(e, o)), '[]'::jsonb), true),
         roster_student_ids = array(select u from unnest(r.roster_student_ids) u where not (u = any(v_ids)))
   where r.roster_student_ids && v_ids;
  return null;
end $$;
revoke execute on function public.coach_attendance_scrub_students() from public, anon, authenticated;

drop trigger if exists coach_attendance_scrub_students on public.students;
create trigger coach_attendance_scrub_students after delete on public.students
  referencing old table as old_rows for each statement execute function public.coach_attendance_scrub_students();

-- Open pages reload when coach attendance changes (one more live counter, like attendance / class logs).
insert into public.live_counters (name) values ('coach_attendance') on conflict (name) do nothing;
drop trigger if exists bump_coach_attendance_counter on public.coach_attendance_records;
create trigger bump_coach_attendance_counter after insert or update or delete on public.coach_attendance_records
  for each statement execute function public.bump_live_counter('coach_attendance');

-- ───────────────────────────── 3. What the schedule and the students' attendance suggest ─────────────────────────────
-- Never ABSENT. Priority: students officially present → PRESENT (suggested); class cancelled → CANCELLED, except a
-- coach-leave holiday (CQ5: PENDING + "confirm"); not yet happened → PENDING; every student absent → PENDING + "verify".
create or replace function app_private.coach_att_suggest(p_today date, p_date date, p_cancelled boolean, p_cancel_reason text,
                                                          p_coach_leave boolean, p_present int, p_expected int, p_reviewed boolean,
                                                          p_pending boolean)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare v_label text;
begin
  v_label := case when coalesce(p_expected, 0) = 0 then null
                  else format('%s/%s %s present', coalesce(p_present, 0), p_expected, case when p_expected = 1 then 'student' else 'students' end) end;
  if p_date <= p_today and coalesce(p_present, 0) > 0 then
    return jsonb_build_object('status', 'PRESENT', 'source', 'STUDENT_INFERRED', 'summary', jsonb_build_object(
      'present', p_present, 'expected', p_expected, 'label', v_label, 'hint', 'Students attended — coach presence suggested'));
  end if;
  if p_cancelled and p_coach_leave then
    return jsonb_build_object('status', 'PENDING', 'source', 'SCHEDULE_SYNC', 'summary', jsonb_build_object(
      'present', 0, 'expected', p_expected, 'label', null, 'hint', 'Coach leave was declared for this class — confirm Absent / Leave'));
  end if;
  if p_cancelled then
    return jsonb_build_object('status', 'CANCELLED', 'source', 'SCHEDULE_SYNC', 'summary', jsonb_build_object(
      'present', 0, 'expected', p_expected, 'label', null, 'cancel_reason', p_cancel_reason,
      'hint', 'Class cancelled' || case p_cancel_reason when 'holiday' then ' (holiday)' when 'admin' then ' by an admin'
                                     when 'tournament_conversion' then ' (became a tournament)' when 'moved' then ' (no longer in this coach''s schedule)'
                                     else ' (removed from the schedule)' end));
  end if;
  if p_date > p_today then
    return jsonb_build_object('status', 'PENDING', 'source', 'SCHEDULE_SYNC', 'summary', jsonb_build_object(
      'present', 0, 'expected', p_expected, 'label', null, 'hint', 'Upcoming class'));
  end if;
  if p_reviewed then
    return jsonb_build_object('status', 'PENDING', 'source', 'STUDENT_INFERRED', 'summary', jsonb_build_object(
      'present', 0, 'expected', p_expected, 'label', v_label, 'hint', 'Student(s) absent — verify coach presence'));
  end if;
  if p_pending then
    return jsonb_build_object('status', 'PENDING', 'source', 'SCHEDULE_SYNC', 'summary', jsonb_build_object(
      'present', 0, 'expected', p_expected, 'label', null, 'hint', 'Attendance submitted — waiting for approval'));
  end if;
  return jsonb_build_object('status', 'PENDING', 'source', 'SCHEDULE_SYNC', 'summary', jsonb_build_object(
    'present', 0, 'expected', p_expected, 'label', null,
    'hint', case when p_date = p_today then 'Today — attendance not submitted yet' else 'Attendance not submitted' end));
end $$;
revoke execute on function app_private.coach_att_suggest(date, date, boolean, text, boolean, int, int, boolean, boolean) from public, anon, authenticated, service_role;

-- ───────────────────────────── 4. Sync: the published schedule → the coach's records ─────────────────────────────
/*
 * coach_attendance_sync(actor, 'YYYY-MM', coach or null) — idempotent; writes only what differs.
 *   • A month before the academy's current month is history: nothing is written, except its FIRST capture (a coach
 *     with no rows yet in that month, e.g. months before this feature existed), which is then frozen too.
 *   • The current month and later ones follow the published schedule (CQ4): new classes get rows; an unverified row of a
 *     class still to come follows its class (time, roster, type, level, origin, cancellation); a row whose class left
 *     this coach's schedule becomes CANCELLED (never deleted). A class that took place keeps its snapshot; only its
 *     suggested status may still change (students' official attendance). ADMIN_VERIFIED rows are never touched.
 * p_actor null = the system (after a publish); otherwise it must be staff.
 */
create or replace function public.coach_attendance_sync(p_actor uuid, p_month text, p_coach uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_today    date := public.att_today();
  v_cur      text := to_char(public.att_today(), 'YYYY-MM');
  v_past     boolean;
  v_s        record;
  v_r        public.coach_attendance_records%rowtype;
  v_sug      jsonb;
  v_matched  uuid[] := '{}';
  v_ins      int := 0;
  v_upd      int := 0;
  v_moved    int := 0;
  v_orphaned int := 0;
  v_skipped  int := 0;
  v_snap     jsonb;
  v_present  int;
  -- looked up once per call, not once per class
  v_types    jsonb;
  v_levels   jsonb;
  v_name     text;
  v_type     text;
  v_code     text;
  v_level    text;
  v_origin   text;
begin
  if p_actor is not null then
    perform public.require_staff_actor(p_actor);
  end if;
  if p_month is null or p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    raise exception 'Month must be YYYY-MM.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('clevermate.coach_attendance:' || p_month));
  v_past := p_month < v_cur;
  -- the academy's own class-type names (Academy Configuration) and level names, as they are right now
  select coalesce(jsonb_object_agg(bt.code, bt.name), '{}'::jsonb) into v_types from public.academy_batch_types bt;
  select coalesce(jsonb_object_agg(x.level::text, x.name), '{}'::jsonb) into v_levels
  from (select distinct on (ln.level) ln.level, ln.name from public.level_names ln where ln.level is not null
        order by ln.level, ln.sort_order, ln.name) x;

  for v_s in
    select cs.id, cs.session_key, cs.class_date, cs.start_time, cs.end_time, cs.coach_id,
           coalesce(nullif(btrim(p.full_name), ''), cs.coach_name, '') as coach_name,
           case when cs.batch_type = 'L' then 'S' else cs.batch_type end as type_code,
           cs.level, cs.level_name, cs.kind, cs.batch_label, cs.tournament, cs.is_compensation,
           cs.status = 'cancelled' as cancelled, cs.cancel_reason,
           (cs.cancel_reason = 'coach_leave'
            or exists (select 1 from public.holidays h where h.id = cs.holiday_id and h.scope = 'coaches')) as coach_leave,
           ro.students, ro.ids, ro.n,
           (select count(distinct ar.student_id)::int from public.attendance_records ar
             where ar.session_id = cs.id and ar.status = 'active' and ar.coach_id = cs.coach_id) as present,
           exists (select 1 from public.attendance_requests q where q.session_id = cs.id and q.coach_id = cs.coach_id
                    and q.status in ('approved', 'partially_approved', 'rejected')) as reviewed,
           exists (select 1 from public.attendance_requests q where q.session_id = cs.id and q.coach_id = cs.coach_id
                    and q.status = 'pending') as pending
    from public.class_sessions cs
    left join public.profiles p on p.id = cs.coach_id
    cross join lateral (
      select coalesce(jsonb_agg(jsonb_build_object('id', st.id, 'name', st.full_name, 'code', st.student_code,
                                                   'makeup', css.compensation is not null) order by st.full_name), '[]'::jsonb) as students,
             coalesce(array_agg(st.id order by st.full_name), '{}') as ids,
             count(st.id)::int as n
      from public.class_session_students css join public.students st on st.id = css.student_id
      where css.session_id = cs.id) ro
    where cs.month = p_month and cs.coach_id is not null
      and (p_coach is null or cs.coach_id = p_coach)
      -- a past month: only a coach's first capture
      and (not v_past or not exists (select 1 from public.coach_attendance_records x where x.month = p_month and x.coach_id = cs.coach_id))
    order by cs.class_date, cs.start_time, cs.session_key
  loop
    v_sug := app_private.coach_att_suggest(v_today, v_s.class_date, v_s.cancelled, v_s.cancel_reason, v_s.coach_leave,
                                           v_s.present, v_s.n, v_s.reviewed, v_s.pending);
    v_snap := jsonb_build_object(
      'title', coalesce(nullif(v_s.tournament ->> 'label', ''), v_s.batch_label, v_s.level_name),
      'batch_label', v_s.batch_label,
      'students', v_s.students);
    v_name   := left(v_s.coach_name, 200);
    v_type   := left(v_types ->> v_s.type_code, 80);
    v_code   := case when v_s.type_code in ('I', 'S', 'G') then v_s.type_code end;
    v_level  := left(coalesce(v_s.level_name, v_levels ->> (v_s.level::text)), 80);
    v_origin := case when v_s.is_compensation or v_s.kind = 'extra' then 'EXTRA' else 'REGULAR' end;

    -- this coach's row for this class: the one at the same slot first, else one that can still follow the class
    select * into v_r from public.coach_attendance_records r
    where r.schedule_session_id = v_s.id and r.coach_id = v_s.coach_id
    order by (r.class_date = v_s.class_date and r.start_time = v_s.start_time) desc,
             (r.class_date >= v_today and r.status_source <> 'ADMIN_VERIFIED') desc, r.class_date desc
    limit 1
    for update;

    if not found
       or ((v_r.class_date, v_r.start_time) is distinct from (v_s.class_date, v_s.start_time)
           and (v_r.class_date < v_today or v_r.status_source = 'ADMIN_VERIFIED' or v_past)) then
      -- a new row (first capture, a new class, or a class that moved away from a row that must stay as it was)
      insert into public.coach_attendance_records as r (coach_id, schedule_session_id, session_key, class_date, start_time, end_time,
        coach_name_snapshot, class_type_snapshot, class_type_code, level_snapshot, level_number, batch_or_student_snapshot,
        roster_student_ids, is_tournament, class_origin, status, status_source, student_attendance_summary)
      values (v_s.coach_id, v_s.id, v_s.session_key, v_s.class_date, v_s.start_time, v_s.end_time,
        v_name, v_type, v_code, v_level, v_s.level, v_snap, v_s.ids, v_s.kind = 'tournament', v_origin,
        v_sug ->> 'status', v_sug ->> 'source', v_sug -> 'summary')
      on conflict on constraint coach_attendance_natural_key do nothing
      returning r.id into v_r.id;
      if v_r.id is not null then
        v_ins := v_ins + 1;
        v_matched := v_matched || v_r.id;
      end if;
      continue;
    end if;

    v_matched := v_matched || v_r.id;
    if v_r.status_source = 'ADMIN_VERIFIED' or v_past then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    if v_r.class_date >= v_today then
      -- a class still to come follows the published schedule entirely (written only when something differs)
      if (v_r.class_date, v_r.start_time, v_r.end_time, v_r.session_key, v_r.coach_name_snapshot, v_r.class_type_snapshot,
          v_r.class_type_code, v_r.level_snapshot, v_r.level_number, v_r.batch_or_student_snapshot, v_r.roster_student_ids,
          v_r.is_tournament, v_r.class_origin, v_r.status, v_r.status_source, v_r.student_attendance_summary)
         is distinct from
         (v_s.class_date, v_s.start_time, v_s.end_time, v_s.session_key, v_name, v_type, v_code, v_level, v_s.level::smallint,
          v_snap, v_s.ids, v_s.kind = 'tournament', v_origin, v_sug ->> 'status', v_sug ->> 'source', v_sug -> 'summary') then
        if (v_r.class_date, v_r.start_time) is distinct from (v_s.class_date, v_s.start_time) then
          v_moved := v_moved + 1;
        end if;
        update public.coach_attendance_records r set
          class_date = v_s.class_date, start_time = v_s.start_time, end_time = v_s.end_time, session_key = v_s.session_key,
          coach_name_snapshot = v_name, class_type_snapshot = v_type, class_type_code = v_code, level_snapshot = v_level,
          level_number = v_s.level, batch_or_student_snapshot = v_snap, roster_student_ids = v_s.ids,
          is_tournament = v_s.kind = 'tournament', class_origin = v_origin,
          status = v_sug ->> 'status', status_source = v_sug ->> 'source', student_attendance_summary = v_sug -> 'summary',
          updated_at = now()
        where r.id = v_r.id;
        v_upd := v_upd + 1;
      end if;
    else
      -- the class took place: its snapshot stays; only the suggestion may change (from its own roster)
      v_sug := app_private.coach_att_suggest(v_today, v_r.class_date, v_s.cancelled, v_s.cancel_reason, v_s.coach_leave,
                                             v_s.present, cardinality(v_r.roster_student_ids), v_s.reviewed, v_s.pending);
      if (v_r.status, v_r.status_source, v_r.student_attendance_summary)
         is distinct from (v_sug ->> 'status', v_sug ->> 'source', v_sug -> 'summary') then
        update public.coach_attendance_records r set
          status = v_sug ->> 'status', status_source = v_sug ->> 'source', student_attendance_summary = v_sug -> 'summary', updated_at = now()
        where r.id = v_r.id;
        v_upd := v_upd + 1;
      end if;
    end if;
  end loop;

  -- Rows whose class is no longer in this coach's schedule (removed, given to another coach, moved): CANCELLED unless
  -- the students' official attendance with this coach says the class took place. Never in a past month.
  if not v_past then
    for v_r in
      select r.* from public.coach_attendance_records r
      where r.month = p_month and (p_coach is null or r.coach_id = p_coach)
        and r.status_source <> 'ADMIN_VERIFIED'
        and not exists (select 1 from unnest(v_matched) m(id) where m.id = r.id)
      for update of r
    loop
      select count(distinct ar.student_id)::int into v_present from public.attendance_records ar
      where v_r.schedule_session_id is not null and ar.session_id = v_r.schedule_session_id and ar.status = 'active'
        and ar.coach_id = v_r.coach_id;
      v_sug := app_private.coach_att_suggest(v_today, v_r.class_date, true, 'moved', false, v_present,
                                             cardinality(v_r.roster_student_ids), false, false);
      if (v_r.status, v_r.status_source, v_r.student_attendance_summary)
         is distinct from (v_sug ->> 'status', v_sug ->> 'source', v_sug -> 'summary') then
        update public.coach_attendance_records r set
          status = v_sug ->> 'status', status_source = v_sug ->> 'source', student_attendance_summary = v_sug -> 'summary', updated_at = now()
        where r.id = v_r.id;
        v_orphaned := v_orphaned + 1;
      end if;
    end loop;
  end if;

  return jsonb_build_object('ok', true, 'month', p_month, 'frozen', v_past, 'inserted', v_ins, 'updated', v_upd, 'moved', v_moved,
                            'no_longer_scheduled', v_orphaned, 'kept', v_skipped);
end $$;
revoke execute on function public.coach_attendance_sync(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.coach_attendance_sync(uuid, text, uuid) to service_role;

-- ───────────────────────────── 5. Admin verify / override ─────────────────────────────
/*
 * coach_attendance_verify(actor, record, 'PRESENT'|'ABSENT'|'PENDING'|'CANCELLED', notes) — Admin / Super Admin only.
 * Sets status_source = ADMIN_VERIFIED (the sync never overwrites it again), records who and when, and writes an audit row
 * with the status before and after in the same transaction. Works in any month (a past month's snapshot stays as it is).
 * notes: null keeps the current note, '' clears it. A class still to come cannot be marked Present.
 */
create or replace function public.coach_attendance_verify(p_actor uuid, p_record uuid, p_status text, p_notes text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_r      public.coach_attendance_records%rowtype;
  v_new    public.coach_attendance_records%rowtype;
  v_status text := upper(btrim(coalesce(p_status, '')));
  v_notes  text;
begin
  perform public.require_staff_actor(p_actor);
  if v_status not in ('PRESENT', 'ABSENT', 'PENDING', 'CANCELLED') then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'status', 400, 'message', 'Status must be Present, Absent, Pending or Cancelled.');
  end if;
  if p_notes is not null and char_length(btrim(p_notes)) > 500 then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'status', 400, 'message', 'A note can be at most 500 characters.');
  end if;
  select * into v_r from public.coach_attendance_records where id = p_record for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', 'That class record no longer exists. Refresh.');
  end if;
  if v_status = 'PRESENT' and v_r.class_date > public.att_today() then
    return jsonb_build_object('ok', false, 'error', 'not_yet', 'status', 422, 'message', 'A class that has not happened yet cannot be marked Present.');
  end if;
  v_notes := case when p_notes is null then v_r.notes else nullif(btrim(p_notes), '') end;
  if v_r.status = v_status and v_r.status_source = 'ADMIN_VERIFIED' and v_r.notes is not distinct from v_notes then
    return jsonb_build_object('ok', true, 'unchanged', true, 'record', to_jsonb(v_r));
  end if;

  perform set_config('clevermate.coach_att_verify', 'on', true);
  update public.coach_attendance_records set
    status = v_status, status_source = 'ADMIN_VERIFIED', notes = v_notes, verified_by = p_actor, verified_at = now(), updated_at = now()
  where id = p_record
  returning * into v_new;
  perform set_config('clevermate.coach_att_verify', 'off', true);

  perform public.write_audit(p_actor, 'coach.attendance_verified', 'coach_attendance_record', p_record::text, jsonb_build_object(
    'module', 'people', 'page', 'Coaches · Coach attendance',
    'coach_id', v_r.coach_id, 'coach', v_r.coach_name_snapshot, 'class_date', v_r.class_date, 'start_time', v_r.start_time,
    'class_origin', v_r.class_origin,
    'before', jsonb_build_object('status', v_r.status, 'source', v_r.status_source, 'note', v_r.notes),
    'after', jsonb_build_object('status', v_status, 'source', 'ADMIN_VERIFIED', 'note', v_notes)));
  return jsonb_build_object('ok', true, 'unchanged', false, 'record', to_jsonb(v_new));
end $$;
revoke execute on function public.coach_attendance_verify(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.coach_attendance_verify(uuid, uuid, text, text) to service_role;

-- ───────────────────────────── 6. The historical month list ─────────────────────────────
-- Every month with stored records or with published classes of this coach (schedule history), newest first.
create or replace function public.coach_attendance_months(p_actor uuid, p_coach uuid)
returns text[] language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_staff_actor(p_actor);
  return coalesce((select array_agg(m order by m desc) from (
    select distinct r.month::text m from public.coach_attendance_records r where r.coach_id = p_coach
    union
    select distinct cs.month::text from public.class_sessions cs where cs.coach_id = p_coach) x), '{}');
end $$;
revoke execute on function public.coach_attendance_months(uuid, uuid) from public, anon, authenticated;
grant execute on function public.coach_attendance_months(uuid, uuid) to service_role;

-- ───────────────────────────── 7. Live counter in live_version() ─────────────────────────────
create or replace function public.live_version()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  -- Browsers call this directly: only a signed-in, active account gets the counters (the server calls it as the
  -- service role, where auth.uid() is null).
  if auth.uid() is not null and not exists (
       select 1 from public.profiles p where p.id = auth.uid() and p.account_status = 'active') then
    raise exception 'Your account is inactive or has no access.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'schedule_version', (select version from scheduler.data_version where id = 1),
    'config_version', (select version from public.academy_settings where id = 1),
    'accounts_version', (select version from public.live_counters where name = 'accounts'),
    'attendance_version', (select version from public.live_counters where name = 'attendance'),
    'class_logs_version', (select version from public.live_counters where name = 'class_logs'),
    'coach_attendance_version', (select version from public.live_counters where name = 'coach_attendance'),
    'curriculum_version', (select version from public.curriculum_state where id = 1),
    -- both only grow, so their sum moves whenever either gets a line (the engine's own lines included)
    'audit_version', coalesce((select max(id) from public.audit_logs), 0) + coalesce((select max(id) from scheduler.activity_log), 0));
end $$;
revoke execute on function public.live_version() from public, anon;
grant execute on function public.live_version() to authenticated, service_role;

-- ───────────────────────────── 8. Force delete / Clear all ─────────────────────────────
-- A coach deleted for good takes their attendance history along (copied to the hidden snapshot first, like every other
-- table); a student deleted for good takes the classes that had only them (and their names, by the trigger above);
-- Clear all empties the table. Same list as 20261227000000_force_delete.sql, with this table first.
create or replace function app_private.purge_tables()
returns table (tbl text, coach_where text) language sql immutable set search_path = '' as $$
  values
    ('public.coach_attendance_records',    'coach_id = $2 or schedule_session_id = any($3)'),
    ('public.attendance_records',          'student_id = any($1) or coach_id = $2 or request_id in (select id from public.attendance_requests where coach_id = $2)'),
    ('public.attendance_request_students', 'student_id = any($1) or request_id in (select id from public.attendance_requests where coach_id = $2)'),
    ('public.attendance_requests',         'coach_id = $2'),
    ('public.absence_cases',               'student_id = any($1)'),
    ('public.compensation_requests',       'student_id = any($1)'),
    ('public.engine_moves',                'student_id = any($1)'),
    ('public.engine_waiting_list',         'student_id = any($1)'),
    ('public.student_action_tickets',      'student_id = any($1)'),
    ('public.student_preference_requests', 'student_id = any($1)'),
    ('public.lifecycle_requests',          'student_id = any($1)'),
    ('public.tournament_students',         'student_id = any($1)'),
    ('public.fide_rating_history',         'student_id = any($1) or profile_id = $2'),
    ('public.tournament_records',          'student_id = any($1)'),
    ('public.fee_payments',                'student_id = any($1)'),
    ('public.fee_plans',                   'student_id = any($1)'),
    ('public.monthly_quotas',              'student_id = any($1)'),
    ('public.student_topic_marks',         'student_id = any($1) or marked_by = $2'),
    ('public.student_break_details',       'student_id = any($1)'),
    ('public.student_code_reissues',       'student_id = any($1)'),
    ('public.student_contacts',            'student_id = any($1)'),
    ('public.student_credits',             'student_id = any($1)'),
    ('public.student_fide_ids',            'student_id = any($1)'),
    ('public.student_level_history',       'student_id = any($1)'),
    ('public.student_time_prefs',          'student_id = any($1)'),
    ('scheduler.student_prefs',            'student_id = any($1)'),
    ('public.class_session_students',      'student_id = any($1) or session_id = any($3)'),
    ('public.class_sessions',              'id = any($3)'),
    ('public.batch_students',              'student_id = any($1) or batch_id in (select id from public.batches where user_id = $2)'),
    ('public.batch_topics',                'batch_id in (select id from public.batches where user_id = $2)'),
    ('public.batches',                     'user_id = $2'),
    ('public.students',                    'id = any($1)'),
    ('public.engine_event_repairs',        'event_id in (select id from public.engine_events where student_id = any($1) or coach_id = $2 or actor_id = $2)'),
    ('public.engine_events',               'student_id = any($1) or coach_id = $2 or actor_id = $2'),
    ('public.attendance_audit',            'student_id = any($1) or actor_id = $2'),
    ('public.fee_audit',                   'student_id = any($1) or actor_id = $2'),
    ('public.security_audit',              'actor_id = $2'),
    ('public.audit_logs',                  'actor_user_id = $2 or target_id = $2::text or target_id = any(select x::text from unnest($1) x)')
$$;
