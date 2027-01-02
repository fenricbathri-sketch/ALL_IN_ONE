-- ─────────────────────────────────────────────────────────────────────────────
-- Absolute Weekly Schedule, step L4a (docs/features/17_absolute_weekly_schedule.md, section 17; docs/PLAN_L4_2027-01-02.md).
-- The fixed week can be changed: a proposal is taken over, classes and students are added, moved, switched off and on, deleted, and every
-- change can be undone. Only the server calls these functions; no page does yet (L4b), and no month follows the week yet (L4c).
-- No existing row or value changes. Safe to run more than once.
--   1. the tables: one check goes, one comes, change_sets knows the kind "weekly_plan"
--   2. looking: the week on one day, what does not fit, the fingerprint of a class
--   3. writing: the first day, how rows end, the operations, taking over, undoing
--   4. one transaction around all of them          5. the functions for the server, and who may call them
--
-- How rows are written (section 8 of the design): nothing is overwritten. A row ends, another one starts and names it (previous_id). A change
-- on the first day of a row empties it: its last day is the day before its first one.
-- ─────────────────────────────────────────────────────────────────────────────

-- ═══ 1. The tables ═══════════════════════════════════════════════════════════════════════════════════════════════════
-- It compared the numbers of the levels. An academy may put its levels in another order (curriculum_levels.sort_order), and the engine
-- gives the lowest and the highest one in that order.
alter table public.weekly_class_terms drop constraint if exists weekly_class_terms_level_check;
-- A class ends on the day it starts: two classes are compared by their minutes on one day.
alter table public.weekly_class_terms drop constraint if exists weekly_class_terms_same_day_check;
alter table public.weekly_class_terms add constraint weekly_class_terms_same_day_check check (extract(epoch from start_time) / 60 + minutes <= 1440);

alter table public.change_sets drop constraint if exists change_sets_kind_v8;
alter table public.change_sets drop constraint if exists change_sets_kind_v9;
alter table public.change_sets add constraint change_sets_kind_v9 check (kind in ('absence_reschedule', 'holiday', 'holiday_compensation',
  'tournament', 'grand_tournament', 'bulk', 'student_change', 'waiting_offer', 'golden_swap', 'event_repair', 'class_reschedule', 'reoptimise',
  'compensation_request', 'vacant_batch', 'coach_handover', 'weekly_plan'));

-- ═══ 2. Looking ══════════════════════════════════════════════════════════════════════════════════════════════════════
/* The students who have a break on this day, with one look at all breaks. The same rule as public.student_on_break, which looks at all of them
   again for every student. */
create or replace function app_private.students_on_break(p_day date)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select distinct b.student_id from public.student_breaks_all() b
  where b.status <> 'cancelled' and p_day >= b.start_date and p_day >= coalesce(b.applied_on, b.start_date)
    and (b.status <> 'resumed' or p_day <= coalesce(b.resumed_on - 1, b.end_date, p_day))
$$;

/* Does a row with this first and last day run on p_from or later? An emptied row (its last day before its first one) never does. */
create or replace function app_private.weekly_plan_runs(p_from date, p_first date, p_last date)
returns boolean language sql immutable set search_path = '' as $$
  select p_last is null or (p_last >= p_from and p_last >= p_first)
$$;

/* Every student's place on these days: one row for each place and day. Without the coach of a tournament: they are chosen for each Sunday, and the
   one the academy's Excel names is only a wish (weekly_maker.py). */
create or replace function app_private.weekly_plan_places(p_days date[])
returns table (day date, class_id uuid, kind text, batch_type text, weekday int, start_min int, end_min int, coach_id uuid,
               time_id uuid, student_id uuid, weeks int, level int)
language sql stable security definer set search_path = '' as $$
  select d.day, c.id, c.kind, c.batch_type, t.weekday::int, (extract(epoch from t.start_time) / 60)::int,
         (extract(epoch from t.start_time) / 60)::int + t.minutes, case when c.kind = 'regular' then t.coach_id end, w.id, w.student_id, w.weeks::int,
         case when not s.level_unresolved then s.level::int end
  from unnest(p_days) as d(day)
  join public.weekly_class_terms t on t.valid_from <= d.day and (t.valid_to is null or t.valid_to >= d.day)
  join public.weekly_classes c on c.id = t.class_id
  join public.weekly_times w on w.class_id = c.id and w.valid_from <= d.day and (w.valid_to is null or w.valid_to >= d.day)
  join public.students s on s.id = w.student_id
$$;

/* Everything in the week that breaks a rule the database keeps itself, on these days. `key` says what it is about, `part` in which week of the month
   (1, 2, 4, 8; 0 = in all), `amount` how much: a change is refused only for a problem that is new there or has become bigger. The other rules are
   asked in the engine's rule book (weekly_fit.py).
   A coach's classes side by side: the rule of scheduler/app/engine/coach_capacity.py (clash, limits_of). */
create or replace function app_private.weekly_plan_problems(p_days date[])
returns table (rule text, key text, part int, day date, amount int, class_id uuid, student_id uuid, coach_id uuid, value text, facts jsonb)
language sql stable security definer set search_path = '' as $$
  with place as materialized (select * from app_private.weekly_plan_places(p_days)),
  setting as materialized (select a.* from public.academy_settings a where a.id = 1),
  month_week(bit) as (values (1), (2), (4), (8)),
  -- a class in one week of the month, when somebody comes in that week
  run as materialized (
    select p.day, k.bit, p.class_id, p.kind, p.weekday, p.start_min, p.end_min, p.coach_id, count(*)::int as students,
           coalesce(p.kind = 'regular' and b.can_run_parallel and not b.one_on_one, false) as beside,
           case when p.kind = 'tournament' then s.tournament_max_size else b.max_size end::int as most,
           array_agg(distinct p.level order by p.level) filter (where p.level is not null) as levels
    from place p cross join setting s join month_week k on p.weeks & k.bit <> 0
    left join public.academy_batch_types b on b.code = p.batch_type
    group by p.day, k.bit, p.class_id, p.kind, p.weekday, p.start_min, p.end_min, p.coach_id, b.can_run_parallel, b.one_on_one, b.max_size, s.tournament_max_size
  ),
  limits as materialized (
    select x.coach_id, s.parallel_same_level_only as same_level,
           case when s.one_class_at_a_time or cs.parallel_mode = 'one_only' then 1
                when cs.parallel_mode = 'parallel' then coalesce(nullif(cs.max_parallel_classes, 0), s.max_parallel_classes)
                else s.max_parallel_classes end::int as classes,
           case when s.one_class_at_a_time or cs.parallel_mode = 'one_only' then null
                when cs.parallel_mode = 'parallel' then coalesce(nullif(cs.max_students_at_once, 0), s.max_students_at_once)
                else s.max_students_at_once end::int as students
    from (select distinct r.coach_id from run r where r.coach_id is not null) x
    cross join setting s left join public.coach_scheduling cs on cs.profile_id = x.coach_id
  ),
  -- two classes of one coach in the same minutes of the same week
  two as materialized (
    select a.day, a.bit, a.coach_id, a.weekday, a.class_id as a_id, b.class_id as b_id,
           case when l.classes <= 1 then 'overlap' when not a.beside or not b.beside then 'alone'
                when l.same_level and (a.levels is null or a.levels is distinct from b.levels) then 'level' end as why
    from run a join run b on b.day = a.day and b.bit = a.bit and b.coach_id = a.coach_id and b.weekday = a.weekday and a.class_id < b.class_id
                         and a.start_min < b.end_min and b.start_min < a.end_min
    join limits l on l.coach_id = a.coach_id
  ),
  -- how full it gets when one of them starts
  crowd as materialized (
    select a.day, a.bit, a.coach_id, a.weekday, a.weekday || ' ' || to_char(date '2000-01-01' + make_interval(mins => a.start_min), 'HH24:MI') as at,
           count(*)::int as classes, sum(b.students)::int as students, l.classes as most, l.students as most_students, array_agg(b.class_id order by b.class_id) as ids
    from run a join run b on b.day = a.day and b.bit = a.bit and b.coach_id = a.coach_id and b.weekday = a.weekday
                         and b.start_min <= a.start_min and a.start_min < b.end_min
    join limits l on l.coach_id = a.coach_id and l.classes > 1
    group by a.day, a.bit, a.coach_id, a.weekday, a.class_id, a.start_min, l.classes, l.students having count(*) > 1
  ),
  away as materialized (
    select d.day, b.student_id from unnest(p_days) as d(day)
    cross join lateral app_private.students_on_break(greatest(d.day, public.ist_today())) as b(student_id)
  )
  select 'CLASS_SIZE', r.class_id::text, r.bit, r.day, r.students, r.class_id, null::uuid, null::uuid, '', jsonb_build_object('students', r.students, 'most', r.most)
  from run r where r.students > r.most
  union all
  select 'STUDENT_TWO_AT_ONCE', concat_ws(':', a.student_id, least(a.class_id, b.class_id), greatest(a.class_id, b.class_id)), 0, a.day, 1,
         a.class_id, a.student_id, null::uuid, a.weekday::text, jsonb_build_object('weekday', a.weekday, 'same_class', a.class_id = b.class_id)
  from place a join place b on b.day = a.day and b.student_id = a.student_id and a.time_id < b.time_id
    and (b.class_id = a.class_id or (b.weekday = a.weekday and a.weeks & b.weeks <> 0 and a.start_min < b.end_min and b.start_min < a.end_min))
  union all
  select 'STUDENT_ONE_A_DAY', concat_ws(':', x.student_id, x.weekday), x.bit, x.day, x.n, null::uuid, x.student_id, null::uuid, x.weekday::text,
         jsonb_build_object('weekday', x.weekday, 'classes', x.n, 'most', s.max_classes_per_student_per_day)
  from (select p.day, p.student_id, p.weekday, k.bit, count(*)::int as n from place p join month_week k on p.weeks & k.bit <> 0
        group by p.day, p.student_id, p.weekday, k.bit) x cross join setting s
  where x.n > s.max_classes_per_student_per_day
  union all
  select 'STUDENT_MONTHLY_COUNT', x.student_id::text, 0, x.day, x.n, null::uuid, x.student_id, null::uuid, '', jsonb_build_object('classes', x.n, 'most', m.most)
  from (select p.day, p.student_id, count(*)::int as n from place p join month_week k on p.weeks & k.bit <> 0 group by p.day, p.student_id) x
  join public.students s on s.id = x.student_id
  cross join lateral (select app_private.monthly_count(s.monthly_classes, s.batch_type) as most) m
  where x.n > m.most
  union all
  select 'COACH_NO_OVERLAP', concat_ws(':', t.coach_id, t.a_id, t.b_id), t.bit, t.day, 1, t.a_id, null::uuid, t.coach_id, t.weekday::text,
         jsonb_build_object('weekday', t.weekday, 'why', t.why, 'classes', jsonb_build_array(t.a_id, t.b_id))
  from two t where t.why is not null
  union all
  select 'COACH_NO_OVERLAP', concat_ws(':', c.coach_id, c.at, 'classes'), c.bit, c.day, c.classes, null::uuid, null::uuid, c.coach_id, c.at,
         jsonb_build_object('weekday', c.weekday, 'why', 'classes', 'most', c.most, 'classes', to_jsonb(c.ids))
  from crowd c where c.classes > c.most
  union all
  select 'COACH_NO_OVERLAP', concat_ws(':', c.coach_id, c.at, 'students'), c.bit, c.day, c.students, null::uuid, null::uuid, c.coach_id, c.at,
         jsonb_build_object('weekday', c.weekday, 'why', 'students', 'most', c.most_students, 'classes', to_jsonb(c.ids))
  from crowd c where c.students > c.most_students
  union all
  -- the student stands in the key: nobody new comes into the class of a coach who stopped, and who is there is no new problem
  select 'COACH_ACTIVE', concat_ws(':', p.class_id, p.coach_id, p.student_id), 0, p.day, 1, p.class_id, null::uuid, p.coach_id, '', '{}'::jsonb
  from place p where p.coach_id is not null and not exists (
    select 1 from public.coach_profiles c join public.profiles a on a.id = c.user_id
    where c.user_id = p.coach_id and c.coach_status = 'active' and a.account_status = 'active')
  union all
  select 'STUDENT_ON_BREAK', concat_ws(':', p.student_id, p.class_id), 0, p.day, 1, p.class_id, p.student_id, null::uuid, '', '{}'::jsonb
  from place p join away a on a.day = p.day and a.student_id = p.student_id
  union all
  select 'STUDENT_ACTIVE_DATES', concat_ws(':', p.student_id, p.class_id), 0, p.day, 1, p.class_id, p.student_id, null::uuid, '', '{}'::jsonb
  from place p join public.students s on s.id = p.student_id where s.status <> 'current'
$$;

/* The times that are switched off on this day and still stand in the list (no day: also those whose OFF is still ahead). What was only planned after
   one of them and never began does not count as something that came after it. */
create or replace function app_private.weekly_plan_off(p_day date)
returns setof public.weekly_times language sql stable security definer set search_path = '' as $$
  select w.* from public.weekly_times w
  where w.ended_as = 'off' and (p_day is null or w.valid_to < p_day or w.valid_to < w.valid_from) and not exists (
    with recursive later as (
      select n.id, n.valid_from, n.valid_to, n.ended_as from public.weekly_times n where n.previous_id = w.id
      union
      select n.id, n.valid_from, n.valid_to, n.ended_as from public.weekly_times n join later l on n.previous_id = l.id)
    select 1 from later l where l.valid_to is null or l.valid_to >= l.valid_from or l.ended_as = 'off')
$$;

/* The first day without a switched-off time: the day after its last one. One that never ran goes on from what was before it. */
create or replace function app_private.weekly_plan_off_since(p_time uuid)
returns date language sql stable security definer set search_path = '' as $$
  with recursive back as (
    select w.previous_id, w.valid_from, w.valid_to, 1 as n from public.weekly_times w where w.id = p_time
    union all
    select w.previous_id, w.valid_from, w.valid_to, b.n + 1 from public.weekly_times w join back b on w.id = b.previous_id where b.valid_to < b.valid_from)
  select coalesce(min(b.valid_to + 1) filter (where b.valid_to >= b.valid_from), min(b.valid_from) filter (where b.n = 1)) from back b
$$;

/* The last day of a class whose end is planned already; nothing = it goes on. */
create or replace function app_private.weekly_plan_class_end(p_class uuid, p_from date)
returns date language sql stable security definer set search_path = '' as $$
  select case when bool_and(t.valid_to is not null) then max(t.valid_to) end from public.weekly_class_terms t
  where t.class_id = p_class and app_private.weekly_plan_runs(p_from, t.valid_from, t.valid_to)
$$;

/* The week on one day, for the page and the engine: the classes that have a student then, or one who is switched off (`off`). By ids, no name.
   The levels are those of the students, in the academy's order; a class without students keeps the ones it was made with. `until`: the last day, where
   an end is planned. */
create or replace function app_private.weekly_plan_week(p_day date, p_classes uuid[] default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  with level_order as (
    select l.level_number, coalesce(l.sort_order, l.level_number) as pos from public.curriculum_levels l where l.academy_id = public.default_academy()
  ), here as (
    select w.class_id, jsonb_agg(jsonb_build_object('time_id', w.id, 'student_id', w.student_id, 'weeks', w.weeks, 'until', w.valid_to, 'allowed', w.allowed) order by w.student_id, w.id) as students,
           (array_agg(s.level order by o.pos, s.level) filter (where not s.level_unresolved))[1] as level_from,
           (array_agg(s.level order by o.pos desc, s.level desc) filter (where not s.level_unresolved))[1] as level_to
    from public.weekly_times w join public.students s on s.id = w.student_id left join level_order o on o.level_number = s.level
    where w.valid_from <= p_day and (w.valid_to is null or w.valid_to >= p_day) and (p_classes is null or w.class_id = any (p_classes))
    group by w.class_id
  ), switched_off as (
    select o.class_id, jsonb_agg(jsonb_build_object('time_id', o.id, 'student_id', o.student_id, 'weeks', o.weeks, 'since', app_private.weekly_plan_off_since(o.id))
                                 order by o.student_id, o.id) as students
    from (select distinct on (w.class_id, w.student_id) w.* from app_private.weekly_plan_off(p_day) w where p_classes is null or w.class_id = any (p_classes)
          order by w.class_id, w.student_id, w.valid_to desc, w.created_at desc, w.id) o                          -- a student stands there once
    where not exists (select 1 from public.weekly_times n where n.class_id = o.class_id and n.student_id = o.student_id
                      and app_private.weekly_plan_runs(p_day, n.valid_from, n.valid_to))
    group by o.class_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'key', c.id, 'revision', c.revision, 'kind', c.kind, 'batch_type', c.batch_type, 'batch_id', c.batch_id,
      'weekday', t.weekday, 'start', to_char(t.start_time, 'HH24:MI'), 'minutes', t.minutes, 'coach_id', t.coach_id,
      'level_from', coalesce(h.level_from, t.level_from), 'level_to', coalesce(h.level_to, t.level_to), 'until', app_private.weekly_plan_class_end(c.id, p_day), 'allowed', t.allowed,
      'students', coalesce(h.students, '[]'::jsonb), 'off', coalesce(f.students, '[]'::jsonb))
    order by t.weekday, t.start_time, c.id), '[]'::jsonb)
  from public.weekly_class_terms t
  join public.weekly_classes c on c.id = t.class_id
  left join here h on h.class_id = c.id
  left join switched_off f on f.class_id = c.id
  where t.valid_from <= p_day and (t.valid_to is null or t.valid_to >= p_day) and (p_classes is null or c.id = any (p_classes))
    and (h.class_id is not null or f.class_id is not null)
$$;

/* A fingerprint of everything that is written about one class. The same again = nobody changed it since. */
create or replace function app_private.weekly_plan_mark(p_class uuid)
returns text language sql stable security definer set search_path = '' as $$
  select md5(coalesce((select string_agg(jsonb_build_array(t.id, t.weekday, t.start_time, t.minutes, t.coach_id, t.valid_from, t.valid_to)::text, ';' order by t.id)
                       from public.weekly_class_terms t where t.class_id = p_class), '') || '#' ||
             coalesce((select string_agg(jsonb_build_array(w.id, w.student_id, w.weeks, w.valid_from, w.valid_to, w.ended_as)::text, ';' order by w.id)
                       from public.weekly_times w where w.class_id = p_class), ''))
$$;

/* Every row a change from this day on can touch: {id: [what, class, last day, how it ended, student]}. Before and after compared = what was written. */
create or replace function app_private.weekly_plan_rows(p_from date)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(r.id, jsonb_build_array(r.what, r.class_id, r.valid_to, r.ended_as, r.student_id)), '{}'::jsonb) from (
    select t.id, 'term' as what, t.class_id, t.valid_to, null::text as ended_as, null::uuid as student_id from public.weekly_class_terms t
    where t.valid_to is null or t.valid_to >= p_from - 1
    union all
    select w.id, 'time', w.class_id, w.valid_to, w.ended_as, w.student_id from public.weekly_times w
    where w.valid_to is null or w.valid_to >= p_from - 1 or w.ended_as = 'off') r
$$;

create or replace function app_private.weekly_plan_written(p_before jsonb, p_after jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'created', coalesce((select jsonb_agg(jsonb_build_object('what', a.value ->> 0, 'id', a.key, 'class_id', a.value ->> 1, 'student_id', a.value ->> 4) order by a.key)
                         from jsonb_each(p_after) a where not p_before ? a.key), '[]'::jsonb),
    'changed', coalesce((select jsonb_agg(jsonb_build_object('what', b.value ->> 0, 'id', b.key, 'class_id', b.value ->> 1, 'student_id', b.value ->> 4,
                                                            'valid_to', b.value -> 2, 'ended_as', b.value -> 3) order by b.key)
                         from jsonb_each(p_before) b where p_after -> b.key is distinct from b.value), '[]'::jsonb))
$$;

/* "Tue 5:00 PM": for titles and the audit, never a name. */
create or replace function app_private.weekly_plan_when(p_weekday int, p_start time)
returns text language sql immutable set search_path = '' as $$
  select (array['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])[p_weekday + 1] || ' ' || to_char(date '2000-01-01' + p_start, 'FMHH12:MI AM')
$$;

-- ═══ 3. Writing ══════════════════════════════════════════════════════════════════════════════════════════════════════
/* May this date of a class no longer be changed? It has started, or attendance was given (by a coach or directly) or waits for approval (design,
   section 9). */
create or replace function app_private.class_date_frozen(p_session_key text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.class_sessions s where s.session_key = p_session_key and s.status = 'scheduled'
    and (s.class_date + s.start_time <= now() at time zone public.academy_tz()
      or exists (select 1 from public.attendance_requests r where r.session_key = s.session_key and r.status not in ('rejected', 'withdrawn'))
      or exists (select 1 from public.attendance_records r where r.session_key = s.session_key and r.status = 'active')))
$$;

/* From which day a change counts. While the week is only a plan: always the 1st of this month, a plan has no "from the 12th". In the real week:
   the chosen day, today at the earliest; tomorrow when a class of today has begun or has attendance. That is asked of the classes as they are
   (p_classes), as they come back (p_terms, for Undo) and as they will be (p_form: the weekday and the start that were chosen). */
create or replace function app_private.weekly_plan_first_day(p_from date, p_classes uuid[], p_form jsonb, p_terms uuid[])
returns date language plpgsql stable security definer set search_path = '' as $$
declare v_today date := public.ist_today(); v_day date := coalesce(p_from, v_today);
begin
  if (select s.mode from public.weekly_plan_state s where s.id = 1) = 'proposal' then return date_trunc('month', v_today::timestamp)::date; end if;
  if v_day < v_today then raise exception 'A change cannot begin in the past.' using errcode = '22023'; end if;
  if v_day > v_today + 366 then raise exception 'A change can begin within a year.' using errcode = '22023'; end if;
  if v_day > v_today then return v_day; end if;
  if exists (select 1 from public.class_sessions s join unnest(p_classes) as c(id) on s.session_key like 'wk:' || c.id || ':%'
             where s.class_date = v_today and app_private.class_date_frozen(s.session_key))
     or exists (
       select 1 from (
         select t.weekday::int, t.start_time from public.weekly_class_terms t                       -- no saved date yet: its weekly time says it
         where (t.id = any (p_terms) or (t.class_id = any (p_classes) and t.valid_from <= v_today and (t.valid_to is null or t.valid_to >= v_today)))
           and not exists (select 1 from public.class_sessions s where s.session_key = 'wk:' || t.class_id || ':' || to_char(v_today, 'YYYY-MM-DD'))
         union all
         select coalesce((p_form ->> 'weekday')::int, t.weekday), coalesce((p_form ->> 'start')::time, t.start_time)
         from (values (1)) as one(n) left join public.weekly_class_terms t on t.class_id = (p_form ->> 'class_id')::uuid
           and t.valid_from <= v_today and (t.valid_to is null or t.valid_to >= v_today)
         where p_form ?| array['weekday', 'start']) x(weekday, start_time)
       where x.weekday = extract(isodow from v_today)::int - 1 and v_today + x.start_time <= now() at time zone public.academy_tz()) then
    return v_today + 1;
  end if;
  return v_today;
end $$;

/* Ends these times. What was planned for the same time later, also in another class, ends with them before it begins; the answer names it (`dropped`). */
create or replace function app_private.weekly_plan_end_times(p_times uuid[], p_from date, p_as text)
returns void language sql security definer set search_path = '' as $$
  with recursive chain as (
    select w.id from public.weekly_times w where w.id = any (p_times) and app_private.weekly_plan_runs(p_from, w.valid_from, w.valid_to)
    union
    select n.id from public.weekly_times n join chain c on n.previous_id = c.id)
  update public.weekly_times w set valid_to = greatest(p_from, w.valid_from) - 1, ended_as = case when w.id = any (p_times) then p_as else 'deleted' end
  where w.id in (select c.id from chain c) and app_private.weekly_plan_runs(p_from, w.valid_from, w.valid_to)
$$;

/* Takes these times out of the list of what is switched off, and with one that never ran also the one it went on from: that one would stand in the
   list again. */
create or replace function app_private.weekly_plan_forget(p_times uuid[])
returns void language sql security definer set search_path = '' as $$
  with recursive back as (
    select w.id, w.previous_id, w.valid_to < w.valid_from as empty from public.weekly_times w where w.id = any (p_times)
    union
    select w.id, w.previous_id, w.valid_to < w.valid_from from public.weekly_times w join back b on w.id = b.previous_id where b.empty)
  update public.weekly_times w set ended_as = 'deleted' where w.ended_as = 'off' and w.id in (select b.id from back b)
$$;

create or replace function app_private.weekly_plan_end_terms(p_classes uuid[], p_from date)
returns void language sql security definer set search_path = '' as $$
  update public.weekly_class_terms t set valid_to = greatest(p_from, t.valid_from) - 1
  where t.class_id = any (p_classes) and app_private.weekly_plan_runs(p_from, t.valid_from, t.valid_to)
$$;

/* Stops a change with an answer for the person. weekly_plan_run takes back what was written and gives the answer. */
create or replace function app_private.weekly_plan_refuse(p_error text, p_message text, p_details jsonb default '{}'::jsonb)
returns void language plpgsql set search_path = '' as $$
begin
  raise exception '%', p_message using errcode = 'WP409',
    detail = jsonb_build_object('ok', false, 'error', p_error, 'status', 409, 'message', p_message, 'details', p_details)::text;
end $$;

/* The page is older than the week: nothing is saved, the person looks again. */
create or replace function app_private.weekly_plan_stale()
returns void language sql set search_path = '' as $$ select app_private.weekly_plan_refuse('stale', 'The week has changed. Look again.') $$;

/* How a new place begins: a student who starts in this month gets the dates that are left, somebody else the full number (plan, rule 6). */
create or replace function app_private.weekly_plan_begins(p_student uuid, p_day date)
returns text language sql stable security definer set search_path = '' as $$
  select case when coalesce(s.start_date, s.joining_date) >= date_trunc('month', p_day::timestamp)::date then 'joined' else 'added' end
  from public.students s where s.id = p_student
$$;

/* The term of a class on this day, or the next one. Nothing = the class is not in the week any more. */
create or replace function app_private.weekly_plan_term(p_class uuid, p_from date)
returns public.weekly_class_terms language plpgsql stable security definer set search_path = '' as $$
declare v_term public.weekly_class_terms%rowtype;
begin
  select t.* into v_term from public.weekly_class_terms t
  where t.class_id = p_class and app_private.weekly_plan_runs(p_from, t.valid_from, t.valid_to) order by t.valid_from, t.id limit 1;
  if not found then perform app_private.weekly_plan_stale(); end if;
  return v_term;
end $$;

/* A time that runs on this day or later. */
create or replace function app_private.weekly_plan_time(p_time uuid, p_from date)
returns public.weekly_times language plpgsql stable security definer set search_path = '' as $$
declare v_time public.weekly_times%rowtype;
begin
  select w.* into v_time from public.weekly_times w
  where w.id = p_time and app_private.weekly_plan_runs(p_from, w.valid_from, w.valid_to);
  if not found then perform app_private.weekly_plan_stale(); end if;
  return v_time;
end $$;

/* A new place of a student. p_old: the time it goes on from. An end that was planned for that one (an OFF, a break) stays; an end that came only from
   the old class does not. A place ends with its class. */
create or replace function app_private.weekly_plan_place(p_actor uuid, p_class uuid, p_student uuid, p_weeks int, p_first date, p_started text, p_old public.weekly_times, p_allow jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_last date; v_as text; v_end date;
begin
  perform app_private.weekly_plan_term(p_class, p_first);                                        -- the class is still there on that day
  v_end := app_private.weekly_plan_class_end(p_class, p_first);
  if p_started = 'replaced' and p_old.ended_as not in ('moved', 'weeks')
     and not (p_old.ended_as = 'deleted' and p_old.valid_to is not distinct from app_private.weekly_plan_class_end(p_old.class_id, p_old.valid_from)) then
    v_last := p_old.valid_to; v_as := p_old.ended_as;
  end if;
  if v_end < coalesce(v_last, 'infinity'::date) then v_last := v_end; v_as := 'deleted'; end if;
  insert into public.weekly_times (class_id, student_id, weeks, valid_from, valid_to, started_as, ended_as, previous_id, allowed, created_by)
  values (p_class, p_student, p_weeks, p_first, v_last, p_started, v_as, p_old.id, p_allow, p_actor);
end $$;

/* A tournament is on a Sunday and may have a length of its own. Every other class is as long as Settings say, or stays as long as it was (p_was):
   the rule book measures the hours of coaches, students and the academy with that length. */
create or replace function app_private.weekly_plan_form(p_kind text, p_weekday int, p_start time, p_minutes int, p_was int default null)
returns void language plpgsql stable security definer set search_path = '' as $$
declare v_usual int := (select a.class_minutes from public.academy_settings a where a.id = 1);
begin
  if p_kind = 'tournament' then
    if p_weekday <> 6 then raise exception 'A tournament is on a Sunday.' using errcode = '22023'; end if;
  elsif p_minutes <> v_usual and p_minutes is distinct from p_was then raise exception 'Every class takes % minutes, as set in Settings.', v_usual using errcode = '22023';
  end if;
  if extract(epoch from p_start) / 60 + coalesce(p_minutes, v_usual) > 1440 then raise exception 'A class ends on the day it starts.' using errcode = '22023'; end if;
end $$;

/* One operation. Gives { action, title, classes: the classes it made, changes: for the audit }. What does not fit is found afterwards. */
create or replace function app_private.weekly_plan_edit(p_actor uuid, p_input jsonb, p_from date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_op text := p_input ->> 'op'; v_in jsonb := p_input -> 'class'; v_allow jsonb := coalesce(p_input -> 'allow', '[]'::jsonb);
  v_class public.weekly_classes%rowtype; v_term public.weekly_class_terms%rowtype; v_new public.weekly_class_terms%rowtype; v_old public.weekly_class_terms%rowtype;
  v_time public.weekly_times%rowtype; v_ids uuid[]; v_s record; v_made jsonb := '[]'::jsonb; v_before text; v_after text; v_start text; v_weeks int;
begin
  case v_op
  when 'add' then
    if coalesce(jsonb_array_length(p_input -> 'students'), 0) = 0 then raise exception 'Choose at least one student.' using errcode = '22023'; end if;
    if v_in ->> 'class_id' is not null then
      v_term := app_private.weekly_plan_term((v_in ->> 'class_id')::uuid, p_from);
    else
      if v_in ->> 'kind' = 'tournament' then
        if v_in ->> 'coach_id' is not null then raise exception 'The coach of a tournament is chosen for each Sunday.' using errcode = '22023'; end if;
      elsif not exists (select 1 from public.academy_batch_types b where b.code = v_in ->> 'batch_type' and b.active) then
        raise exception 'Choose a batch type that is in use.' using errcode = '22023';
      elsif not exists (select 1 from public.profiles a where a.id = (v_in ->> 'coach_id')::uuid) then raise exception 'Choose a coach.' using errcode = '22023';
      end if;
      if v_in ->> 'batch_id' is not null and not exists (select 1 from scheduler.batches b where b.batch_id = v_in ->> 'batch_id') then
        raise exception 'This batch does not exist any more.' using errcode = '22023';
      end if;
      perform app_private.weekly_plan_form(v_in ->> 'kind', (v_in ->> 'weekday')::int, (v_in ->> 'start')::time, (v_in ->> 'minutes')::int);
      insert into public.weekly_classes (kind, batch_type, batch_id, source, created_by)
      values (coalesce(v_in ->> 'kind', 'regular'), case when v_in ->> 'kind' is distinct from 'tournament' then v_in ->> 'batch_type' end, v_in ->> 'batch_id', 'person', p_actor)
      returning * into v_class;
      v_made := jsonb_build_array(v_class.id);
      insert into public.weekly_class_terms (class_id, weekday, start_time, minutes, coach_id, level_from, level_to, valid_from, allowed, created_by)
      select v_class.id, (v_in ->> 'weekday')::int, (v_in ->> 'start')::time,
             coalesce((v_in ->> 'minutes')::int, (select a.class_minutes from public.academy_settings a where a.id = 1)), (v_in ->> 'coach_id')::uuid,
             (array_agg(s.level order by coalesce(l.sort_order, s.level), s.level))[1], (array_agg(s.level order by coalesce(l.sort_order, s.level) desc, s.level desc))[1],
             p_from, v_allow, p_actor
      from public.students s left join public.curriculum_levels l on l.level_number = s.level and l.academy_id = public.default_academy()
      where not s.level_unresolved and s.id in (select (x ->> 'student_id')::uuid from jsonb_array_elements(p_input -> 'students') x)
      returning * into v_term;
      v_allow := '[]'::jsonb;                                -- it is about the class: the students' rows need not say it again
    end if;
    v_after := app_private.weekly_plan_when(v_term.weekday, v_term.start_time);
    for v_s in select (x.s ->> 'student_id')::uuid as student_id, coalesce((x.s ->> 'weeks')::int, 15) as weeks, (x.s ->> 'replaces')::uuid as replaces, x.nr
               from jsonb_array_elements(p_input -> 'students') with ordinality as x(s, nr) loop
      if v_s.replaces is not null then
        v_time := app_private.weekly_plan_time(v_s.replaces, p_from);
        if v_time.student_id <> v_s.student_id then raise exception 'That time belongs to another student.' using errcode = '22023'; end if;
        if v_time.class_id = v_term.class_id and v_time.weeks = v_s.weeks then raise exception 'Nothing changes.' using errcode = '22023'; end if;
        v_old := app_private.weekly_plan_term(v_time.class_id, p_from);
        v_before := coalesce(v_before, app_private.weekly_plan_when(v_old.weekday, v_old.start_time));
        perform app_private.weekly_plan_end_times(array[v_time.id], p_from, 'moved');
        v_start := 'replaced';
      else
        -- switched off in this class before: it goes on from there
        select w.* into v_time from app_private.weekly_plan_off(p_from) w where w.class_id = v_term.class_id and w.student_id = v_s.student_id
        order by w.valid_to desc, w.created_at desc, w.id limit 1;
        v_start := case when v_time.id is not null then 'on_again' else app_private.weekly_plan_begins(v_s.student_id, p_from) end;
        if v_start is null then perform app_private.weekly_plan_stale(); end if;       -- the student is gone
      end if;
      perform app_private.weekly_plan_place(p_actor, v_term.class_id, v_s.student_id, v_s.weeks,
        greatest(p_from, v_term.valid_from, case when v_s.replaces is not null then v_time.valid_from end), v_start, v_time,
        (select coalesce(jsonb_agg(a), '[]'::jsonb) from jsonb_array_elements(v_allow) a
         where coalesce(a ->> 'student_id', case when v_s.nr = 1 then v_s.student_id::text end) = v_s.student_id::text));
      v_time := null;
    end loop;
    return jsonb_build_object('action', case when v_before is not null then 'student_moved' when v_made <> '[]'::jsonb then 'class_added' else 'student_added' end,
      'title', concat_ws(' → ', v_before, v_after), 'classes', v_made,
      'changes', case when v_before is not null then jsonb_build_object('time', jsonb_build_object('from', v_before, 'to', v_after)) end);

  when 'weeks' then
    v_time := app_private.weekly_plan_time((p_input ->> 'time_id')::uuid, p_from);
    v_term := app_private.weekly_plan_term(v_time.class_id, p_from);
    v_weeks := (p_input ->> 'weeks')::int;
    if v_weeks is null or v_weeks = v_time.weeks then raise exception 'Nothing changes.' using errcode = '22023'; end if;
    perform app_private.weekly_plan_end_times(array[v_time.id], p_from, 'weeks');
    perform app_private.weekly_plan_place(p_actor, v_time.class_id, v_time.student_id, v_weeks, greatest(p_from, v_time.valid_from), 'replaced', v_time, v_time.allowed || v_allow);
    return jsonb_build_object('action', 'weeks_changed', 'title', app_private.weekly_plan_when(v_term.weekday, v_term.start_time));

  when 'on' then
    select w.* into v_time from app_private.weekly_plan_off(null) w where w.id = (p_input ->> 'time_id')::uuid;
    if not found then perform app_private.weekly_plan_stale(); end if;
    v_term := app_private.weekly_plan_term(v_time.class_id, p_from);
    perform app_private.weekly_plan_place(p_actor, v_time.class_id, v_time.student_id, v_time.weeks,
      greatest(p_from, v_term.valid_from, app_private.weekly_plan_off_since(v_time.id)), 'on_again', v_time, v_time.allowed || v_allow);
    return jsonb_build_object('action', 'switched_on', 'title', app_private.weekly_plan_when(v_term.weekday, v_term.start_time));

  when 'off', 'delete' then
    v_ids := array(select distinct x::uuid from jsonb_array_elements_text(p_input -> 'time_ids') x);
    if cardinality(v_ids) = 0 then raise exception 'Choose at least one time.' using errcode = '22023'; end if;
    for v_s in select i.id, exists (select 1 from app_private.weekly_plan_off(p_from) o where o.id = i.id) as is_off from unnest(v_ids) as i(id) loop
      if v_op = 'delete' and v_s.is_off then select w.* into v_time from public.weekly_times w where w.id = v_s.id;      -- it only leaves the list; no date changes
      else v_time := app_private.weekly_plan_time(v_s.id, p_from);
      end if;
    end loop;
    perform app_private.weekly_plan_end_times(v_ids, p_from, case v_op when 'off' then 'off' else 'deleted' end);
    if v_op = 'delete' then perform app_private.weekly_plan_forget(v_ids); end if;
    v_term := app_private.weekly_plan_term(v_time.class_id, p_from);
    return jsonb_build_object('action', case v_op when 'off' then 'switched_off' else 'time_deleted' end,
      'title', app_private.weekly_plan_when(v_term.weekday, v_term.start_time) || case when cardinality(v_ids) > 1 then format(' and %s more', cardinality(v_ids) - 1) else '' end);

  when 'class' then
    v_term := app_private.weekly_plan_term((p_input ->> 'class_id')::uuid, p_from);
    select c.* into v_class from public.weekly_classes c where c.id = v_term.class_id;
    v_new := v_term;
    if p_input ? 'coach_id' then
      if v_class.kind = 'tournament' then raise exception 'The coach of a tournament is chosen for each Sunday.' using errcode = '22023'; end if;
      if not exists (select 1 from public.profiles a where a.id = (p_input ->> 'coach_id')::uuid) then raise exception 'Choose a coach.' using errcode = '22023'; end if;
      v_new.coach_id := (p_input ->> 'coach_id')::uuid;
    end if;
    v_new.weekday := coalesce((p_input ->> 'weekday')::int, v_term.weekday);
    v_new.start_time := coalesce((p_input ->> 'start')::time, v_term.start_time);
    v_new.minutes := coalesce((p_input ->> 'minutes')::int, v_term.minutes);
    if v_new is not distinct from v_term then raise exception 'Nothing changes.' using errcode = '22023'; end if;
    perform app_private.weekly_plan_form(v_class.kind, v_new.weekday, v_new.start_time, v_new.minutes, v_term.minutes);
    v_new.valid_to := app_private.weekly_plan_class_end(v_term.class_id, p_from);                       -- an end that is planned stays
    perform app_private.weekly_plan_end_terms(array[v_term.class_id], p_from);
    insert into public.weekly_class_terms (class_id, weekday, start_time, minutes, coach_id, level_from, level_to, valid_from, valid_to, allowed, created_by)
    values (v_term.class_id, v_new.weekday, v_new.start_time, v_new.minutes, v_new.coach_id, v_term.level_from, v_term.level_to,
            greatest(p_from, v_term.valid_from), v_new.valid_to, v_term.allowed || v_allow, p_actor);
    v_before := app_private.weekly_plan_when(v_term.weekday, v_term.start_time); v_after := app_private.weekly_plan_when(v_new.weekday, v_new.start_time);
    return jsonb_build_object('action', case when v_before <> v_after then 'class_moved' when v_new.coach_id is distinct from v_term.coach_id then 'coach_changed' else 'length_changed' end,
      'title', case when v_before <> v_after then v_before || ' → ' || v_after else v_after end,
      'changes', jsonb_strip_nulls(jsonb_build_object(
        'time', case when v_before <> v_after then jsonb_build_object('from', v_before, 'to', v_after) end,
        'minutes', case when v_new.minutes <> v_term.minutes then jsonb_build_object('from', v_term.minutes, 'to', v_new.minutes) end,
        'coach', case when v_new.coach_id is distinct from v_term.coach_id then jsonb_build_object('changed', true) end)));

  when 'delete_class' then
    v_term := app_private.weekly_plan_term((p_input ->> 'class_id')::uuid, p_from);
    perform app_private.weekly_plan_end_times(array(select w.id from public.weekly_times w where w.class_id = v_term.class_id), p_from, 'deleted');
    perform app_private.weekly_plan_end_terms(array[v_term.class_id], p_from);
    return jsonb_build_object('action', 'class_deleted', 'title', app_private.weekly_plan_when(v_term.weekday, v_term.start_time));

  else raise exception 'Unknown change.' using errcode = '22023';
  end case;
end $$;

/* A proposal becomes the week. What was in the week ends. */
create or replace function app_private.weekly_plan_take(p_actor uuid, p_input jsonb, p_from date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_p public.weekly_proposals%rowtype; v_c jsonb; v_id uuid; v_made jsonb := '[]'::jsonb; v_students int;
begin
  if (select s.mode from public.weekly_plan_state s where s.id = 1) <> 'proposal' then
    perform app_private.weekly_plan_refuse('week_is_on', 'The week is already in use. Change it class by class.');
  end if;
  select p.* into v_p from public.weekly_proposals p where p.id = (p_input ->> 'proposal')::uuid and p.state = 'ok' for update;
  if not found or v_p.input_hash <> public.weekly_plan_input_hash((p_input ->> 'program')::int) then
    perform app_private.weekly_plan_refuse('proposal_old', 'The proposal no longer fits the data of the app. Search again.');
  end if;
  if coalesce(jsonb_array_length(v_p.plan -> 'classes'), 0) = 0 then raise exception 'The proposal has no class.' using errcode = '22023'; end if;
  if jsonb_array_length(app_private.weekly_plan_week(p_from)) > 0
     and (p_input ->> 'replace')::int is distinct from (select s.revision from public.weekly_plan_state s where s.id = 1) then
    perform app_private.weekly_plan_refuse('week_exists', 'There is a fixed week already. Look at it again before you replace it.');
  end if;
  perform app_private.weekly_plan_end_times(array(select w.id from public.weekly_times w), p_from, 'deleted');
  perform app_private.weekly_plan_end_terms(array(select c.id from public.weekly_classes c), p_from);
  for v_c in select c from jsonb_array_elements(v_p.plan -> 'classes') c loop
    insert into public.weekly_classes (kind, batch_type, batch_id, source, created_by)
    values (v_c ->> 'kind', v_c ->> 'batch_type', v_c ->> 'batch_id', 'proposal', p_actor) returning id into v_id;
    v_made := v_made || to_jsonb(v_id);
    insert into public.weekly_class_terms (class_id, weekday, start_time, minutes, coach_id, level_from, level_to, valid_from, created_by)
    values (v_id, (v_c ->> 'weekday')::int, (v_c ->> 'start')::time, (v_c ->> 'minutes')::int, (v_c ->> 'coach_id')::uuid,
            (v_c ->> 'level_from')::int, (v_c ->> 'level_to')::int, p_from, p_actor);
    insert into public.weekly_times (class_id, student_id, weeks, valid_from, started_as, created_by)
    select v_id, (x ->> 'student_id')::uuid, (x ->> 'weeks')::int, p_from, app_private.weekly_plan_begins((x ->> 'student_id')::uuid, p_from), p_actor
    from jsonb_array_elements(v_c -> 'students') x;
  end loop;
  update public.weekly_proposals set accepted_at = now() where id = v_p.id;
  select count(distinct x ->> 'student_id')::int into v_students from jsonb_array_elements(v_p.plan -> 'classes') c, jsonb_array_elements(c -> 'students') x;
  return jsonb_build_object('action', 'proposal_taken_over', 'classes', v_made, 'title',
    case when jsonb_array_length(v_made) = 1 then '1 class' else jsonb_array_length(v_made) || ' classes' end || ', ' || case when v_students = 1 then '1 student' else v_students || ' students' end);
end $$;

/* Takes a change back. As long as nothing of it has run (the week is only a plan, or the change is still ahead), its rows are put back exactly:
   then the change before it can be undone too. Otherwise what it made ends, and what it had ended starts again from p_from as new rows. */
create or replace function app_private.weekly_plan_back(p_actor uuid, p_set public.change_sets, p_from date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_r jsonb := p_set.result; v_made uuid[]; v_was jsonb := p_set.result -> 'changed'; v_keys text[] := array(select jsonb_object_keys(p_set.result -> 'marks'));
begin
  if exists (select 1 from jsonb_each_text(v_r -> 'marks') m where app_private.weekly_plan_mark(m.key::uuid) <> m.value) then
    perform app_private.weekly_plan_refuse('changed_since', 'One of these classes was changed after this.' || case when exists (
        select 1 from public.change_sets c where c.kind = 'weekly_plan' and c.status = 'applied' and c.applied_at > p_set.applied_at and c.result -> 'marks' ?| v_keys)
      then ' Undo the newer change first.' else ' It can no longer be undone.' end);
  end if;
  v_made := array(select (x ->> 'id')::uuid from jsonb_array_elements(v_r -> 'created') x);
  update public.weekly_proposals set accepted_at = null where id = (v_r ->> 'proposal')::uuid;

  if p_from <= (v_r ->> 'first_day')::date or (select s.mode from public.weekly_plan_state s where s.id = 1) = 'proposal' then
    delete from public.weekly_times where id = any (v_made);
    delete from public.weekly_class_terms where id = any (v_made);
    delete from public.weekly_classes where id in (select x::uuid from jsonb_array_elements_text(v_r -> 'classes') x);
    update public.weekly_class_terms t set valid_to = x.valid_to from jsonb_to_recordset(v_was) as x(id uuid, valid_to date) where t.id = x.id;
    update public.weekly_times w set valid_to = x.valid_to, ended_as = x.ended_as from jsonb_to_recordset(v_was) as x(id uuid, valid_to date, ended_as text) where w.id = x.id;
    return '{}'::jsonb;
  end if;

  update public.weekly_class_terms t set valid_to = greatest(p_from, t.valid_from) - 1
  where t.id = any (v_made) and (t.valid_to is null or t.valid_to >= p_from);
  update public.weekly_times w set valid_to = greatest(p_from, w.valid_from) - 1, ended_as = case when w.started_as = 'on_again' then 'off' when w.previous_id is null then 'deleted' else 'moved' end
  where w.id = any (v_made) and (w.valid_to is null or w.valid_to >= p_from);
  insert into public.weekly_class_terms (class_id, weekday, start_time, minutes, coach_id, level_from, level_to, allowed, valid_from, valid_to, created_by)
  select t.class_id, t.weekday, t.start_time, t.minutes, t.coach_id, t.level_from, t.level_to, t.allowed, greatest(p_from, t.valid_from), x.valid_to, p_actor
  from jsonb_to_recordset(v_was) as x(id uuid, valid_to date) join public.weekly_class_terms t on t.id = x.id
  where x.valid_to is null or x.valid_to >= p_from;
  -- a switched-off time that was deleted from the list: it is switched off again, no date changes
  update public.weekly_times w set ended_as = x.ended_as from jsonb_to_recordset(v_was) as x(id uuid, valid_to date, ended_as text)
  where w.id = x.id and w.valid_to = x.valid_to and x.valid_to < p_from;
  with back as materialized (
    select w.*, x.valid_to as last_day, x.ended_as as end_word, gen_random_uuid() as new_id
    from jsonb_to_recordset(v_was) as x(id uuid, valid_to date, ended_as text) join public.weekly_times w on w.id = x.id
    where x.valid_to is null or x.valid_to >= p_from)
  insert into public.weekly_times (id, class_id, student_id, weeks, valid_from, valid_to, ended_as, started_as, previous_id, allowed, created_by)
  select b.new_id, b.class_id, b.student_id, b.weeks, greatest(p_from, b.valid_from), b.last_day, b.end_word,
         case when b2.new_id is not null or made.id is not null then 'replaced' else 'on_again' end, coalesce(b2.new_id, made.id, b.id), b.allowed, p_actor
  from back b left join back b2 on b2.id = b.previous_id
  left join lateral (select n.id from public.weekly_times n where n.previous_id = b.id and n.id = any (v_made) order by n.id limit 1) made on true;
  return '{}'::jsonb;
end $$;

-- ═══ 4. One transaction around all of them ═══════════════════════════════════════════════════════════════════════════
/* p_save = false: everything is done and taken back, so the preview says exactly what saving would do. Beside it, for the engine's rule book: `weeks`,
   the week after the change and the changed classes before it, on every day on which the week is another one.
   `checked` is for the server alone: it asks for a preview, then the engine's rule book, then it saves with the `revision` of that preview. Has
   anything in the week changed in between ("moved_on"), it does the three steps again. Two people are kept apart by the revision of each class.
   Everybody waits for the one before: students, then coaches, then the week, always in this order. The functions of a later step that change a
   student or a coach first (L4d3) hold those rows already when they come here. */
create or replace function app_private.weekly_plan_run(p_actor uuid, p_input jsonb, p_save boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_op text := p_input ->> 'op'; v_set public.change_sets%rowtype; v_times uuid[]; v_students uuid[]; v_classes uuid[]; v_from date; v_days date[];
  v_before jsonb; v_rows jsonb; v_week jsonb; v_done jsonb; v_made jsonb; v_written jsonb; v_all jsonb; v_touched uuid[]; v_ended uuid[]; v_problems jsonb; v_answer jsonb; v_result jsonb; v_id uuid; v_label text; v_text text;
  c_none constant jsonb := '[]'::jsonb;
begin
  perform public.require_staff_actor(p_actor);
  if v_op = 'undo' then
    select * into v_set from public.change_sets where id = (p_input ->> 'id')::uuid and kind = 'weekly_plan' for update;
    if not found then return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', 'Change not found.'); end if;
    if v_set.status <> 'applied' then
      return jsonb_build_object('ok', false, 'error', 'conflict', 'status', 409, 'message', format('This change is %s, so there is nothing to undo.', v_set.status));
    end if;
  end if;

  v_times := array(select x::uuid from (
      select p_input ->> 'time_id' as x
      union select jsonb_array_elements_text(coalesce(p_input -> 'time_ids', c_none))
      union select s ->> 'replaces' from jsonb_array_elements(coalesce(p_input -> 'students', c_none)) s
      union select c ->> 'id' from jsonb_array_elements(coalesce(v_set.result -> 'changed', c_none)) c) q where x is not null);
  v_students := array(
      select w.student_id from public.weekly_times w where w.id = any (v_times)
      union select (s ->> 'student_id')::uuid from jsonb_array_elements(coalesce(p_input -> 'students', c_none)) s
      union select (s ->> 'student_id')::uuid from public.weekly_proposals p, jsonb_array_elements(p.plan -> 'classes') c, jsonb_array_elements(c -> 'students') s
            where p.id = (p_input ->> 'proposal')::uuid);
  perform 1 from public.students s where s.id = any (v_students) order by s.id for key share;
  perform 1 from public.profiles a where a.id in (
      select (p_input ->> 'coach_id')::uuid union select (p_input #>> '{class,coach_id}')::uuid
      union select t.coach_id from public.weekly_class_terms t where t.id in (select (c ->> 'id')::uuid from jsonb_array_elements(coalesce(v_set.result -> 'changed', c_none)) c)
      union select (c ->> 'coach_id')::uuid from public.weekly_proposals p, jsonb_array_elements(p.plan -> 'classes') c where p.id = (p_input ->> 'proposal')::uuid)
    order by a.id for key share;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('clevermate.weekly_plan'));

  v_classes := array(
      select w.class_id from public.weekly_times w where w.id = any (v_times)
      union select (p_input ->> 'class_id')::uuid union select (p_input #>> '{class,class_id}')::uuid
      union select m::uuid from jsonb_object_keys(coalesce(v_set.result -> 'marks', '{}'::jsonb)) m);
  v_from := app_private.weekly_plan_first_day((p_input ->> 'from')::date, v_classes, coalesce(p_input -> 'class', p_input),
    array(select (c ->> 'id')::uuid from jsonb_array_elements(coalesce(v_set.result -> 'changed', c_none)) c));
  -- nothing is different before: an Undo of a change that is still ahead, a class or a time that begins later, ON before the OFF has come
  v_from := greatest(v_from, (v_set.result ->> 'first_day')::date,
    (select min(t.valid_from) from public.weekly_class_terms t where t.class_id = coalesce(p_input #>> '{class,class_id}', p_input ->> 'class_id')::uuid
       and app_private.weekly_plan_runs(v_from, t.valid_from, t.valid_to)),
    case when v_op in ('weeks', 'off', 'delete') then (select min(w.valid_from) from public.weekly_times w where w.id = any (v_times)
       and app_private.weekly_plan_runs(v_from, w.valid_from, w.valid_to)) end,
    case when v_op = 'on' then app_private.weekly_plan_off_since((p_input ->> 'time_id')::uuid) end);
  -- the days on which the week is another one: its first day, and every day from then on when a row starts or has ended
  v_days := array(select v_from union select d from (
      select unnest(array[t.valid_from, t.valid_to + 1]) from public.weekly_class_terms t where t.valid_to is null or t.valid_to >= t.valid_from
      union select unnest(array[w.valid_from, w.valid_to + 1]) from public.weekly_times w where w.valid_to is null or w.valid_to >= w.valid_from
      union select x.valid_to + 1 from jsonb_to_recordset(coalesce(v_set.result -> 'changed', c_none)) as x(valid_to date)
      union select w.valid_from from public.weekly_times w where w.id = any (v_times)) q(d) where d > v_from order by 1);
  select coalesce(jsonb_agg(jsonb_build_object('rule', p.rule, 'key', p.key, 'part', p.part, 'day', p.day, 'amount', p.amount)), c_none) into v_before from app_private.weekly_plan_problems(v_days) p;
  v_rows := app_private.weekly_plan_rows(v_from);
  v_week := app_private.weekly_plan_week(v_from);

  begin
    if p_save and (p_input ->> 'checked')::int <> (select s.revision from public.weekly_plan_state s where s.id = 1) then
      perform app_private.weekly_plan_refuse('moved_on', 'The week has changed. Try again.');
    end if;
    v_done := case v_op when 'take_over' then app_private.weekly_plan_take(p_actor, p_input, v_from)
                        when 'undo' then app_private.weekly_plan_back(p_actor, v_set, v_from)
                        else app_private.weekly_plan_edit(p_actor, p_input, v_from) end;
    v_made := coalesce(v_done -> 'classes', c_none);                               -- never null: a null here would skip the check below
    v_written := app_private.weekly_plan_written(v_rows, app_private.weekly_plan_rows(v_from));
    v_all := (v_written -> 'created') || (v_written -> 'changed');
    v_touched := array(select distinct (x ->> 'class_id')::uuid from jsonb_array_elements(v_all) x);

    if v_op not in ('take_over', 'undo') and exists (
        select 1 from public.weekly_classes c where c.id = any (v_touched) and not v_made @> to_jsonb(c.id)
          and c.revision is distinct from (p_input #>> array['seen', c.id::text])::int) then
      perform app_private.weekly_plan_stale();
    end if;

    if v_op in ('off', 'delete', 'delete_class') then v_problems := c_none;           -- who goes is in nobody's way: taking out is never refused
    else
      select coalesce(jsonb_agg(jsonb_build_object('rule', n.rule, 'override', n.override, 'class_id', n.class_id, 'student_id', n.student_id, 'coach_id', n.coach_id,
               'value', n.value, 'amount', n.amount, 'day', n.day, 'facts', n.facts,
               'allowed', n.override = 'with_reason' and exists (
                  select 1 from jsonb_to_recordset(coalesce(p_input -> 'allow', c_none)) as a(rule text, student_id uuid, value text, amount int, reason text)
                  where a.rule = n.rule and a.student_id is not distinct from n.student_id and coalesce(a.value, '') = n.value and a.amount >= n.amount and btrim(a.reason) <> ''))
               order by n.override, n.rule, n.key), c_none) into v_problems
      from (select distinct on (p.rule, p.key) p.*, case when p.rule in ('CLASS_SIZE', 'STUDENT_ONE_A_DAY') then 'with_reason' else 'never' end as override
            from app_private.weekly_plan_problems(v_days) p
            where not exists (select 1 from jsonb_to_recordset(v_before) as o(rule text, key text, part int, day date, amount int)
                              where o.rule = p.rule and o.key = p.key and o.part = p.part and o.day = p.day and o.amount >= p.amount)
              and not exists (select 1 from jsonb_to_recordset(coalesce(v_set.result -> 'known', c_none)) as k(rule text, key text, part int, amount int)
                              where k.rule = p.rule and k.key = p.key and k.part = p.part and k.amount >= p.amount)                -- Undo: it was there before the change
            order by p.rule, p.key, p.amount desc, p.day) n;                                -- how big it gets, and the first day on which it is that big
    end if;

    v_answer := jsonb_build_object('ok', true, 'saved', false, 'first_day', v_from, 'problems', v_problems);
    if v_op not in ('take_over', 'undo') then
      -- what was planned for a later day and ends with this change, so the person can be told
      v_ended := array(select (x ->> 'id')::uuid from jsonb_array_elements(v_written -> 'changed') x);
      v_answer := v_answer || jsonb_build_object('dropped', (
        select coalesce(jsonb_agg(jsonb_build_object('class_id', d.class_id, 'student_id', d.student_id, 'from', d.valid_from) order by d.valid_from, d.class_id, d.student_id), c_none)
        from (select t.class_id, null::uuid as student_id, t.valid_from from public.weekly_class_terms t where t.id = any (v_ended) and t.valid_from > v_from
              union all select w.class_id, w.student_id, w.valid_from from public.weekly_times w where w.id = any (v_ended) and w.valid_from > v_from) d));
    end if;
    if v_op <> 'take_over' then
      v_answer := v_answer || jsonb_build_object(
        'before', (select coalesce(jsonb_agg(c), c_none) from jsonb_array_elements(v_week) c where (c ->> 'key')::uuid = any (v_touched)),
        'after', app_private.weekly_plan_week(v_from, v_touched));
    end if;
    if not p_save then
      v_answer := v_answer || jsonb_build_object('touched', to_jsonb(v_touched), 'revision', (select s.revision from public.weekly_plan_state s where s.id = 1),
        'weeks', (select jsonb_agg(jsonb_build_object('day', d, 'week', app_private.weekly_plan_week(d)) order by d) from unnest(v_days) d));
      raise exception 'Only a preview.' using errcode = 'WP001';
    end if;
    -- a proposal is accepted as a whole: what an Admin may let pass does not stop it (a tournament of the academy's Excel with more players than usual)
    if exists (select 1 from jsonb_array_elements(v_problems) p where not (p ->> 'allowed')::boolean and (v_op <> 'take_over' or p ->> 'override' = 'never')) then
      perform app_private.weekly_plan_refuse('does_not_fit', 'This does not fit. Nothing was saved.', jsonb_build_object('problems', v_problems));
    end if;

    update public.weekly_classes c set revision = c.revision + 1 where c.id = any (v_touched) and not v_made @> to_jsonb(c.id);
    update public.weekly_plan_state set revision = revision + 1 where id = 1;
    if v_op = 'undo' then
      v_id := v_set.id;
      v_done := jsonb_build_object('action', 'undone', 'title', v_set.input ->> 'title');
      update public.change_sets set status = 'undone', undone_by = p_actor, undone_at = now(), undo_reason = left(nullif(btrim(coalesce(p_input ->> 'reason', '')), ''), 500) where id = v_id;
    else
      v_label := replace(v_done ->> 'action', '_', ' ');
      v_result := v_written || jsonb_build_object('first_day', v_from, 'classes', v_made, 'proposal', p_input -> 'proposal',
        'marks', (select jsonb_object_agg(c, app_private.weekly_plan_mark(c)) from unnest(v_touched) c),
        'known', (select coalesce(jsonb_agg(k), c_none) from (select o.rule, o.key, o.part, max(o.amount) as amount
                  from jsonb_to_recordset(v_before) as o(rule text, key text, part int, amount int) group by o.rule, o.key, o.part) k));
      insert into public.change_sets (kind, title, months, status, input, plan, result, created_by, applied_by, applied_at)
      values ('weekly_plan', format('Absolute Schedule: %s, %s', v_label, v_done ->> 'title'), array[to_char(v_from, 'YYYY-MM')], 'applied',
              (p_input - array['seen', 'allow', 'checked']) || jsonb_build_object('title', v_done ->> 'title'),
              jsonb_build_object('before', v_answer -> 'before', 'after', v_answer -> 'after'), v_result, p_actor, p_actor, now())
      returning id into v_id;
    end if;
    perform public.write_audit(p_actor, 'weekly_plan.' || (v_done ->> 'action'), 'change_set', v_id::text, jsonb_strip_nulls(jsonb_build_object(
      'module', 'schedule', 'page', 'Absolute Schedule', 'title', v_done ->> 'title', 'first_day', v_from, 'changes', v_done -> 'changes',
      'classes', case when v_op <> 'take_over' then to_jsonb(v_touched) end, 'students', case when v_op <> 'take_over' then (
        select jsonb_agg(distinct q.id) from (
          select x ->> 'student_id' as id from jsonb_array_elements(v_all) x
          union all select s ->> 'student_id' from jsonb_array_elements(v_answer -> 'after') c, jsonb_array_elements(c -> 'students') s          -- the class itself is another one: all of them
            where exists (select 1 from jsonb_array_elements(v_all) x where x ->> 'what' = 'term' and x ->> 'class_id' = c ->> 'key')) q where q.id is not null) end,
      'allowed', nullif(p_input -> 'allow', c_none), 'reason', coalesce(nullif(btrim(coalesce(p_input ->> 'reason', '')), ''),      -- the Audit page shows only `reason`
        (select string_agg(distinct btrim(a ->> 'reason'), ' · ') from jsonb_array_elements(coalesce(p_input -> 'allow', c_none)) a)))));
    perform app_private.weekly_plan_touch();
    v_answer := v_answer || jsonb_build_object('saved', true, 'id', v_id);
    if v_op <> 'take_over' then v_answer := v_answer || jsonb_build_object('after', app_private.weekly_plan_week(v_from, v_touched)); end if;      -- with the new revisions
  exception
    -- never a code that ends with 000: it would stand for all WP codes
    when sqlstate 'WP001' then                                                      -- taken back on purpose; the answer stays, with the changed classes as they are now again
      v_answer := v_answer || jsonb_build_object('weeks', (select jsonb_agg(w || jsonb_build_object('before', app_private.weekly_plan_week((w ->> 'day')::date, v_touched)) order by w -> 'day')
        from jsonb_array_elements(v_answer -> 'weeks') w));
    when sqlstate 'WP409' then get stacked diagnostics v_text = pg_exception_detail; v_answer := v_text::jsonb;
  end;
  return v_answer;
end $$;

-- ═══ 5. The functions for the server ═════════════════════════════════════════════════════════════════════════════════
/* p_change: { op, …, seen: {class: revision}, from, checked: revision of the preview, allow: [{rule, student_id, coach_id, value, amount, reason}] };
   docs/PLAN_L4_2027-01-02.md. */
create or replace function public.weekly_plan_change(p_actor uuid, p_change jsonb, p_save boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if p_change ->> 'op' in ('take_over', 'undo') then raise exception 'Unknown change.' using errcode = '22023'; end if;
  return app_private.weekly_plan_run(p_actor, p_change, coalesce(p_save, false));
end $$;

/* p_program: the number of the search program, part of the fingerprint. p_replace: the revision of the plan the person saw, when a week is there. */
create or replace function public.weekly_plan_take_over(p_actor uuid, p_proposal uuid, p_program integer, p_replace integer default null)
returns jsonb language sql security definer set search_path = '' as $$
  select app_private.weekly_plan_run(p_actor, jsonb_build_object('op', 'take_over', 'proposal', p_proposal, 'program', p_program, 'replace', p_replace), true)
$$;

create or replace function public.weekly_plan_undo(p_actor uuid, p_id uuid, p_reason text default null)
returns jsonb language sql security definer set search_path = '' as $$
  select app_private.weekly_plan_run(p_actor, jsonb_build_object('op', 'undo', 'id', p_id, 'reason', p_reason), true)
$$;

/* As in 20261231258000, and new: the saved week of today, the revision of every class that runs or is planned (`seen` of a change), and when
   the proposal was taken over. */
create or replace function public.weekly_plan_read(p_actor uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_today date := public.ist_today();
begin
  perform public.require_staff_actor(p_actor);
  return jsonb_build_object(
    'mode', (select mode from public.weekly_plan_state where id = 1),
    'on_from', (select on_from from public.weekly_plan_state where id = 1),
    'revision', (select revision from public.weekly_plan_state where id = 1),
    'week', app_private.weekly_plan_week(v_today),
    'revisions', (select coalesce(jsonb_object_agg(c.id, c.revision), '{}'::jsonb) from public.weekly_classes c where exists (
                    select 1 from public.weekly_class_terms t where t.class_id = c.id and app_private.weekly_plan_runs(v_today, t.valid_from, t.valid_to))),
    'proposal', (select jsonb_build_object('id', p.id, 'made_at', p.finished_at, 'input_hash', p.input_hash, 'plan', p.plan, 'summary', p.summary, 'accepted_at', p.accepted_at)
                 from public.weekly_proposals p where p.state = 'ok' order by p.started_at desc limit 1),
    'last_search', (select jsonb_build_object('id', p.id, 'state', p.state, 'message', p.message, 'started_at', p.started_at,
                                              'finished_at', p.finished_at, 'input_hash', p.input_hash, 'task_id', p.task_id)
                    from public.weekly_proposals p order by p.started_at desc limit 1),
    'students', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'code', s.student_code, 'name', s.full_name, 'batch_type', s.batch_type,
                          'level', s.level, 'monthly', app_private.monthly_count(s.monthly_classes, s.batch_type), 'start_date', s.start_date,
                          'on_break', public.student_on_break(s.id, v_today)) order by s.full_name, s.id), '[]'::jsonb)
                 from public.students s where s.status = 'current'));
end $$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, n.nspname as sch from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('app_private', 'public') and (p.proname like 'weekly\_plan\_%' or p.proname in ('students_on_break', 'class_date_frozen')) loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    if f.sch = 'public' then execute format('grant execute on function %s to service_role', f.sig); end if;
  end loop;
end $$;
