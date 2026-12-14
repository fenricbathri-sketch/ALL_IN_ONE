-- Coach break handover (BREAK_HANDOVER_BUILD_PROMPT Parts 3–6; owner answers 2026-12-14). Additive; safe to run more than once.
--
-- The schedule itself still lives in the engine: a handover is a change set of move_class ops (same date, same time,
-- another coach — never "permanent", so the coach's recurring routine after the break is untouched), applied / undone
-- through the generic change-set path. What Clevermate keeps here, in the same transaction as the change set's audit row:
--
--   coach_breaks          Mode A: a coach's break, first to last day (also logged as a "Coach away" engine event)
--   class_handovers       one row per class handed over (Mode A break or Mode B 1–2 day short leave): the session's key
--                         and date, original_coach_id, cover_coach_id (the assigned coach), is_cover_class, leave_type
--                         break | short_leave, preference_override_reason (the Admin's reason when the class is outside
--                         the cover coach's Availability / Preferred timing — the coach's saved times are never changed).
--                         A side table, not columns on class_sessions: class_sessions is rewritten from the engine on
--                         every publish; this table is keyed on (session_key, class_date) and survives it.
--   coach_month_baselines each coach's own regular classes for a month when the month was first captured (published):
--                         the "1st-of-month baseline" of Total Attendance %. Written once, never changed.
--
--   coach_attendance_sync (replaced, body copied in full from 20261231030000 + three changes):
--     • a class handed TO a coach is EXTRA for them (cover class) — it never enters their Absolute Attendance;
--     • the class of the coach on break / leave becomes ABSENT with "Absent (Break)" / "Absent (Leave)" (owner 2026-12-14:
--       confirming the handover is the admin's decision — the CQ5 "never ABSENT from the schedule" rule has this one
--       exception, docs/DECISIONS.md); Undo of the handover gives the class back and the mark goes;
--     • the month's baselines are captured on the first sync on or after the month's 1st (never ahead).
--
-- Who: the server only (service role); staff checked in every function (require_staff_actor). Browsers and coaches get
-- nothing from these tables (RLS on, no grant, no policy). Every write is audited in its own transaction.

-- ───────────────────────────── 1. Tables ─────────────────────────────
create table if not exists public.coach_breaks (
  id            uuid primary key default gen_random_uuid(),
  coach_id      uuid references public.profiles(id) on delete set null,
  date_from     date not null,
  date_to       date not null,
  note          text check (note is null or char_length(note) <= 300),
  status        text not null default 'active' check (status in ('active', 'cancelled')),
  event_id      uuid,
  created_by    uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  cancelled_by  uuid references public.profiles(id) on delete set null,
  cancelled_at  timestamptz,
  cancel_reason text check (cancel_reason is null or char_length(cancel_reason) <= 500),
  academy_id    uuid default public.default_academy() references public.academies(id),
  constraint coach_breaks_dates check (date_to >= date_from and date_to - date_from <= 62)
);
create index if not exists coach_breaks_coach_idx on public.coach_breaks (coach_id, date_from);
create index if not exists coach_breaks_created_by_idx on public.coach_breaks (created_by);
create index if not exists coach_breaks_cancelled_by_idx on public.coach_breaks (cancelled_by);
create index if not exists coach_breaks_academy_idx on public.coach_breaks (academy_id);

create table if not exists public.class_handovers (
  id                          uuid primary key default gen_random_uuid(),
  change_set_id               uuid,
  break_id                    uuid references public.coach_breaks(id) on delete set null,
  leave_type                  text not null check (leave_type in ('break', 'short_leave')),
  session_key                 text not null check (char_length(session_key) between 1 and 200),
  class_date                  date not null,
  month                       char(7) generated always as (lpad(extract(year from class_date)::int::text, 4, '0') || '-' || lpad(extract(month from class_date)::int::text, 2, '0')) stored,
  start_time                  time,
  time_slot                   text check (time_slot is null or char_length(time_slot) <= 40),
  original_coach_id           uuid references public.profiles(id) on delete set null,
  cover_coach_id              uuid references public.profiles(id) on delete set null,
  original_coach_key          text not null check (char_length(original_coach_key) <= 80),
  cover_coach_key             text not null check (char_length(cover_coach_key) <= 80),
  is_cover_class              boolean not null default true,
  preference_override_reason  text check (preference_override_reason is null or char_length(preference_override_reason) <= 500),
  warnings                    jsonb not null default '[]'::jsonb,
  batch_type                  text check (batch_type is null or char_length(batch_type) <= 20),
  level_number                smallint check (level_number is null or level_number between 1 and 10),
  status                      text not null default 'active' check (status in ('active', 'undone')),
  created_by                  uuid references public.profiles(id) on delete set null,
  created_at                  timestamptz not null default now(),
  undone_at                   timestamptz,
  academy_id                  uuid default public.default_academy() references public.academies(id),
  constraint class_handovers_other_coach check (original_coach_key <> cover_coach_key)
);
-- one live handover per class occurrence
create unique index if not exists class_handovers_one_active on public.class_handovers (session_key, class_date) where status = 'active';
create index if not exists class_handovers_month_idx on public.class_handovers (month, status);
create index if not exists class_handovers_cover_idx on public.class_handovers (cover_coach_id, class_date);
create index if not exists class_handovers_original_idx on public.class_handovers (original_coach_id, class_date);
create index if not exists class_handovers_change_set_idx on public.class_handovers (change_set_id);
create index if not exists class_handovers_break_idx on public.class_handovers (break_id);
create index if not exists class_handovers_created_by_idx on public.class_handovers (created_by);
create index if not exists class_handovers_academy_idx on public.class_handovers (academy_id);

create table if not exists public.coach_month_baselines (
  coach_id          uuid not null references public.profiles(id) on delete cascade,
  month             char(7) not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  baseline_classes  int not null check (baseline_classes >= 0),
  source            text not null default 'first_capture' check (char_length(source) <= 40),
  captured_at       timestamptz not null default now(),
  primary key (coach_id, month)
);

alter table public.coach_breaks enable row level security;
alter table public.class_handovers enable row level security;
alter table public.coach_month_baselines enable row level security;
revoke all on public.coach_breaks, public.class_handovers, public.coach_month_baselines from anon, authenticated;

-- A baseline is written once: never changed afterwards (Clear all / Force delete only, through the purge path).
create or replace function public.coach_month_baselines_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if pg_trigger_depth() > 1 or current_setting('clevermate.purge', true) = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  raise exception 'A coach''s monthly baseline is fixed once captured.' using errcode = '42501';
end $$;
revoke execute on function public.coach_month_baselines_guard() from public, anon, authenticated;
drop trigger if exists coach_month_baselines_guard on public.coach_month_baselines;
create trigger coach_month_baselines_guard before update or delete on public.coach_month_baselines
  for each row execute function public.coach_month_baselines_guard();

-- Handovers change the coach attendance view: open pages reload (the existing coach_attendance counter, no new key).
drop trigger if exists bump_coach_attendance_counter_handovers on public.class_handovers;
create trigger bump_coach_attendance_counter_handovers after insert or update or delete on public.class_handovers
  for each statement execute function public.bump_live_counter('coach_attendance');

-- ───────────────────────────── 2. Change set kind ─────────────────────────────
alter table public.change_sets drop constraint if exists change_sets_kind_v7;
alter table public.change_sets drop constraint if exists change_sets_kind_v8;
alter table public.change_sets add constraint change_sets_kind_v8 check (kind in ('absence_reschedule', 'holiday', 'holiday_compensation',
  'tournament', 'grand_tournament', 'bulk', 'student_change', 'waiting_offer', 'golden_swap', 'event_repair', 'class_reschedule', 'reoptimise',
  'compensation_request', 'vacant_batch', 'coach_handover'));

-- ───────────────────────────── 3. Mode A: a coach's break ─────────────────────────────
/*
 * coach_break_create(actor, coach, from, to, note) — Admin / Super Admin. A break never moves a class by itself: the
 * Admin hands the classes over in the workspace (each handover is its own change set with Undo). Also logged as a
 * "Coach away" engine event (Schedule → Changes) when the coach has scheduling rules. Overlapping breaks are refused.
 */
create or replace function public.coach_break_create(p_actor uuid, p_coach uuid, p_from date, p_to date, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id   uuid;
  v_ev   jsonb;
  v_name text;
  v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 300);
begin
  perform public.require_staff_actor(p_actor);
  select coalesce(nullif(btrim(p.full_name), ''), p.username) into v_name from public.profiles p where p.id = p_coach;
  if v_name is null then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', 'That coach does not exist.');
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'status', 422, 'message', 'Give the first and the last day of the break.');
  end if;
  if p_to - p_from > 62 then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'status', 422, 'message', 'A break is at most two months at a time.');
  end if;
  if p_to < public.att_today() then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'status', 422, 'message', 'Those days have passed.');
  end if;
  perform pg_advisory_xact_lock(hashtext('clevermate.coach_break:' || p_coach::text));
  if exists (select 1 from public.coach_breaks b where b.coach_id = p_coach and b.status = 'active'
               and b.date_from <= p_to and b.date_to >= p_from) then
    return jsonb_build_object('ok', false, 'error', 'conflict', 'status', 409,
      'message', 'This coach already has a break on some of those days. Open it, or cancel it first.');
  end if;
  insert into public.coach_breaks (coach_id, date_from, date_to, note, created_by)
  values (p_coach, p_from, p_to, v_note, p_actor) returning id into v_id;
  -- the engine's event log ("Coach away"); a coach with no scheduling rules yet has no engine key: the break still stands
  if exists (select 1 from public.coach_scheduling cs where cs.profile_id = p_coach and cs.engine_key is not null) then
    v_ev := public.engine_event_record(p_actor, 'coach_absent', p_coach, p_from, p_to, coalesce('Break: ' || v_note, 'Break'));
    if (v_ev ->> 'ok')::boolean then
      update public.coach_breaks set event_id = (v_ev ->> 'id')::uuid where id = v_id;
    end if;
  end if;
  perform public.write_audit(p_actor, 'coach.break_created', 'profile', p_coach::text, jsonb_build_object(
    'module', 'people', 'page', 'Coaches · Break handover', 'break_id', v_id, 'coach', v_name,
    'from', p_from, 'to', p_to, 'note', v_note));
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;
revoke execute on function public.coach_break_create(uuid, uuid, date, date, text) from public, anon, authenticated;
grant execute on function public.coach_break_create(uuid, uuid, date, date, text) to service_role;

/* Ends a break record (a reason is required). Classes already handed over stay with their cover coach: each handover
   has its own Undo in the workspace. */
create or replace function public.coach_break_cancel(p_actor uuid, p_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_b public.coach_breaks%rowtype; v_reason text := left(nullif(btrim(coalesce(p_reason, '')), ''), 500);
begin
  perform public.require_staff_actor(p_actor);
  if v_reason is null or char_length(v_reason) < 3 then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'status', 400, 'message', 'Give a reason (at least 3 characters).');
  end if;
  select * into v_b from public.coach_breaks where id = p_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', 'Break not found.');
  end if;
  if v_b.status <> 'active' then
    return jsonb_build_object('ok', false, 'error', 'conflict', 'status', 409, 'message', 'This break was already cancelled.');
  end if;
  update public.coach_breaks set status = 'cancelled', cancelled_by = p_actor, cancelled_at = now(), cancel_reason = v_reason where id = p_id;
  perform public.write_audit(p_actor, 'coach.break_cancelled', 'profile', v_b.coach_id::text, jsonb_build_object(
    'module', 'people', 'page', 'Coaches · Break handover', 'break_id', p_id, 'from', v_b.date_from, 'to', v_b.date_to,
    'reason', v_reason, 'handovers_kept', (select count(*) from public.class_handovers h where h.break_id = p_id and h.status = 'active')));
  return jsonb_build_object('ok', true);
end $$;
revoke execute on function public.coach_break_cancel(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.coach_break_cancel(uuid, uuid, text) to service_role;

-- ───────────────────────────── 4. A handover change set: applied / undone ─────────────────────────────
/*
 * coach_handover_change_applied(actor, change set, exception ids, result) — the server calls it right after the engine
 * saved the change set's move_class ops. In ONE transaction: the change set is marked applied, one class_handovers row
 * per class, and one audit row ('coach.handover_applied') listing every class and every preference-time override reason.
 * plan = {leave_type, break_id, original_coach_id, original_coach_key, handovers: [{session_key, class_date, start_time,
 *         time_slot, cover_coach_id, cover_coach_key, batch_type, level_number, warnings, preference_override_reason}]}
 * A class with a warning (outside the cover coach's Availability / Preferred timing, over a limit) needs a reason.
 */
create or replace function public.coach_handover_change_applied(p_actor uuid, p_id uuid, p_exception_ids text[], p_result jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_cs    public.change_sets%rowtype;
  v_plan  jsonb;
  v_type  text;
  v_break public.coach_breaks%rowtype;
  v_h     jsonb;
  v_res   jsonb;
  v_n     int := 0;
  v_over  jsonb := '[]'::jsonb;
  v_orig  uuid;
begin
  perform public.require_staff_actor(p_actor);
  select * into v_cs from public.change_sets where id = p_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', 'Change not found.');
  end if;
  if v_cs.kind <> 'coach_handover' then
    return jsonb_build_object('ok', false, 'error', 'conflict', 'status', 409, 'message', 'Not a coach handover.');
  end if;
  v_plan := coalesce(v_cs.plan, '{}'::jsonb);
  v_type := v_plan ->> 'leave_type';
  if v_type is null or v_type not in ('break', 'short_leave') then
    raise exception 'A handover is for a break or a short leave.' using errcode = '22023';
  end if;
  v_orig := nullif(v_plan ->> 'original_coach_id', '')::uuid;
  if v_type = 'break' then
    select * into v_break from public.coach_breaks where id = nullif(v_plan ->> 'break_id', '')::uuid;
    if not found or v_break.status <> 'active' then
      raise exception 'The break was cancelled or no longer exists. Open the break again.' using errcode = '22023';
    end if;
    if v_break.coach_id is distinct from v_orig then
      raise exception 'The break belongs to another coach.' using errcode = '22023';
    end if;
  end if;
  if jsonb_array_length(coalesce(v_plan -> 'handovers', '[]'::jsonb)) = 0 then
    raise exception 'The handover has no class.' using errcode = '22023';
  end if;
  for v_h in select * from jsonb_array_elements(v_plan -> 'handovers') loop
    if v_type = 'break' and ((v_h ->> 'class_date')::date < v_break.date_from or (v_h ->> 'class_date')::date > v_break.date_to) then
      raise exception 'A class on % is outside the break (% – %).', v_h ->> 'class_date', v_break.date_from, v_break.date_to using errcode = '22023';
    end if;
    if jsonb_array_length(coalesce(v_h -> 'warnings', '[]'::jsonb)) > 0
       and char_length(btrim(coalesce(v_h ->> 'preference_override_reason', ''))) < 3 then
      raise exception 'The class on % is outside the cover coach''s time: give the override reason.', v_h ->> 'class_date' using errcode = '22023';
    end if;
  end loop;

  v_res := public.change_set_applied(p_actor, p_id, p_exception_ids, p_result);
  if (v_res ->> 'ok')::boolean is not true then
    return v_res;
  end if;

  -- a class handed over earlier and handed on again: the earlier row is closed (one live handover per class)
  update public.class_handovers h set status = 'undone', undone_at = now()
  where h.status = 'active' and (h.session_key, h.class_date) in (
    select x ->> 'session_key', (x ->> 'class_date')::date from jsonb_array_elements(v_plan -> 'handovers') x);

  for v_h in select * from jsonb_array_elements(v_plan -> 'handovers') loop
    insert into public.class_handovers (change_set_id, break_id, leave_type, session_key, class_date, start_time, time_slot,
      original_coach_id, cover_coach_id, original_coach_key, cover_coach_key, is_cover_class, preference_override_reason,
      warnings, batch_type, level_number, created_by)
    values (p_id, case when v_type = 'break' then v_break.id end, v_type, v_h ->> 'session_key', (v_h ->> 'class_date')::date,
      nullif(v_h ->> 'start_time', '')::time, left(v_h ->> 'time_slot', 40),
      coalesce(nullif(v_h ->> 'original_coach_id', '')::uuid, v_orig), nullif(v_h ->> 'cover_coach_id', '')::uuid,
      upper(coalesce(v_h ->> 'original_coach_key', v_plan ->> 'original_coach_key')), upper(v_h ->> 'cover_coach_key'), true,
      left(nullif(btrim(coalesce(v_h ->> 'preference_override_reason', '')), ''), 500),
      coalesce(v_h -> 'warnings', '[]'::jsonb), left(v_h ->> 'batch_type', 20), nullif(v_h ->> 'level_number', '')::smallint, p_actor);
    v_n := v_n + 1;
    if nullif(btrim(coalesce(v_h ->> 'preference_override_reason', '')), '') is not null then
      v_over := v_over || jsonb_build_object('date', v_h ->> 'class_date', 'time', v_h ->> 'time_slot', 'cover_coach', v_h ->> 'cover_coach_key',
                                             'warnings', v_h -> 'warnings', 'reason', left(v_h ->> 'preference_override_reason', 500));
    end if;
  end loop;

  perform public.write_audit(p_actor, 'coach.handover_applied', 'profile', coalesce(v_orig::text, ''), jsonb_build_object(
    'module', 'people', 'page', 'Coaches · Break handover', 'change_set_id', p_id, 'leave_type', v_type,
    'break_id', case when v_type = 'break' then v_break.id end, 'original_coach', v_plan ->> 'original_coach_key',
    'classes', v_n, 'months', to_jsonb(v_cs.months),
    'assignments', (select jsonb_agg(jsonb_build_object('date', x ->> 'class_date', 'time', x ->> 'time_slot', 'cover_coach', x ->> 'cover_coach_key'))
                    from jsonb_array_elements(v_plan -> 'handovers') x),
    'preference_overrides', v_over));
  return v_res || jsonb_build_object('handovers', v_n);
end $$;
revoke execute on function public.coach_handover_change_applied(uuid, uuid, text[], jsonb) from public, anon, authenticated;
grant execute on function public.coach_handover_change_applied(uuid, uuid, text[], jsonb) to service_role;

/* May this handover be undone? Refused once a class of it took place or the cover coach recorded attendance for it. */
create or replace function public.coach_handover_undo_check(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_cs public.change_sets%rowtype; v_b jsonb;
begin
  select * into v_cs from public.change_sets where id = p_id;
  if not found or v_cs.kind <> 'coach_handover' then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', 'Coach handover not found.');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('date', h.class_date, 'time', h.time_slot, 'why',
           case when h.class_date < public.att_today() then 'already took place' else 'attendance already recorded' end)), '[]'::jsonb)
    into v_b
  from public.class_handovers h
  where h.change_set_id = p_id and h.status = 'active'
    and (h.class_date < public.att_today()
         or exists (select 1 from public.class_sessions cs join public.attendance_requests q on q.session_id = cs.id
                    where cs.session_key = h.session_key and cs.class_date = h.class_date and q.status not in ('rejected', 'withdrawn')));
  if jsonb_array_length(v_b) > 0 then
    return jsonb_build_object('ok', false, 'error', 'blocked', 'status', 409, 'blockers', v_b,
      'message', format('Can''t undo: %s class%s of this handover %s already taken place or ha%s attendance.', jsonb_array_length(v_b),
                        case when jsonb_array_length(v_b) = 1 then '' else 'es' end,
                        case when jsonb_array_length(v_b) = 1 then 'has' else 'have' end,
                        case when jsonb_array_length(v_b) = 1 then 's' else 've' end)
                 || ' Hand those classes back one by one instead.');
  end if;
  return jsonb_build_object('ok', true);
end $$;
revoke execute on function public.coach_handover_undo_check(uuid) from public, anon, authenticated;
grant execute on function public.coach_handover_undo_check(uuid) to service_role;

create or replace function public.coach_handover_change_undone(p_actor uuid, p_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_cs public.change_sets%rowtype; v_chk jsonb; v_res jsonb; v_n int;
begin
  perform public.require_staff_actor(p_actor);
  select * into v_cs from public.change_sets where id = p_id for update;
  if not found or v_cs.kind <> 'coach_handover' then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', 'Coach handover not found.');
  end if;
  v_chk := public.coach_handover_undo_check(p_id);
  if (v_chk ->> 'ok')::boolean is not true then
    return v_chk;
  end if;
  v_res := public.change_set_undone(p_actor, p_id, p_reason);
  if (v_res ->> 'ok')::boolean is not true then
    return v_res;
  end if;
  update public.class_handovers set status = 'undone', undone_at = now() where change_set_id = p_id and status = 'active';
  get diagnostics v_n = row_count;
  perform public.write_audit(p_actor, 'coach.handover_undone', 'profile', coalesce(v_cs.plan ->> 'original_coach_id', ''), jsonb_build_object(
    'module', 'people', 'page', 'Coaches · Break handover', 'change_set_id', p_id, 'leave_type', v_cs.plan ->> 'leave_type',
    'original_coach', v_cs.plan ->> 'original_coach_key', 'classes', v_n, 'reason', left(coalesce(p_reason, ''), 500)));
  return v_res || jsonb_build_object('handovers_undone', v_n);
end $$;
revoke execute on function public.coach_handover_change_undone(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.coach_handover_change_undone(uuid, uuid, text) to service_role;

-- ───────────────────────────── 5. Coach attendance sync (replaced; see the header) ─────────────────────────────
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
  v_ho       record;
  v_absent   int := 0;
  v_base     int := 0;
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
           -- BREAK_HANDOVER Part 6.2: this class was handed to this coach (a cover class): EXTRA, never in Absolute Attendance
           exists (select 1 from public.class_handovers h where h.status = 'active' and h.session_key = cs.session_key
                    and h.class_date = cs.class_date and h.cover_coach_id = cs.coach_id) as is_cover,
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
    v_origin := case when v_s.is_compensation or v_s.kind = 'extra' or v_s.is_cover then 'EXTRA' else 'REGULAR' end;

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
      -- BREAK_HANDOVER Part 6.1 (owner 2026-12-14): the class was handed over because this coach is on a break / a
      -- short leave → Absent (Break) / Absent (Leave), no attendance credit. Confirming the handover is the admin's
      -- decision; Undo of the handover brings the class back and the next sync follows it again.
      select h.leave_type, h.cover_coach_id, coalesce(nullif(btrim(p.full_name), ''), h.cover_coach_key) as cover_name
        into v_ho
      from public.class_handovers h left join public.profiles p on p.id = h.cover_coach_id
      where h.status = 'active' and h.original_coach_id = v_r.coach_id and h.class_date = v_r.class_date
        and (h.session_key = v_r.session_key or (v_r.schedule_session_id is not null
             and h.session_key = (select cs.session_key from public.class_sessions cs where cs.id = v_r.schedule_session_id)))
      order by h.created_at desc limit 1;
      if found and coalesce(v_present, 0) = 0 then
        v_sug := jsonb_build_object('status', 'ABSENT', 'source', 'SCHEDULE_SYNC', 'summary', jsonb_build_object(
          'present', 0, 'expected', cardinality(v_r.roster_student_ids), 'label', null,
          'leave', v_ho.leave_type, 'cover_coach_id', v_ho.cover_coach_id, 'cover_coach', v_ho.cover_name,
          'hint', case v_ho.leave_type when 'break' then 'Absent (Break)' else 'Absent (Leave)' end
                  || ' — handed over to ' || coalesce(v_ho.cover_name, 'another coach')));
        v_absent := v_absent + 1;
      else
        v_sug := app_private.coach_att_suggest(v_today, v_r.class_date, true, 'moved', false, v_present,
                                               cardinality(v_r.roster_student_ids), false, false);
      end if;
      if (v_r.status, v_r.status_source, v_r.student_attendance_summary)
         is distinct from (v_sug ->> 'status', v_sug ->> 'source', v_sug -> 'summary') then
        update public.coach_attendance_records r set
          status = v_sug ->> 'status', status_source = v_sug ->> 'source', student_attendance_summary = v_sug -> 'summary', updated_at = now()
        where r.id = v_r.id;
        v_orphaned := v_orphaned + 1;
      end if;
    end loop;
  end if;

  -- BREAK_HANDOVER Part 6.2: each coach's baseline for the month — their own regular classes at the first sync ON OR
  -- AFTER the month's 1st (academy date). A month published ahead (or opened ahead on Coach work) is NOT captured early,
  -- so classes added before the 1st still count. Written once, never changed afterwards.
  insert into public.coach_month_baselines (coach_id, month, baseline_classes, source)
  select r.coach_id, p_month, count(*)::int, case when v_past then 'first_capture_past' else 'first_capture' end
  from public.coach_attendance_records r
  where r.month = p_month and r.coach_id is not null and (p_coach is null or r.coach_id = p_coach)
    and r.class_origin = 'REGULAR' and r.status <> 'CANCELLED'
    and v_today >= to_date(p_month || '-01', 'YYYY-MM-DD')
  group by r.coach_id
  having count(*) > 0
  on conflict (coach_id, month) do nothing;
  get diagnostics v_base = row_count;

  return jsonb_build_object('ok', true, 'month', p_month, 'frozen', v_past, 'inserted', v_ins, 'updated', v_upd, 'moved', v_moved,
                            'no_longer_scheduled', v_orphaned, 'kept', v_skipped, 'absent_handed_over', v_absent, 'baselines', v_base);
end $$;
revoke execute on function public.coach_attendance_sync(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.coach_attendance_sync(uuid, text, uuid) to service_role;

-- ───────────────────────────── 6. Force delete / Clear all ─────────────────────────────
-- Same list as 20261231030000_coach_attendance.sql, with the three new tables first (a deleted coach's breaks, the
-- handovers they gave or took, and their baselines go with them; Clear all empties them).
create or replace function app_private.purge_tables()
returns table (tbl text, coach_where text) language sql immutable set search_path = '' as $$
  values
    ('public.class_handovers',             'original_coach_id = $2 or cover_coach_id = $2'),
    ('public.coach_breaks',                'coach_id = $2'),
    ('public.coach_month_baselines',       'coach_id = $2'),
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
